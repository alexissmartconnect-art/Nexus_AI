import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyAntiInventionGuards } from '../src/lib/wildcard/guards';
import {
  loadLibrary,
  removeLibraryEntry,
  upsertLibraryEntry,
  wildcardLibraryKey,
} from '../src/lib/wildcard/library';
import { parseProfileDraft } from '../src/lib/wildcard/schema';

class MemoryStore {
  private map = new Map<string, string>();
  getItem(key: string) { return this.map.has(key) ? this.map.get(key)! : null; }
  setItem(key: string, value: string) { this.map.set(key, value); }
  removeItem(key: string) { this.map.delete(key); }
}

function profile(name: string) {
  return applyAntiInventionGuards(parseProfileDraft({
    mode: 'fictional',
    isFiction: true,
    identity: { fullName: name, occupation: 'Exploratrice' },
    synthesis: 'Fiction.',
  }, { mode: 'fictional', query: name, id: `id-${name}` }));
}

describe('Wild Card — isolation des bibliothèques par uid', () => {
  it('utilise une clé de stockage distincte par compte', () => {
    assert.equal(wildcardLibraryKey('uid-a'), 'cockpit_usr_uid-a_wildcard_library');
    assert.equal(wildcardLibraryKey('uid-b'), 'cockpit_usr_uid-b_wildcard_library');
    assert.equal(wildcardLibraryKey(null), 'cockpit_session_unauth_wildcard_library');
    assert.notEqual(wildcardLibraryKey('uid-a'), wildcardLibraryKey('uid-b'));
  });

  it('isole les profils : le compte B ne voit pas ceux du compte A', () => {
    const store = new MemoryStore();
    const a = upsertLibraryEntry('uid-a', [], profile('Lyra Voss'), store);
    assert.equal(a.length, 1);
    assert.equal(loadLibrary('uid-b', store).length, 0);
    assert.equal(loadLibrary('uid-a', store)[0].name, 'Lyra Voss');
    upsertLibraryEntry('uid-b', [], profile('Kael Myr'), store);
    assert.equal(loadLibrary('uid-a', store).length, 1);
    assert.equal(loadLibrary('uid-b', store)[0].name, 'Kael Myr');
  });

  it('supprime seulement dans le compte courant', () => {
    const store = new MemoryStore();
    let a = upsertLibraryEntry('uid-a', [], profile('Lyra Voss'), store);
    upsertLibraryEntry('uid-b', [], profile('Kael Myr'), store);
    a = removeLibraryEntry('uid-a', a, a[0].id, store);
    assert.equal(a.length, 0);
    assert.equal(loadLibrary('uid-b', store).length, 1);
  });
});
