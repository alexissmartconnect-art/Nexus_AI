/**
 * Politique d'adressage et de réseau du navigateur interne (Chromium / CDP).
 *
 * Deux niveaux, volontairement séparés :
 *  1. `interpretAddress` : ce que l'utilisateur tape dans la barre d'adresse. Un texte qui n'est
 *     pas une adresse devient une RECHERCHE (DuckDuckGo/Bing/Google), exécutée dans Chromium.
 *  2. `preflightRequest` : chaque requête du navigateur (document, XHR, image, WebSocket) est
 *     examinée avant d'être émise. Les hôtes internes, les IP littérales privées et les métadonnées
 *     cloud sont bloqués ; un nom de domaine est résolu une fois (avec cache) et refusé s'il pointe
 *     vers une adresse non publique. Aucune donnée de compte utilisateur n'est utilisée.
 *
 * Aucune clé, aucun cookie de l'utilisateur : la session Chromium est anonyme et isolée.
 */
import { isPrivateOrMetadataHost, resolvePublicAddresses, type HostLookup } from '../security/ssrf';

export const MAX_ADDRESS_CHARS = 2048;

export type SearchEngine = 'duckduckgo' | 'bing' | 'google' | 'startpage';

const SEARCH_ENDPOINTS: Record<SearchEngine, string> = {
  duckduckgo: 'https://duckduckgo.com/?ia=web&q=',
  bing: 'https://www.bing.com/search?q=',
  google: 'https://www.google.com/search?q=',
  startpage: 'https://www.startpage.com/sp/search?query=',
};

export function isSearchEngine(value: unknown): value is SearchEngine {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(SEARCH_ENDPOINTS, value);
}

export function resolveSearchEngine(value: unknown): SearchEngine {
  return isSearchEngine(value) ? value : 'duckduckgo';
}

export function searchUrl(query: string, engine: SearchEngine = 'duckduckgo'): string {
  return `${SEARCH_ENDPOINTS[engine]}${encodeURIComponent(query.slice(0, 400))}`;
}

export type AddressTarget =
  | { ok: true; kind: 'url'; url: string }
  | { ok: true; kind: 'search'; url: string; query: string; engine: SearchEngine }
  | { ok: false; status: number; error: string };

/** Un hôte plausible : un point, un suffixe alphabétique, pas d'espace. */
const HOST_LIKE_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?::\d{1,5})?(?:[/?#]|$)/i;
const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Interprète le contenu d'une barre d'adresse.
 * - « https://exemple.fr/a », « exemple.fr », « www.exemple.fr/x » → navigation
 * - « météo Lyon demain », « prix iphone » → recherche exécutée dans Chromium
 * - « file:///etc/passwd », « javascript:… », « chrome://… » → refus explicite
 */
export function interpretAddress(input: unknown, engine: SearchEngine = 'duckduckgo'): AddressTarget {
  if (typeof input !== 'string') return { ok: false, status: 400, error: 'Adresse ou recherche requise.' };
  const raw = input.trim();
  if (!raw) return { ok: false, status: 400, error: 'Adresse ou recherche requise.' };
  if (raw.length > MAX_ADDRESS_CHARS) return { ok: false, status: 400, error: `Adresse trop longue (max ${MAX_ADDRESS_CHARS} caractères).` };

  if (SCHEME_RE.test(raw) && !/^https?:/i.test(raw)) {
    return { ok: false, status: 400, error: 'Seules les adresses http et https sont acceptées (pas de fichier local ni de protocole interne).' };
  }

  const looksLikeHost =
    /^https?:\/\//i.test(raw) ||
    /^localhost(?::|\/|$)/i.test(raw) ||
    (HOST_LIKE_RE.test(raw) && !/\s/.test(raw)) ||
    /^\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?(?:[/?#]|$)/.test(raw); // une IP reste une adresse : elle sera refusée si privée

  if (!looksLikeHost) {
    const query = raw.replace(/\s+/g, ' ').slice(0, 400);
    return { ok: true, kind: 'search', query, engine, url: searchUrl(query, engine) };
  }

  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return { ok: false, status: 400, error: 'Format d’adresse invalide.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, status: 400, error: 'Seules les adresses http et https sont acceptées.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, status: 400, error: 'Les adresses contenant un identifiant et un mot de passe sont refusées.' };
  }
  if (isPrivateOrMetadataHost(parsed.hostname)) {
    return { ok: false, status: 403, error: 'Adresse refusée : seuls les sites publics peuvent être ouverts dans le navigateur interne.' };
  }
  parsed.hash = '';
  return { ok: true, kind: 'url', url: parsed.toString() };
}

/** Interprète une adresse STRICTE (outils de l'agent) : pas de recherche implicite. */
export function interpretStrictUrl(input: unknown): AddressTarget {
  const out = interpretAddress(input);
  if (out.ok && out.kind === 'search') {
    return { ok: false, status: 400, error: 'Adresse http(s) complète requise pour cet outil (pas de recherche implicite).' };
  }
  return out;
}

/** Vérifie la cible avant navigation : protocole, hôte littéral, puis résolution DNS (fail-closed). */
export async function assertNavigableUrl(rawUrl: string, lookup?: HostLookup): Promise<{ url: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Adresse invalide.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Seules les adresses http et https sont acceptées.');
  if (parsed.username || parsed.password) throw new Error('Adresse avec identifiants refusée.');
  if (isPrivateOrMetadataHost(parsed.hostname)) throw new Error('Adresse interne refusée.');
  await resolvePublicAddresses(parsed.hostname, lookup);
  return { url: parsed.toString() };
}

export type RequestPreflight = { allow: true; checkHost?: string } | { allow: false; reason: string };

const NON_NETWORK_SCHEMES = new Set(['data:', 'blob:', 'about:']);
const BLOCKED_SCHEMES = new Set(['file:', 'filesystem:', 'chrome:', 'chrome-extension:', 'view-source:', 'ftp:', 'javascript:']);

/**
 * Examen bon marché d'une requête du navigateur, avant `Fetch.continueRequest`.
 * `checkHost` demande en plus une résolution DNS (mise en cache par `createHostPolicy`).
 */
export function preflightRequest(rawUrl: string): RequestPreflight {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { allow: false, reason: 'URL illisible' };
  }
  const scheme = parsed.protocol.toLowerCase();
  if (NON_NETWORK_SCHEMES.has(scheme)) return { allow: true };
  if (BLOCKED_SCHEMES.has(scheme)) return { allow: false, reason: `protocole ${scheme} interdit` };
  if (scheme !== 'http:' && scheme !== 'https:' && scheme !== 'ws:' && scheme !== 'wss:') {
    return { allow: false, reason: `protocole ${scheme} interdit` };
  }
  if (!parsed.hostname) return { allow: false, reason: 'hôte vide' };
  if (isPrivateOrMetadataHost(parsed.hostname)) return { allow: false, reason: 'hôte interne ou de métadonnées cloud' };
  return { allow: true, checkHost: parsed.hostname };
}

export interface HostPolicy {
  /** true si l'hôte se résout vers au moins une adresse publique ; false sinon. */
  isPublic(hostname: string): Promise<boolean>;
  /** Force la vérification (sans cache) — utilisé pour une navigation principale. */
  verify(hostname: string): Promise<boolean>;
  size(): number;
}

export interface HostPolicyOptions {
  lookup?: HostLookup;
  ttlMs?: number;
  now?: () => number;
  /** Nombre d'hôtes mémorisés au maximum (protection mémoire). */
  maxEntries?: number;
}

/**
 * Cache de résolution DNS par hôte : une page peut émettre des dizaines de requêtes vers le même
 * hôte ; on ne résout qu'une fois par fenêtre de temps.
 */
export function createHostPolicy(opts: HostPolicyOptions = {}): HostPolicy {
  const ttl = Math.max(1000, opts.ttlMs ?? 5 * 60_000);
  const max = Math.max(16, opts.maxEntries ?? 512);
  const now = opts.now ?? Date.now;
  const cache = new Map<string, { ok: boolean; at: number }>();
  const inflight = new Map<string, Promise<boolean>>();

  const resolveNow = async (hostname: string): Promise<boolean> => {
    if (isPrivateOrMetadataHost(hostname)) return false;
    try {
      const out = await resolvePublicAddresses(hostname, opts.lookup);
      return out.length > 0;
    } catch {
      return false;
    }
  };

  const store = (host: string, ok: boolean) => {
    if (cache.size >= max) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(host, { ok, at: now() });
    return ok;
  };

  return {
    async isPublic(hostname: string) {
      const host = hostname.toLowerCase();
      const hit = cache.get(host);
      if (hit && now() - hit.at < ttl) return hit.ok;
      const pending = inflight.get(host);
      if (pending) return pending;
      const p = resolveNow(host).then((ok) => store(host, ok)).finally(() => inflight.delete(host));
      inflight.set(host, p);
      return p;
    },
    async verify(hostname: string) {
      const ok = await resolveNow(hostname);
      store(hostname.toLowerCase(), ok);
      return ok;
    },
    size: () => cache.size,
  };
}

/** Décision finale pour `Fetch.requestPaused` (le cache DNS est consulté seulement si nécessaire). */
export async function decideRequest(rawUrl: string, hosts: HostPolicy): Promise<{ allow: boolean; reason?: string }> {
  const pre = preflightRequest(rawUrl);
  if (pre.allow === false) return { allow: false, reason: pre.reason };
  if (!pre.checkHost) return { allow: true };
  const ok = await hosts.isPublic(pre.checkHost);
  return ok ? { allow: true } : { allow: false, reason: `hôte non public (${pre.checkHost})` };
}
