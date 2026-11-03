/**
 * Changement de projet Firebase (gen-lang-client-0700027566 → AI LAPTEK) : un même compte Google
 * reçoit un NOUVEL uid. Les données locales (clés API, historique, notes, réglages…) sont rangées
 * sous des clés localStorage contenant l'uid : sans migration, elles semblent « disparaître ».
 *
 * Règles :
 *  - on ne migre que d'un ancien uid prouvé appartenir au MÊME e-mail sur CE navigateur
 *    (table e-mail → uid tenue ici, ou session Firebase de l'ancien projet encore en IndexedDB) ;
 *  - copie seulement : jamais d'écrasement d'une clé déjà présente pour le nouvel uid, jamais de suppression.
 */

export const UID_BY_EMAIL_KEY = 'cockpit_uids_by_email';
export const MIGRATED_FLAG_PREFIX = 'cockpit_uid_migrated:';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'key' | 'length'>;

const UID_RE = /^[A-Za-z0-9_-]{6,128}$/;
const norm = (email: string | null | undefined) => (email || '').trim().toLowerCase();

export function readUidsByEmail(storage: StorageLike): Record<string, string[]> {
  try {
    const raw = JSON.parse(storage.getItem(UID_BY_EMAIL_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

/** Mémorise uid ↔ e-mail (permet les migrations futures). */
export function rememberUidForEmail(storage: StorageLike, email: string | null | undefined, uid: string): void {
  const e = norm(email);
  if (!e || !UID_RE.test(uid)) return;
  const map = readUidsByEmail(storage);
  const list = Array.isArray(map[e]) ? map[e].filter((u) => typeof u === 'string') : [];
  if (!list.includes(uid)) list.push(uid);
  map[e] = list.slice(-8);
  try {
    storage.setItem(UID_BY_EMAIL_KEY, JSON.stringify(map));
  } catch {}
}

/** Copie toutes les entrées contenant `oldUid` vers la même clé avec `newUid`, sans rien écraser ni supprimer. */
export function copyUidScopedStorage(storage: StorageLike, oldUid: string, newUid: string): number {
  if (!UID_RE.test(oldUid) || !UID_RE.test(newUid) || oldUid === newUid) return 0;
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.includes(oldUid) && !k.startsWith(MIGRATED_FLAG_PREFIX)) keys.push(k);
  }
  let copied = 0;
  for (const k of keys) {
    const target = k.split(oldUid).join(newUid);
    if (storage.getItem(target) !== null) continue;
    const value = storage.getItem(k);
    if (value === null) continue;
    try {
      storage.setItem(target, value.split(oldUid).join(newUid));
      copied++;
    } catch {}
  }
  return copied;
}

/** Sessions Firebase persistées dans ce navigateur (tous projets) : [{ uid, email }]. */
export async function readPersistedFirebaseUsers(timeoutMs = 1500): Promise<Array<{ uid: string; email: string }>> {
  if (typeof indexedDB === 'undefined') return [];
  const work = new Promise<Array<{ uid: string; email: string }>>((resolve) => {
    try {
      const open = indexedDB.open('firebaseLocalStorageDb');
      open.onerror = () => resolve([]);
      open.onupgradeneeded = () => {
        // N'existait pas : on n'en crée pas le schéma.
        try { open.transaction?.abort(); } catch {}
        resolve([]);
      };
      open.onsuccess = () => {
        const db = open.result;
        try {
          if (!db.objectStoreNames.contains('firebaseLocalStorage')) { db.close(); resolve([]); return; }
          const req = db.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').getAll();
          req.onerror = () => { db.close(); resolve([]); };
          req.onsuccess = () => {
            const out: Array<{ uid: string; email: string }> = [];
            for (const row of (req.result || []) as Array<{ fbase_key?: string; value?: { uid?: string; email?: string } }>) {
              if (!String(row?.fbase_key || '').startsWith('firebase:authUser:')) continue;
              const uid = row.value?.uid;
              if (typeof uid === 'string' && UID_RE.test(uid)) out.push({ uid, email: norm(row.value?.email) });
            }
            db.close();
            resolve(out);
          };
        } catch { try { db.close(); } catch {} resolve([]); }
      };
    } catch { resolve([]); }
  });
  return Promise.race([work, new Promise<Array<{ uid: string; email: string }>>((r) => setTimeout(() => r([]), timeoutMs))]);
}

/**
 * Ancien(s) uid du même e-mail → nouvel uid. Idempotent (drapeau par couple), copie seule.
 * Retourne les uid migrés.
 */
export async function migrateLocalDataToNewUid(
  storage: StorageLike,
  user: { uid: string; email?: string | null },
  persistedUsers: Array<{ uid: string; email: string }> | null = null,
): Promise<string[]> {
  const email = norm(user.email);
  if (!email || !UID_RE.test(user.uid)) return [];
  const candidates = new Set<string>(readUidsByEmail(storage)[email] || []);
  for (const p of persistedUsers ?? (await readPersistedFirebaseUsers())) if (p.email === email) candidates.add(p.uid);
  candidates.delete(user.uid);
  const migrated: string[] = [];
  for (const oldUid of candidates) {
    const flag = `${MIGRATED_FLAG_PREFIX}${oldUid}>${user.uid}`;
    if (storage.getItem(flag)) continue;
    copyUidScopedStorage(storage, oldUid, user.uid);
    try { storage.setItem(flag, new Date().toISOString()); } catch {}
    migrated.push(oldUid);
  }
  rememberUidForEmail(storage, email, user.uid);
  return migrated;
}
