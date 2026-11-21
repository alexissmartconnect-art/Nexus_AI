import { getUserStorageKey } from '../userStorageKeys';
import { LIBRARY_MAX_BYTES, LIBRARY_STORAGE_AREA } from './constants';
import type { HoloLibraryEntry } from './types';

const isHttpUrl = (url: string) => /^https?:\/\//i.test(url) || url.startsWith('/') || url.startsWith('blob:');

function isEntry(value: unknown): value is HoloLibraryEntry {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    (o.type === 'image' || o.type === 'video') &&
    typeof o.url === 'string' &&
    typeof o.subject === 'string' &&
    (o.supportType === 'fan' || o.supportType === 'smartphone') &&
    typeof o.createdAt === 'string'
  );
}

/** Jamais de base64 vidéo, ni de data URL vidéo. Les images data URL trop lourdes sont aussi écartées. */
export function sanitizeEntry(entry: HoloLibraryEntry): HoloLibraryEntry | null {
  if (entry.type === 'video') {
    if (entry.url.startsWith('data:') || entry.mimeType !== 'video/mp4') return null;
    if (!isHttpUrl(entry.url)) return null;
    return { ...entry, mimeType: 'video/mp4' };
  }
  if (entry.url.startsWith('data:video')) return null;
  if (entry.url.startsWith('data:') && entry.url.length > 180_000) {
    return { ...entry, url: '' };
  }
  return entry;
}

export function libraryStorageKey(uid: string | null | undefined): string {
  return getUserStorageKey(uid, LIBRARY_STORAGE_AREA);
}

export function byteLength(json: string): number {
  return new TextEncoder().encode(json).length;
}

export function capLibrary(entries: HoloLibraryEntry[], maxBytes = LIBRARY_MAX_BYTES): HoloLibraryEntry[] {
  const clean = entries.map(sanitizeEntry).filter((e): e is HoloLibraryEntry => !!e);
  let list = clean;
  let json = JSON.stringify(list);
  while (list.length && byteLength(json) > maxBytes) {
    const last = list[list.length - 1];
    if (last.url.startsWith('data:')) {
      list = [...list.slice(0, -1), { ...last, url: '' }];
    } else {
      list = list.slice(0, -1);
    }
    json = JSON.stringify(list);
  }
  return list;
}

export function loadLibrary(uid: string | null | undefined, storage?: Storage): HoloLibraryEntry[] {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!store) return [];
  try {
    const raw = store.getItem(libraryStorageKey(uid));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return capLibrary(parsed.filter(isEntry));
  } catch {
    return [];
  }
}

export function saveLibrary(
  uid: string | null | undefined,
  entries: HoloLibraryEntry[],
  storage?: Storage,
): HoloLibraryEntry[] {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  const next = capLibrary(entries);
  if (!store) return next;
  try {
    store.setItem(libraryStorageKey(uid), JSON.stringify(next));
  } catch {
    const lean = capLibrary(next.map((e) => (e.url.startsWith('data:') ? { ...e, url: '' } : e)));
    try {
      store.setItem(libraryStorageKey(uid), JSON.stringify(lean));
      return lean;
    } catch {
      return next;
    }
  }
  return next;
}

export function upsertLibraryEntry(
  uid: string | null | undefined,
  entries: HoloLibraryEntry[],
  entry: HoloLibraryEntry,
  storage?: Storage,
): HoloLibraryEntry[] {
  const clean = sanitizeEntry(entry);
  if (!clean) return saveLibrary(uid, entries, storage);
  const next = [clean, ...entries.filter((e) => e.id !== clean.id)];
  return saveLibrary(uid, next, storage);
}

export function removeLibraryEntry(
  uid: string | null | undefined,
  entries: HoloLibraryEntry[],
  id: string,
  storage?: Storage,
): HoloLibraryEntry[] {
  return saveLibrary(uid, entries.filter((e) => e.id !== id), storage);
}
