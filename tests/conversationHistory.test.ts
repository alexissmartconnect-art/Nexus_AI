import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  conversationsScope,
  conversationsStorageKey,
  readAllLocalConversations,
  writeConversationsIfHydrated,
  GUEST_CONVERSATIONS_KEY,
} from '../src/lib/conversationStorage';
import { clearTransientStoragePreservingAccount } from '../src/lib/userStorageKeys';
import { mergeConversationSources } from '../src/lib/cloudLayout';

class Mem {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
const conv = (id: string, n: number) => ({ id, title: id, model: 'm', created: '2026-01-01', profileId: 'p1', messages: Array.from({ length: n }, (_, i) => ({ id: `${id}_${i}`, role: 'user', content: 'x' })) }) as any;
const UID = 'u1';
const KEY = conversationsStorageKey(UID, 'p1');

test('régression : le placeholder affiché pendant la connexion n\'écrase plus l\'historique local', () => {
  const st = new Mem();
  st.setItem(KEY, JSON.stringify([conv('a', 3), conv('b', 2)]));
  // Séquence de connexion : la portée est remise à null avant setCurrentUser, puis l'effet d'écriture tourne.
  const placeholder = [conv('conv_default', 0)];
  assert.equal(writeConversationsIfHydrated(st, KEY, null, placeholder), false);
  const local = readAllLocalConversations(st, UID, 'p1', UID);
  assert.deepEqual(local.map((c) => c.id), ['a', 'b']);
});

test('cloud en échec (Firestore désactivé) : les conversations locales restent affichées', () => {
  const st = new Mem();
  st.setItem(KEY, JSON.stringify([conv('a', 3)]));
  const local = readAllLocalConversations(st, UID, 'p1', UID);
  const shown = mergeConversationSources([[], []], local);
  assert.deepEqual(shown.map((c) => c.id), ['a']);
  assert.equal(writeConversationsIfHydrated(st, KEY, conversationsScope(UID), shown), true);
  assert.equal(JSON.parse(st.getItem(KEY)!).length, 1);
});

test('récupère les anciennes clés : autres profils du compte et session invité non vide du même navigateur', () => {
  const st = new Mem();
  st.setItem(KEY, JSON.stringify([conv('a', 1)]));
  st.setItem(conversationsStorageKey(UID, 'p2'), JSON.stringify([conv('a', 4), conv('c', 1)]));
  st.setItem(GUEST_CONVERSATIONS_KEY, JSON.stringify([conv('g', 2), conv('empty', 0)]));
  st.setItem(conversationsStorageKey('other', 'p1'), JSON.stringify([conv('x', 5)]));
  const ids = readAllLocalConversations(st, UID, 'p1', null).map((c) => c.id).sort();
  assert.deepEqual(ids, ['a', 'c', 'g']);
  const a = readAllLocalConversations(st, UID, 'p1', null).find((c) => c.id === 'a')!;
  assert.equal(a.messages.length, 4);
  // Navigateur d'un autre compte : la session invité n'est pas rattachée.
  assert.deepEqual(readAllLocalConversations(st, UID, 'p1', 'other').map((c) => c.id).sort(), ['a', 'c']);
  // Lecture seule : rien n'est supprimé.
  assert.equal(st.length, 4);
});

test('écriture limitée au compte hydraté (jamais dans la clé d\'un autre compte)', () => {
  const st = new Mem();
  assert.equal(writeConversationsIfHydrated(st, conversationsStorageKey('other', 'p1'), conversationsScope(UID), []), false);
  assert.equal(writeConversationsIfHydrated(st, GUEST_CONVERSATIONS_KEY, conversationsScope(UID), []), false);
  assert.equal(writeConversationsIfHydrated(st, conversationsStorageKey(UID, 'p2'), conversationsScope(UID), [conv('a', 1)]), true);
});

test('le reset d\'interface ne supprime pas l\'historique des conversations', () => {
  const st = new Mem();
  st.setItem(KEY, '[]');
  st.setItem(GUEST_CONVERSATIONS_KEY, '[]');
  st.setItem('cockpit_tmp_cache', '1');
  clearTransientStoragePreservingAccount(st as any);
  assert.ok(st.getItem(KEY) !== null && st.getItem(GUEST_CONVERSATIONS_KEY) !== null);
  assert.equal(st.getItem('cockpit_tmp_cache'), null);
});
