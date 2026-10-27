/**
 * Construit la charge envoyée au runtime VFS de l'iframe : CSS réécrits, textes servis (js/json/svg…)
 * et Blob binaires (images, polices, médias) choisis dans le budget mémoire. Les Blob sont créés
 * paresseusement depuis le ZIP (dédupliqués par CRC32).
 */
import { WebProjectFile } from './webStudioTypes';
import {
  SiteIndex,
  collectReferencedFileNames,
  isAssetReferenced,
  rewriteCssForVfs,
} from './siteAssetResolver';
import {
  SiteAssetState,
  getAssetBlob,
  selectPreviewAssets,
} from './siteAssetStore';
import { dirnameOf, mimeForPath } from './zipPaths';

/** Fichiers texte servis tels quels (fetch/XHR/<script src>) dans l'aperçu. */
const SERVED_TEXT_EXT = /\.(js|mjs|json|svg|xml|txt|webmanifest|map)$/i;

export function buildSiteIndex(files: WebProjectFile[], store: SiteAssetState): SiteIndex {
  return new SiteIndex([...files.map((f) => f.path), ...store.entries.keys()], store.webRoot);
}

const referencedCache = new Map<string, { len: number; names: Set<string> }>();

/** Noms de fichiers cités dans le code du site (mémoïsé par chemin+longueur pour ne pas rescanner 10 Mo à chaque frappe). */
export function collectReferencedFromFiles(files: WebProjectFile[]): Set<string> {
  const all = new Set<string>();
  for (const f of files) {
    if (!/\.(html?|css|js|mjs|json|txt|svg|xml)$/i.test(f.path)) continue;
    const cached = referencedCache.get(f.path);
    if (cached && cached.len === f.content.length) {
      cached.names.forEach((n) => all.add(n));
      continue;
    }
    const names = new Set<string>();
    collectReferencedFileNames(f.content, names);
    referencedCache.set(f.path, { len: f.content.length, names });
    names.forEach((n) => all.add(n));
  }
  return all;
}

export interface VfsPayload {
  paths: string[];
  blobs: Record<string, Blob>;
  css: Record<string, string>;
  stats: { blobCount: number; blobBytes: number; skippedForBudget: number; failed: number };
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      await fn(items[i]);
    }
  });
  await Promise.all(workers);
}

export async function buildVfsPayload(files: WebProjectFile[], store: SiteAssetState): Promise<VfsPayload> {
  const index = buildSiteIndex(files, store);
  const css: Record<string, string> = {};
  const blobs: Record<string, Blob> = {};

  for (const f of files) {
    if (/\.css$/i.test(f.path)) css[f.path] = rewriteCssForVfs(f.content, dirnameOf(f.path), index);
    else if (SERVED_TEXT_EXT.test(f.path)) blobs[f.path] = new Blob([f.content], { type: mimeForPath(f.path) });
  }

  const referenced = collectReferencedFromFiles(files);
  const { selected, skippedForBudget } = selectPreviewAssets(
    [...store.entries.values()].map((e) => ({ path: e.path, size: e.size })),
    (p) => isAssetReferenced(p, referenced),
  );
  let failed = 0;
  let blobBytes = 0;
  await mapLimit(selected, 4, async (path) => {
    const entry = store.entries.get(path);
    if (!entry) return;
    try {
      const blob = await getAssetBlob(entry);
      blobs[path] = blob;
      blobBytes += blob.size;
    } catch (err) {
      failed++;
      console.warn(`[siteVfs] Lecture impossible de ${path}:`, err);
    }
  });

  return {
    paths: index.paths(),
    blobs,
    css,
    stats: { blobCount: selected.length - failed, blobBytes, skippedForBudget: skippedForBudget.length, failed },
  };
}
