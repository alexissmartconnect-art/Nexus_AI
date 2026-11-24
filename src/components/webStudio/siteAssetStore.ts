/**
 * Magasin des fichiers BINAIRES d'un site importé (images, polices, vidéos…).
 * Ils ne vivent pas dans WebProjectFile (texte uniquement, clonés en JSON, envoyés aux IA) :
 * on garde la référence JSZip et on ne matérialise un Blob que si l'aperçu en a besoin
 * (création paresseuse, dédupliquée par CRC32 + taille : les doublons kwark/ et kwark/kwark/ sont partagés).
 */
import type JSZip from 'jszip';
import { mimeForPath } from './zipPaths';

export interface SiteAssetEntry {
  path: string;
  size: number;
  /** CRC32 lu dans l'index du ZIP (sert à dédupliquer sans décompresser). */
  crc?: string;
  mime: string;
  zipObject: JSZip.JSZipObject;
}

export interface SiteAssetState {
  entries: Map<string, SiteAssetEntry>;
  entryPath: string | null;
  webRoot: string;
  totalBytes: number;
}

/** Limites de l'aperçu (mémoire navigateur). */
export const PREVIEW_ASSET_LIMITS = {
  /** Toujours chargé, même s'il n'est pas cité par son nom (chemins construits dynamiquement). */
  alwaysIncludeBytes: 512 * 1024,
  /** Budget total de blobs envoyés à l'aperçu. */
  totalBudgetBytes: 300 * 1024 * 1024,
};

let state: SiteAssetState | null = null;
let version = 0;
const blobCache = new Map<string, Promise<Blob>>();

/** Nettoyage automatique du cache si > 50 entries pour éviter fuite mémoire. */
function evictOldBlobEntries() {
  if (blobCache.size <= 50) return;
  const keysToRemove: string[] = [];
  let count = 0;
  for (const key of blobCache.keys()) {
    if (count++ > 20) { keysToRemove.push(key); }
  }
  for (const k of keysToRemove) blobCache.delete(k);
}

export function setSiteAssets(next: SiteAssetState | null): void {
  state = next;
  version++;
  blobCache.clear();
}

/** Appelée après chaque chargement de blob pour limiter la mémoire. */
export function touchBlobCache(): void {
  evictOldBlobEntries();
}

export function clearSiteAssets(): void {
  if (state === null && blobCache.size === 0) return;
  setSiteAssets(null);
}

export function getSiteAssets(): SiteAssetState | null {
  return state;
}

export function getSiteAssetsVersion(): number {
  return version;
}

export function siteAssetKey(e: Pick<SiteAssetEntry, 'path' | 'size' | 'crc'>): string {
  return e.crc !== undefined && e.crc !== '' ? `${e.crc}:${e.size}` : `path:${e.path}`;
}

export function getAssetBlob(entry: SiteAssetEntry): Promise<Blob> {
  const key = siteAssetKey(entry);
  let p = blobCache.get(key);
  if (!p) {
    p = entry.zipObject.async('blob').then((b) => {
      touchBlobCache();
      return b.type === entry.mime ? b : b.slice(0, b.size, entry.mime);
    });
    p.catch(() => blobCache.delete(key));
    blobCache.set(key, p);
  }
  return p;
}

export interface AssetSelection {
  selected: string[];
  skippedForBudget: string[];
}

/**
 * Choisit les assets à envoyer à l'aperçu : les petits toujours, les gros seulement s'ils sont cités
 * par leur nom de fichier dans le code du site, le tout dans un budget mémoire. Pur et déterministe.
 */
export function selectPreviewAssets(
  entries: Array<{ path: string; size: number }>,
  isReferenced: (path: string) => boolean,
  limits = PREVIEW_ASSET_LIMITS,
): AssetSelection {
  const wanted = entries
    .filter((e) => e.size <= limits.alwaysIncludeBytes || isReferenced(e.path))
    .sort((a, b) => a.size - b.size || a.path.localeCompare(b.path));
  const selected: string[] = [];
  const skippedForBudget: string[] = [];
  let used = 0;
  for (const e of wanted) {
    if (used + e.size > limits.totalBudgetBytes) skippedForBudget.push(e.path);
    else {
      used += e.size;
      selected.push(e.path);
    }
  }
  return { selected, skippedForBudget };
}

export { mimeForPath };
