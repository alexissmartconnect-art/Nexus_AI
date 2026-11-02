import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSplitSync,
  loadConversationsParts,
  loadNotesParts,
  mergeConversationSources,
  workspaceDocPayload,
  type CloudStore,
} from '../src/lib/cloudLayout';
import { estimateDocBytes, MAX_CLOUD_DOC_BYTES } from '../src/lib/workspaceSync';
import type { Conversation, NoteItem } from '../src/types';

/** Faux Firestore : refuse tout document > 1 Mio et applique l'isolation par uid comme les règles. */
function memoryStore(authUid: () => string) {
  const docs = new Map<string, Record<string, any>>();
  const key = (p: string[]) => p.join('/');
  const guard = (p: string[]) => {
    if (p[0] !== 'users' || p[1] !== authUid()) throw new Error('permission-denied');
  };
  const store: CloudStore = {
    async get(p) { guard(p); return docs.get(key(p)) ?? null; },
    async set(p, data, opts) {
      guard(p);
      const next = { ...(opts?.merge ? docs.get(key(p)) || {} : {}), ...JSON.parse(JSON.stringify(data)) };
      for (const f of opts?.deleteFields || []) delete next[f];
      if (estimateDocBytes(next) >= MAX_CLOUD_DOC_BYTES) throw new Error('too large');
      docs.set(key(p), next);
    },
    async delete(p) { guard(p); docs.delete(key(p)); },
    async list(p) {
      guard(p);
      const pre = key(p) + '/';
      return [...docs.entries()]
        .filter(([k]) => k.startsWith(pre) && !k.slice(pre.length).includes('/'))
        .map(([k, v]) => [k.slice(pre.length), v] as [string, Record<string, any>]);
    },
  };
  return { store, docs };
}

const bigText = (n: number) => 'é'.repeat(n);
const dataUrl = 'data:image/png;base64,' + 'A'.repeat(400_000);

function bigConversation(id: string): Conversation {
  return {
    id, title: 'Longue', model: 'm', created: '2026-01-01', profileId: 'p',
    messages: Array.from({ length: 60 }, (_, i) => ({
      id: `${id}_m${i}`, role: i % 2 ? 'assistant' : 'user', content: bigText(30_000) + i,
      timestamp: new Date(2026, 0, 1, 0, i).toISOString(),
      ...(i === 0 ? { attachments: [{ name: 'photo.png', type: 'image/png', size: 3, dataUrl }] } : {}),
    })) as any,
  };
}

describe('stockage cloud découpé (fini la limite de 1 Mo)', () => {
  it('sauvegarde et recharge sans perte un espace de plusieurs Mo', async () => {
    const { store, docs } = memoryStore(() => 'alice');
    const sync = createSplitSync(store);
    const convs = [bigConversation('c1'), bigConversation('c2')];
    const notes: NoteItem[] = [{ id: 'n1', title: 'énorme', content: bigText(1_500_000), updated: 1 }];
    assert.ok(estimateDocBytes({ convs, notes }) > 5 * MAX_CLOUD_DOC_BYTES);
    const res = await sync('alice', { conversations: convs, notes });
    assert.equal(res.ok, true);
    for (const v of docs.values()) assert.ok(estimateDocBytes(v) < MAX_CLOUD_DOC_BYTES);
    // Aucun base64 au cloud.
    assert.ok(![...docs.values()].some((v) => JSON.stringify(v).includes('base64')));

    const loaded = await loadConversationsParts(store, 'alice');
    assert.equal(loaded.length, 2);
    const c1 = loaded.find((c) => c.id === 'c1')!;
    assert.equal(c1.messages.length, 60);
    assert.deepEqual(c1.messages.map((m) => m.content), convs[0].messages.map((m) => m.content));
    const n = await loadNotesParts(store, 'alice');
    assert.equal(n[0].content, notes[0].content);

    // Rechargement sur l'appareil : la pièce jointe locale est réinjectée.
    const merged = mergeConversationSources([loaded], convs);
    assert.equal(merged.find((c) => c.id === 'c1')!.messages[0].attachments![0].dataUrl, dataUrl);
  });

  it('un message unique plus gros que 1 Mo est découpé puis recollé', async () => {
    const { store } = memoryStore(() => 'alice');
    const conv: Conversation = { id: 'x', title: 't', model: 'm', created: '', profileId: 'p',
      messages: [{ id: 'm', role: 'assistant', content: bigText(900_000) }] };
    assert.equal((await createSplitSync(store)('alice', { conversations: [conv] })).ok, true);
    const [back] = await loadConversationsParts(store, 'alice');
    assert.equal(back.messages.length, 1);
    assert.equal(back.messages[0].content, conv.messages[0].content);
  });

  it("migre l'ancien document unique sans perte puis retire ses champs lourds", async () => {
    const { store, docs } = memoryStore(() => 'alice');
    const legacy = [{ id: 'old', title: 'ancienne', model: 'm', created: '', profileId: 'p', messages: [{ id: 'a', role: 'user', content: 'salut' }] }] as Conversation[];
    docs.set('users/alice/data/workspace', { conversations: legacy, notes: [{ id: 'n', title: 'x', content: 'y', updated: 1 }], prompts: [{ id: 'p1' }] });
    const fromCloud = await loadConversationsParts(store, 'alice');
    const all = mergeConversationSources([fromCloud, legacy], []);
    assert.equal(all.length, 1);
    const res = await createSplitSync(store)('alice', { conversations: all, notes: [{ id: 'n', title: 'x', content: 'y', updated: 1 }] });
    assert.equal(res.ok, true);
    const ws = docs.get('users/alice/data/workspace')!;
    assert.equal(ws.conversations, undefined);
    assert.equal(ws.notes, undefined);
    assert.deepEqual(ws.prompts, [{ id: 'p1' }]);
    assert.equal((await loadConversationsParts(store, 'alice'))[0].messages[0].content, 'salut');
  });

  it("n'efface pas l'ancien document si l'écriture individuelle échoue", async () => {
    const { store, docs } = memoryStore(() => 'alice');
    docs.set('users/alice/data/workspace', { conversations: [{ id: 'k' }] });
    const failing: CloudStore = { ...store, set: async (p, d, o) => { if (p[2] === 'conversations') throw new Error('offline'); return store.set(p, d, o); } };
    const res = await createSplitSync(failing)('alice', { conversations: [bigConversation('k')] });
    assert.equal(res.ok, false);
    assert.ok(docs.get('users/alice/data/workspace')!.conversations);
  });

  it('isolation : un compte ne peut ni lire ni écrire chez un autre', async () => {
    let who = 'alice';
    const { store } = memoryStore(() => who);
    await createSplitSync(store)('alice', { conversations: [bigConversation('secret')] });
    who = 'bob';
    await assert.rejects(loadConversationsParts(store, 'alice'));
    const res = await createSplitSync(store)('alice', { conversations: [bigConversation('pirate')] });
    assert.equal(res.ok, false);
    assert.deepEqual(await loadConversationsParts(store, 'bob'), []);
  });

  it("le document unique n'embarque plus conversations ni notes", () => {
    assert.deepEqual(workspaceDocPayload({ conversations: [1], notes: [2], prompts: [3] }), { prompts: [3] });
  });
});
