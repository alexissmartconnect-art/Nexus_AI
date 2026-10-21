import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ProjectMemory,
  createInitialSnapshot,
  normalizeProjectId,
  projectMemoryStorageKey,
  validateSnapshot,
  type StoragePort,
} from '../src/lib/projectMemory';

function makeStorage(): StoragePort & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
  };
}

describe('ProjectMemory — mémoire de projet locale et isolée', () => {
  it('normalise un identifiant en slug, sans chemin ou caractères ambigus', () => {
    assert.equal(normalizeProjectId('  Dépôt / Équipe #1  '), 'depot-equipe-1');
    assert.equal(normalizeProjectId('///'), 'default');
  });

  it('sépare la clé locale par compte et par projet', () => {
    const first = projectMemoryStorageKey('uid-a', 'repo-a');
    assert.notEqual(first, projectMemoryStorageKey('uid-b', 'repo-a'));
    assert.notEqual(first, projectMemoryStorageKey('uid-a', 'repo-b'));
    assert.equal(first, projectMemoryStorageKey('uid-a', 'repo-a'));
    assert.match(first, /^nexus_project_memory_v1:/);
  });

  it('persiste et recharge architecture, nom et entrées sans réseau', () => {
    const storage = makeStorage();
    const first = new ProjectMemory({ storage, ownerId: 'user-1', projectId: 'app-web', projectName: 'App Web', now: () => 1_800_000_000_000 });
    first.renameProject('Application Web');
    first.setArchitecture('# Architecture\nReact + API');
    first.recordDecision('Choix DB', 'Utiliser PostgreSQL.', ['architecture'], { files: ['src/db.ts'], intent: 'architecture' });
    first.recordError('Build TS', 'Le type X était manquant.', [], { statusCode: 500, errorCode: 'TS_MISSING' });

    const reloaded = new ProjectMemory({ storage, ownerId: 'user-1', projectId: 'app-web' });
    const snapshot = reloaded.getSnapshot();
    assert.equal(snapshot.projectName, 'Application Web');
    assert.equal(snapshot.projectId, 'app-web');
    assert.equal(snapshot.architecture, '# Architecture\nReact + API');
    assert.equal(snapshot.entries.length, 2);
    assert.equal(snapshot.entries[0].kind, 'error');
    assert.deepEqual(snapshot.entries[1].meta?.files, ['src/db.ts']);
    assert.equal(reloaded.persistenceStatus, 'local');
  });

  it('ne charge pas un snapshot associé à un autre identifiant de projet', () => {
    const storage = makeStorage();
    const key = projectMemoryStorageKey('user-1', 'repo-a');
    storage.setItem(key, JSON.stringify(createInitialSnapshot('repo-b', 'Autre projet')));
    const memory = new ProjectMemory({ storage, ownerId: 'user-1', projectId: 'repo-a' });
    assert.equal(memory.getSnapshot().projectId, 'repo-a');
    assert.equal(memory.getSnapshot().projectName, 'Mon projet');
  });

  it('filtre les entrées corrompues et ne conserve que les champs de métadonnées autorisés', () => {
    const snapshot = validateSnapshot({
      version: 1,
      projectId: 'Repo-X',
      projectName: 'X',
      architecture: 'A'.repeat(25_000),
      updatedAt: '2026-10-21T00:00:00.000Z',
      entries: [
        { id: 'ok', kind: 'audit', title: 'Audit', detail: 'Rapport', timestamp: '2026-10-20T12:00:00.000Z', tags: ['sec'], meta: { files: ['src/a.ts'], statusCode: 401, unknownSecret: 'must-not-survive' } },
        { id: 'bad', kind: 'unknown', title: 'Nope', detail: 'drop' },
        null,
      ],
    });
    assert.ok(snapshot);
    assert.equal(snapshot.projectId, 'repo-x');
    assert.equal(snapshot.architecture.length, 20_000);
    assert.equal(snapshot.entries.length, 1);
    assert.equal(snapshot.entries[0].meta?.statusCode, 401);
    assert.equal('unknownSecret' in (snapshot.entries[0].meta ?? {}), false);
    assert.equal(validateSnapshot({ version: 2 }), null);
  });

  it('borne le journal à 200 entrées et conserve les plus récentes', () => {
    const memory = new ProjectMemory({ storage: null, now: () => 100 });
    for (let i = 0; i < 205; i++) {
      memory.recordProgress(`Étape ${i}`, `Détail ${i}`, []);
    }
    const entries = memory.getSnapshot().entries;
    assert.equal(entries.length, 200);
    assert.equal(entries[0].title, 'Étape 204');
    assert.equal(entries[199].title, 'Étape 5');
    assert.equal(memory.persistenceStatus, 'memory_only');
  });

  it('signale une persistance indisponible sans perdre les données de la session', () => {
    const failingStorage: StoragePort = {
      getItem() { throw new Error('storage blocked'); },
      setItem() { throw new Error('quota exceeded'); },
    };
    const memory = new ProjectMemory({ storage: failingStorage });
    const snapshot = memory.recordError('Échec de build', 'TypeScript a échoué.');
    assert.equal(memory.persistenceStatus, 'memory_only');
    assert.equal(snapshot.entries[0].title, 'Échec de build');
  });

  it('renvoie des copies défensives et exporte un rapport Markdown explicite', () => {
    const memory = new ProjectMemory({ storage: null, projectId: 'test', projectName: 'Test' });
    memory.setArchitecture('# API\nExpress');
    memory.recordProgress('Route unifiée', 'POST /api/ai/run est documentée.', ['api']);
    const first = memory.getSnapshot();
    first.entries[0].tags.push('mutated');
    first.architecture = 'mutated';

    assert.deepEqual(memory.getSnapshot().entries[0].tags, ['api']);
    assert.equal(memory.getSnapshot().architecture, '# API\nExpress');
    const markdown = memory.exportMarkdown();
    assert.match(markdown, /# Mémoire de Projet — Test/);
    assert.match(markdown, /## Architecture/);
    assert.match(markdown, /## Progression/);
    assert.match(markdown, /Stockage local du navigateur/);
  });

  it('supprime une seule entrée et efface le journal sans supprimer l’architecture', () => {
    const memory = new ProjectMemory({ storage: null });
    memory.setArchitecture('# Conserver');
    memory.recordDecision('D1', 'Une décision.');
    memory.recordAudit('A1', 'Un audit.');
    const [audit, decision] = memory.getSnapshot().entries;
    memory.deleteEntry(audit.id);
    assert.deepEqual(memory.getSnapshot().entries.map((entry) => entry.id), [decision.id]);
    const cleared = memory.clear();
    assert.equal(cleared.entries.length, 0);
    assert.equal(cleared.architecture, '# Conserver');
  });
});
