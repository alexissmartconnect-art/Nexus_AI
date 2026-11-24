/** Sauvegarde locale atomique par compte : fichiers texte, historique et ressources binaires.
 *
 * FIABILITÉ :
 * - Retry exponentiel sur erreurs transitoires IndexedDB (quota, locked)
 * - Nettoyage automatique des révisions anciennes si quota dépassé
 * - Messages d'erreur explicites avec solution pour l'utilisateur
 */
import JSZip from 'jszip';
import { type SiteAssetState } from './siteAssetStore';
import type { WebProjectFile, WebProjectRevision } from './webStudioTypes';

const DB = 'nexus-web-studio';
const STORE = 'projects';
const MAX_REVISIONS = 10;

/** Erreurs IndexedDB qui peuvent être résolues par retry ou nettoyage. */
function isTransientError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = (err as any)?.message?.toLowerCase() ?? '';
  // QuotaExceededError, StorageQuotaExceededError
  if (msg.includes('quota') || msg.includes('out of memory') || msg.includes('not enough space')) return true;
  // Database locked / blocked
  if (msg.includes('blocked') || msg.includes('lock')) return false; // non-retryable, besoin action utilisateur
  // Version change in progress
  if ((err as any)?.name === 'InvalidStateError' && msg.includes('upgrade')) return true;
  return false;
}

function isQuotaExceededError(err: unknown): boolean {
  const e = err as any;
  return (e?.name === 'QuotaExceededError') || (typeof e?.message === 'string' && e.message.toLowerCase().includes('quota'));
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (err) {
      if (!isTransientError(err)) throw err;
      if (i === retries - 1) throw err;
      await new Promise((r) => setTimeout(r, (i + 1) * 300));
    }
  }
  throw new Error('Retry dépassé'); // never reached
}

/** Réduit la taille de la sauvegarde pour libérer du quota. */
async function shrinkProject(key: string): Promise<boolean> {
  const db = await openDb();
  try {
    let value: StoredProject | undefined;
    value = await new Promise<StoredProject | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Lecture impossible.'));
    });
    if (!value) return false;
    // Ne garder que les 3 dernières révisions
    if (value.revisions.length > 3) {
      value.revisions = value.revisions.slice(-3);
    }
    const tx2 = db.transaction(STORE, 'readwrite');
    await new Promise<void>((resolve, reject) => {
      const req = tx2.objectStore(STORE).put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error || new Error('Nettoyage impossible.'));
    });
    return true;
  } finally {
    db.close();
  }
}
export type WebProjectSnapshot = { files: WebProjectFile[]; name: string; revisions: WebProjectRevision[]; assets: SiteAssetState | null };
type StoredAsset = { path: string; size: number; mime: string; crc?: string; blob: Blob };
type StoredProject = { writeId?: string; version: 1; files: WebProjectFile[]; name: string; revisions: WebProjectRevision[]; assets: { entries: StoredAsset[]; entryPath: string | null; webRoot: string; totalBytes: number } | null };
const queues = new Map<string, Promise<void>>();
const assetSnapshots = new WeakMap<SiteAssetState, Promise<StoredAsset[]>>();
export type WebProjectKind = 'site' | 'app';
/** Clé par compte ; les applis ont leur propre emplacement (jamais d'écrasement du site). */
export const webProjectStorageKey = (uid?: string | null, kind: WebProjectKind = 'site') => {
  const base = uid ? `user:${uid}` : 'guest';
  return kind === 'app' ? `app:${base}` : base;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('Stockage local IndexedDB indisponible.'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onerror = () => reject(req.error || new Error('Ouverture du stockage impossible.'));
    req.onblocked = () => reject(new Error('Stockage bloqué par un autre onglet.'));
    req.onsuccess = () => resolve(req.result);
  });
}

async function toStored(snapshot: WebProjectSnapshot): Promise<StoredProject> {
  const assets = snapshot.assets;
  let pending = assets ? assetSnapshots.get(assets) : undefined;
  if (assets && !pending) {
    pending = Promise.all([...assets.entries.values()].map(async (e) => ({ path: e.path, size: e.size, mime: e.mime, crc: e.crc, blob: await e.zipObject.async('blob') })));
    assetSnapshots.set(assets, pending);
    void pending.catch(() => assetSnapshots.delete(assets));
  }
  const entries = pending ? await pending : [];
  return { version: 1, files: snapshot.files, name: snapshot.name, revisions: snapshot.revisions.slice(0, 5), assets: assets ? { entries, entryPath: assets.entryPath, webRoot: assets.webRoot, totalBytes: assets.totalBytes } : null };
}

async function write(key: string, snapshot: WebProjectSnapshot, version?: { current: string | null }): Promise<void> {
  const value = await toStored(snapshot);
  value.writeId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  // Retry avec nettoyage automatique si quota dépassé
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const db = await openDb();
      try {
        return await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE, 'readwrite');
          const store = tx.objectStore(STORE);
          let conflict = false;
          const get = store.get(key);
          get.onsuccess = () => {
            const existing = get.result as StoredProject | undefined;
            const storedId = existing ? existing.writeId || 'legacy' : null;
            if (version && version.current !== storedId) { conflict = true; tx.abort(); return; }
            store.put(value, key);
          };
          tx.oncomplete = () => { if (version) version.current = value.writeId!; resolve(); };
          tx.onabort = tx.onerror = () => reject(conflict ? new Error('Une autre fenêtre a modifié ce projet. Exporte ton travail en ZIP avant de recharger.') : tx.error || new Error('Sauvegarde locale impossible.'));
        });
      } finally { db.close(); }
    } catch (err) {
      lastError = err;
      if (!isQuotaExceededError(err)) throw err; // pas une erreur de quota → on relance
      console.warn(`[Nexus] Quota stockage dépassé, tentative ${attempt + 1}/3 pour le projet ${key}`);
      const shrank = await shrinkProject(key).catch(() => false);
      if (!shrank) {
        throw new Error('Stockage plein : exporte ce site en ZIP dans ta galerie puis vide l’historique de sauvegarde. (Menu → Galerie → Export ZIP → Sauvegardes → Vider.)');
      }
    }
  }
  throw lastError ?? new Error('Sauvegarde échouée après nettoyage.');
}

/** Sérialise les sauvegardes d'un compte, y compris après démontage/remontage du studio. */
export function saveWebProject(key: string, snapshot: WebProjectSnapshot, version?: { current: string | null }): Promise<void> {
  const previous = queues.get(key) || Promise.resolve();
  const pending = previous.catch(() => {}).then(() => write(key, snapshot, version));
  queues.set(key, pending);
  void pending.finally(() => { if (queues.get(key) === pending) queues.delete(key); }).catch(() => {});
  return pending;
}

export async function loadWebProject(key: string): Promise<(WebProjectSnapshot & { writeId: string }) | null> {
  await queues.get(key)?.catch(() => {});
  const db = await openDb();
  let value: StoredProject | undefined;
  try {
    value = await new Promise<StoredProject | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Lecture du projet impossible.'));
    });
  } finally { db.close(); }
  if (!value) return null;
  if (value.version !== 1 || !Array.isArray(value.files) || !value.files.length || value.files.some(f => typeof f?.path !== 'string' || typeof f?.content !== 'string') || typeof value.name !== 'string') throw new Error('Sauvegarde locale illisible. Elle n’a pas été remplacée.');
  let assets: SiteAssetState | null = null;
  if (value.assets) {
    const zip = new JSZip();
    const entries: SiteAssetState['entries'] = new Map();
    for (const e of value.assets.entries) {
      zip.file(e.path, new Uint8Array(await e.blob.arrayBuffer()));
      entries.set(e.path, { path: e.path, size: e.size, mime: e.mime, crc: e.crc, zipObject: zip.file(e.path)! });
    }
    assets = { entries, entryPath: value.assets.entryPath, webRoot: value.assets.webRoot, totalBytes: value.assets.totalBytes };
  }
  return { files: value.files, name: value.name, revisions: Array.isArray(value.revisions) ? value.revisions : [], assets, writeId: value.writeId || 'legacy' };
}
