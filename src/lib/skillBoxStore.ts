/**
 * Boîte à skills — stockage côté navigateur.
 *
 * Même modèle que les notes et les méthodes : copie locale PAR COMPTE (`cockpit_usr_<uid>_skill_box`),
 * copie serveur chiffrée par uid (`/api/skills`) pour les comptes connectés, repli purement local en invité
 * (`cockpit_session_unauth_skill_box`). Aucune lecture croisée entre comptes.
 * Suppressions : une pierre tombale locale empêche un skill supprimé de revenir lors de la synchronisation.
 */
import { ID_TOKEN_HEADER, getServerIdToken } from './serverIdentity';
import { getUserStorageKey } from './userStorageKeys';
import { MAX_SKILLS, exportSkillsJson, newSkillId, parseSkillsImport, sanitizeSkill, sanitizeSkillList, type SkillBoxItem } from './skillBoxCore';

export const SKILLS_CHANGED_EVENT = 'nexus:skills_changed';

export const skillBoxKey = (uid: string | null | undefined) => getUserStorageKey(uid, 'skill_box');
const deletedKey = (uid: string | null | undefined) => getUserStorageKey(uid, 'skill_box_deleted');

export interface SkillBoxDeps {
  storage?: Storage | null;
  fetchImpl?: typeof fetch;
  /** Jeton Firebase (en-tête `x-id-token`) ; absent en invité. */
  getToken?: () => Promise<string>;
  now?: () => number;
}

function storageOf(deps?: SkillBoxDeps): Storage | null {
  if (deps?.storage !== undefined) return deps.storage;
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

function readJson<T>(st: Storage | null, key: string, fallback: T): T {
  try {
    const raw = st?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}

export function loadLocalSkills(uid: string | null | undefined, deps?: SkillBoxDeps): SkillBoxItem[] {
  return sanitizeSkillList(readJson<unknown[]>(storageOf(deps), skillBoxKey(uid), [])).skills;
}

function writeLocal(uid: string | null | undefined, skills: SkillBoxItem[], deps?: SkillBoxDeps): void {
  try { storageOf(deps)?.setItem(skillBoxKey(uid), JSON.stringify(skills)); } catch { /* quota : la copie serveur reste */ }
}

const readDeleted = (uid: string | null | undefined, deps?: SkillBoxDeps) => readJson<Record<string, number>>(storageOf(deps), deletedKey(uid), {});
function writeDeleted(uid: string | null | undefined, map: Record<string, number>, deps?: SkillBoxDeps): void {
  const entries = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 500);
  try { storageOf(deps)?.setItem(deletedKey(uid), JSON.stringify(Object.fromEntries(entries))); } catch { /* ignoré */ }
}

function notify(uid: string | null | undefined): void {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SKILLS_CHANGED_EVENT, { detail: { uid: uid ?? null } }));
  } catch { /* hors navigateur */ }
}

async function headers(uid: string, deps?: SkillBoxDeps): Promise<Record<string, string>> {
  const h: Record<string, string> = { 'Content-Type': 'application/json', 'x-account-uid': uid };
  try {
    const token = deps?.getToken ? await deps.getToken() : await getServerIdToken();
    if (token) h[ID_TOKEN_HEADER] = token;
  } catch { /* sans jeton : le serveur refusera, la copie locale reste */ }
  return h;
}

async function remote(uid: string, method: 'GET' | 'PUT' | 'DELETE', path: string, body: unknown, deps?: SkillBoxDeps): Promise<Record<string, unknown> | null> {
  const f = deps?.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!f) return null;
  try {
    const res = await f(path, { method, headers: await headers(uid, deps), ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    return data?.ok ? data : null;
  } catch { return null; }
}

/** Liste locale d'abord (instantanée) ; pour un compte connecté, fusionne ensuite avec le serveur (le plus récent gagne). */
export async function syncSkills(uid: string | null | undefined, deps?: SkillBoxDeps): Promise<SkillBoxItem[]> {
  const local = loadLocalSkills(uid, deps);
  if (!uid) return local;
  const data = await remote(uid, 'GET', '/api/skills', undefined, deps);
  if (!data || !Array.isArray(data.skills)) return local;
  const server = sanitizeSkillList(data.skills).skills;
  const deleted = readDeleted(uid, deps);
  const byId = new Map<string, SkillBoxItem>();
  for (const s of server) byId.set(s.id, s);
  const toPush: SkillBoxItem[] = [];
  for (const s of local) {
    const other = byId.get(s.id);
    if (!other || other.updatedAt < s.updatedAt) { byId.set(s.id, s); toPush.push(s); }
  }
  const toDelete: string[] = [];
  for (const [id, ts] of Object.entries(deleted)) {
    const s = byId.get(id);
    if (s && s.updatedAt <= ts) { byId.delete(id); toDelete.push(id); }
  }
  const merged = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_SKILLS);
  writeLocal(uid, merged, deps);
  await Promise.all([
    ...toPush.filter((s) => merged.some((m) => m.id === s.id)).map((s) => remote(uid, 'PUT', `/api/skills/${encodeURIComponent(s.id)}`, { skill: s }, deps)),
    ...toDelete.map((id) => remote(uid, 'DELETE', `/api/skills/${encodeURIComponent(id)}`, undefined, deps)),
  ]);
  notify(uid);
  return merged;
}

export interface SaveSkillResult { ok: boolean; skill?: SkillBoxItem; masked: number; error?: string; synced: boolean }

/** Enregistre (création ou modification) : local tout de suite, serveur ensuite si le compte est connecté. */
export async function saveSkill(uid: string | null | undefined, raw: Partial<SkillBoxItem>, deps?: SkillBoxDeps): Promise<SaveSkillResult> {
  const now = deps?.now?.() ?? Date.now();
  const existing = loadLocalSkills(uid, deps);
  const prev = raw.id ? existing.find((s) => s.id === raw.id) : undefined;
  const clean = sanitizeSkill({ ...prev, ...raw, id: raw.id ?? newSkillId(), createdAt: prev?.createdAt ?? now, updatedAt: now }, now);
  if (!clean) return { ok: false, masked: 0, synced: false, error: 'Donne au moins un nom et une consigne.' };
  if (!prev && existing.length >= MAX_SKILLS) return { ok: false, masked: 0, synced: false, error: `Boîte pleine : ${MAX_SKILLS} skills au maximum.` };
  const next = [clean.skill, ...existing.filter((s) => s.id !== clean.skill.id)];
  writeLocal(uid, next, deps);
  const del = readDeleted(uid, deps);
  if (del[clean.skill.id]) { delete del[clean.skill.id]; writeDeleted(uid, del, deps); }
  let synced = !uid;
  if (uid) synced = Boolean(await remote(uid, 'PUT', `/api/skills/${encodeURIComponent(clean.skill.id)}`, { skill: clean.skill }, deps));
  notify(uid);
  return { ok: true, skill: clean.skill, masked: clean.masked, synced };
}

export async function deleteSkill(uid: string | null | undefined, id: string, deps?: SkillBoxDeps): Promise<boolean> {
  const now = deps?.now?.() ?? Date.now();
  const existing = loadLocalSkills(uid, deps);
  if (!existing.some((s) => s.id === id)) return false;
  writeLocal(uid, existing.filter((s) => s.id !== id), deps);
  writeDeleted(uid, { ...readDeleted(uid, deps), [id]: now }, deps);
  if (uid) await remote(uid, 'DELETE', `/api/skills/${encodeURIComponent(id)}`, undefined, deps);
  notify(uid);
  return true;
}

/** Une utilisation compte pour les tris (« récemment utilisés »). */
export async function markSkillUsed(uid: string | null | undefined, id: string, deps?: SkillBoxDeps): Promise<void> {
  const skill = loadLocalSkills(uid, deps).find((s) => s.id === id);
  if (!skill) return;
  const now = deps?.now?.() ?? Date.now();
  await saveSkill(uid, { ...skill, usedCount: skill.usedCount + 1, lastUsedAt: now }, deps);
}

export function exportLocalSkills(uid: string | null | undefined, deps?: SkillBoxDeps): string {
  return exportSkillsJson(loadLocalSkills(uid, deps), deps?.now?.());
}

export async function importSkills(uid: string | null | undefined, text: string, deps?: SkillBoxDeps): Promise<{ ok: boolean; added: number; masked: number; skipped: number; error?: string }> {
  const parsed = parseSkillsImport(text, deps?.now?.());
  if ('error' in parsed) return { ok: false, added: 0, masked: 0, skipped: 0, error: parsed.error };
  const room = MAX_SKILLS - loadLocalSkills(uid, deps).length;
  let added = 0;
  for (const s of parsed.skills.slice(0, Math.max(0, room))) {
    const r = await saveSkill(uid, s, deps);
    if (r.ok) added += 1;
  }
  return { ok: true, added, masked: parsed.masked, skipped: parsed.skipped + (parsed.skills.length - added) };
}
