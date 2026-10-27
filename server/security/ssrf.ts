import dns from 'node:dns';
import net from 'node:net';
import { Agent as UndiciAgent, fetch as undiciFetch } from 'undici';

// SSRF & Host Validation Helpers (Zero Trust & Anti-Evasion Hardened)

/** Extrait l'IPv4 d'une adresse IPv6 « mappée » ou « compatible » (sinon null). */
function embeddedIpv4FromIpv6(host: string): string | null {
  const dotted = host.match(/^(?:0{0,4}:){0,5}(?:ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (dotted && /^::/.test(host)) return dotted[1];
  // Forme hexadécimale : développer en 8 groupes de 16 bits.
  const [left, right] = host.split('::');
  if (host.split('::').length > 2) return null;
  const l = left ? left.split(':') : [];
  const r = right !== undefined && right ? right.split(':') : [];
  if (right === undefined && l.length !== 8) return null;
  const groups = right === undefined ? l : [...l, ...Array(8 - l.length - r.length).fill('0'), ...r];
  if (groups.length !== 8) return null;
  const n = groups.map((g) => parseInt(g || '0', 16));
  if (n.some((x) => Number.isNaN(x))) return null;
  const firstFiveZero = n.slice(0, 5).every((x) => x === 0);
  // ::ffff:a:b (mappée) ou ::a:b (compatible) ; 64:ff9b::/96 (NAT64) traité comme privé par l'appelant
  if (firstFiveZero && (n[5] === 0xffff || n[5] === 0)) {
    return `${n[6] >> 8}.${n[6] & 255}.${n[7] >> 8}.${n[7] & 255}`;
  }
  return null;
}

/**
 * Notations IPv4 « exotiques » que les résolveurs interprètent (inet_aton) : 0177.0.0.1 (octal), 0x7f.0.0.1 (hexa),
 * 127.1 (moins de 4 groupes). Seuls les hôtes dont TOUS les groupes sont numériques sont concernés : un nom
 * légitime comme www.07.fr ou 3d.2024.example.com n'est pas une IP et reste autorisé.
 */
export function isEvasiveNumericHost(host: string): boolean {
  if (net.isIP(host)) return false;
  const labels = host.split('.');
  if (labels.some((l) => !/^(0x[0-9a-f]+|\d+)$/i.test(l))) return false;
  if (labels.length !== 4) return true;
  return labels.some((l) => /^0x/i.test(l) || (l.length > 1 && l.startsWith('0')));
}

export function isPrivateOrMetadataHost(hostname: string): boolean {
  if (!hostname) return true;
  const host = hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');

  // 1. Block known dangerous names & cloud metadata endpoints
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host === 'instance-data' ||
    host === '0.0.0.0' ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '::' ||
    host.endsWith('.internal') ||
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    host.endsWith('.onion')
  ) {
    return true;
  }

  // 2. Reject integer / hex / octal IP notation evasion attempts (e.g. 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
    return true;
  }
  if (isEvasiveNumericHost(host)) {
    return true;
  }

  // 3. IPv4 range checks
  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const parts = host.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => isNaN(p) || p < 0 || p > 255)) {
      return true;
    }
    const [a, b, c, d] = parts;
    if (a === 0) return true; // 0.0.0.0/8 (Current network)
    if (a === 127) return true; // 127.0.0.0/8 (Loopback)
    if (a === 10) return true; // 10.0.0.0/8 (Private network)
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (Link-local & cloud metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (Private network)
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 (Private network)
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (Carrier-grade NAT)
    if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
    if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark network
    if (a >= 224) return true; // Multicast & reserved
    if (a === 255 && b === 255 && c === 255 && d === 255) return true; // Broadcast

    return false;
  }

  // 4. IPv6 range checks
  if (ipVersion === 6) {
    if (host === '::1' || host === '::' || host === '0:0:0:0:0:0:0:1') return true;
    // IPv4 embarqué (::ffff:a.b.c.d, ::ffff:7f00:1 — forme normalisée par new URL() —, ::a.b.c.d)
    const embedded = embeddedIpv4FromIpv6(host);
    if (embedded) return isPrivateOrMetadataHost(embedded);
    if (/^fe[89ab]/i.test(host)) return true; // Link-local fe80::/10
    if (/^f[cd]/i.test(host)) return true; // Unique-local fc00::/7
    if (/^ff/i.test(host)) return true; // Multicast
    if (host.startsWith('100:') || host.startsWith('2001:db8:') || host.startsWith('64:ff9b:')) return true;

    return false;
  }

  return false;
}

export function isCloudMetadataHost(hostname: string): boolean {
  if (!hostname) return true;
  const host = hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host === 'instance-data' ||
    host.endsWith('.internal') ||
    host.startsWith('169.254.') ||
    host === '0.0.0.0'
  ) {
    return true;
  }
  return false;
}

export function isSafeUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return !isPrivateOrMetadataHost(parsed.hostname);
  } catch {
    return false;
  }
}

export function isSafeProtonHost(hostname: string): boolean {
  if (!hostname) return false;
  const host = hostname.toLowerCase().trim();
  if (isCloudMetadataHost(host)) return false;
  return host === '127.0.0.1' || host === 'localhost';
}

// Redirect-Protected & Safe Fetch helper with standard timeout and SSRF re-validation per hop
export type HostLookup = (hostname: string) => Promise<string[]>;

const defaultLookup: HostLookup = async (hostname) => {
  const res = await dns.promises.lookup(hostname, { all: true });
  return res.map((r) => r.address);
};

/**
 * Résout le nom d'hôte UNE fois et refuse s'il pointe vers une adresse interne. Renvoie les adresses validées :
 * l'appelant doit se connecter à CES adresses (épinglage), sans refaire de résolution DNS (anti-rebinding / TOCTOU).
 * Une IP littérale a déjà été validée par isSafeUrl ; un échec de résolution est refusé (fail-closed).
 */
export async function resolvePublicAddresses(hostname: string, lookup: HostLookup = defaultLookup): Promise<string[]> {
  const host = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return [host];
  let addresses: string[];
  try {
    addresses = await lookup(host);
  } catch (e: any) {
    throw new Error(`Résolution DNS impossible pour ${host} (${e?.code || e?.message || 'erreur'}) : requête refusée.`);
  }
  if (addresses.length === 0 || addresses.some((a) => isPrivateOrMetadataHost(a))) {
    throw new Error(`Accès refusé vers une URL non sécurisée ou interne (SSRF) : ${host} résout vers une adresse non publique.`);
  }
  return addresses;
}

export async function assertHostResolvesPublic(hostname: string, lookup: HostLookup = defaultLookup): Promise<void> {
  await resolvePublicAddresses(hostname, lookup);
}

export interface PinnedAddress {
  address: string;
  family: 4 | 6;
}

/** Transport qui se connecte obligatoirement à `pin` (TLS/SNI et en-tête Host restent ceux du nom d'hôte d'origine). */
export type PinnedFetch = (url: string, init: RequestInit, pin: PinnedAddress) => Promise<Response>;

/**
 * Transport par défaut : undici avec un `lookup` de connexion figé sur l'adresse déjà validée.
 * Un Agent par saut, fermé dès les en-têtes reçus (close() laisse le corps se terminer).
 */
export const defaultPinnedFetch: PinnedFetch = async (url, init, pin) => {
  const agent = new UndiciAgent({
    keepAliveTimeout: 10,
    keepAliveMaxTimeout: 10,
    connect: {
      lookup: ((_host: string, opts: { all?: boolean } | undefined, cb: (...a: unknown[]) => void) => {
        if (opts && opts.all) cb(null, [{ address: pin.address, family: pin.family }]);
        else cb(null, pin.address, pin.family);
      }) as never,
    },
  });
  try {
    const res = await undiciFetch(url, { ...(init as object), dispatcher: agent } as never);
    void agent.close().catch(() => {});
    return res as unknown as Response;
  } catch (e) {
    void agent.destroy().catch(() => {});
    throw e;
  }
};

export interface SafeFetchDeps {
  /** Remplace entièrement le transport (tests) : aucun épinglage n'est alors appliqué. */
  fetchImpl?: typeof fetch;
  /** Transport épinglé (tests). Par défaut : defaultPinnedFetch. */
  pinnedFetch?: PinnedFetch;
  lookup?: HostLookup;
}

/** En-têtes conservés quand une redirection change d'origine : jamais d'Authorization, Cookie ou clé personnalisée. */
const CROSS_ORIGIN_SAFE_HEADERS = new Set(['user-agent', 'accept', 'accept-language', 'accept-encoding']);

function stripSensitiveHeaders(headers: HeadersInit | undefined): HeadersInit | undefined {
  if (!headers) return headers;
  const out: Record<string, string> = {};
  new Headers(headers).forEach((value, key) => {
    if (CROSS_ORIGIN_SAFE_HEADERS.has(key.toLowerCase())) out[key] = value;
  });
  return out;
}

export async function safeFetchWithTimeout(
  urlStr: string,
  options: RequestInit = {},
  timeoutMs = 25000,
  maxRedirects = 4,
  deps: SafeFetchDeps = {}
): Promise<Response> {
  let currentUrl = urlStr;
  let currentOptions = options;
  let remainingRedirects = maxRedirects;

  while (true) {
    if (!isSafeUrl(currentUrl)) {
      throw new Error(`Accès refusé vers une URL non sécurisée ou interne (SSRF): ${currentUrl}`);
    }

    // Une seule résolution DNS par saut : elle sert à la fois à la validation ET à la connexion.
    const addresses = await resolvePublicAddresses(new URL(currentUrl).hostname, deps.lookup);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    if (options.signal) {
      if (options.signal.aborted) controller.abort();
      else options.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }

    let response: Response;
    try {
      const init: RequestInit = { ...currentOptions, redirect: 'manual', signal: controller.signal };
      if (deps.fetchImpl) {
        response = await deps.fetchImpl(currentUrl, init);
      } else {
        const address = addresses[0];
        const pin: PinnedAddress = { address, family: net.isIP(address) === 6 ? 6 : 4 };
        response = await (deps.pinnedFetch ?? defaultPinnedFetch)(currentUrl, init, pin);
      }
    } finally {
      clearTimeout(timer);
    }

    // Step-by-step redirect validation (protecting against redirect-based SSRF)
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) {
        return response;
      }
      if (remainingRedirects <= 0) {
        throw new Error('Trop de redirections HTTP (limite de sécurité atteinte).');
      }
      remainingRedirects--;

      let nextUrl: string;
      try {
        nextUrl = new URL(location, currentUrl).href;
      } catch {
        throw new Error(`En-tête de redirection HTTP invalide: ${location}`);
      }
      if (new URL(nextUrl).origin !== new URL(currentUrl).origin) {
        currentOptions = { ...currentOptions, headers: stripSensitiveHeaders(currentOptions.headers) };
      }
      currentUrl = nextUrl;
      continue;
    }

    return response;
  }
}

// Fetch helper with standard timeout and abort propagation
export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 25000
): Promise<Response> {
  return safeFetchWithTimeout(url, options, timeoutMs);
}

