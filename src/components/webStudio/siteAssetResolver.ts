/**
 * Résolution des URL d'un site importé (ZIP) vers les fichiers du projet, et réécriture
 * HTML/CSS vers des jetons virtuels `nxvfs:/chemin`. Le runtime exécuté DANS l'iframe
 * (siteVfsRuntime.ts) remplace ces jetons par des blob: URL créées dans l'iframe
 * (une blob: créée par le parent ne se charge pas dans un iframe sandbox sans allow-same-origin).
 * Module pur : aucune dépendance DOM, testable sous Node.
 */
import { dirnameOf } from './zipPaths';

export const VFS_TOKEN_PREFIX = 'nxvfs:/';

/** Schémas / URL que l'on ne réécrit jamais. */
const UNTOUCHED_URL_RE = /^(#|data:|blob:|javascript:|mailto:|tel:|about:|[a-z][a-z0-9+.-]*:|\/\/)/i;

export function isExternalOrSpecialUrl(url: string): boolean {
  return UNTOUCHED_URL_RE.test(url.trim());
}

function normalizeSegments(path: string): string | null {
  const out: string[] = [];
  for (const seg of path.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (out.length === 0) return null;
      out.pop();
      continue;
    }
    out.push(seg);
  }
  return out.join('/');
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export class SiteIndex {
  private exact = new Set<string>();
  private lower = new Map<string, string>();

  constructor(paths: Iterable<string>, public readonly webRoot: string = '') {
    for (const p of paths) {
      this.exact.add(p);
      const l = p.toLowerCase();
      if (!this.lower.has(l)) this.lower.set(l, p);
    }
  }

  get size(): number {
    return this.exact.size;
  }

  has(path: string): boolean {
    return this.exact.has(path);
  }

  paths(): string[] {
    return [...this.exact];
  }

  /** Chemin canonique si le fichier existe (insensible à la casse en dernier recours). */
  lookup(path: string): string | undefined {
    if (this.exact.has(path)) return path;
    return this.lower.get(path.toLowerCase());
  }

  /**
   * Résout une URL (relative, « /absolue » ou http://même-origine déjà dépouillée) vers un fichier du
   * projet. `fromDir` est le dossier de la page/feuille de style qui contient la référence.
   * Gère les URL propres (/cgu -> cgu.html, /blog/ -> blog/index.html).
   */
  resolve(rawUrl: string, fromDir: string): string | null {
    const trimmed = (rawUrl || '').trim();
    if (!trimmed || isExternalOrSpecialUrl(trimmed)) return null;
    const noHash = trimmed.split('#')[0].split('?')[0];
    const decoded = safeDecode(noHash);
    const absolute = decoded.startsWith('/');
    const bases = absolute
      ? [this.webRoot, this.webRoot + 'public/', '']
      : [fromDir];
    for (const base of bases) {
      const joined = normalizeSegments(absolute ? base + decoded.slice(1) : base + decoded);
      if (joined === null) continue;
      const trailingSlash = decoded.endsWith('/') || decoded === '' || (absolute && decoded === '/');
      const candidates = trailingSlash
        ? [joined ? joined + '/index.html' : 'index.html', joined ? joined + '/index.htm' : 'index.htm']
        : /\.[a-z0-9]{1,8}$/i.test(joined.split('/').pop() || '')
          ? [joined]
          : [joined, joined + '.html', joined + '/index.html'];
      for (const c of candidates) {
        const hit = this.lookup(c);
        if (hit) return hit;
      }
    }
    return null;
  }
}

/** Jeton virtuel pour un chemin du projet (+ fragment éventuel). */
export function toVfsToken(path: string, hash = ''): string {
  return VFS_TOKEN_PREFIX + path.split('/').map(encodeURIComponent).join('/') + hash;
}


export function decodeVfsTokenPath(encoded: string): string {
  return encoded.split('/').map(safeDecode).join('/');
}

function hashOf(url: string): string {
  const i = url.indexOf('#');
  return i === -1 ? '' : url.slice(i);
}

function rewriteUrl(url: string, fromDir: string, index: SiteIndex, onMissing?: (u: string) => void): string {
  const hit = index.resolve(url, fromDir);
  if (!hit) {
    if (onMissing && url.trim() && !isExternalOrSpecialUrl(url)) onMissing(url);
    return url;
  }
  return toVfsToken(hit, hashOf(url));
}

function rewriteSrcset(value: string, fromDir: string, index: SiteIndex, onMissing?: (u: string) => void): string {
  return value
    .split(/,\s+|,(?=\S+\s+\d)/)
    .map((part) => {
      const m = part.trim().match(/^(\S+)(\s+.*)?$/);
      if (!m) return part;
      return rewriteUrl(m[1], fromDir, index, onMissing) + (m[2] || '');
    })
    .join(', ');
}

/** Réécrit url(...) et @import dans un CSS. `fromDir` = dossier de la feuille (ou de la page pour du CSS inline). */
export function rewriteCssForVfs(css: string, fromDir: string, index: SiteIndex, onMissing?: (u: string) => void): string {
  let out = css.replace(/url\(\s*(["']?)([^"')]+?)\1\s*\)/gi, (m, q: string, url: string) => {
    const next = rewriteUrl(url, fromDir, index, onMissing);
    return next === url ? m : `url(${q}${next}${q})`;
  });
  out = out.replace(/@import\s+(["'])([^"']+)\1/gi, (m, q: string, url: string) => {
    const next = rewriteUrl(url, fromDir, index, onMissing);
    return next === url ? m : `@import ${q}${next}${q}`;
  });
  return out;
}

const URL_ATTRS = ['src', 'href', 'poster', 'data', 'data-src', 'data-poster', 'data-bg', 'data-background'];
const SRCSET_ATTRS = ['srcset', 'data-srcset'];

/**
 * Réécrit les références d'un document HTML vers des jetons virtuels.
 * - <base> supprimé (il fausserait la résolution) ; preload/prefetch/modulepreload supprimés.
 * - Les liens <a> internes sont laissés intacts : le runtime les intercepte pour naviguer entre pages.
 */
export function rewriteHtmlForVfs(
  html: string,
  pagePath: string,
  index: SiteIndex,
  onMissing?: (u: string) => void,
): string {
  const fromDir = dirnameOf(pagePath);
  let out = html.replace(/<base\b[^>]*>/gi, '');
  out = out.replace(/<link\b[^>]*\brel=["']?(?:preload|prefetch|modulepreload|preconnect|dns-prefetch)[^>]*>/gi, '');

  out = out.replace(/<(img|source|video|audio|track|script|link|iframe|embed|object|input|image|use)\b([^>]*)>/gi, (full, tag: string, attrs: string) => {
    const isLink = tag.toLowerCase() === 'link';
    let changed = false;
    let next = attrs;
    for (const name of URL_ATTRS) {
      if (name === 'href' && !isLink && tag.toLowerCase() !== 'image' && tag.toLowerCase() !== 'use') continue;
      const re = new RegExp(`(\\s${name}\\s*=\\s*)(?:"([^"]*)"|'([^']*)')`, 'i');
      next = next.replace(re, (m, pre: string, dq: string | undefined, sq: string | undefined) => {
        const val = dq !== undefined ? dq : sq || '';
        const rewritten = rewriteUrl(val, fromDir, index, onMissing);
        if (rewritten === val) return m;
        changed = true;
        return `${pre}"${rewritten}"`;
      });
    }
    for (const name of SRCSET_ATTRS) {
      const re = new RegExp(`(\\s${name}\\s*=\\s*)(?:"([^"]*)"|'([^']*)')`, 'i');
      next = next.replace(re, (m, pre: string, dq: string | undefined, sq: string | undefined) => {
        const val = dq !== undefined ? dq : sq || '';
        const rewritten = rewriteSrcset(val, fromDir, index, onMissing);
        if (rewritten === val) return m;
        changed = true;
        return `${pre}"${rewritten}"`;
      });
    }
    return changed ? `<${tag}${next}>` : full;
  });

  // style="…url(/x.jpg)…" et <style>…</style>
  out = out.replace(/(\sstyle\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi, (m, pre: string, dq?: string, sq?: string) => {
    const val = dq !== undefined ? dq : sq || '';
    if (!/url\(/i.test(val)) return m;
    const rewritten = rewriteCssForVfs(val, fromDir, index, onMissing);
    return rewritten === val ? m : `${pre}"${rewritten.replace(/"/g, '&quot;')}"`;
  });
  out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_m, open: string, css: string, close: string) =>
    open + rewriteCssForVfs(css, fromDir, index, onMissing) + close,
  );
  return out;
}

/** Noms de fichiers médias cités dans un texte (HTML/CSS/JS) : sert à ne charger que les gros médias utiles (accents, espaces et parenthèses inclus). */
const MEDIA_REF_RE = /[\p{L}\p{N}_@%.\-()+/ ]+\.(?:mp4|webm|mov|ogv|mp3|wav|ogg|m4a|aac|flac|jpe?g|png|gif|webp|avif|svg|ico|woff2?|ttf|otf|eot|pdf|wasm|glb|gltf|json|bin)\b/giu;

export function collectReferencedFileNames(text: string, into: Set<string>): void {
  const matches = text.match(MEDIA_REF_RE);
  if (!matches) return;
  for (const m of matches) {
    const base = safeDecode(m.split('/').pop() || '').toLowerCase().trim();
    if (base) into.add(base);
  }
}

/** Vrai si un chemin d'asset est cité (par son nom de fichier) dans l'ensemble collecté. */
export function isAssetReferenced(path: string, referenced: Set<string>): boolean {
  const base = (path.split('/').pop() || '').toLowerCase();
  return referenced.has(base);
}
