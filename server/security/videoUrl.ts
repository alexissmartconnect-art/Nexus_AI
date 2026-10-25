import { isPrivateOrMetadataHost } from './ssrf';

/** Vrai si `host` est exactement `domain` ou un de ses sous-domaines (ancré : « evil.com/tiktok.com » ne passe pas). */
export function hostMatchesDomain(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  return h === domain || h.endsWith(`.${domain}`);
}

/** Analyse une URL fournie par l'utilisateur : http(s) uniquement, sans identifiants, hôte non interne. */
export function parsePublicHttpUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string') return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    if (isPrivateOrMetadataHost(u.hostname)) return null;
    return u;
  } catch {
    return null;
  }
}

export function isTikTokUrl(raw: unknown): boolean {
  const u = parsePublicHttpUrl(raw);
  return !!u && hostMatchesDomain(u.hostname, 'tiktok.com');
}

export function isYouTubeVideoUrl(raw: unknown): boolean {
  const u = parsePublicHttpUrl(raw);
  if (!u) return false;
  if (hostMatchesDomain(u.hostname, 'youtu.be')) return u.pathname.length > 1;
  if (hostMatchesDomain(u.hostname, 'youtube.com')) {
    return /^\/(watch|embed\/|v\/|shorts\/)/.test(u.pathname);
  }
  return false;
}
