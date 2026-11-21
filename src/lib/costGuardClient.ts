/**
 * Client du garde-fou « coût avant appel ».
 *  - `askCostConfirmation` : affiche l'alerte (montant, alternative gratuite, Annuler / Continuer) et renvoie le jeton
 *    à usage unique délivré par le serveur après le clic « Continuer ». Jamais de dépense sans ce clic.
 *  - `installPaidTextConfirmFetch` : intercepte le 402 PAID_CONFIRMATION_REQUIRED de /api/ai/run (chat, Académie…),
 *    demande l'accord (une alerte à la fois), puis rejoue la requête avec `paidConfirmToken`, épinglée sur le modèle chiffré.
 * Aucune clé ni donnée secrète n'est manipulée ici.
 */
import type { MediaKind } from './mediaTariffs';

export interface CostQuote {
  modelId: string;
  kind: MediaKind;
  label: string;
  free: boolean;
  estimate: { eur: number; approx: boolean; listEur?: number };
  caps: { perGenerationEur: number; perDayEur: number };
  spentTodayEur: number;
  remainingTodayEur: number;
  allowed: boolean;
  blocked?: { code: 'PAID_DISABLED' | 'OVER_PER_GENERATION' | 'OVER_PER_DAY'; message: string };
  alternative?: { modelId: string; label: string; seconds?: number; resolution?: string };
  message: string;
}

export interface CostSummary { modelId: string; free: boolean; eur: number; approx: boolean; text: string }
export interface CostRequest { modelId: string; seconds?: number; resolution?: string; audio?: boolean; count?: number }

export interface PublicTariff {
  id: string; provider: string; model: string; kind: MediaKind; label: string; free: boolean; badge: string;
  defaultQuery: { seconds?: number; resolution?: string }; defaultEur: number; approx: boolean;
  resolutions: string[]; durations: number[]; minSeconds?: number; maxSeconds?: number; supportsAudio: boolean;
  note: string; promoNote?: string;
}

/** Demande d'accord à l'utilisateur ; renvoie `true` (Continuer), `false` (Annuler) ou un nouveau plafond choisi. */
export interface CostPrompt {
  quote: CostQuote;
  /** Texte du dialogue quand le texte (chat) est en jeu : « réponse » plutôt que « génération ». */
  freeAlternativeLabel?: string;
}
export type CostPrompter = (p: CostPrompt) => Promise<{ proceed: boolean; caps?: { perGenerationEur: number; perDayEur: number } }>;

let prompter: CostPrompter | null = null;
export function setCostPrompter(p: CostPrompter | null): void { prompter = p; }

/**
 * Une seule alerte de coût à la fois (Chat, Équipe, studios) : les demandes suivantes attendent leur tour.
 * `isCostPromptOpen` est vrai tant qu'une alerte est affichée OU en attente : les délais réseau se suspendent.
 */
let promptChain: Promise<unknown> = Promise.resolve();
let promptsPending = 0;
export function isCostPromptOpen(): boolean { return promptsPending > 0; }
function askUser(p: CostPrompt): ReturnType<CostPrompter> {
  const ask = prompter;
  if (!ask) return Promise.resolve({ proceed: false });
  promptsPending += 1;
  const run = promptChain.then(() => ask(p)).finally(() => { promptsPending -= 1; });
  promptChain = run.catch(() => undefined);
  return run;
}

export class CostRefusedError extends Error {
  constructor(message = 'Génération annulée : rien n’a été facturé.') { super(message); this.name = 'CostRefusedError'; }
}

async function jsonOrNull(res: Response): Promise<any> { try { return await res.json(); } catch { return null; } }

export async function fetchTariffs(kind: MediaKind = 'video', f: typeof fetch = fetch): Promise<PublicTariff[]> {
  const res = await f(`/api/cost/models?kind=${kind}`);
  const body = await jsonOrNull(res);
  return res.ok && Array.isArray(body?.models) ? body.models : [];
}

export async function fetchQuote(req: CostRequest, f: typeof fetch = fetch): Promise<CostQuote> {
  const res = await f('/api/cost/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) });
  const body = await jsonOrNull(res);
  if (!res.ok) throw new Error(body?.error || `Devis impossible (${res.status}).`);
  return body as CostQuote;
}

export async function saveCaps(caps: { perGenerationEur: number; perDayEur: number }, f: typeof fetch = fetch): Promise<void> {
  const res = await f('/api/cost/caps', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(caps) });
  if (!res.ok) throw new Error((await jsonOrNull(res))?.error || `Plafonds non enregistrés (${res.status}).`);
}

/**
 * Parcours complet média : devis → (gratuit : pas de jeton) → alerte → plafonds éventuels → jeton à usage unique.
 * Renvoie `{ token }` (undefined si gratuit). Lève CostRefusedError si l'utilisateur annule.
 */
export async function askCostConfirmation(req: CostRequest, f: typeof fetch = fetch): Promise<{ token?: string; quote: CostQuote }> {
  let quote = await fetchQuote(req, f);
  if (quote.free) return { quote };
  if (!prompter) throw new Error('Cette génération est payante et aucune confirmation n’est disponible : rien n’a été lancé.');
  const answer = await askUser({ quote });
  if (!answer.proceed) throw new CostRefusedError();
  if (answer.caps) {
    await saveCaps(answer.caps, f);
    quote = await fetchQuote(req, f);
  }
  if (!quote.allowed) throw new Error(quote.blocked?.message || 'Plafond de dépense atteint : rien n’a été lancé.');
  const res = await f('/api/cost/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) });
  const body = await jsonOrNull(res);
  if (!res.ok || !body?.token) throw new Error(body?.error || 'Confirmation refusée : rien n’a été lancé.');
  return { token: body.token as string, quote };
}

/** Quote synthétique pour un 402 texte (le serveur a déjà calculé le devis). */
function isPaidTextRefusal(status: number, body: any): boolean {
  return (status === 402 || status === 409) && body?.code === 'PAID_CONFIRMATION_REQUIRED' && body?.paid?.quote;
}

/** `text:<fournisseur>/<modèle>` (devis serveur) → cible exacte du rejeu, pour ne pas relancer toute la cascade. */
export function paidTargetFromQuote(modelId: string | undefined): { provider: string; model: string } | null {
  const m = /^text:([a-z0-9-]+)\/(.+)$/i.exec(String(modelId || ''));
  return m ? { provider: m[1].toLowerCase(), model: m[2] } : null;
}

const RUN_URL = /^(?:https?:\/\/[^/]+)?\/api\/ai\/run(?:\?|$)/;

export function installPaidTextConfirmFetch(): void {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  const w = window as unknown as { __nexusPaidTextFetch?: boolean };
  if (w.__nexusPaidTextFetch) return;
  w.__nexusPaidTextFetch = true;
  const original = window.fetch.bind(window);

  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as Request)?.url || '';
    const res = await original(input as RequestInfo, init);
    if (!RUN_URL.test(url) || res.status !== 402 || !prompter || typeof init?.body !== 'string') return res;
    let body: any;
    try { body = await res.clone().json(); } catch { return res; }
    // Le serveur ne renvoie ce 402 qu'en FIN de cascade (rien de gratuit n'a répondu) : c'est le seul moment où l'on demande.
    if (!isPaidTextRefusal(res.status, body)) return res;

    let payload: any;
    try { payload = JSON.parse(init.body as string); } catch { return res; }
    let paid = body.paid as { quote: CostQuote; confirmToken?: string; code: string };
    const answer = await askUser({ quote: paid.quote });
    if (!answer.proceed) return res; // refus utilisateur : le 402 explicite remonte tel quel, rien n'est facturé
    try {
      if (answer.caps) {
        await saveCaps(answer.caps, original);
        // Plafonds modifiés : on redemande un jeton (le premier refus n'en contenait pas si le payant était désactivé).
        const again = await original(input as RequestInfo, init);
        if (again.status !== 402) return again;
        const b2 = await again.clone().json().catch(() => null);
        if (!isPaidTextRefusal(again.status, b2)) return again;
        paid = b2.paid;
      }
      if (!paid.confirmToken) return res;
      // Rejeu ÉPINGLÉ sur le modèle chiffré : une seule requête, pas une nouvelle cascade gratuite déjà épuisée.
      const target = Array.isArray(payload?.messages) ? paidTargetFromQuote(paid.quote?.modelId) : null;
      const replay = target ? { ...payload, provider: target.provider, model: target.model, pinnedOnly: true } : payload;
      return await original(input as RequestInfo, { ...init, body: JSON.stringify({ ...replay, paidConfirmToken: paid.confirmToken }) });
    } catch {
      return res;
    }
  }) as typeof window.fetch;
}
