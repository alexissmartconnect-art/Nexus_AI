import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PendingStore, type ConfirmDecision } from '../../server/agent/confirmations';
import { generateImageTool } from '../../server/agent/tools/image';
import { buildRegistry } from '../../server/agent/tools';
import { decision, final, makeRunnerDeps, run, scriptedLlm } from './harness';

/** Suite 4 — confirmations liées à l’utilisateur, à l’exécution, expirantes et à usage unique. */
describe('mini-agent : confirmations', () => {
  const keepAlive = setInterval(() => {}, 1000); // les minuteries du magasin sont « unref » : on garde la boucle vivante pendant les tests
  after(() => clearInterval(keepAlive));

  it('liées à (uid, runId) : un autre utilisateur ou une autre exécution reçoit « introuvable »', async () => {
    const s = new PendingStore<ConfirmDecision>(60_000);
    const p = s.create({ uid: 'A', runId: 'r1', frozen: { tool: 'x' } });
    assert.equal(s.resolve('B', 'r1', p.id, { approve: true }), 'not_found');
    assert.equal(s.resolve('A', 'r2', p.id, { approve: true }), 'not_found');
    assert.equal(s.pendingCount(), 1, 'la tentative étrangère ne consomme rien');
    assert.equal(s.resolve('A', 'r1', p.id, { approve: true }), 'ok');
    assert.deepEqual(await p.wait, { approve: true });
  });

  it('usage unique : le rejeu est détecté', async () => {
    const s = new PendingStore<ConfirmDecision>(60_000);
    const p = s.create({ uid: 'A', runId: 'r1' });
    assert.equal(s.resolve('A', 'r1', p.id, { approve: false }), 'ok');
    assert.equal(s.resolve('A', 'r1', p.id, { approve: true }), 'replay');
    assert.deepEqual(await p.wait, { approve: false });
  });

  it('expiration : l’attente se termine en __timeout et la réponse tardive est « expired »', async () => {
    const s = new PendingStore<ConfirmDecision>(30);
    const p = s.create({ uid: 'A', runId: 'r1' });
    const r = await p.wait;
    assert.ok('__timeout' in r);
    assert.equal(s.resolve('A', 'r1', p.id, { approve: true }), 'expired');
  });

  it('identifiants imprévisibles (≥144 bits) et arguments gelés', () => {
    const s = new PendingStore<ConfirmDecision>(60_000);
    const ids = new Set(Array.from({ length: 50 }, () => s.create({ uid: 'A', runId: 'r', frozen: { a: { b: 1 } } }).id));
    assert.equal(ids.size, 50);
    for (const id of ids) assert.ok(id.length >= 24, id);
    const p = s.create({ uid: 'A', runId: 'r', frozen: { a: { b: 1 } } });
    assert.ok(Object.isFrozen(p.frozen));
  });

  it('cancelRun libère les attentes de cette exécution seulement', async () => {
    const s = new PendingStore<ConfirmDecision>(60_000);
    const a = s.create({ uid: 'A', runId: 'r1' });
    const b = s.create({ uid: 'A', runId: 'r2' });
    s.cancelRun('r1');
    assert.ok('__cancelled' in (await a.wait));
    assert.equal(s.pendingCount(), 1);
    s.cancelRun('r2');
    await b.wait;
  });

  it('image : aucun appel payant sans option, et même avec l’option si l’utilisateur refuse la carte', async () => {
    const urls: string[] = [];
    const fetchImpl = (async (u: any) => { urls.push(String(u)); return new Response('{}', { status: 500, headers: { 'content-type': 'application/json' } }); }) as unknown as typeof fetch;
    const keys = { agnesKey: 'agnes-test-key-123456', openrouterKey: 'sk-or-v1-test-key-0123456789' };
    const confirmations = new PendingStore<ConfirmDecision>(60_000);
    const registry = buildRegistry([generateImageTool]);

    // 1) pas d'option : aucune carte, aucun appel OpenRouter
    const d1 = makeRunnerDeps({ llm: scriptedLlm([decision('generate_image', { prompt: 'un chat roux' }), final('ok')]).llm, registry, keys, fetchImpl, confirmations });
    const r1 = await run(d1, 'image', ['generate_image']);
    assert.ok(!r1.events.some((e) => e.type === 'needs_confirmation'));
    assert.ok(!urls.some((u) => u.includes('openrouter')));

    // 2) option activée : carte avec coût ; refus => toujours aucun appel payant
    const d2 = makeRunnerDeps({ llm: scriptedLlm([decision('generate_image', { prompt: 'un chien noir' }), final('ok')]).llm, registry, keys, fetchImpl, confirmations });
    const r2 = await run(d2, 'image', ['generate_image'], {
      options: { paidFallback: true },
      onEvent: (e) => { if (e.type === 'needs_confirmation') setTimeout(() => confirmations.resolve('uid-A', 'run_test_000001', e.confirmId, { approve: false }), 0); },
    });
    const card = r2.events.find((e) => e.type === 'needs_confirmation') as any;
    assert.ok(card, 'carte de confirmation affichée');
    assert.equal(card.costEur, 0.04);
    assert.ok(!urls.some((u) => u.includes('openrouter')), 'aucun appel payant après refus');
  });
});
