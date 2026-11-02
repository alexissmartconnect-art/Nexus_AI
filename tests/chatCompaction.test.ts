import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  compactHistory, createBrowserCompactionStore, createFreeSummarizer, toTranscript,
  type CompactionEntry, type CompactionStore, type Summarizer,
} from '../src/lib/chatCompaction';
import type { Message } from '../src/types';

const conv = (n: number, prefix = 'm'): Message[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, role: i % 2 ? 'assistant' : 'user', content: `message ${i}` }) as Message);

function memStore(): CompactionStore & { map: Map<string, CompactionEntry> } {
  const map = new Map<string, CompactionEntry>();
  return { map, get: (k) => map.get(k), set: (k, v) => void map.set(k, v) };
}

function spySummarizer(text = 'RÉSUMÉ') {
  const calls: Parameters<Summarizer>[0][] = [];
  const fn: Summarizer = async (input) => { calls.push(input); return text; };
  return { fn, calls };
}

const cfg = { messageThreshold: 10, tokenThreshold: 1_000_000, keepRecent: 4, refreshBatch: 4 };

describe('compactage de l’historique du chat', () => {
  it('sous le seuil : historique inchangé, aucun appel au modèle', async () => {
    const s = spySummarizer();
    const msgs = conv(6);
    const r = await compactHistory({ userId: 'u1', conversationId: 'c1', messages: msgs, summarize: s.fn, store: memStore(), config: cfg });
    assert.equal(r.compacted, false);
    assert.equal(r.messages, msgs);
    assert.equal(s.calls.length, 0);
  });

  it('au-delà du seuil : anciens tours résumés, N derniers intacts, résumé dans le prompt système', async () => {
    const s = spySummarizer('- Le code secret est 4721');
    const msgs = conv(14);
    const r = await compactHistory({ userId: 'u1', conversationId: 'c1', messages: msgs, summarize: s.fn, store: memStore(), config: cfg });
    assert.equal(r.status, 'refreshed');
    assert.deepEqual(r.messages.map((m) => m.id), ['m10', 'm11', 'm12', 'm13']);
    assert.match(r.summaryBlock, /4721/);
    assert.match(s.calls[0].transcript, /message 0/);
    assert.doesNotMatch(s.calls[0].transcript, /message 10/);
  });

  it('se déclenche aussi sur le volume estimé de tokens', async () => {
    const s = spySummarizer();
    const msgs = conv(8).map((m) => ({ ...m, content: 'x'.repeat(4000) }));
    const r = await compactHistory({ userId: 'u1', conversationId: 'c1', messages: msgs, summarize: s.fn, store: memStore(), config: { ...cfg, messageThreshold: 100, tokenThreshold: 5000 } });
    assert.equal(r.compacted, true);
  });

  it('le message conservé le plus ancien est un message utilisateur', async () => {
    const s = spySummarizer();
    const r = await compactHistory({ userId: 'u1', conversationId: 'c1', messages: conv(15), summarize: s.fn, store: memStore(), config: cfg });
    assert.equal(r.messages[0].role, 'user');
  });

  it('cache : pas de recalcul au message suivant, recalcul incrémental par lot', async () => {
    const s = spySummarizer('R1');
    const store = memStore();
    const base = conv(14);
    await compactHistory({ userId: 'u1', conversationId: 'c1', messages: base, summarize: s.fn, store, config: cfg });
    const next = conv(16);
    const r2 = await compactHistory({ userId: 'u1', conversationId: 'c1', messages: next, summarize: s.fn, store, config: cfg });
    assert.equal(s.calls.length, 1);
    assert.equal(r2.status, 'cached');
    // Messages anciens pas encore résumés : envoyés bruts, rien n'est perdu.
    assert.deepEqual(r2.messages.map((m) => m.id), ['m10', 'm11', 'm12', 'm13', 'm14', 'm15']);
    const r3 = await compactHistory({ userId: 'u1', conversationId: 'c1', messages: conv(20), summarize: s.fn, store, config: cfg });
    assert.equal(r3.status, 'refreshed');
    assert.equal(s.calls.length, 2);
    assert.equal(s.calls[1].previousSummary, 'R1');
    assert.doesNotMatch(s.calls[1].transcript, /message 3\b/);
  });

  it('cache invalidé si un ancien message est modifié', async () => {
    const s = spySummarizer();
    const store = memStore();
    await compactHistory({ userId: 'u1', conversationId: 'c1', messages: conv(14), summarize: s.fn, store, config: cfg });
    const edited = conv(15);
    edited[2] = { ...edited[2], content: 'modifié' };
    await compactHistory({ userId: 'u1', conversationId: 'c1', messages: edited, summarize: s.fn, store, config: cfg });
    assert.equal(s.calls.length, 2);
    assert.equal(s.calls[1].previousSummary, undefined);
  });

  it('isolation : le résumé d’un utilisateur ne sert jamais à un autre', async () => {
    const store = memStore();
    const a = spySummarizer('secret de A');
    await compactHistory({ userId: 'A', conversationId: 'c1', messages: conv(14), summarize: a.fn, store, config: cfg });
    const b = spySummarizer('B');
    const r = await compactHistory({ userId: 'B', conversationId: 'c1', messages: conv(14), summarize: b.fn, store, config: cfg });
    assert.equal(b.calls.length, 1);
    assert.doesNotMatch(r.summaryBlock, /secret de A/);
  });

  it('stockage navigateur cloisonné par utilisateur', () => {
    const data = new Map<string, string>();
    (globalThis as any).localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    try {
      const sa = createBrowserCompactionStore('A');
      sa.set('A::c1', { coveredUntilId: 'x', coveredCount: 1, fingerprint: 'f', summary: 'A', updatedAt: 1 });
      sa.set('B::c1', { coveredUntilId: 'x', coveredCount: 1, fingerprint: 'f', summary: 'intrus', updatedAt: 1 });
      const sb = createBrowserCompactionStore('B');
      assert.equal(sb.get('A::c1'), undefined);
      assert.equal(sb.get('B::c1'), undefined);
      assert.equal(createBrowserCompactionStore('A').get('A::c1')?.summary, 'A');
    } finally {
      delete (globalThis as any).localStorage;
    }
  });

  it('repli : un échec du résumé ne casse pas le chat (historique complet)', async () => {
    const failing: Summarizer = async () => { throw new Error('429'); };
    const msgs = conv(14);
    const r = await compactHistory({ userId: 'u1', conversationId: 'c1', messages: msgs, summarize: failing, store: memStore(), config: cfg });
    assert.equal(r.status, 'failed');
    assert.equal(r.messages, msgs);
    assert.equal(r.summaryBlock, '');
  });

  it('conversation locale (Ollama) : jamais résumée dans le cloud', async () => {
    const s = spySummarizer();
    const r = await compactHistory({ userId: 'u1', conversationId: 'c1', messages: conv(14), summarize: s.fn, store: memStore(), config: cfg, localOnly: true });
    assert.equal(r.status, 'skipped-local');
    assert.equal(s.calls.length, 0);
  });

  it('la transcription garde les noms des pièces jointes', () => {
    const t = toTranscript([{ id: '1', role: 'user', content: 'voici', attachments: [{ name: 'devis-2026.pdf' } as any] } as Message]);
    assert.match(t, /devis-2026\.pdf/);
  });

  it('résumeur : strategy FREE uniquement, sans jeton payant, réponse payante écartée', async () => {
    let body: any;
    const ok = createFreeSummarizer((async (_u: any, init: any) => { body = JSON.parse(init.body); return new Response(JSON.stringify({ text: 'ok', tier: 'free', costEur: 0 }), { status: 200 }); }) as any);
    assert.equal(await ok({ transcript: 't' }), 'ok');
    assert.equal(body.strategy, 'FREE');
    assert.equal(body.provider, undefined);
    assert.equal(body.paidConfirmToken, undefined);
    const paid = createFreeSummarizer((async () => new Response(JSON.stringify({ text: 'x', tier: 'paid', costEur: 0.01 }), { status: 200 })) as any);
    await assert.rejects(paid({ transcript: 't' }));
    const err402 = createFreeSummarizer((async () => new Response(JSON.stringify({ error: 'PAID_CONFIRMATION_REQUIRED' }), { status: 402 })) as any);
    await assert.rejects(err402({ transcript: 't' }));
  });

  it('OrchestratorView envoie l’historique compacté au modèle (flux et repli)', () => {
    const src = readFileSync('src/components/OrchestratorView.tsx', 'utf8');
    assert.match(src, /compactHistory\(/);
    assert.match(src, /modelMessages,\s*\n\s*apiKeys,\s*\n\s*modelSystemPrompt/);
    assert.match(src, /messages: modelMessages,/);
  });
});
