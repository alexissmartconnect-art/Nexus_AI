/**
 * Mistral gratuit dans la cascade FREE : ordre (après Groq et Gemini lite, 14b avant 8b),
 * 429 = pause du modèle et bascule au suivant, coût 0, clé personnelle uniquement. AUCUN réseau.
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
const oai = (text: string, model: string) => ({ model, choices: [{ message: { content: text } }], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } });

function setup(handler: (url: string, body: any) => Response, serverKeys: Partial<Record<ProviderId, string>> = {}) {
  const calls: { url: string; model: string }[] = [];
  const fetchImpl = (async (url: any, init: any) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ url: String(url), model: body.model });
    return handler(String(url), body);
  }) as unknown as typeof fetch;
  const deps = {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
    fetchImpl, timeoutMs: 5000, maxAttempts: 1, sleep: async () => {},
    serverKeys, env: { AI_ZDR_MODE: 'strict' } as NodeJS.ProcessEnv,
  };
  return { deps, calls };
}
const input = (apiKeys: Record<string, string>) => ({
  messages: [{ role: 'user' as const, content: 'bonjour' }], subject: 'uid:test', strategy: 'FREE' as const, apiKeys, freeOnly: true,
});
const isMistral = (u: string) => u.includes('api.mistral.ai');

describe('Cascade gratuite : Mistral', () => {
  beforeEach(() => { CircuitBreaker.reset(); resetSharedAiState(); });

  it('ordre FREE : Groq, Gemini lite, ministral-14b-latest, ministral-8b-latest, puis le reste', () => {
    const order = candidatesFor('FREE', {} as NodeJS.ProcessEnv).map((c) => `${c.provider}:${c.model}`);
    assert.deepEqual(order.slice(0, 4), ['groq:openai/gpt-oss-120b', 'gemini:gemini-3.5-flash-lite', 'mistral:ministral-14b-latest', 'mistral:ministral-8b-latest']);
    assert.ok(order.indexOf('openrouter:openrouter/free') > order.indexOf('mistral:ministral-8b-latest'));
  });

  it('modèles Mistral gratuits : palier free et coût 0', () => {
    for (const m of ['ministral-14b-latest', 'ministral-8b-latest']) {
      assert.equal(tierOf('mistral', m, {} as NodeJS.ProcessEnv), 'free');
      assert.deepEqual(priceEur('mistral', m, { promptTokens: 1000, completionTokens: 1000, totalTokens: 2000, measured: true } as any), { costEur: 0, known: true });
    }
  });

  it('429 sur ministral-14b : pause du modèle, bascule sur ministral-8b sans le réessayer', async () => {
    const { deps, calls } = setup((url, body) => {
      if (!isMistral(url)) return json(429, { error: { message: 'quota' } });
      return body.model === 'ministral-14b-latest' ? json(429, { message: 'Requests rate limit exceeded' }, { 'retry-after': '60' }) : json(200, oai('salut', body.model));
    });
    const out: any = await runOrchestrated(input({ groq: 'k-groq', gemini: 'k-gem', mistral: 'k-mis' }), deps as any);
    assert.equal(out.provider, 'mistral');
    assert.equal(out.model, 'ministral-8b-latest');
    assert.equal(out.tier, 'free');
    assert.equal(out.costEur, 0);
    assert.deepEqual(calls.filter((c) => isMistral(c.url)).map((c) => c.model), ['ministral-14b-latest', 'ministral-8b-latest']);
    // Second appel : 14b est en pause, on ne le rappelle pas.
    calls.length = 0;
    const out2: any = await runOrchestrated(input({ groq: 'k-groq', gemini: 'k-gem', mistral: 'k-mis' }), deps as any);
    assert.equal(out2.model, 'ministral-8b-latest');
    assert.deepEqual(calls.filter((c) => isMistral(c.url)).map((c) => c.model), ['ministral-8b-latest']);
    assert.ok(out2.fallbacks.some((f: any) => f.model === 'ministral-14b-latest' && /En pause/.test(f.reason)));
  });

  it('jamais de clé Mistral serveur : sans clé personnelle, Mistral est ignoré', async () => {
    const { deps, calls } = setup((url) => (url.includes('groq') ? json(429, {}) : json(200, oai('ok', 'x'))), { mistral: 'k-server', groq: 'k-g' });
    await runOrchestrated(input({}), deps as any).catch(() => undefined);
    assert.equal(calls.filter((c) => isMistral(c.url)).length, 0);
  });
});
