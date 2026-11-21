import { getUserStorageKey } from '../userStorageKeys';
import { applyAntiInventionGuards } from './guards';
import { hydrateProfilePhoto, isPhotoDataUrl, removePhoto, savePhoto, stripPhotoData } from './photo';
import { parseProfileDraft } from './schema';
import type { CharacterMode, WildCardLibraryEntry, WildCardProfile } from './types';

export const LIBRARY_LIMIT = 80;
export const LIBRARY_SUFFIX = 'wildcard_library';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function wildcardLibraryKey(uid: string | null | undefined): string {
  return getUserStorageKey(uid, LIBRARY_SUFFIX);
}

function getStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function isEntry(value: unknown): value is WildCardLibraryEntry {
  if (!value || typeof value !== 'object') return false;
  const o = value as Partial<WildCardLibraryEntry>;
  return typeof o.id === 'string' && typeof o.name === 'string' && !!o.profile && typeof o.profile === 'object';
}

function normalizeEntry(raw: unknown): WildCardLibraryEntry | null {
  if (!isEntry(raw)) return null;
  try {
    const profile = applyAntiInventionGuards(
      parseProfileDraft(raw.profile, {
        mode: raw.profile.mode,
        query: raw.profile.query || raw.name,
        id: raw.profile.id,
        now: raw.profile.updatedAt,
        webSearchApplied: raw.profile.webSearchApplied,
      }),
    );
    return {
      id: raw.id,
      mode: profile.mode,
      isFiction: profile.isFiction,
      name: raw.name.trim() || profile.identity.fullName.value,
      occupation: raw.occupation || profile.identity.occupation.value,
      createdAt: raw.createdAt || profile.createdAt,
      updatedAt: raw.updatedAt || profile.updatedAt,
      profile,
    };
  } catch {
    return null;
  }
}

function persistPhotos(uid: string | null | undefined, entries: WildCardLibraryEntry[], store: StorageLike): WildCardLibraryEntry[] {
  return entries.slice(0, LIBRARY_LIMIT).map((e) => {
    const url = e.profile.physical.portraitUrl;
    if (isPhotoDataUrl(url)) savePhoto(uid, e.profile.id, url, store);
    return { ...e, profile: stripPhotoData(e.profile) };
  });
}

export function loadLibrary(uid: string | null | undefined, storage?: StorageLike | null): WildCardLibraryEntry[] {
  const store = getStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(wildcardLibraryKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeEntry)
      .filter((e): e is WildCardLibraryEntry => Boolean(e))
      .slice(0, LIBRARY_LIMIT)
      .map((e) => ({ ...e, profile: hydrateProfilePhoto(uid, e.profile, store) }));
  } catch {
    return [];
  }
}

export function saveLibrary(uid: string | null | undefined, entries: WildCardLibraryEntry[], storage?: StorageLike | null): boolean {
  const store = getStorage(storage);
  if (!store) return false;
  const lean = persistPhotos(uid, entries, store);
  try {
    store.setItem(wildcardLibraryKey(uid), JSON.stringify(lean));
    return true;
  } catch {
    try {
      store.setItem(wildcardLibraryKey(uid), JSON.stringify(lean.slice(0, 20)));
      return true;
    } catch {
      return false;
    }
  }
}

export function entryFromProfile(profile: WildCardProfile): WildCardLibraryEntry {
  return {
    id: profile.id,
    mode: profile.mode,
    isFiction: profile.isFiction,
    name: profile.identity.fullName.value,
    occupation: profile.identity.occupation.value,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
    profile,
  };
}

export function upsertLibraryEntry(
  uid: string | null | undefined,
  entries: WildCardLibraryEntry[],
  profile: WildCardProfile,
  storage?: StorageLike | null,
): WildCardLibraryEntry[] {
  const entry = entryFromProfile(profile);
  const existing = entries.findIndex((e) => e.id === entry.id);
  const next = existing >= 0
    ? [entry, ...entries.slice(0, existing), ...entries.slice(existing + 1)]
    : [entry, ...entries];
  const capped = next.slice(0, LIBRARY_LIMIT);
  saveLibrary(uid, capped, storage);
  return capped.map((e) => ({ ...e, profile: hydrateProfilePhoto(uid, e.profile, storage) }));
}

export function removeLibraryEntry(
  uid: string | null | undefined,
  entries: WildCardLibraryEntry[],
  id: string,
  storage?: StorageLike | null,
): WildCardLibraryEntry[] {
  removePhoto(uid, id, storage);
  const next = entries.filter((e) => e.id !== id);
  saveLibrary(uid, next, storage);
  return next;
}

export function libraryStats(entries: WildCardLibraryEntry[]): { total: number; byMode: Record<CharacterMode, number> } {
  const byMode: Record<CharacterMode, number> = { real: 0, historical: 0, fictional: 0 };
  for (const e of entries) byMode[e.mode] += 1;
  return { total: entries.length, byMode };
}
