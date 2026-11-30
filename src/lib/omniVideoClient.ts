/**
 * Client unique de Gemini Omni (vidéo Google) pour tous les écrans : Studio vidéo, chat (/omni, /veo, /video),
 * Dossier, HoloSpin… Devis + confirmation (garde-fou) → lancement → suivi non bloquant → vidéo locale (blob).
 * Le coût (réel si Google renvoie les jetons, sinon estimé et annoncé comme tel) est envoyé au journal Coûts.
 */
import type { ApiKeyRecord, ExpenseUsage } from '../types';
import { askCostConfirmation } from './costGuardClient';

export const OMNI_DEFAULT_MODEL = 'gemini-omni-1.2-flash';
export const OMNI_TARIFF_ID = `gemini:${OMNI_DEFAULT_MODEL}`;
export const OMNI_SPEND_URL = 'https://ai.studio/spend';
export type OmniResolution = '360p' | '720p' | '1080p' | '4k';
export type OmniMode = 'text' | 'image' | 'frames' | 'reference';

export interface OmniRequest {
  prompt: string;
  seconds: number;
  resolution?: OmniResolution;
  aspectRatio?: '16:9' | '9:16';
  mode?: OmniMode;
  /** Data URLs (ou URLs http(s), converties ici en data URL). 6 max. */
  images?: string[];
  model?: string;
}

export interface OmniOutcome {
  jobId: string;
  blobUrl: string;
  blob: Blob;
  model: string;
  cost: { usd: number; eur: number; real: boolean; text: string };
  usage?: { inputTokens?: number; outputTokens?: number; thoughtTokens?: number; totalTokens?: number; reported: boolean };
}

export class OmniClientError extends Error {
  constructor(message: string, readonly code: string, readonly helpUrl?: string) {
    super(message);
    this.name = 'OmniClientError';
  }
}

/** Clé Gemini du Coffre local de l'utilisateur (jamais une clé serveur). */
export function geminiKeyOf(keys: ApiKeyRecord[] | undefined): string {
  return (keys ?? []).find((k) => (k.provider === 'gemini' || k.provider === 'google' || /gemini/i.test(String(k.service || ''))) && k.key?.trim())?.key?.trim() || '';
}

/** Modèle Omni demandé en texte libre dans un prompt de chat : « /omni », « /veo » (Veo est retiré → Omni). */
export function parseOmniChatCommand(text: string): { prompt: string; aspectRatio: '16:9' | '9:16'; seconds: number } | null {
  const m = /^\/(?:omni|veo|video)\s+([\s\S]+)$/i.exec(text.trim());
  if (!m) return null;
  let prompt = m[1].trim();
  let aspectRatio: '16:9' | '9:16' = '16:9';
  let seconds = 8;
  prompt = prompt.replace(/\b(9:16|16:9)\b/, (_, r) => { aspectRatio = r; return ''; });
  prompt = prompt.replace(/\b([3-9]|1[0-5])\s?s\b/, (_, s) => { seconds = Number(s); return ''; });
  prompt = prompt.replace(/\s{2,}/g, ' ').trim();
  return prompt ? { prompt, aspectRatio, seconds } : null;
}

async function toDataUrl(src: string, f: typeof fetch): Promise<string> {
  if (src.startsWith('data:')) return src;
  const r = await f(src);
  if (!r.ok) throw new OmniClientError(`Image de référence illisible (HTTP ${r.status}).`, 'BAD_OPTION');
  const blob = await r.blob();
  return await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new OmniClientError('Image de référence illisible.', 'BAD_OPTION'));
    fr.readAsDataURL(blob);
  });
}

/** Envoie la dépense au journal Coûts (App écoute `nexus:expense`). */
export function logOmniExpense(o: Pick<OmniOutcome, 'cost' | 'model' | 'usage'>, seconds: number): void {
  if (typeof window === 'undefined') return;
  const usage: ExpenseUsage = o.usage?.reported
    ? {
        reported: true,
        promptTokens: o.usage.inputTokens,
        completionTokens: (o.usage.outputTokens ?? 0) + (o.usage.thoughtTokens ?? 0),
        ...(o.usage.thoughtTokens ? { thoughtsTokens: o.usage.thoughtTokens } : {}),
        totalTokens: o.usage.totalTokens,
      }
    : { reported: false };
  window.dispatchEvent(new CustomEvent('nexus:expense', {
    detail: { amount: o.cost.eur, desc: `Vidéo ${o.model} · ${seconds} s · ${o.cost.real ? 'coût réel' : 'coût estimé'}`, model: o.model, usage },
  }));
}

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new OmniClientError('Suivi arrêté.', 'ABORTED')); }, { once: true });
});

export interface OmniStatus {
  status: 'processing' | 'done' | 'failed';
  error?: string;
  code?: string;
  helpUrl?: string;
  videoUrl?: string;
  model?: string;
  cost?: OmniOutcome['cost'];
  usage?: OmniOutcome['usage'];
}

/** Étape 1 : images → data URL, devis + confirmation (garde-fou), lancement. Renvoie l'identifiant de tâche. */
export async function startOmniVideo(
  req: OmniRequest,
  opts: { apiKey?: string; onStatus?: (s: string) => void; signal?: AbortSignal; fetchImpl?: typeof fetch } = {}
): Promise<{ jobId: string; costText?: string; model: string }> {
  const f = opts.fetchImpl ?? fetch;
  const model = req.model || OMNI_DEFAULT_MODEL;
  const resolution = req.resolution ?? '720p';
  const status = opts.onStatus ?? (() => undefined);
  const images = await Promise.all((req.images ?? []).slice(0, 6).map((s) => toDataUrl(s, f)));
  status('Devis Gemini Omni…');
  const confirmation = await askCostConfirmation({ modelId: `gemini:${model}`, seconds: req.seconds, resolution, audio: true }, f);
  status('Envoi à Gemini Omni…');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.apiKey) headers['x-gemini-api-key'] = opts.apiKey;
  const start = await f('/api/ai/omni-video', {
    method: 'POST', headers, signal: opts.signal,
    body: JSON.stringify({ prompt: req.prompt, seconds: req.seconds, resolution, aspectRatio: req.aspectRatio ?? '16:9', mode: req.mode, images, model, costConfirmToken: confirmation.token }),
  });
  const started: any = await start.json().catch(() => ({}));
  if (!start.ok || !started.jobId) throw new OmniClientError(started.error || `Lancement Omni refusé (HTTP ${start.status}). Rien n’a été facturé.`, started.code || 'UPSTREAM');
  return { jobId: String(started.jobId), costText: started.cost?.text, model };
}

/** Étape 2 : un relevé d'état (lève OmniClientError NETWORK sur une erreur réseau / 5xx, NOT_FOUND si expirée). */
export async function pollOmniVideo(jobId: string, opts: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {}): Promise<OmniStatus> {
  const f = opts.fetchImpl ?? fetch;
  let r: Response;
  try {
    r = await f(`/api/ai/omni-video/${encodeURIComponent(jobId)}`, { signal: opts.signal });
  } catch {
    throw new OmniClientError('Réseau indisponible.', 'NETWORK');
  }
  const d: any = await r.json().catch(() => ({}));
  if (r.status === 404) throw new OmniClientError(d.error || 'Vidéo introuvable.', 'NOT_FOUND');
  if (!r.ok && r.status >= 500) throw new OmniClientError(`Service indisponible (HTTP ${r.status}).`, 'NETWORK');
  if (d.status === 'done') return { status: 'done', videoUrl: d.videoUrl, model: d.model, cost: d.cost, usage: d.usage };
  if (d.status === 'failed' || !r.ok) return { status: 'failed', error: d.error || 'Génération échouée.', code: d.code, helpUrl: d.helpUrl };
  return { status: 'processing' };
}

/**
 * Parcours complet. `onStatus` reçoit des messages courts en français.
 * Le suivi tolère des coupures réseau (5 échecs d'affilée max) et s'arrête après 15 min sans jamais relancer une génération.
 */
export async function runOmniVideo(
  req: OmniRequest,
  opts: { apiKey?: string; onStatus?: (s: string) => void; signal?: AbortSignal; fetchImpl?: typeof fetch; pollMs?: number; logExpense?: boolean; onStarted?: (job: { jobId: string; costText?: string }) => void } = {}
): Promise<OmniOutcome> {
  const f = opts.fetchImpl ?? fetch;
  const status = opts.onStatus ?? (() => undefined);
  const { jobId, costText, model } = await startOmniVideo(req, opts);
  opts.onStarted?.({ jobId, costText });
  const t0 = Date.now();
  let misses = 0;
  for (;;) {
    await wait(opts.pollMs ?? 5000, opts.signal);
    if (Date.now() - t0 > 15 * 60_000) throw new OmniClientError('Rendu toujours en cours après 15 min : suivi arrêté, aucune nouvelle génération lancée.', 'TIMEOUT');
    let d: OmniStatus;
    try {
      d = await pollOmniVideo(jobId, { signal: opts.signal, fetchImpl: f });
      misses = 0;
    } catch (e) {
      if (e instanceof OmniClientError && e.code === 'NETWORK' && ++misses < 5) continue;
      if (e instanceof OmniClientError && e.code === 'NETWORK') throw new OmniClientError('Suivi interrompu (réseau). La vidéo n’a pas été relancée.', 'NETWORK');
      throw e;
    }
    if (d.status === 'failed') throw new OmniClientError(d.error || 'Génération échouée.', d.code || 'UPSTREAM', d.helpUrl);
    if (d.status === 'done') {
      status('Téléchargement de la vidéo…');
      const v = await f(d.videoUrl!, { signal: opts.signal });
      if (!v.ok) throw new OmniClientError('Vidéo prête mais impossible à récupérer.', 'DOWNLOAD');
      const blob = await v.blob();
      const outcome: OmniOutcome = { jobId, blob, blobUrl: URL.createObjectURL(blob), model: d.model || model, cost: d.cost!, usage: d.usage };
      if (opts.logExpense !== false) logOmniExpense(outcome, req.seconds);
      return outcome;
    }
    status(`Rendu Gemini Omni en cours… ${Math.round((Date.now() - t0) / 1000)} s`);
  }
}
