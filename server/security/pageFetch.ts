/**
 * Lecture de pages web côté serveur (Lecteur de page, inspecteur de site) :
 *  - SSRF : tout passe par safeFetchWithTimeout (IP internes, métadonnées cloud, redirections revalidées, IP épinglée) ;
 *  - corps plafonné (1,5 Mo par défaut) : lu en flux, jamais en entier en mémoire ;
 *  - erreurs : message français générique côté client, détail (sans secret) uniquement dans les journaux serveur.
 */
import { safeFetchWithTimeout, type SafeFetchDeps } from './ssrf';
import { redactSecrets } from './redact';

export const MAX_PAGE_BYTES = 1_500_000;

export interface CappedBody {
  text: string;
  truncated: boolean;
  bytes: number;
}

/** Lit le corps d'une réponse en s'arrêtant à `maxBytes` (le flux est alors annulé). */
export async function readBodyCapped(res: Response, maxBytes: number = MAX_PAGE_BYTES, readTimeoutMs = 20000): Promise<CappedBody> {
  const decoder = new TextDecoder('utf-8');
  if (!res.body) return { text: '', truncated: false, bytes: 0 };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  // Un serveur qui goutte-à-goutte ne doit pas retenir la requête : au-delà du délai, on garde ce qui est lu.
  const timer = setTimeout(() => { truncated = true; void reader.cancel().catch(() => {}); }, readTimeoutMs);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > maxBytes) {
        chunks.push(value.subarray(0, maxBytes - total));
        total = maxBytes;
        truncated = true;
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } catch (e) {
    if (!truncated) throw e;
  } finally {
    clearTimeout(timer);
    if (truncated) await reader.cancel().catch(() => {});
    else reader.releaseLock?.();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) { merged.set(c, offset); offset += c.byteLength; }
  return { text: decoder.decode(merged), truncated, bytes: total };
}

export interface PublicFetchError {
  status: number;
  /** Message affichable à l'utilisateur : français, générique, sans détail interne. */
  message: string;
}

/** Transforme une erreur de lecture en réponse sûre ; le détail (sans secret ni requête) part dans les journaux. */
export function toPublicFetchError(err: unknown, tag: string, targetUrl?: string): PublicFetchError {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  let where = '';
  try { if (targetUrl) where = ` (${new URL(targetUrl).host})`; } catch { /* URL invalide : rien à journaliser */ }
  console.error(`[${tag}] ${redactSecrets(raw).slice(0, 300)}${where}`);
  const name = err instanceof Error ? err.name : '';
  if (/SSRF|non sécurisée|non publique/i.test(raw)) {
    return { status: 403, message: 'Adresse refusée : seuls les sites publics (http ou https) peuvent être lus.' };
  }
  if (name === 'AbortError' || name === 'TimeoutError' || /timeout|abort/i.test(raw)) {
    return { status: 504, message: 'Le site met trop de temps à répondre. Réessaie dans un instant.' };
  }
  if (/Résolution DNS impossible/i.test(raw)) {
    return { status: 502, message: 'Site introuvable : vérifie l’adresse saisie.' };
  }
  if (/redirection/i.test(raw)) {
    return { status: 502, message: 'Ce site renvoie trop de redirections.' };
  }
  return { status: 502, message: 'Impossible de lire cette page pour le moment.' };
}

export interface FetchedPage {
  status: number;
  headers: Record<string, string>;
  text: string;
  truncated: boolean;
}

export interface FetchPublicPageOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  deps?: SafeFetchDeps;
}

/** Récupère une page publique : SSRF vérifié, corps plafonné, en-têtes sans cookies. */
export async function fetchPublicPage(url: string, opts: FetchPublicPageOptions = {}): Promise<FetchedPage> {
  const res = await safeFetchWithTimeout(url, { headers: opts.headers }, opts.timeoutMs ?? 15000, 4, opts.deps);
  const headers: Record<string, string> = {};
  res.headers.forEach((value, key) => {
    const k = key.toLowerCase();
    if (k !== 'set-cookie' && k !== 'set-cookie2') headers[k] = value;
  });
  const body = await readBodyCapped(res, opts.maxBytes ?? MAX_PAGE_BYTES);
  return { status: res.status, headers, text: body.text, truncated: body.truncated };
}
