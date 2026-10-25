/**
 * fetch avec délai maximal (AbortController) et reprises avec attente exponentielle.
 *
 * - Le délai couvre l'attente des EN-TÊTES de réponse ; il est levé ensuite pour ne pas couper un flux SSE en cours.
 *   Pour une réponse JSON, utiliser `readJsonWithin` / `timeoutMs` + `bodyTimeoutMs`.
 * - Un signal fourni par l'appelant est respecté (abort de l'un ou l'autre).
 * - Reprises (retries) : 429 avec Retry-After ≤ 2 s, 500/502/503/504, erreurs réseau, délai dépassé.
 *   Par défaut 1 reprise pour GET/HEAD (idempotents), AUCUNE pour POST (risque de double génération/facturation).
 * - 402 (crédit épuisé), 404, 401/403 ne sont JAMAIS repris : l'appelant bascule sur un autre modèle.
 */
export interface FetchTimeoutOptions {
  /** Délai maximal pour recevoir les en-têtes (ms). Défaut : FETCH_DEFAULT_TIMEOUT_MS ou 60 000. */
  timeoutMs?: number;
  /** Reprises supplémentaires après la première tentative. */
  retries?: number;
  /** Injectables pour les tests. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export class FetchTimeoutError extends Error {
  readonly name = 'TimeoutError';
  constructor(readonly host: string, readonly timeoutMs: number) {
    super(`Délai dépassé (${Math.round(timeoutMs / 1000)} s) en attendant ${host}`);
  }
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function hostOf(input: RequestInfo | URL): string {
  try {
    return new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url).host;
  } catch {
    return 'le service distant';
  }
}

export function defaultTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.FETCH_DEFAULT_TIMEOUT_MS);
  return Number.isFinite(n) && n >= 1000 ? n : 60_000;
}

function isRetryableStatus(res: Response): boolean {
  if (res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504) return true;
  if (res.status === 429) {
    const ra = Number(res.headers.get('retry-after'));
    return Number.isFinite(ra) && ra <= 2;
  }
  return false;
}

export async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, options: FetchTimeoutOptions = {}): Promise<Response> {
  const doFetch = options.fetchImpl ?? globalThis.fetch;
  const sleep = options.sleep ?? realSleep;
  const timeoutMs = options.timeoutMs ?? defaultTimeoutMs();
  const method = (init.method ?? 'GET').toUpperCase();
  const retries = options.retries ?? (method === 'GET' || method === 'HEAD' ? 1 : 0);
  const host = hostOf(input);
  let lastErr: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const outer = init.signal;
    const onOuterAbort = () => controller.abort();
    if (outer) {
      if (outer.aborted) controller.abort();
      else outer.addEventListener('abort', onOuterAbort, { once: true });
    }
    try {
      const res = await doFetch(input, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (attempt < retries && isRetryableStatus(res)) {
        try { await res.body?.cancel(); } catch { /* ignore */ }
        await sleep(Math.min(2000, 250 * 2 ** attempt + Math.floor(Math.random() * 100)));
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      if (outer?.aborted) throw err; // annulation voulue par l'appelant : pas de reprise
      lastErr = timedOut ? new FetchTimeoutError(host, timeoutMs) : err;
      if (attempt < retries) {
        await sleep(Math.min(2000, 250 * 2 ** attempt + Math.floor(Math.random() * 100)));
        continue;
      }
      throw lastErr;
    } finally {
      outer?.removeEventListener('abort', onOuterAbort);
    }
  }
  throw lastErr;
}

/** Lit le corps JSON dans un délai borné (un corps qui ne finit jamais ne bloque plus la requête). */
export async function readJsonWithin<T = any>(res: Response, ms = 30_000): Promise<T> {
  return await Promise.race([
    res.json() as Promise<T>,
    new Promise<never>((_, rej) => setTimeout(() => rej(new FetchTimeoutError(hostOf(res.url || ''), ms)), ms).unref?.()),
  ]);
}
