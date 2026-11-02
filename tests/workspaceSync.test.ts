import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOUD_DOC_WARN_BYTES,
  LEGACY_NOTES_KEY,
  LEGACY_PROMPTS_KEY,
  MAX_CLOUD_DOC_BYTES,
  TOMBSTONE_TTL_MS,
  UNAUTH_NOTES_KEY,
  UNAUTH_PROMPTS_KEY,
  classifyDocSize,
  ensureDefaultNote,
  hydrateWorkspace,
  mergeCustomPrompts,
  mergeNotes,
  migrateLegacyNotesPrompts,
  normalizeCustomPrompts,
  normalizeNotes,
  notesStorageKey,
  notesTombstonesKey,
  promptsStorageKey,
  purgeLegacyNotesPrompts,
  readLocalWorkspace,
  recordDeletions,
  statusFromSave,
  syncStatusMessage,
  mergeTombstones,
} from '../src/lib/workspaceSync';
import type { NoteItem, PromptItem } from '../src/types';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string) {
    return this.map.has(k) ? (this.map.get(k) as string) : null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v));
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  keys() {
    return [...this.map.keys()];
  }
  dump() {
    return JSON.stringify([...this.map.entries()]);
  }
}

const note = (id: string, updated: number, title = id): NoteItem => ({ id, title, content: `contenu ${id}`, updated });
const prompt = (id: string, updatedAt: number): PromptItem & { updatedAt: number } => ({
  id,
  cat: 'custom',
  title: id,
  model: 'm',
  text: `texte ${id}`,
  isCustom: true,
  updatedAt,
});

describe('workspaceSync — persistance locale par utilisateur', () => {
  it('relit au démarrage les notes et prompts locaux du compte (note non perdue au rechargement)', () => {
    const st = new MemoryStorage();
    st.setItem(notesStorageKey('uidA', 'default'), JSON.stringify([note('n9', 5, 'ma note secrète'), note('n1', 1)]));
    st.setItem(promptsStorageKey('uidA'), JSON.stringify([prompt('prompt_1700000000000', 7)]));
    const ws = readLocalWorkspace(st, 'uidA', 'default');
    assert.deepEqual(ws.notes.map((n) => n.id), ['n9', 'n1']);
    assert.equal(ws.customPrompts[0].id, 'prompt_1700000000000');
  });

  it('ne garde que les prompts perso et ajoute updatedAt si absent (repli sur la date de l\'id)', () => {
    const out = normalizeCustomPrompts([
      { id: 'prompt_1700000000123', cat: 'custom', title: 'x', model: 'm', text: 't', isCustom: true },
      { id: 'def1', cat: 'code', title: 'défaut', model: 'm', text: 't' },
    ]);
    assert.equal(out.length, 1);
    assert.equal(out[0].updatedAt, 1700000000123);
  });

  it('normalise les notes (updated manquant => repli, doublons et éléments invalides ignorés)', () => {
    const out = normalizeNotes([{ id: 'a', title: 't', content: 'c' }, { id: 'a', title: 'doublon' }, null, { title: 'sans id' }], 42);
    assert.equal(out.length, 1);
    assert.equal(out[0].updated, 42);
  });

  it('un JSON local illisible est mis de côté, pas écrasé en silence', () => {
    const st = new MemoryStorage();
    st.setItem(notesStorageKey('uidA', 'default'), '{pas du json');
    const ws = readLocalWorkspace(st, 'uidA', 'default');
    assert.deepEqual(ws.notes, []);
    assert.equal(st.getItem(`${notesStorageKey('uidA', 'default')}__corrupt`), '{pas du json');
  });
});

describe('workspaceSync — isolation entre comptes', () => {
  it('deux comptes dans le même navigateur ne voient jamais les données de l\'autre', () => {
    const st = new MemoryStorage();
    st.setItem(notesStorageKey('uidA', 'default'), JSON.stringify([note('a1', 1, 'SECRET_A')]));
    st.setItem(promptsStorageKey('uidA'), JSON.stringify([prompt('prompt_1700000000001', 1)]));
    const b = readLocalWorkspace(st, 'uidB', 'default');
    assert.deepEqual(b.notes, []);
    assert.deepEqual(b.customPrompts, []);
  });

  it('anciennes clés : migrées seulement vers le dernier compte actif, puis supprimées (une seule fois)', () => {
    const st = new MemoryStorage();
    st.setItem(LEGACY_PROMPTS_KEY, JSON.stringify([prompt('prompt_1700000000002', 3)]));
    st.setItem(LEGACY_NOTES_KEY, JSON.stringify([note('legacy1', 3, 'ancienne note')]));
    const r = migrateLegacyNotesPrompts(st, 'uidA', 'default', 'uidA');
    assert.equal(r.migratedNotes, 1);
    assert.equal(r.migratedPrompts, 1);
    assert.equal(st.getItem(LEGACY_PROMPTS_KEY), null);
    assert.equal(st.getItem(LEGACY_NOTES_KEY), null);
    const a = readLocalWorkspace(st, 'uidA', 'default');
    assert.deepEqual(a.notes.map((n) => n.id), ['legacy1']);
    // seconde exécution : rien à migrer, rien ne change
    const again = migrateLegacyNotesPrompts(st, 'uidA', 'default', 'uidA');
    assert.equal(again.migratedNotes, 0);
    assert.equal(readLocalWorkspace(st, 'uidA', 'default').notes.length, 1);
  });

  it('anciennes clés d\'un autre compte (ou compte inconnu) : purgées, jamais copiées', () => {
    for (const last of ['uidA', null, undefined, '']) {
      const st = new MemoryStorage();
      st.setItem(LEGACY_PROMPTS_KEY, JSON.stringify([prompt('prompt_1700000000003', 3)]));
      st.setItem(LEGACY_NOTES_KEY, JSON.stringify([note('SECRET_A', 3)]));
      const r = migrateLegacyNotesPrompts(st, 'uidB', 'default', last as string | null);
      assert.equal(r.migratedNotes + r.migratedPrompts, 0);
      assert.ok(!st.dump().includes('SECRET_A'), 'plus aucune trace des données de A');
      assert.deepEqual(readLocalWorkspace(st, 'uidB', 'default').notes, []);
    }
  });

  it('les clés « invité » ne fuient jamais vers un compte connecté', () => {
    const st = new MemoryStorage();
    st.setItem(UNAUTH_NOTES_KEY, JSON.stringify([note('guest1', 9, 'SECRET_INVITE')]));
    st.setItem(UNAUTH_PROMPTS_KEY, JSON.stringify([prompt('prompt_1700000000004', 9)]));
    migrateLegacyNotesPrompts(st, 'uidA', 'default', 'uidA');
    assert.equal(st.getItem(UNAUTH_NOTES_KEY), null);
    assert.equal(st.getItem(UNAUTH_PROMPTS_KEY), null);
    const a = readLocalWorkspace(st, 'uidA', 'default');
    assert.deepEqual(a.notes, []);
    assert.deepEqual(a.customPrompts, []);
  });

  it('migration : un élément supprimé (tombstone) du compte ne ressuscite pas depuis l\'ancienne clé', () => {
    const st = new MemoryStorage();
    st.setItem(notesTombstonesKey('uidA'), JSON.stringify({ legacy1: 10 }));
    st.setItem(LEGACY_NOTES_KEY, JSON.stringify([note('legacy1', 3)]));
    migrateLegacyNotesPrompts(st, 'uidA', 'default', 'uidA');
    assert.deepEqual(readLocalWorkspace(st, 'uidA', 'default').notes, []);
  });

  it('la purge (déconnexion) retire toutes les clés partagées mais pas les données du compte', () => {
    const st = new MemoryStorage();
    st.setItem(LEGACY_PROMPTS_KEY, '[]');
    st.setItem(LEGACY_NOTES_KEY, '[]');
    st.setItem(UNAUTH_NOTES_KEY, '[]');
    st.setItem(UNAUTH_PROMPTS_KEY, '[]');
    st.setItem(notesStorageKey('uidA', 'default'), JSON.stringify([note('a', 1)]));
    purgeLegacyNotesPrompts(st);
    assert.deepEqual(st.keys(), [notesStorageKey('uidA', 'default')]);
  });
});

describe('workspaceSync — échec cloud : jamais d\'écrasement', () => {
  const local = () => ({
    notes: [note('n_local', 100, 'ma note locale')],
    customPrompts: [prompt('prompt_1700000000005', 100)],
    notesTombstones: {},
    promptsTombstones: {},
  });

  it('erreur de chargement => local conservé, écriture cloud interdite, alerte en français', () => {
    const h = hydrateWorkspace(local(), { ok: false });
    assert.equal(h.canPushToCloud, false);
    assert.equal(h.status.kind, 'load_failed');
    assert.deepEqual(h.notes.map((n) => n.id), ['n_local']);
    assert.deepEqual(h.customPrompts.map((p) => p.id), ['prompt_1700000000005']);
    assert.match(syncStatusMessage(h.status) ?? '', /Synchronisation cloud suspendue/);
  });

  it('« pas de document » (nouveau compte) est différent d\'une erreur : on peut pousser', () => {
    const h = hydrateWorkspace(local(), { ok: true, data: null });
    assert.equal(h.canPushToCloud, true);
    assert.equal(h.status.kind, 'ok');
  });

  it('fusion par date : la version la plus récente gagne, aucun élément perdu', () => {
    const h = hydrateWorkspace(
      { notes: [note('x', 200, 'local récent'), note('l', 1)], customPrompts: [], notesTombstones: {}, promptsTombstones: {} },
      { ok: true, data: { notes: [note('x', 100, 'cloud ancien'), note('c', 5)], updatedAt: '2026-01-01T00:00:00.000Z' } }
    );
    const byId = Object.fromEntries(h.notes.map((n) => [n.id, n]));
    assert.equal(byId.x.title, 'local récent');
    assert.ok(byId.l && byId.c);
    assert.equal(h.notes.length, 3);

    const h2 = hydrateWorkspace(
      { notes: [note('x', 100, 'local ancien')], customPrompts: [], notesTombstones: {}, promptsTombstones: {} },
      { ok: true, data: { notes: [note('x', 300, 'cloud récent')] } }
    );
    assert.equal(h2.notes[0].title, 'cloud récent');
  });

  it('notes cloud sans date : updated reçoit la date du document (jamais « maintenant »)', () => {
    const h = hydrateWorkspace(
      { notes: [note('x', 10, 'local')], customPrompts: [], notesTombstones: {}, promptsTombstones: {} },
      { ok: true, data: { notes: [{ id: 'x', title: 'cloud sans date', content: '' }], updatedAt: '2026-05-01T00:00:00.000Z' } }
    );
    assert.equal(h.notes[0].title, 'cloud sans date'); // 2026 > 10
    assert.equal(h.notes[0].updated, Date.parse('2026-05-01T00:00:00.000Z'));
  });

  it('prompts : défauts ignorés côté cloud, prompts perso fusionnés des deux côtés', () => {
    const h = hydrateWorkspace(
      { notes: [], customPrompts: [prompt('prompt_1700000000006', 5)], notesTombstones: {}, promptsTombstones: {} },
      {
        ok: true,
        data: {
          prompts: [
            { id: 'def_old', cat: 'code', title: 'ancien défaut', model: 'm', text: 't' },
            prompt('prompt_1700000000007', 6),
          ],
        },
      }
    );
    assert.deepEqual(h.customPrompts.map((p) => p.id).sort(), ['prompt_1700000000006', 'prompt_1700000000007']);
  });
});

describe('workspaceSync — suppressions (tombstones)', () => {
  it('recordDeletions note les ids disparus avec la date, rien si rien n\'a disparu', () => {
    const before = [note('a', 1), note('b', 1)];
    const t0 = {};
    assert.equal(recordDeletions(before, before, t0, 50), t0);
    assert.deepEqual(recordDeletions(before, [], t0, 50), { a: 50, b: 50 });
  });

  it('« tout supprimer » se synchronise : l\'autre appareil ne ressuscite rien', () => {
    const now = Date.now();
    const tombs = recordDeletions([note('a', now - 5000), note('b', now - 5000)], [], {}, now);
    const h = hydrateWorkspace(
      { notes: [], customPrompts: [], notesTombstones: {}, promptsTombstones: {} },
      { ok: true, data: { notes: [note('a', now - 5000), note('b', now - 5000)], notesDeleted: tombs } }
    );
    assert.deepEqual(h.notes, []);
  });

  it('une modification postérieure à la suppression gagne (pas de perte)', () => {
    assert.deepEqual(mergeNotes([note('a', 2000)], [], { a: 1000 }).map((n) => n.id), ['a']);
    assert.deepEqual(mergeNotes([note('a', 500)], [], { a: 1000 }), []);
  });

  it('suppression de prompts perso : mêmes règles', () => {
    assert.deepEqual(mergeCustomPrompts([], [prompt('p1', 5)], { p1: 9 }), []);
    assert.equal(mergeCustomPrompts([prompt('p1', 12)], [prompt('p1', 5)], { p1: 9 }).length, 1);
  });

  it('les tombstones expirés sont élagués, les autres fusionnés au plus récent', () => {
    const now = 10 * TOMBSTONE_TTL_MS;
    const m = mergeTombstones({ old: now - TOMBSTONE_TTL_MS - 1, a: 5 + now - 100 }, { a: now - 10 }, now);
    assert.equal(m.old, undefined);
    assert.equal(m.a, now - 10);
  });

  it('la note d\'accueil n\'est remise que si le compte est vide et ne l\'a pas supprimée', () => {
    assert.equal(ensureDefaultNote([], {}).length, 1);
    assert.equal(ensureDefaultNote([], { n1: 5 }).length, 0);
    assert.equal(ensureDefaultNote([note('x', 1)], {}).length, 1);
  });
});

describe('workspaceSync — alertes de taille et d\'enregistrement', () => {
  it('classe la taille du document (ok / proche de 1 Mo / trop gros)', () => {
    assert.equal(classifyDocSize(1000), 'ok');
    assert.equal(classifyDocSize(CLOUD_DOC_WARN_BYTES), 'near_limit');
    assert.equal(classifyDocSize(MAX_CLOUD_DOC_BYTES), 'too_large');
  });

  it('statut après enregistrement : succès, échec, trop gros, proche de la limite', () => {
    assert.equal(statusFromSave({ ok: true, bytes: 10 }).kind, 'ok');
    assert.equal(statusFromSave({ ok: false, bytes: 10, reason: 'error' }).kind, 'save_failed');
    const big = statusFromSave({ ok: false, bytes: MAX_CLOUD_DOC_BYTES + 1, reason: 'too_large' });
    assert.match(syncStatusMessage(big) ?? '', /trop volumineux/);
    const near = statusFromSave({ ok: true, bytes: CLOUD_DOC_WARN_BYTES + 1 });
    assert.equal(near.kind, 'near_limit');
    assert.match(syncStatusMessage(near) ?? '', /approche la limite/);
    assert.equal(syncStatusMessage({ kind: 'ok' }), null);
  });
});
