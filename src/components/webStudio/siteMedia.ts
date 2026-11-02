/**
 * Pièces jointes de création de site (PDF, photos) et matérialisation des illustrations.
 *  - PDF : texte extrait dans le navigateur (pdf.js), envoyé au plan comme « informations fournies par le client ».
 *  - Photos : redimensionnées (≤ 1600 px, WebP), rangées dans images/upload-N.webp du site (aperçu + ZIP),
 *    couleur dominante calculée localement, description courte par un modèle de vision GRATUIT (facultatif).
 *  - Illustrations générées : téléchargées une par une à la création (le service gratuit refuse les rafales
 *    venant d'un navigateur), puis servies comme fichiers locaux du site.
 */
import JSZip from 'jszip';
import { getSiteAssets, setSiteAssets, type SiteAssetState } from './siteAssetStore';
import type { WebProjectFile } from './webStudioTypes';

export const ATTACHMENT_LIMITS = {
  maxFiles: 8,
  maxPdfBytes: 15 * 1024 * 1024,
  maxImageBytes: 12 * 1024 * 1024,
  maxImageSide: 1600,
  maxContextChars: 6000,
  maxPdfPages: 20,
} as const;

export type AttachmentKind = 'pdf' | 'image';
export interface AttachmentInput { name: string; type: string; size: number }

const IMAGE_RE = /^image\/(jpeg|png|webp|gif|avif|heic|heif)$/i;
const mb = (n: number) => `${Math.round(n / 1024 / 1024)} Mo`;

export function attachmentKind(f: AttachmentInput): AttachmentKind | null {
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) return 'pdf';
  if (IMAGE_RE.test(f.type) || /\.(jpe?g|png|webp|gif|avif)$/i.test(f.name)) return 'image';
  return null;
}

/** Vérifie type, taille et nombre ; renvoie les fichiers acceptés et des erreurs claires en français. */
export function validateAttachments<T extends AttachmentInput>(files: T[], already = 0): { accepted: T[]; errors: string[] } {
  const accepted: T[] = [];
  const errors: string[] = [];
  for (const f of files) {
    const kind = attachmentKind(f);
    if (!kind) { errors.push(`« ${f.name} » : format non pris en charge (PDF, JPG, PNG, WebP).`); continue; }
    const max = kind === 'pdf' ? ATTACHMENT_LIMITS.maxPdfBytes : ATTACHMENT_LIMITS.maxImageBytes;
    if (f.size > max) { errors.push(`« ${f.name} » est trop lourd (${mb(f.size)}, maximum ${mb(max)}).`); continue; }
    if (f.size === 0) { errors.push(`« ${f.name} » est vide.`); continue; }
    if (already + accepted.length >= ATTACHMENT_LIMITS.maxFiles) { errors.push(`${ATTACHMENT_LIMITS.maxFiles} fichiers maximum : « ${f.name} » n'a pas été ajouté.`); continue; }
    accepted.push(f);
  }
  return { accepted, errors };
}

export interface PreparedImage { path: string; blob: Blob; width: number; height: number; alt: string; color?: string; description?: string; thumbDataUrl?: string }
export interface PreparedAttachments { context: string; images: PreparedImage[]; warnings: string[] }

/** Texte lisible d'un PDF (pages limitées), sans réseau. */
export async function extractPdfText(file: Blob): Promise<string> {
  const pdfjs: any = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, ATTACHMENT_LIMITS.maxPdfPages); i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    out.push(tc.items.map((it: any) => (it.str ?? '') + (it.hasEOL ? '\n' : ' ')).join(''));
  }
  return cleanText(out.join('\n'));
}

export const cleanText = (t: string) => t.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

/** Nom de fichier → texte alternatif lisible. */
export function altFromName(name: string): string {
  const base = name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').replace(/\b(img|dsc|pxl|photo)\s*\d+\b/gi, '').trim();
  return base.length > 2 ? base.charAt(0).toUpperCase() + base.slice(1) : 'Photo fournie';
}

/** Couleur dominante (pixels saturés) au format #rrggbb, ou undefined si l'image est grise. */
export function dominantColor(data: Uint8ClampedArray): string | undefined {
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 16) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a < 128) continue;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn < 40 || mx < 50 || mn > 235) continue;
    const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const e = bins.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += g; e.b += b; bins.set(k, e);
  }
  let best: { n: number; r: number; g: number; b: number } | undefined;
  for (const e of bins.values()) if (!best || e.n > best.n) best = e;
  if (!best || best.n < 8) return undefined;
  const h = (v: number) => Math.round(v / best!.n).toString(16).padStart(2, '0');
  return `#${h(best.r)}${h(best.g)}${h(best.b)}`;
}

/** Redimensionne (≤ maxImageSide) et ré-encode en WebP ; miniature 512 px pour la vision. */
export async function resizeImage(file: Blob, max: number = ATTACHMENT_LIMITS.maxImageSide): Promise<{ blob: Blob; width: number; height: number; color?: string; thumbDataUrl: string }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const width = Math.max(1, Math.round(bmp.width * scale));
  const height = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0, width, height);
  const color = dominantColor(ctx.getImageData(0, 0, width, height).data);
  const blob: Blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Encodage impossible'))), 'image/webp', 0.82));
  const t = document.createElement('canvas');
  const ts = Math.min(1, 512 / Math.max(width, height));
  t.width = Math.round(width * ts); t.height = Math.round(height * ts);
  t.getContext('2d')!.drawImage(canvas, 0, 0, t.width, t.height);
  bmp.close?.();
  return { blob, width, height, color, thumbDataUrl: t.toDataURL('image/jpeg', 0.7) };
}

export type DescribeImagesFn = (thumbs: { name: string; dataUrl: string }[]) => Promise<string[]>;

/** Prépare toutes les pièces jointes : texte des PDF, photos optimisées, contexte pour le plan. */
export async function prepareAttachments(files: File[], describe?: DescribeImagesFn): Promise<PreparedAttachments> {
  const warnings: string[] = [];
  const parts: string[] = [];
  const images: PreparedImage[] = [];
  for (const f of files) {
    const kind = attachmentKind(f);
    try {
      if (kind === 'pdf') {
        const text = await extractPdfText(f);
        if (text.length < 20) warnings.push(`« ${f.name} » ne contient pas de texte lisible (PDF scanné ?) : envoyez plutôt une photo des pages.`);
        else parts.push(`Document « ${f.name} » :\n${text}`);
      } else if (kind === 'image') {
        const r = await resizeImage(f);
        images.push({ path: `images/upload-${images.length + 1}.webp`, blob: r.blob, width: r.width, height: r.height, alt: altFromName(f.name), color: r.color, thumbDataUrl: r.thumbDataUrl });
      }
    } catch {
      warnings.push(`« ${f.name} » n'a pas pu être lu (fichier abîmé ou protégé).`);
    }
  }
  if (images.length && describe) {
    try {
      const desc = await describe(images.map((im) => ({ name: im.alt, dataUrl: im.thumbDataUrl! })));
      desc.forEach((d, i) => { if (images[i] && d) { images[i].description = d.slice(0, 300); images[i].alt = d.split(/[.;\n]/)[0].slice(0, 110) || images[i].alt; } });
    } catch {
      warnings.push('Description automatique des photos indisponible (modèle gratuit) : elles sont utilisées telles quelles.');
    }
  }
  if (images.length) {
    parts.push(`Photos fournies (${images.length}) :\n${images.map((im, i) => `- photo ${i + 1} : ${im.description || im.alt}${im.color ? ` (couleur dominante ${im.color})` : ''}`).join('\n')}`);
    const c = images.find((im) => im.color)?.color;
    if (c) parts.push(`Utilise une couleur d'accent proche de ${c} (identité visuelle du client) si elle reste lisible.`);
  }
  return { context: parts.join('\n\n').slice(0, ATTACHMENT_LIMITS.maxContextChars), images, warnings };
}

/** Consigne et parseur de la description des photos (une ligne par photo). */
export const VISION_SYSTEM = 'Tu décris des photos fournies par un client pour son site web. Pour chaque photo, dans l\'ordre, une ligne : « N. description factuelle en français (sujet, lieu, ambiance, texte ou logo visible), 25 mots maximum ». Rien d\'autre.';
export function parseVisionLines(text: string, n: number): string[] {
  const out: string[] = Array(n).fill('');
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*(\d+)[.)-]\s*(.+)$/);
    if (m && +m[1] >= 1 && +m[1] <= n) out[+m[1] - 1] = m[2].trim();
  }
  return out;
}

/** Ajoute des fichiers binaires au magasin d'assets du site (aperçu + export ZIP). */
export async function addSiteBinaryAssets(items: { path: string; blob: Blob }[]): Promise<void> {
  if (!items.length) return;
  const prev = getSiteAssets();
  const zip = new JSZip();
  const entries = new Map(prev?.entries ?? []);
  let total = prev?.totalBytes ?? 0;
  for (const it of items) {
    zip.file(it.path, it.blob);
    const zo = zip.file(it.path)!;
    const mime = it.blob.type || (/\.webp$/.test(it.path) ? 'image/webp' : 'image/jpeg');
    entries.set(it.path, { path: it.path, size: it.blob.size, mime, zipObject: zo });
    total += it.blob.size;
  }
  const next: SiteAssetState = { entries, entryPath: prev?.entryPath ?? 'index.html', webRoot: prev?.webRoot ?? '', totalBytes: total };
  setSiteAssets(next);
}

export type FetchImageFn = (url: string) => Promise<Blob | null>;

/**
 * Télécharge les illustrations générées UNE PAR UNE et réécrit le HTML vers des fichiers locaux
 * (images/illustration-N.jpg). Une illustration en échec garde son chargement différé côté visiteur.
 */
export async function materializeIllustrations(files: WebProjectFile[], fetchImage: FetchImageFn, opts: { max?: number; onProgress?: (done: number, total: number) => void } = {}): Promise<{ files: WebProjectFile[]; assets: { path: string; blob: Blob }[] }> {
  const urls: string[] = [];
  const re = /data-illus="([^"]+)"/g;
  for (const f of files) if (/\.html?$/.test(f.path)) for (const m of f.content.matchAll(re)) if (!urls.includes(m[1])) urls.push(m[1]);
  const assets: { path: string; blob: Blob }[] = [];
  const map = new Map<string, string>();
  const list = urls.slice(0, opts.max ?? 8);
  for (let i = 0; i < list.length; i++) {
    opts.onProgress?.(i, list.length);
    const blob = await fetchImage(list[i].replace(/&amp;/g, '&')).catch(() => null);
    if (!blob || blob.size < 2048 || !/^image\//.test(blob.type || 'image/jpeg')) continue;
    const path = `images/illustration-${i + 1}.${/webp/.test(blob.type) ? 'webp' : /png/.test(blob.type) ? 'png' : 'jpg'}`;
    assets.push({ path, blob });
    map.set(list[i], path);
  }
  if (!map.size) return { files, assets };
  const out = files.map((f) => /\.html?$/.test(f.path)
    ? { ...f, content: f.content.replace(/src="[^"]*" data-illus="([^"]+)"/g, (all, u) => (map.has(u) ? `src="${map.get(u)}"` : all)) }
    : f);
  return { files: out, assets };
}
