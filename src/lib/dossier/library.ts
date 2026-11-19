/**
 * Dossier Renseignement — bibliothèque locale de personnages + persistance des slots.
 *
 * Stockage 100 % local (localStorage), clé namespacée. Aucun envoi réseau.
 * Les URLs de portraits (signées côté /api/media/generate-image) peuvent expirer :
 * l'UI tolère leur absence (avatar initiales) sans jamais casser la fiche.
 */

import { DEFAULT_API_SLOTS, LIBRARY_LIMIT, LIBRARY_STORAGE_KEY, SLOTS_STORAGE_KEY } from './constants';
import { EXAMPLE_PERSONA_ENTRIES } from './presets';
import type { DossierApiSlots, DossierLibraryEntry } from './types';

/** Drapeau « exemples déjà semés » : une seule injection, jamais de résurrection après suppression. */
const EXAMPLES_SEEDED_KEY = 'nexus.dossier.examplesSeeded.v1';

const safeParse = <T,>(raw: string | null, fallback: T): T => {
  if (!raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
};

export function loadSlots(): DossierApiSlots {
  try {
    const stored = safeParse<Partial<DossierApiSlots>>(localStorage.getItem(SLOTS_STORAGE_KEY), {});
    return {
      text: { ...DEFAULT_API_SLOTS.text, ...(stored.text ?? {}) },
      image: { ...DEFAULT_API_SLOTS.image, ...(stored.image ?? {}) },
      video: { ...DEFAULT_API_SLOTS.video, ...(stored.video ?? {}) },
      voice: { ...DEFAULT_API_SLOTS.voice, ...(stored.voice ?? {}) },
    };
  } catch {
    return { ...DEFAULT_API_SLOTS };
  }
}

export function saveSlots(slots: DossierApiSlots): void {
  try { localStorage.setItem(SLOTS_STORAGE_KEY, JSON.stringify(slots)); } catch { /* quota — silencieux */ }
}

function isValidEntry(e: unknown): e is DossierLibraryEntry {
  if (!e || typeof e !== 'object') return false;
  const o = e as Partial<DossierLibraryEntry>;
  return typeof o.id === 'string' && typeof o.name === 'string' && !!o.dossier && typeof o.dossier === 'object';
}

export function loadLibrary(): DossierLibraryEntry[] {
  try {
    const list = safeParse<unknown[]>(localStorage.getItem(LIBRARY_STORAGE_KEY), []);
    return Array.isArray(list) ? list.filter(isValidEntry).slice(0, LIBRARY_LIMIT) : [];
  } catch {
    return [];
  }
}

export function saveLibrary(entries: DossierLibraryEntry[]): void {
  try {
    localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(entries.slice(0, LIBRARY_LIMIT)));
  } catch {
    // Quota dépassé : on tente de garder les entrées les plus récentes SANS portraits (lourds).
    try {
      const lean = entries.slice(0, LIBRARY_LIMIT).map((e) => ({ ...e, portraitUrl: e.portraitUrl?.startsWith('data:') ? null : e.portraitUrl }));
      localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(lean));
    } catch { /* vraiment plein — abandon silencieux, la session garde la liste en mémoire */ }
  }
}

export function upsertLibraryEntry(
  entries: DossierLibraryEntry[],
  entry: DossierLibraryEntry,
): DossierLibraryEntry[] {
  const existing = entries.findIndex((e) => e.name.trim().toLowerCase() === entry.name.trim().toLowerCase());
  let next: DossierLibraryEntry[];
  if (existing >= 0) {
    // Même personnage : on conserve le compteur de clips cumulés, on remplace le reste.
    const merged: DossierLibraryEntry = { ...entry, id: entries[existing].id, clips: Math.max(entries[existing].clips, entry.clips) };
    next = [merged, ...entries.slice(0, existing), ...entries.slice(existing + 1)];
  } else {
    next = [entry, ...entries];
  }
  const capped = next.slice(0, LIBRARY_LIMIT);
  saveLibrary(capped);
  return capped;
}

/**
 * Sème les personas d'exemple (Turing, Curie, Holmes) UNE SEULE FOIS dans la
 * bibliothèque locale. Retourne la bibliothèque inchangée si déjà semée ;
 * n'écrase jamais une fiche utilisateur existante de même nom.
 */
export function ensureExampleLibrary(entries: DossierLibraryEntry[]): DossierLibraryEntry[] {
  try {
    if (localStorage.getItem(EXAMPLES_SEEDED_KEY) === '1') return entries;
    const existingNames = new Set(entries.map((e) => e.name.trim().toLowerCase()));
    const toAdd = EXAMPLE_PERSONA_ENTRIES.filter((p) => !existingNames.has(p.name.trim().toLowerCase()) && !entries.some((e) => e.id === p.id));
    const next = [...entries, ...toAdd].slice(0, LIBRARY_LIMIT);
    try { localStorage.setItem(EXAMPLES_SEEDED_KEY, '1'); } catch { /* quota — on retente au prochain démarrage */ }
    saveLibrary(next);
    return next;
  } catch {
    return entries; // stockage indisponible : pas de blocage de la session
  }
}

export function removeLibraryEntry(entries: DossierLibraryEntry[], id: string): DossierLibraryEntry[] {
  const next = entries.filter((e) => e.id !== id);
  saveLibrary(next);
  return next;
}

export function incrementClipCount(entries: DossierLibraryEntry[], id: string): DossierLibraryEntry[] {
  const next = entries.map((e) => (e.id === id ? { ...e, clips: e.clips + 1 } : e));
  saveLibrary(next);
  return next;
}
