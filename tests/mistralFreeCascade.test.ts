/**
 * Cascade gratuite : IFM et Z.ai devant, Cloudflare en filet de secours,
 * Mistral désormais payant (l'offre gratuite n'inclut plus l'API). AUCUN réseau.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { runOrchestrated, candidatesFor, priceEur } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { resetSharedAiState, tierOf } from '../server/ai/freeTier';
import type { ProviderId } from '../server/ai/types';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const oai = (text: string, model: string, extra: Record<string, unknown> = {}) => ({
  model,
  choices: [{ message: { content: text, ...extra } }],
  usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
});

function setup(handler: (url: string, body: any, init: any) => Response, serverKeys: Partial<Record<ProviderId, string>> = {}) {
  const calls: { url: string; model: string; headers: Record<string, string> }[] = [];
  const fetchImpl = (async (url: any, init: any) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const headers: Record<string, string> = {};
    const raw = init?.headers;
    if (raw && typeof raw.forEach === 'function') raw.forEach((v: string, k: string) => { headers[k.toLowerCase()] = v; });
    else if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw)) headers[String(k).toLowerCase()] = String(v);
    calls.push({ url: String(url), model: body.model, headers });
    return handler(String(url), body, init);
  }) as unknown as typeof fetch;
  const deps = {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
    fetchImpl, timeoutMs: 5000, maxAttempts: 1, sleep: async () => {},
    serverKeys, env: { AI_ZDR_MODE: 'strict' } as NodeJS.ProcessEnv,
  };
  return { deps, calls };
}
const input = (apiKeys: Record<string, string>, extra: Record<string, unknown> = {}) => ({
  messages: [{ role: 'user' as const, content: 'bonjour' }],
  subject: 'uid:test',
  strategy: 'FREE' as const,
  apiKeys,
  freeOnly: true,
  ...extra,
});
const isIfm = (u: string) => u.includes('api.ifm.ai');
const isZai = (u: string) => u.includes('api.z.ai') || u.includes('open.bigmodel.cn');
const isMistral = (u: string) => u.includes('api.mistral.ai');

describe('Cascade gratuite : IFM, Z.ai, Cloudflare — Mistral payant', () => {
  beforeEach(() => { CircuitBreaker.reset(); resetSharedAiState(); });

  it('ordre FREE : IFM, Z.ai, Groq, Gemini lite, OpenRouter/free, Cloudflare en dernier', () => {
    const order = candidatesFor('FREE', {} as NodeJS.ProcessEnv).map((c) => `${c.provider}:${c.model}`);
    assert.deepEqual(order, [
      'ifm:IFM/K2-Horizon-375B-A23B',
      'zai:glm-4.7-flash',
      'groq:openai/gpt-oss-120b',
      'gemini:gemini-3.5-flash-lite',
      'openrouter:openrouter/free',
      'cloudflare:@cf/meta/llama-3.1-8b-instruct-fp8-fast',
    ]);
    assert.ok(!order.some((x) => x.startsWith('mistral:')));
  });

  it('IFM, Z.ai et Cloudflare : palier free et coût 0 ; Mistral toujours payant', () => {
    const u = { promptTokens: 1000, completionTokens: 1000, totalTokens: 2000, measured: true } as any;
    assert.equal(tierOf('ifm', 'IFM/K2-Horizon-375B-A23B', {} as NodeJS.ProcessEnv), 'free');
    assert.equal(tierOf('zai', 'glm-4.7-flash', {} as NodeJS.ProcessEnv), 'free');
    assert.equal(tierOf('cloudflare', '@cf/meta/llama-3.1-8b-instruct-fp8-fast', {} as NodeJS.ProcessEnv), 'free');
    assert.equal(tierOf('mistral', 'ministral-14b-latest', {} as NodeJS.ProcessEnv), 'paid');
    assert.equal(tierOf('mistral', 'ministral-8b-latest', {} as NodeJS.ProcessEnv), 'paid');
    assert.deepEqual(priceEur('ifm', 'IFM/K2-Horizon-375B-A23B', u), { costEur: 0, known: true });
    assert.deepEqual(priceEur('zai', 'glm-4.7-flash', u), { costEur: 0, known: true });
    assert.deepEqual(priceEur('cloudflare', '@cf/meta/llama-3.1-8b-instruct-fp8-fast', u), { costEur: 0, known: true });
  });

  it('429 sur IFM : pause du modèle, bascule sur Z.ai sans le réessayer', async () => {
    const { deps, calls } = setup((url, body) => {
      if (isIfm(url)) return json(429, { error: { message: 'quota' } }, { 'retry-after': '60' });
      if (isZai(url)) return json(200, oai('salut', body.model));
      return json(429, { error: { message: 'quota' } });
    });
    const out: any = await runOrchestrated(input({ ifm: 'k-ifm', zai: 'k-zai' }), deps as any);
    assert.equal(out.provider, 'zai');
    assert.equal(out.model, 'glm-4.7-flash');
    assert.equal(out.tier, 'free');
    assert.equal(out.costEur, 0);
    assert.deepEqual(calls.filter((c) => isIfm(c.url)).map((c) => c.model), ['IFM/K2-Horizon-375B-A23B']);
    calls.length = 0;
    const out2: any = await runOrchestrated(input({ ifm: 'k-ifm', zai: 'k-zai' }), deps as any);
    assert.equal(out2.model, 'glm-4.7-flash');
    assert.equal(calls.filter((c) => isIfm(c.url)).length, 0);
    assert.ok(out2.fallbacks.some((f: any) => f.provider === 'ifm' && /En pause|429|quota|pause/i.test(f.reason)));
  });

  it('X-Session-ID opaque transmis à IFM, et reasoning_content "" rejoué', async () => {
    const { deps, calls } = setup((_url, body) => json(200, oai('ok', body.model, { reasoning_content: '' })));
    const out: any = await runOrchestrated(
      input(
        { ifm: 'k-ifm' },
        {
          sessionId: 'conv_abc12345',
          messages: [
            { role: 'user', content: 'bonjour' },
            { role: 'assistant', content: 'suite', reasoning_content: '' },
            { role: 'user', content: 'et après' },
          ],
        },
      ),
      deps as any,
    );
    assert.equal(out.provider, 'ifm');
    assert.equal(out.reasoning_content, '');
    const ifmCall = calls.find((c) => isIfm(c.url));
    assert.ok(ifmCall);
    assert.equal(ifmCall!.headers['x-session-id'], 'conv_abc12345');
  });

  it('jamais de clé Mistral serveur : sans clé personnelle, Mistral est ignoré', async () => {
    const { deps, calls } = setup((url) => (isIfm(url) || isZai(url) || url.includes('groq') ? json(429, {}) : json(200, oai('ok', 'x'))), { mistral: 'k-server', groq: 'k-g' });
    await runOrchestrated(input({}), deps as any).catch(() => undefined);
    assert.equal(calls.filter((c) => isMistral(c.url)).length, 0);
  });
});
