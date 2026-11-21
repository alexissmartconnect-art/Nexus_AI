import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { loadLibrary, saveLibrary, type StorageLike } from './library';
import { applyAntiInventionGuards } from './guards';
import { isPhotoDataUrl, loadPhoto, savePhoto, stripPhotoData } from './photo';
import { parseProfileDraft } from './schema';
import type { WildCardLibraryEntry } from './types';

function normalizeList(raw: unknown): WildCardLibraryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: WildCardLibraryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || !('profile' in item)) continue;
    try {
      const rec = item as WildCardLibraryEntry;
      const profile = applyAntiInventionGuards(parseProfileDraft(rec.profile, {
        mode: rec.profile.mode,
        query: rec.profile.query || rec.name,
        id: rec.id,
        webSearchApplied: rec.profile.webSearchApplied,
      }));
      out.push({
        id: rec.id,
        mode: profile.mode,
        isFiction: profile.isFiction,
        name: rec.name || profile.identity.fullName.value,
        occupation: rec.occupation || profile.identity.occupation.value,
        createdAt: rec.createdAt || profile.createdAt,
        updatedAt: rec.updatedAt || profile.updatedAt,
        profile,
      });
    } catch {
      /* entrée illisible : ignorée */
    }
  }
  return out;
}

function mergeByUpdated(local: WildCardLibraryEntry[], cloud: WildCardLibraryEntry[]): WildCardLibraryEntry[] {
  const map = new Map<string, WildCardLibraryEntry>();
  for (const e of [...cloud, ...local]) {
    const prev = map.get(e.id);
    if (!prev || Date.parse(e.updatedAt) >= Date.parse(prev.updatedAt)) map.set(e.id, e);
  }
  return [...map.values()].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

function entriesWithoutDataUrls(entries: WildCardLibraryEntry[]): WildCardLibraryEntry[] {
  return entries.map((e) => ({ ...e, profile: stripPhotoData(e.profile) }));
}

export async function pullWildcardCloud(uid: string, storage?: StorageLike | null): Promise<WildCardLibraryEntry[]> {
  const local = loadLibrary(uid, storage);
  if (!uid || !db) return local;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'data', 'wildcard'));
    if (!snap.exists()) return local;
    const cloud = normalizeList((snap.data() as { entries?: unknown }).entries);
    const merged = mergeByUpdated(local, cloud);
    saveLibrary(uid, merged, storage);
    await hydrateCloudPhotos(uid, merged, storage);
    return loadLibrary(uid, storage);
  } catch {
    return local;
  }
}

async function hydrateCloudPhotos(uid: string, entries: WildCardLibraryEntry[], storage?: StorageLike | null): Promise<void> {
  if (!db) return;
  for (const e of entries) {
    if (isPhotoDataUrl(e.profile.physical.portraitUrl) || loadPhoto(uid, e.id, storage)) continue;
    if (e.profile.physical.photoSource !== 'user' && e.profile.physical.portraitUrl !== 'local') continue;
    try {
      const photoSnap = await getDoc(doc(db, 'users', uid, 'wildcardPhotos', e.id));
      if (!photoSnap.exists()) continue;
      const dataUrl = (photoSnap.data() as { dataUrl?: unknown }).dataUrl;
      if (typeof dataUrl === 'string' && isPhotoDataUrl(dataUrl)) savePhoto(uid, e.id, dataUrl, storage);
    } catch {
      /* photo cloud absente ou trop lourde */
    }
  }
}

export async function pushWildcardCloud(uid: string, entries: WildCardLibraryEntry[]): Promise<void> {
  if (!uid || !db) return;
  try {
    await setDoc(doc(db, 'users', uid, 'data', 'wildcard'), { entries: entriesWithoutDataUrls(entries), updatedAt: Date.now() }, { merge: true });
  } catch {
    /* hors-ligne : la copie locale reste la source */
  }
  for (const e of entries) {
    const url = e.profile.physical.portraitUrl;
    if (!isPhotoDataUrl(url) || url.length > 900_000) continue;
    try {
      await setDoc(doc(db, 'users', uid, 'wildcardPhotos', e.id), { dataUrl: url, updatedAt: Date.now() }, { merge: true });
    } catch {
      /* quota photo : la copie locale suffit */
    }
  }
}
