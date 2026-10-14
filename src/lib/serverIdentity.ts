import { auth } from './firebase';

/**
 * Identité serveur du navigateur.
 *
 * Le serveur ne se fie plus à un simple en-tête `x-user-email` (falsifiable)
 * pour accorder les droits administrateur : il exige un Firebase ID Token dont
 * il vérifie la signature RS256. Ce module fournit ce jeton à TOUTES les
 * requêtes `/api/*` de same-origin, sans avoir à retoucher les ~38 sites d'appel.
 *
 * Pourquoi un en-tête dédié (`x-id-token`) et pas `Authorization` :
 * le cockpit utilise déjà `Authorization: Bearer <clé fournisseur>` pour faire
 * passer la clé API de l'utilisateur vers le proxy. Écraser cette en-tête
 * casserait l'usage des clés personnelles. `x-id-token` est donc orthogonal.
 */

export const ID_TOKEN_HEADER = 'x-id-token';

/** Le SDK Firebase renouève le jeton à l'expiration ; on le garde 4 min. */
const TOKEN_TTL_MS = 4 * 60 * 1000;

let cached: { token: string; at: number } | null = null;
let inflight: Promise<string> | null = null;

/** Utilisateur connecté -> jeton, sinon chaîne vide (jamais bloquant). */
export async function getServerIdToken(force = false): Promise<string> {
  if (typeof window === 'undefined') return '';
  if (!force && cached && Date.now() - cached.at < TOKEN_TTL_MS) return cached.token;
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const user = auth?.currentUser;
      if (!user) {
        cached = null;
        return '';
      }
      const token = await user.getIdToken(force);
      cached = token ? { token, at: Date.now() } : null;
      return token || '';
    } catch {
      // Déconnexion en cours, offline, user désactivé : on n'ajoute rien.
      cached = null;
      return '';
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

/** Deconnexion/connexion : le cache doit suivre l'état de session. */
export function clearServerIdTokenCache(): void {
  cached = null;
  inflight = null;
}

/** Uniquement nos routes `/api/*`, jamais une URL externe ni une data-URL. */
export function isSameOriginApiTarget(rawUrl: string): boolean {
  if (!rawUrl) return false;
  if (rawUrl.startsWith('/api/')) return true;
  if (/^(data:|blob:)/i.test(rawUrl)) return false;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(rawUrl)) return false; // relatives simples
  try {
    const url = new URL(rawUrl);
    return url.origin === window.location.origin && url.pathname.startsWith('/api/');
  } catch {
    return false;
  }
}


/**
 * Ajoute `x-id-token` à une requête `/api/*` (pur, testable sans session).
 * Retourne l'entrée d'origine inchangée si l'en-tête existe déjà, si l'URL
 * n'est pas la nôtre, ou si le jeton est vide.
 */
export function withIdTokenHeader(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  token: string,
): { input: RequestInfo | URL; init?: RequestInit } {
  if (!token) return { input, init };
  try {
    if (typeof Request !== 'undefined' && input instanceof Request) {
      const asString = input.url || '';
      if (!isSameOriginApiTarget(asString) || input.headers.has(ID_TOKEN_HEADER)) return { input, init };
      const headers = new Headers(input.headers);
      headers.set(ID_TOKEN_HEADER, token);
      return { input: new Request(input, { headers }), init };
    }

    const asString =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : ((input as { url?: string })?.url ?? '');
    if (!isSameOriginApiTarget(asString)) return { input, init };

    const headers = new Headers(init?.headers || {});
    if (headers.has(ID_TOKEN_HEADER)) return { input, init };
    headers.set(ID_TOKEN_HEADER, token);
    return { input, init: { ...init, headers } };
  } catch {
    return { input, init };
  }
}

declare global {
  interface Window {
    __nexusServerIdentityFetch?: boolean;
  }
}

/**
 * Enveloppe `window.fetch` une seule fois pour poser `x-id-token` sur les
 * requêtes `/api/*` authentifiées. Échec de lecture du jeton = requête
 * inchangée (les routes publiques continuent de fonctionner).
 */
export function installServerIdentityFetch(): void {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  if (window.__nexusServerIdentityFetch) return;
  window.__nexusServerIdentityFetch = true;

  const original = window.fetch.bind(window);

  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const asString =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : (input as Request)?.url || '';
    if (!isSameOriginApiTarget(asString)) return original(input as RequestInfo, init);

    const token = await getServerIdToken();
    if (!token) return original(input as RequestInfo, init);

    const prepared = withIdTokenHeader(input as RequestInfo, init, token);
    return prepared.input === input && prepared.init === init
      ? original(input as RequestInfo, init)
      : original(prepared.input as RequestInfo, prepared.init);
  }) as typeof window.fetch;
}
