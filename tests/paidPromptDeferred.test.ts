import { test } from 'node:test';
import assert from 'node:assert/strict';

test('402 payant différé pendant la cascade gratuite : aucune alerte, compté ; alerte hors cascade', async () => {
  const body402 = { code: 'PAID_CONFIRMATION_REQUIRED', paid: { quote: { message: 'payant' }, confirmToken: 't' } };
  const calls: any[] = [];
  (globalThis as any).window = {
    fetch: async (_u: string, init: any) => {
      calls.push(JSON.parse(init.body));
      return calls.length === 1 || JSON.parse(init.body).paidConfirmToken === undefined
        ? new Response(JSON.stringify(body402), { status: 402 })
        : new Response('{"text":"ok"}', { status: 200 });
    },
  };
  const m = await import('../src/lib/costGuardClient');
  let prompts = 0;
  m.setCostPrompter(async () => { prompts++; return { proceed: true }; });
  m.installPaidTextConfirmFetch();
  const f = (globalThis as any).window.fetch;
  const before = m.deferredPaidRefusalCount();
  const r1: Response = await m.withPaidPromptDeferred<Response>(() => f('/api/ai/run', { method: 'POST', body: '{"a":1}' }));
  assert.equal(r1.status, 402);
  assert.equal(prompts, 0);
  assert.equal(m.deferredPaidRefusalCount(), before + 1);
  const r2 = await f('/api/ai/run', { method: 'POST', body: '{"a":1}' });
  assert.equal(prompts, 1);
  assert.equal(r2.status, 200);
});
