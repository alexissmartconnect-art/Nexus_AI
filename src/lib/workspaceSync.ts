/**
 * Synchronisation sûre des notes et des prompts perso (logique pure, testable sans navigateur).
 *
 * Règles :
 *  1. Stockage local UNIQUEMENT par utilisateur (`cockpit_usr_<uid>_...`). Les anciennes clés
 *     globales (`cockpit_prompts`, `laptek_saved_notes`, `cockpit_session_unauth_notes|prompts`)
 *     ne sont plus jamais lues pour un compte connecté : migration unique si elles appartiennent
 *     clairement à ce compte, sinon purge.
 *  2. Jamais d'écriture cloud après un échec de chargement cloud (statut `load_failed`).
 *  3. Fusion local/cloud par date de modification, sans jamais perdre d'élément. Les suppressions
 *     sont portées par des « tombstones » `{ id: date }` pour que « tout supprimer » se synchronise.
 */
import type { NoteItem, PromptItem } from '../types';

export const MAX_CLOUD_DOC_BYTES = 1_048_576; // 1 MiB (limite Firestore)
export const CLOUD_DOC_WARN_BYTES = 800_000; // alerte à ~76 %
export const TOMBSTONE_TTL_MS = 90 * 24 * 3600 * 1000;

export type Tombstones = Record<string, number>;

export type CloudSyncStatus =
  | { kind: 'loading' }
  | { kind: 'ok' }
  | { kind: 'load_failed'; reason?: CloudLoadFailure }
  | { kind: 'save_failed'; reason: 'error' | 'too_large' }
  | { kind: 'near_limit'; bytes: number };

export const LEGACY_PROMPTS_KEY = 'cockpit_prompts';
export const LEGACY_NOTES_KEY = 'laptek_saved_notes';
export const UNAUTH_NOTES_KEY = 'cockpit_session_unauth_notes';
export const UNAUTH_PROMPTS_KEY = 'cockpit_session_unauth_prompts';
export const LEGACY_NOTES_PROMPTS_KEYS = [
  LEGACY_PROMPTS_KEY,
  LEGACY_NOTES_KEY,
  UNAUTH_NOTES_KEY,
  UNAUTH_PROMPTS_KEY,
] as const;

export const notesStorageKey = (uid: string, profileId: string): string =>
  `cockpit_usr_${uid}_${profileId}_notes`;
export const promptsStorageKey = (uid: string): string => `cockpit_usr_${uid}_prompts`;
export const notesTombstonesKey = (uid: string): string => `cockpit_usr_${uid}_notes_deleted`;
export const promptsTombstonesKey = (uid: string): string => `cockpit_usr_${uid}_prompts_deleted`;

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function readJson(storage: StorageLike, key: string): { value: unknown; corrupted: boolean } {
  let raw: string | null = null;
  try {
    raw = storage.getItem(key);
  } catch {
    return { value: undefined, corrupted: false };
  }
  if (raw === null || raw === undefined || raw === '') return { value: undefined, corrupted: false };
  try {
    return { value: JSON.parse(raw), corrupted: false };
  } catch {
    // Contenu illisible : on le met de côté (jamais écrasé en silence).
    try {
      storage.setItem(`${key}__corrupt`, raw);
    } catch {}
    return { value: undefined, corrupted: true };
  }
}

// ---------------------------------------------------------------- normalisation

function toTime(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n;
    const d = Date.parse(value);
    if (Number.isFinite(d)) return d;
  }
  return 0;
}

/** Notes valides (id + titre/contenu texte). `updated` toujours renseigné (repli : `fallbackTime`). */
export function normalizeNotes(input: unknown, fallbackTime = 0): NoteItem[] {
  if (!Array.isArray(input)) return [];
  const out: NoteItem[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const n = raw as Partial<NoteItem> & { updatedAt?: unknown };
    if (typeof n.id !== 'string' || !n.id || seen.has(n.id)) continue;
    seen.add(n.id);
    out.push({
      ...(n as NoteItem),
      id: n.id,
      title: typeof n.title === 'string' ? n.title : '',
      content: typeof n.content === 'string' ? n.content : '',
      updated: toTime(n.updated) || toTime(n.updatedAt) || fallbackTime,
    });
  }
  return out;
}

export type PromptWithTime = PromptItem & { updatedAt?: number };

function idTime(id: string): number {
  const m = /(\d{10,})/.exec(id);
  return m ? Number(m[1]) : 0;
}

/** Prompts perso uniquement (les défauts viennent du code, pas du stockage). `updatedAt` ajouté si absent. */
export function normalizeCustomPrompts(input: unknown, fallbackTime = 0): PromptWithTime[] {
  if (!Array.isArray(input)) return [];
  const out: PromptWithTime[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as PromptWithTime;
    if (!p.isCustom || typeof p.id !== 'string' || !p.id || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push({ ...p, updatedAt: toTime(p.updatedAt) || idTime(p.id) || fallbackTime });
  }
  return out;
}

export function normalizeTombstones(input: unknown): Tombstones {
  const out: Tombstones = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [id, t] of Object.entries(input as Record<string, unknown>)) {
    const time = toTime(t);
    if (id && time > 0) out[id] = time;
  }
  return out;
}

export function mergeTombstones(a: Tombstones, b: Tombstones, now = Date.now()): Tombstones {
  const out: Tombstones = {};
  for (const src of [a, b]) {
    for (const [id, t] of Object.entries(src)) {
      if (now - t > TOMBSTONE_TTL_MS) continue;
      if (!out[id] || t > out[id]) out[id] = t;
    }
  }
  return out;
}

// ---------------------------------------------------------------- fusion

/**
 * Union par id. Même id des deux côtés : la version la plus récente gagne (égalité : local).
 * Un élément est supprimé seulement si un tombstone est plus récent que sa dernière modification.
 */
export function mergeById<T extends { id: string }>(
  local: T[],
  cloud: T[],
  timeOf: (item: T) => number,
  tombstones: Tombstones
): T[] {
  const byId = new Map<string, T>();
  for (const item of cloud) byId.set(item.id, item);
  for (const item of local) {
    const other = byId.get(item.id);
    if (!other || timeOf(item) >= timeOf(other)) byId.set(item.id, item);
  }
  const order = [...local.map((i) => i.id), ...cloud.map((i) => i.id)];
  const result: T[] = [];
  const done = new Set<string>();
  for (const id of order) {
    if (done.has(id)) continue;
    done.add(id);
    const item = byId.get(id)!;
    const dead = tombstones[id];
    if (dead !== undefined && dead >= timeOf(item)) continue;
    result.push(item);
  }
  return result;
}

export const mergeNotes = (local: NoteItem[], cloud: NoteItem[], tombs: Tombstones): NoteItem[] =>
  mergeById(local, cloud, (n) => n.updated, tombs);

export const mergeCustomPrompts = (
  local: PromptWithTime[],
  cloud: PromptWithTime[],
  tombs: Tombstones
): PromptWithTime[] => mergeById(local, cloud, (p) => p.updatedAt ?? 0, tombs);

/** Liste finale des prompts : défauts du code + prompts perso (les défauts ne sont jamais stockés). */
/** Clé de comparaison : minuscules, sans accents, ponctuation et espaces réduits. */
export function normalizePromptKey(s: string | undefined): string {
  return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Supprime les doublons (même id, même titre+texte, ou même texte) en gardant la première occurrence :
 * les prompts par défaut passent avant les copies de l'utilisateur, qui ne sont jamais fusionnés entre eux
 * s'ils diffèrent réellement.
 */
export function dedupePrompts<T extends PromptItem>(list: T[]): T[] {
  const ids = new Set<string>();
  const bodies = new Set<string>();
  const out: T[] = [];
  for (const p of list) {
    const body = normalizePromptKey(p.text);
    if (ids.has(p.id) || (body && bodies.has(body))) continue;
    ids.add(p.id);
    if (body) bodies.add(body);
    out.push(p);
  }
  return out;
}

/** Ids des cartes retirées : anciennes cartes vidéo (fusionnées dans « p_video_unified ») et « p2 » Tests Unitaires (fusionnée dans « p1 »). */
const LEGACY_VIDEO_IDS = new Set(['p2', 'p_video_cinematic_single_shot', 'p8_ltx2_cinematic', 'p9_minimax_h3', 'p_krea2_realtime', 'p_kling_cinematic', 'p_wangp_master_consolidated', 'p_ltx2_multimodal_audio', 'p_ltx_tiktok_15s']);
/** Anciennes cartes musique (fusionnées dans « p_music_unified ») : pack complet, formule de style, voix récurrente. */
const LEGACY_MUSIC_IDS = new Set(['p_suno_master', 'p_suno_style', 'p_suno_persona_v6']);
const isVideoCat = (c?: string) => c === 'video' || c === 'wangp';

/**
 * Migration des prompts persistés : les copies des anciennes cartes vidéo ET musique disparaissent
 * (les cartes uniques les remplacent), et les prompts vidéo perso au même titre ne sont gardés qu'une fois (le plus récent).
 */
export function migrateVideoPrompts<T extends PromptWithTime>(custom: T[]): T[] {
  const kept = custom.filter((p) => !LEGACY_VIDEO_IDS.has(p.id) && !LEGACY_MUSIC_IDS.has(p.id));
  const newest = new Map<string, T>();
  for (const p of kept) {
    if (!isVideoCat(p.cat)) continue;
    const k = normalizePromptKey(p.title);
    const prev = newest.get(k);
    if (!prev || (p.updatedAt ?? 0) > (prev.updatedAt ?? 0)) newest.set(k, p);
  }
  return kept.filter((p) => !isVideoCat(p.cat) || newest.get(normalizePromptKey(p.title)) === p);
}

/** Titre réduit à sa fonction : sans emoji, accents, ponctuation ni suffixe « (copie) / copy / v2 / 2 ». */
export function promptFunctionKey(title: string | undefined): string {
  return normalizePromptKey(title)
    .replace(/\b(copie|copy|duplicate|dup)\b( \d+)?/g, ' ')
    .replace(/( v?\d+)+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Similarité (Jaccard) des mots de ≥ 3 lettres de deux textes de prompt : 1 = mêmes mots. */
export function promptTextSimilarity(a: string | undefined, b: string | undefined): number {
  const words = (s: string | undefined) => new Set(normalizePromptKey(s).split(' ').filter((w) => w.length >= 3));
  const A = words(a);
  const B = words(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter += 1;
  return inter / (A.size + B.size - inter);
}

/** Au-delà : deux textes sont la même fonction (copie légèrement retouchée). */
export const DUPLICATE_TEXT_SIMILARITY = 0.85;

/**
 * Doublons de FONCTION dans les prompts perso persistés :
 * - copie d'une carte par défaut (même titre-fonction, ou texte quasi identique) → la carte par défaut suffit ;
 * - plusieurs copies perso de la même fonction (même titre-fonction ET textes proches, ou textes quasi identiques)
 *   → seule la plus récente est gardée. Deux prompts perso au même titre mais au contenu différent restent tous les deux.
 */
export function migrateDuplicatePrompts<T extends PromptWithTime>(defaults: PromptItem[], custom: T[]): T[] {
  const defaultKeys = new Set(defaults.map((d) => promptFunctionKey(d.title)).filter(Boolean));
  const notDefaultCopy = custom.filter((p) => {
    if (defaults.some((d) => d.id === p.id)) return false;
    const k = promptFunctionKey(p.title);
    if (k && defaultKeys.has(k)) return false;
    return !defaults.some((d) => promptTextSimilarity(d.text, p.text) >= DUPLICATE_TEXT_SIMILARITY);
  });
  const byNewest = [...notDefaultCopy].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const kept: T[] = [];
  for (const p of byNewest) {
    const k = promptFunctionKey(p.title);
    const dup = kept.some((q) => {
      const sim = promptTextSimilarity(q.text, p.text);
      return sim >= DUPLICATE_TEXT_SIMILARITY || (k !== '' && promptFunctionKey(q.title) === k && sim >= 0.6);
    });
    if (!dup) kept.push(p);
  }
  const keep = new Set(kept);
  return notDefaultCopy.filter((p) => keep.has(p)); // ordre d'origine conservé
}

export function withDefaultPrompts(defaults: PromptItem[], custom: PromptWithTime[]): PromptItem[] {
  return dedupePrompts([...defaults, ...migrateDuplicatePrompts(defaults, migrateVideoPrompts(custom))]);
}

/** Ids présents avant et absents après => suppression explicite, enregistrée avec la date `now`. */
export function recordDeletions<T extends { id: string }>(
  before: T[],
  after: T[],
  tombstones: Tombstones,
  now = Date.now()
): Tombstones {
  const alive = new Set(after.map((i) => i.id));
  let changed = false;
  const next: Tombstones = { ...tombstones };
  for (const item of before) {
    if (!alive.has(item.id)) {
      next[item.id] = now;
      changed = true;
    }
  }
  return changed ? next : tombstones;
}

// ---------------------------------------------------------------- stockage local par utilisateur

export interface LocalWorkspace {
  notes: NoteItem[];
  customPrompts: PromptWithTime[];
  notesTombstones: Tombstones;
  promptsTombstones: Tombstones;
}

export function readLocalWorkspace(storage: StorageLike, uid: string, profileId: string): LocalWorkspace {
  return {
    notes: normalizeNotes(readJson(storage, notesStorageKey(uid, profileId)).value),
    customPrompts: normalizeCustomPrompts(readJson(storage, promptsStorageKey(uid)).value),
    notesTombstones: normalizeTombstones(readJson(storage, notesTombstonesKey(uid)).value),
    promptsTombstones: normalizeTombstones(readJson(storage, promptsTombstonesKey(uid)).value),
  };
}

export function purgeLegacyNotesPrompts(storage: StorageLike): void {
  for (const key of LEGACY_NOTES_PROMPTS_KEYS) {
    try {
      storage.removeItem(key);
    } catch {}
  }
}

/**
 * Migration unique des anciennes clés partagées vers le compte courant.
 * Elles n'appartiennent à ce compte que si le dernier compte actif du navigateur est lui
 * (`lastActiveUid === uid`) ; sinon elles sont purgées sans être lues. Dans tous les cas elles
 * sont supprimées ensuite (donc la migration ne se rejoue jamais). Les clés « unauth » (invité)
 * ne sont jamais migrées vers un compte connecté.
 */
export function migrateLegacyNotesPrompts(
  storage: StorageLike,
  uid: string,
  profileId: string,
  lastActiveUid: string | null | undefined
): { migratedNotes: number; migratedPrompts: number; purged: boolean } {
  let migratedNotes = 0;
  let migratedPrompts = 0;
  const owned = Boolean(uid) && lastActiveUid === uid;
  if (owned) {
    const own = readLocalWorkspace(storage, uid, profileId);
    const legacyNotes = normalizeNotes(readJson(storage, LEGACY_NOTES_KEY).value);
    const legacyPrompts = normalizeCustomPrompts(readJson(storage, LEGACY_PROMPTS_KEY).value);
    const mergedNotes = mergeNotes(own.notes, legacyNotes, own.notesTombstones);
    const mergedPrompts = mergeCustomPrompts(own.customPrompts, legacyPrompts, own.promptsTombstones);
    migratedNotes = mergedNotes.length - own.notes.length;
    migratedPrompts = mergedPrompts.length - own.customPrompts.length;
    try {
      if (migratedNotes > 0) storage.setItem(notesStorageKey(uid, profileId), JSON.stringify(mergedNotes));
      if (migratedPrompts > 0) storage.setItem(promptsStorageKey(uid), JSON.stringify(mergedPrompts));
    } catch {
      // Écriture impossible : on ne supprime pas les anciennes clés dans ce cas.
      return { migratedNotes: 0, migratedPrompts: 0, purged: false };
    }
  }
  purgeLegacyNotesPrompts(storage);
  return { migratedNotes, migratedPrompts, purged: true };
}

export function writeLocalTombstones(storage: StorageLike, key: string, tombs: Tombstones): void {
  try {
    storage.setItem(key, JSON.stringify(tombs));
  } catch {}
}

// ---------------------------------------------------------------- hydratation (local + cloud)

export type CloudLoad =
  | { ok: true; data: Record<string, unknown> | null }
  | { ok: false; reason?: CloudLoadFailure };

/** Pourquoi le chargement cloud a échoué (pour un message utile, sans détail technique). */
export type CloudLoadFailure = 'firestore_disabled' | 'permission' | 'offline' | 'error';

/**
 * Classe une erreur Firestore. « API non activée / base inexistante » est un réglage du projet
 * Firebase (console Google Cloud), pas un problème de l'utilisateur ni de son réseau.
 */
export function classifyCloudLoadError(err: unknown): CloudLoadFailure {
  const e = err as { code?: unknown; message?: unknown } | null;
  const code = String(e?.code ?? '').toLowerCase();
  const msg = String(e?.message ?? err ?? '').toLowerCase();
  if (/has not been used|is disabled|service_disabled|api has not been|database .*does not exist|not_found.*database|firestore\.googleapis\.com/.test(msg)) {
    return 'firestore_disabled';
  }
  if (code.includes('permission-denied') || /missing or insufficient permissions/.test(msg)) return 'permission';
  if (code.includes('unavailable') || /offline|network|failed to fetch/.test(msg)) return 'offline';
  return 'error';
}

export interface HydrationResult {
  notes: NoteItem[];
  customPrompts: PromptWithTime[];
  notesTombstones: Tombstones;
  promptsTombstones: Tombstones;
  /** Faux => l'auto-synchro vers le cloud doit rester suspendue. */
  canPushToCloud: boolean;
  status: CloudSyncStatus;
}

/**
 * Fusionne l'état local du compte avec le document cloud.
 * Échec du chargement cloud : on garde le local tel quel et on interdit toute écriture cloud.
 * Pas de document cloud (nouveau compte) : le local est la référence et peut être poussé.
 */
export function hydrateWorkspace(local: LocalWorkspace, cloud: CloudLoad, now = Date.now()): HydrationResult {
  if (!cloud.ok) {
    return { ...local, canPushToCloud: false, status: { kind: 'load_failed', ...('reason' in cloud && cloud.reason ? { reason: cloud.reason } : {}) } };
  }
  const doc = cloud.data;
  if (!doc) {
    return { ...local, canPushToCloud: true, status: { kind: 'ok' } };
  }
  const docTime = toTime(doc.updatedAt);
  const notesTombstones = mergeTombstones(local.notesTombstones, normalizeTombstones(doc.notesDeleted), now);
  const promptsTombstones = mergeTombstones(local.promptsTombstones, normalizeTombstones(doc.promptsDeleted), now);
  const notes = mergeNotes(local.notes, normalizeNotes(doc.notes, docTime), notesTombstones);
  const customPrompts = mergeCustomPrompts(
    local.customPrompts,
    normalizeCustomPrompts(doc.prompts, docTime),
    promptsTombstones
  );
  return { notes, customPrompts, notesTombstones, promptsTombstones, canPushToCloud: true, status: { kind: 'ok' } };
}

// ---------------------------------------------------------------- écriture cloud

export function estimateDocBytes(data: unknown): number {
  try {
    const json = JSON.stringify(data) ?? '';
    return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(json).length : json.length;
  } catch {
    return 0;
  }
}

export function classifyDocSize(bytes: number): 'ok' | 'near_limit' | 'too_large' {
  if (bytes >= MAX_CLOUD_DOC_BYTES) return 'too_large';
  if (bytes >= CLOUD_DOC_WARN_BYTES) return 'near_limit';
  return 'ok';
}

export interface CloudSaveResult {
  ok: boolean;
  bytes: number;
  reason?: 'error' | 'too_large';
}

export function statusFromSave(result: CloudSaveResult): CloudSyncStatus {
  if (!result.ok) return { kind: 'save_failed', reason: result.reason ?? 'error' };
  if (classifyDocSize(result.bytes) === 'near_limit') return { kind: 'near_limit', bytes: result.bytes };
  return { kind: 'ok' };
}

/** Message discret en français pour la bannière de synchro (null = rien à afficher). */
export function syncStatusMessage(status: CloudSyncStatus): string | null {
  switch (status.kind) {
    case 'load_failed':
      if (status.reason === 'firestore_disabled') {
        return "Synchronisation cloud indisponible : l'application n'est pas reliée à la bonne base Firestore (base introuvable ou désactivée dans la configuration Firebase). Tes données restent sur cet appareil et sur le serveur, rien n'est écrasé.";
      }
      if (status.reason === 'offline') {
        return "Synchronisation cloud suspendue : connexion à la base en ligne impossible pour l'instant. Tes données restent sur cet appareil, rien n'est écrasé.";
      }
      return "Synchronisation cloud suspendue : impossible de charger tes données en ligne. Tes notes et prompts restent sur cet appareil et rien n'est écrasé.";
    case 'save_failed':
      return status.reason === 'too_large'
        ? "Enregistrement cloud impossible pour tes réglages et prompts (trop volumineux). Tes conversations et notes sont sauvegardées à part, et tout reste sur cet appareil."
        : "Enregistrement cloud échoué : tes modifications restent sur cet appareil et seront renvoyées à la prochaine modification.";
    case 'near_limit':
      return `Ton espace cloud approche la limite de 1 Mo (${Math.round((status.bytes / MAX_CLOUD_DOC_BYTES) * 100)} %). Tes conversations et notes ne sont pas concernées.`;
    default:
      return null;
  }
}

// ---------------------------------------------------------------- note par défaut

export const DEFAULT_NOTE_ID = 'n1';

export function makeDefaultNote(now = Date.now()): NoteItem {
  return {
    id: DEFAULT_NOTE_ID,
    title: 'Roadmap & Idées IA',
    content:
      '# Feuille de Route IA 2026\n\n- [x] Déployer Cockpit Multi-IA Pro\n- [x] Tester les pipelines d’agents multi-étapes (Analyste, Auditeur SecOps, Studio Omni-Canal, Startup)\n- [x] Grounding Web Google Search pour les pipelines\n- [x] Export des rapports complets en Markdown (.md)',
    updated: now,
  };
}

/** Si le compte n'a aucune note (et n'a pas supprimé la note d'accueil), on lui remet la note d'accueil. */
export function ensureDefaultNote(notes: NoteItem[], tombstones: Tombstones): NoteItem[] {
  if (notes.length > 0 || tombstones[DEFAULT_NOTE_ID] !== undefined) return notes;
  return [makeDefaultNote()];
}
