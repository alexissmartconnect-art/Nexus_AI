import { test } from 'node:test';
import assert from 'node:assert/strict';

// Le 402 « payant » n'arrive qu'en FIN de cascade serveur : l'alerte s'ouvre alors, une seule à la fois,
// et le rejeu est épinglé sur le modèle chiffré (une requête, pas une nouvelle cascade).
test('alerte de coût : une à la fois, rejeu épinglé sur le modèle chiffré', async () => {
  const body402 = { code: 'PAID_CONFIRMATION_REQUIRED', paid: { quote: { modelId: 'text:openai/gpt-4o-mini', message: 'payant' }, confirmToken: 't' } };
  const calls: any[] = [];
  (globalThis as any).window = {
    fetch: async (_u: string, init: any) => {
      const b = JSON.parse(init.body);
      calls.push(b);
      return b.paidConfirmToken === undefined
        ? new Response(JSON.stringify(body402), { status: 402 })
        : new Response('{"text":"ok"}', { status: 200 });
    },
  };
  const m = await import('../src/lib/costGuardClient');
  let open = 0;
  let maxOpen = 0;
  m.setCostPrompter(async () => {
    open++;
    maxOpen = Math.max(maxOpen, open);
    assert.equal(m.isCostPromptOpen(), true);
    await new Promise((r) => setTimeout(r, 20));
    open--;
    return { proceed: true };
  });
  m.installPaidTextConfirmFetch();
  const f = (globalThis as any).window.fetch;
  const body = JSON.stringify({ messages: [{ role: 'user', content: 'x' }] });
  const [a, b] = await Promise.all([f('/api/ai/run', { method: 'POST', body }), f('/api/ai/run', { method: 'POST', body })]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(maxOpen, 1, 'deux alertes affichées en même temps');
  assert.equal(m.isCostPromptOpen(), false);
  const replays = calls.filter((c) => c.paidConfirmToken);
  assert.equal(replays.length, 2);
  for (const r of replays) {
    assert.equal(r.provider, 'openai');
    assert.equal(r.model, 'gpt-4o-mini');
    assert.equal(r.pinnedOnly, true);
  }
  assert.deepEqual(m.paidTargetFromQuote('text:openrouter/meta/llama:free'), { provider: 'openrouter', model: 'meta/llama:free' });
  assert.equal(m.paidTargetFromQuote('video:x'), null);
});
