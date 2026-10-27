/**
 * Utilitaires PURS (sans JSZip ni DOM) pour analyser l'arborescence d'un ZIP de site :
 * nettoyage des chemins, fichiers parasites, sauvegardes, fichiers sensibles, dossier
 * racine web et détection du point d'entrée. Testés dans tests/zipSiteImport.test.ts.
 */

/** Dossiers d'hébergement classiques dont le contenu est la racine web du site. */
export const WEB_ROOT_DIR_NAMES = ['public_html', 'htdocs', 'www', 'wwwroot', 'public', 'html', 'dist', 'build', 'out', 'site'];

/**
 * Normalise un nom d'entrée de ZIP : slashs, pas de `./`, pas de `/` initial.
 * Retourne null pour un chemin dangereux (`..`, lecteur Windows) ou vide.
 */
export function normalizeEntryPath(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let p = raw.replace(/\\/g, '/').replace(/\0/g, '');
  if (/^[a-zA-Z]:\//.test(p)) return null;
  const parts: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') return null;
    parts.push(seg);
  }
  if (parts.length === 0) return null;
  p = parts.join('/');
  return raw.replace(/\\/g, '/').endsWith('/') ? p + '/' : p;
}

const JUNK_SEGMENTS = new Set(['__MACOSX', 'node_modules', '.git', '.svn', '.hg', '.idea', '.cache']);
const JUNK_FILES = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|error_log|npm-debug\.log|[^/]+\.log)$/i;

/** Fichiers système / logs / caches qui ne font pas partie du site. */
export function isJunkPath(path: string): boolean {
  const segments = path.split('/');
  if (segments.some((s) => JUNK_SEGMENTS.has(s))) return true;
  return JUNK_FILES.test(path);
}

const SENSITIVE_RE =
  /(^|\/)(\.env(\..*)?|config\.local\.php|wp-config\.php|\.htpasswd|id_rsa[^/]*|id_ed25519[^/]*|credentials\.json|service[-_]account[^/]*\.json|[^/]+\.(pem|key|p12|pfx|jks|keystore))$/i;

/** Fichiers pouvant contenir des secrets : jamais chargés dans le studio (donc jamais envoyés à une IA). */
export function isSensitivePath(path: string): boolean {
  return SENSITIVE_RE.test(path);
}

/** Copies de sauvegarde (index.pre-fix-2026….html, app.js.bak, style.old.css …). */
export function isBackupPath(path: string): boolean {
  const base = path.split('/').pop() || path;
  return /\.(pre|before|bak|backup|old|orig)(?=[-_.]|$)/i.test(base) || /~$/.test(base);
}

export function isHtmlPath(path: string): boolean {
  return /\.html?$/i.test(path);
}

export function dirnameOf(path: string): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? '' : path.slice(0, i + 1);
}

/**
 * Retire le dossier englobant du ZIP (« mon-site/ ») puis, s'il ne reste qu'un dossier d'hébergement
 * connu (« public_html/ »…), ce dossier aussi. Fonctionne sur les chemins DÉJÀ débarrassés des fichiers
 * parasites (sinon un `__MACOSX/` à la racine empêchait de détecter le dossier commun).
 * Retourne le préfixe retiré ('' si aucun).
 */
export function detectWrapperPrefix(paths: string[]): string {
  let prefix = '';
  let remaining = paths;
  for (let level = 0; level < 4 && remaining.length > 0; level++) {
    if (remaining.some((p) => !p.includes('/'))) break;
    const first = remaining[0].split('/')[0];
    if (!remaining.every((p) => p.startsWith(first + '/'))) break;
    if (level > 0 && !WEB_ROOT_DIR_NAMES.includes(first.toLowerCase())) break;
    prefix += first + '/';
    remaining = remaining.map((p) => p.slice(first.length + 1));
  }
  return prefix;
}

export interface EntryDetection {
  /** Chemin du point d'entrée (index.html le moins profond), ou null. */
  entryPath: string | null;
  /** Dossier racine web ('' ou 'sous/dossier/') : référence des URL absolues « /x ». */
  webRoot: string;
  /** Autres index.html (sous-dossiers) — informatif. */
  otherIndexes: string[];
}

/** Détecte le point d'entrée : index.html/htm le moins profond, hors sauvegardes. */
export function detectEntry(paths: string[]): EntryDetection {
  const pages = paths.filter((p) => isHtmlPath(p) && !isBackupPath(p));
  const depth = (p: string) => p.split('/').length;
  const byShallow = (a: string, b: string) => depth(a) - depth(b) || a.length - b.length || a.localeCompare(b);
  const indexes = pages.filter((p) => /(^|\/)index\.html?$/i.test(p)).sort(byShallow);
  const prefer = (list: string[]) => list.find((p) => /(^|\/)index\.html$/i.test(p)) || list[0] || null;
  let entryPath = prefer(indexes);
  if (!entryPath) {
    const conventional = pages
      .filter((p) => /(^|\/)(home|accueil|main|default)\.html?$/i.test(p))
      .sort(byShallow);
    entryPath = conventional[0] || [...pages].sort(byShallow)[0] || null;
  }
  return {
    entryPath,
    webRoot: entryPath ? dirnameOf(entryPath) : '',
    otherIndexes: indexes.filter((p) => p !== entryPath),
  };
}

export interface DuplicateInfo {
  /** Nombre de fichiers dont le contenu est identique à un autre fichier déjà vu. */
  duplicateFiles: number;
  /** Octets économisés si les doublons sont partagés. */
  duplicateBytes: number;
}

/** Compte les doublons de contenu à partir de (taille, CRC32) fournis par le ZIP. */
export function countDuplicates(entries: Array<{ size: number; crc: string | number | undefined }>): DuplicateInfo {
  const seen = new Set<string>();
  let duplicateFiles = 0;
  let duplicateBytes = 0;
  for (const e of entries) {
    if (e.crc === undefined || e.size === 0) continue;
    const key = `${e.crc}:${e.size}`;
    if (seen.has(key)) {
      duplicateFiles++;
      duplicateBytes += e.size;
    } else seen.add(key);
  }
  return { duplicateFiles, duplicateBytes };
}

const MIME_BY_EXT: Record<string, string> = {
  html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript',
  json: 'application/json', webmanifest: 'application/manifest+json', txt: 'text/plain', xml: 'application/xml',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', eot: 'application/vnd.ms-fontobject',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac',
  pdf: 'application/pdf', wasm: 'application/wasm', glb: 'model/gltf-binary', gltf: 'model/gltf+json',
};

export function mimeForPath(path: string): string {
  const ext = (path.split('?')[0].split('.').pop() || '').toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}
