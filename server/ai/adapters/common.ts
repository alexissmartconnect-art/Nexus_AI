import { classifyAuthFailure } from '../../config/providerUrls';
import { AiProviderError, type AiAdapterContext, type AiErrorKind, type ProviderId } from '../types';

/** Lit Retry-After (secondes ou date HTTP) ; undefined si absent ou illisible. */
export function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const asNumber = Number(value);
  if (Number.isFinite(asNumber) && asNumber >= 0) return Math.ceil(asNumber);
  const asDate = Date.parse(value);
  if (!Number.isNaN(asDate)) return Math.max(0, Math.ceil((asDate - Date.now()) / 1000));
  return undefined;
}

/** Durée de type « 1m30s », « 2.5s », « 120ms » ou nombre de secondes → secondes. */
export function parseDurationSec(value: string | null): number | undefined {
  if (!value) return undefined;
  const plain = Number(value);
  if (Number.isFinite(plain)) return Math.ceil(plain);
  let total = 0;
  let matched = false;
  for (const m of value.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)) {
    matched = true;
    const n = Number(m[1]);
    total += m[2] === 'h' ? n * 3600 : m[2] === 'm' ? n * 60 : m[2] === 's' ? n : n / 1000;
  }
  return matched ? Math.ceil(total) : undefined;
}

export function parseRemaining(headers: Headers): number | undefined {
  const raw = headers.get('x-ratelimit-remaining') ?? headers.get('x-ratelimit-remaining-requests') ?? headers.get('x-ratelimit-remaining-req-minute');
  if (raw === null) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/** Limite annoncée à 0 (ex. Mistral sans plan actif) : inutile de réessayer avant longtemps. */
export function zeroQuotaPlan(headers: Headers): boolean {
  for (const k of ['x-ratelimit-limit-req-minute', 'x-ratelimit-limit-requests']) {
    const v = headers.get(k);
    if (v !== null && v.trim() !== '' && Number(v) === 0) return true;
  }
  return false;
}

/** Délai avant réinitialisation de la fenêtre de quota, lu dans les en-têtes (Groq, OpenAI-like). */
export function parseResetSec(headers: Headers): number | undefined {
  return parseDurationSec(headers.get('x-ratelimit-reset-requests') ?? headers.get('x-ratelimit-reset'));
}

export interface JsonCallOptions {
  provider: ProviderId;
  url: string;
  method?: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: unknown;
  /** Permet à un adaptateur de traduire une erreur HTTP (ex. politique OpenRouter). */
  classify?: (status: number, rawText: string) => { kind: AiErrorKind; message: string } | null;
  /** Message d'aide pour les 401/403 (ex. permission manquante). */
  authHint?: string;
}

export interface JsonCallResult {
  json: any;
  headers: Headers;
}

/** Page AI Studio où relever le plafond de dépenses d'un projet Gemini payant. */
export const SPEND_CAP_URL = 'https://ai.studio/spend';
// « spending cap » : plafond de dépenses mensuel d'un projet Gemini payant (AI Studio › Spend) atteint.
// « insufficient balance » / 余额不足 / 1113 : solde Z.ai à 0 sur l'endpoint standard.
const CREDIT_PATTERN = /spending cap|spend cap|insufficient[_ ](?:quota|credit|funds|balance)|余额不足|no credits?|out of credits?|credit[s]? (?:exhausted|balance)|billing|payment required|requires? more credits|add credits/i;
const NOT_FOUND_PATTERN = /model[^.]{0,40}(?:not found|does not exist|not available|is not supported|decommissioned|no longer|deprecated|retired|discontinued|shut ?down|sunset)|no endpoints found|model_not_found|model_decommissioned|has been (?:deprecated|decommissioned|retired)|unknown model|invalid model/i;

/** Erreurs transitoires pour lesquelles une nouvelle tentative a un sens (jamais 402/404/401). */
export function isTransientKind(kind: AiErrorKind, status?: number): boolean {
  if (kind === 'timeout' || kind === 'network') return true;
  return kind === 'http' && [500, 502, 503, 504].includes(status ?? 0);
}

function backoffMs(attempt: number): number {
  return Math.min(2000, 250 * 2 ** attempt) + Math.floor(Math.random() * 150);
}

/**
 * Appel HTTP JSON unique pour tous les adaptateurs. Toute erreur devient une AiProviderError
 * explicite : timeout, réseau, 429, 402/crédit, 404 modèle introuvable, 401/403, 4xx/5xx, réponse
 * non JSON. Le délai ctx.timeoutMs est un budget TOTAL (corps de réponse compris) ; les erreurs
 * transitoires (5xx, réseau, délai) sont retentées avec attente exponentielle dans ce budget, et les
 * 429 uniquement si Retry-After est très court. 402 et 404 ne sont jamais retentés.
 */
export async function callJson(ctx: AiAdapterContext, opts: JsonCallOptions): Promise<JsonCallResult> {
  const maxAttempts = Math.max(1, ctx.maxAttempts ?? 2);
  const sleep = ctx.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const startedAt = Date.now();
  let lastError: AiProviderError | undefined;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const remainingBudget = ctx.timeoutMs - (Date.now() - startedAt);
    if (attempt > 0 && remainingBudget < 1000) break;
    const isLast = attempt === maxAttempts - 1;
    // Avec des tentatives restantes, la première n'avale pas tout le budget (60 %).
    const attemptBudget = isLast ? Math.max(1, remainingBudget) : Math.max(1, Math.floor(remainingBudget * 0.6));
    try {
      return await singleCall(ctx, opts, attemptBudget);
    } catch (err) {
      if (!(err instanceof AiProviderError)) throw err;
      lastError = err;
      const shortRateLimit = err.kind === 'rate_limit' && err.retryAfterSec !== undefined && err.retryAfterSec <= 2;
      // Un délai dépassé n'est pas retenté sur le MÊME fournisseur : la cascade passe au suivant (mesuré le 02/11/2026 :
      // Gemini lent = 27 s + 18 s perdus avant Groq/Agnes).
      if (err.kind === 'timeout') throw err;
      if (isLast || !(isTransientKind(err.kind, err.status) || shortRateLimit)) throw err;
      const wait = shortRateLimit ? (err.retryAfterSec as number) * 1000 : backoffMs(attempt);
      if (wait >= ctx.timeoutMs - (Date.now() - startedAt) - 500) throw err;
      await sleep(wait);
    }
  }
  throw lastError ?? new AiProviderError(opts.provider, 'http', `${opts.provider} : aucune tentative possible.`);
}

async function singleCall(ctx: AiAdapterContext, opts: JsonCallOptions, budgetMs: number): Promise<JsonCallResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), budgetMs);
  const timeoutError = () =>
    new AiProviderError(opts.provider, 'timeout', `Délai dépassé (${Math.round(budgetMs / 1000)} s) pour ${opts.provider}.`);
  let response: Response;
  let raw: string;
  try {
    response = await ctx.fetchImpl(opts.url, {
      method: opts.method ?? 'POST',
      headers: { 'Content-Type': 'application/json', ...opts.headers },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: controller.signal,
    });
    // Le minuteur reste armé pendant la lecture du corps : un corps qui n'arrive jamais ne bloque plus.
    raw = await response.text();
  } catch (err: any) {
    if (err?.name === 'AbortError' || controller.signal.aborted) throw timeoutError();
    throw new AiProviderError(opts.provider, 'network', `Connexion à ${opts.provider} impossible : ${err?.message || 'erreur réseau'}.`);
  } finally {
    clearTimeout(timer);
  }

  const retryAfterSec = parseRetryAfter(response.headers.get('retry-after'));
  const remaining = parseRemaining(response.headers);
  const resetSec = parseResetSec(response.headers);
  if (!response.ok) {
    const status = response.status;
    const detail = extractErrorMessage(raw);
    if (status === 429 && zeroQuotaPlan(response.headers)) {
      // Mistral : x-ratelimit-limit-req-minute = 0 ⇒ aucun palier actif sur ce compte (plan gratuit non activé).
      throw new AiProviderError(opts.provider, 'credit', `${opts.provider} : aucun palier actif sur ce compte (limite 0 requête/min). Active le plan gratuit (Experiment) dans la console du fournisseur.`, { status, retryAfterSec, remaining, resetSec });
    }
    const translated = opts.classify?.(status, raw) ?? null;
    if (translated) {
      throw new AiProviderError(opts.provider, translated.kind, translated.message, { status, retryAfterSec, remaining, resetSec });
    }
    throw classifyHttpFailure(opts, status, detail, { retryAfterSec, remaining, resetSec }, opts.authHint);
  }

  let json: any;
  try {
    json = raw ? JSON.parse(raw) : {};
  } catch {
    throw new AiProviderError(opts.provider, 'http', `${opts.provider} a renvoyé une réponse non JSON.`, { status: response.status });
  }
  // Certains agrégateurs (OpenRouter) répondent HTTP 200 avec un corps { error: { code, message } }.
  const embedded = json && typeof json === 'object' ? json.error : undefined;
  if (embedded && typeof embedded === 'object' && !Array.isArray(json.choices) && !json.output && !json.candidates) {
    const code = Number(embedded.code);
    const status = Number.isInteger(code) && code >= 400 && code < 600 ? code : 502;
    const detail = typeof embedded.message === 'string' ? embedded.message.slice(0, 200) : '';
    const translated = opts.classify?.(status, raw) ?? null;
    if (translated) {
      throw new AiProviderError(opts.provider, translated.kind, translated.message, { status, retryAfterSec, remaining, resetSec });
    }
    throw classifyHttpFailure(opts, status, detail, { retryAfterSec, remaining, resetSec }, opts.authHint);
  }
  return { json, headers: response.headers };
}

/** Traduit un statut HTTP (réel ou porté par un corps 200) en erreur typée. */
export function classifyHttpFailure(
  opts: Pick<JsonCallOptions, 'provider'>,
  status: number,
  detail: string,
  extra: { retryAfterSec?: number; remaining?: number; resetSec?: number },
  authHint?: string
): AiProviderError {
  const meta = { status, ...extra };
  if (/spending cap|spend cap/i.test(detail)) {
    return new AiProviderError(opts.provider, 'credit', `${opts.provider} : clé valide, mais le plafond de dépenses mensuel du projet est atteint (HTTP ${status}). Relevez-le sur ${SPEND_CAP_URL} ; tous les modèles de cette clé sont bloqués d'ici là.`, meta);
  }
  if (status === 402 || (status === 429 && CREDIT_PATTERN.test(detail))) {
    return new AiProviderError(opts.provider, 'credit', `${opts.provider} : crédit épuisé (HTTP ${status}).${detail ? ` Détail : ${detail}` : ''}`, meta);
  }
  if (status === 429) {
    const wait = extra.retryAfterSec !== undefined ? ` Réessayez dans ${extra.retryAfterSec} s.` : '';
    return new AiProviderError(opts.provider, 'rate_limit', `${opts.provider} : quota atteint (HTTP 429).${wait}${detail ? ` Détail : ${detail}` : ''}`, meta);
  }
  if (classifyAuthFailure(status, detail) === 'free_quota_exhausted') {
    // 403 AllocationQuota.FreeTierOnly (Model Studio) : quota gratuit d'un modèle épuisé, PAS une clé/région invalide.
    return new AiProviderError(
      opts.provider,
      'credit',
      `${opts.provider} : quota gratuit épuisé pour ce modèle (HTTP ${status}) — ce n'est pas un problème de clé ni de région. Ajoute un moyen de paiement ou désactive le mode « free tier only » dans la console.${detail ? ` Détail : ${detail}` : ''}`,
      meta
    );
  }
  if (status === 401 || status === 403) {
    const hint = authHint ? ` ${authHint}` : '';
    return new AiProviderError(opts.provider, 'auth', `${opts.provider} a refusé la clé (HTTP ${status}).${hint}${detail ? ` Détail : ${detail}` : ''}`, meta);
  }
  if (status === 404 || (status === 400 && NOT_FOUND_PATTERN.test(detail))) {
    return new AiProviderError(opts.provider, 'not_found', `${opts.provider} : modèle introuvable ou retiré (HTTP ${status}).${detail ? ` Détail : ${detail}` : ''}`, meta);
  }
  return new AiProviderError(opts.provider, 'http', `${opts.provider} a répondu HTTP ${status}${detail ? ` : ${detail}` : ''}.`, meta);
}

/** Message d'erreur lisible, sans jamais renvoyer le corps brut entier (limité à 200 caractères). */
/**
 * Certains fournisseurs (IFM, OpenAI…) recopient un morceau de la clé refusée dans leur message
 * (« Incorrect API key provided: abc_d****wxyz ») : on ne le laisse jamais remonter (journaux, écran).
 */
export function maskEchoedKey(message: string): string {
  return message.replace(/(api key provided:?\s*)[^\s.,;]+/gi, '$1[clé masquée]');
}

export function extractErrorMessage(raw: string): string {
  if (!raw) return '';
  try {
    const j = JSON.parse(raw);
    const m = j?.error?.message ?? j?.error ?? j?.message ?? j?.errors?.[0]?.message;
    if (typeof m === 'string') return maskEchoedKey(m).slice(0, 200);
  } catch {
    /* corps non JSON */
  }
  return '';
}

/** Texte d'un contenu de message : chaîne, ou tableau de blocs {type:'text', text}. */
export function contentToText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((b: any) => (typeof b?.text === 'string' ? b.text : ''))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

/** Lève une erreur « empty » explicite si le texte est vide (jamais de réponse vide acceptée). */
export function requireText(provider: ProviderId, text: string, model: string): string {
  const trimmed = (text || '').trim();
  if (!trimmed) {
    throw new AiProviderError(provider, 'empty', `${provider} (${model}) a renvoyé une réponse vide. Le modèle n'a produit aucun texte.`);
  }
  return trimmed;
}
