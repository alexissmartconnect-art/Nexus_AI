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

export function parseRemaining(headers: Headers): number | undefined {
  const raw = headers.get('x-ratelimit-remaining') ?? headers.get('x-ratelimit-remaining-requests');
  if (raw === null) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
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

/**
 * Appel HTTP JSON unique pour tous les adaptateurs. Toute erreur devient une AiProviderError
 * explicite : timeout, réseau, 429/402 (avec Retry-After), 401/403, 4xx/5xx, réponse non JSON.
 */
export async function callJson(ctx: AiAdapterContext, opts: JsonCallOptions): Promise<JsonCallResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ctx.timeoutMs);
  let response: Response;
  try {
    response = await ctx.fetchImpl(opts.url, {
      method: opts.method ?? 'POST',
      headers: { 'Content-Type': 'application/json', ...opts.headers },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timer);
    if (err?.name === 'AbortError') {
      throw new AiProviderError(opts.provider, 'timeout', `Délai dépassé (${Math.round(ctx.timeoutMs / 1000)} s) pour ${opts.provider}.`);
    }
    throw new AiProviderError(opts.provider, 'network', `Connexion à ${opts.provider} impossible : ${err?.message || 'erreur réseau'}.`);
  }
  clearTimeout(timer);

  const raw = await response.text().catch(() => '');
  if (!response.ok) {
    const status = response.status;
    const retryAfterSec = parseRetryAfter(response.headers.get('retry-after'));
    const remaining = parseRemaining(response.headers);
    const detail = extractErrorMessage(raw);
    const translated = opts.classify?.(status, raw) ?? null;
    if (translated) {
      throw new AiProviderError(opts.provider, translated.kind, translated.message, { status, retryAfterSec, remaining });
    }
    if (status === 429 || status === 402) {
      const wait = retryAfterSec !== undefined ? ` Réessayez dans ${retryAfterSec} s.` : '';
      throw new AiProviderError(opts.provider, 'rate_limit', `${opts.provider} : quota ou crédit atteint (HTTP ${status}).${wait}`, { status, retryAfterSec, remaining });
    }
    if (status === 401 || status === 403) {
      const hint = opts.authHint ? ` ${opts.authHint}` : '';
      throw new AiProviderError(opts.provider, 'auth', `${opts.provider} a refusé la clé (HTTP ${status}).${hint}${detail ? ` Détail : ${detail}` : ''}`, { status });
    }
    throw new AiProviderError(opts.provider, 'http', `${opts.provider} a répondu HTTP ${status}${detail ? ` : ${detail}` : ''}.`, { status, retryAfterSec, remaining });
  }

  let json: any;
  try {
    json = raw ? JSON.parse(raw) : {};
  } catch {
    throw new AiProviderError(opts.provider, 'http', `${opts.provider} a renvoyé une réponse non JSON.`, { status: response.status });
  }
  return { json, headers: response.headers };
}

/** Message d'erreur lisible, sans jamais renvoyer le corps brut entier (limité à 200 caractères). */
export function extractErrorMessage(raw: string): string {
  if (!raw) return '';
  try {
    const j = JSON.parse(raw);
    const m = j?.error?.message ?? j?.error ?? j?.message ?? j?.errors?.[0]?.message;
    if (typeof m === 'string') return m.slice(0, 200);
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
