import crypto from 'node:crypto';
import type { Request, Response } from 'express';

/**
 * Proxy d'images : l'URL est SIGNÉE par le serveur (HMAC + expiration). Une balise <img> ne peut pas
 * envoyer d'en-tête d'identité ; la signature, délivrée uniquement à un compte vérifié (ou posée par le serveur
 * sur ses propres réponses), empêche d'utiliser le serveur comme relais ouvert.
 * Le téléchargement reste protégé SSRF (hôtes privés, redirections revalidées), borné en taille,
 * et limité aux types raster (pas de SVG : il peut contenir du script).
 */
export const IMAGE_PROXY_PATH = '/api/media/image-proxy';
export const IMAGE_PROXY_TTL_SEC = 24 * 3600;
export const IMAGE_PROXY_MAX_BYTES = 12 * 1024 * 1024;
export const IMAGE_PROXY_MAX_URL_LENGTH = 2048;
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif', 'image/avif', 'image/bmp']);

let ephemeralSecret: Buffer | null = null;

/** Clé dérivée du secret du coffre (jamais changé) ; sinon clé aléatoire du processus (URLs invalidées au redémarrage). */
export function deriveImageProxyKey(vaultSecret: (() => string) | undefined): Buffer {
  if (vaultSecret) {
    try {
      const s = vaultSecret();
      if (s) return Buffer.from(crypto.hkdfSync('sha256', Buffer.from(s, 'utf8'), Buffer.from('nexus-image-proxy-v1'), Buffer.from('sig'), 32));
    } catch { /* coffre indisponible : clé éphémère */ }
  }
  if (!ephemeralSecret) ephemeralSecret = crypto.randomBytes(32);
  return ephemeralSecret;
}

let activeKey: Buffer | null = null;
/** Clé partagée par la route et par les outils d'agent qui émettent des URL signées. */
export function setImageProxyKey(key: Buffer): void { activeKey = key; }
export function getImageProxyKey(): Buffer { return activeKey ?? deriveImageProxyKey(undefined); }

function mac(key: Buffer, exp: number, url: string): string {
  return crypto.createHmac('sha256', key).update(`${exp}\n${url}`).digest('base64url');
}

export function signImageProxyUrl(key: Buffer, url: string, nowMs = Date.now(), ttlSec = IMAGE_PROXY_TTL_SEC): string {
  const exp = Math.floor(nowMs / 1000) + ttlSec;
  return `${IMAGE_PROXY_PATH}?url=${encodeURIComponent(url)}&exp=${exp}&sig=${mac(key, exp, url)}`;
}

export function verifyImageProxySignature(key: Buffer, url: string, exp: unknown, sig: unknown, nowMs = Date.now()): boolean {
  const e = Number(exp);
  if (!Number.isInteger(e) || typeof sig !== 'string' || !sig) return false;
  if (e < Math.floor(nowMs / 1000)) return false;
  const expected = Buffer.from(mac(key, e, url));
  const got = Buffer.from(sig);
  return expected.length === got.length && crypto.timingSafeEqual(expected, got);
}

/** Les data: n'ont pas besoin de proxy ; seules les URL http(s) sont signées. */
export function toSignedProxyUrl(key: Buffer, url: string): string {
  if (!url || url.startsWith('data:')) return url;
  return signImageProxyUrl(key, url);
}

export function isProxyableUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw || raw.length > IMAGE_PROXY_MAX_URL_LENGTH) return false;
  try {
    const u = new URL(raw);
    return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password;
  } catch { return false; }
}

export type SafeFetch = (url: string, init: RequestInit, timeoutMs: number) => Promise<Response | globalThis.Response>;

export interface ImageProxyDeps {
  key: Buffer;
  safeFetch: SafeFetch;
  isPrivateHost: (host: string) => boolean;
  maxBytes?: number;
  now?: () => number;
  log?: (msg: string) => void;
}

async function readCapped(res: globalThis.Response, maxBytes: number): Promise<Buffer | null> {
  const declared = Number(res.headers.get('content-length') || 0);
  if (declared > maxBytes) { void res.body?.cancel().catch(() => {}); return null; }
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) { void reader.cancel().catch(() => {}); return null; }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

export function createImageProxyHandler(deps: ImageProxyDeps) {
  const maxBytes = deps.maxBytes ?? IMAGE_PROXY_MAX_BYTES;
  const log = deps.log ?? ((m: string) => console.warn(m));
  return async (req: Request, res: Response) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const url = req.query.url;
    if (!isProxyableUrl(url)) return res.status(400).json({ ok: false, error: "URL d'image invalide." });
    if (!verifyImageProxySignature(deps.key, url, req.query.exp, req.query.sig, deps.now?.())) {
      return res.status(403).json({ ok: false, code: 'PROXY_SIGNATURE', error: 'Lien d’image expiré ou non autorisé.' });
    }
    try {
      const parsed = new URL(url);
      if (deps.isPrivateHost(parsed.hostname)) return res.status(403).json({ ok: false, error: 'Adresse non autorisée.' });
      const upstream = (await deps.safeFetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*;q=0.8',
        },
      }, 20000)) as globalThis.Response;
      if (!upstream.ok) {
        log(`[image-proxy] amont HTTP ${upstream.status}`);
        return res.status(502).json({ ok: false, error: "Le serveur distant n'a pas renvoyé l'image." });
      }
      const type = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_TYPES.has(type)) return res.status(415).json({ ok: false, error: 'Type de contenu non supporté (images PNG, JPEG, WebP, GIF, AVIF uniquement).' });
      const body = await readCapped(upstream, maxBytes);
      if (!body) return res.status(413).json({ ok: false, error: 'Image trop volumineuse.' });
      res.setHeader('Content-Type', type === 'image/jpg' ? 'image/jpeg' : type);
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('Cache-Control', 'private, max-age=86400');
      return res.send(body);
    } catch (err) {
      log(`[image-proxy] échec réseau: ${err instanceof Error ? err.name : 'erreur'}`);
      return res.status(502).json({ ok: false, error: "Impossible de récupérer l'image (délai dépassé ou erreur réseau)." });
    }
  };
}

/** POST /api/media/image-proxy/sign { url } -> { proxyUrl } ; derrière la barrière d'authentification /api/*. */
export function createImageProxySignHandler(key: Buffer) {
  return (req: Request, res: Response) => {
    const url = (req.body as { url?: unknown } | undefined)?.url;
    if (!isProxyableUrl(url)) return res.status(400).json({ ok: false, error: "URL d'image invalide." });
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: true, proxyUrl: signImageProxyUrl(key, url) });
  };
}
