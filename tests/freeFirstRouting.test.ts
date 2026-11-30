/**
 * Routage gratuit d'abord, bascule sur 429 / 402 / 404 / délai / réponse vide, pauses par modèle,
 * plafond de dépense payante, catalogue OpenRouter vivant. AUCUN réseau : fetch injecté.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { runOrchestrated, candidatesFor, AiOrchestratorError } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { callJson } from '../server/ai/adapters/common';
import { CooldownStore, PaidBudgetGuard, cooldownPlan, orderFreeFirst, resetSharedAiState, rotateFree, tierOf } from '../server/ai/freeTier';
import { OpenRouterCatalog, parseFreeModels } from '../server/ai/openrouterCatalog';
import { assessRequest } from '../server/ai/policy';
import { AiProviderError, type AiAdapterContext, type ProviderId } from '../server/ai/types';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';

type Call = { url: string; body: any };
function fakeFetch(handler: (url: string, body: any, n: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const impl = (async (url: any, init: any) => {
    let body: any;
    try { body = init?.body ? JSON.parse(String(init.body)) : undefined; } catch { body = undefined; }
    calls.push({ url: String(url), body });
    return handler(String(url), body, calls.length);
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const gem = (text: string) => ({ steps: [{ type: 'model_output', content: [{ type: 'text', text }] }], usage: { total_input_tokens: 4, total_output_tokens: 3, total_tokens: 7 } });
const oai = (text: string, model = 'm') => ({ model, choices: [{ message: { content: text } }], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } });
const isGemini = (u: string) => u.includes('generativelanguage');
const noSleep = async () => {};

function deps(impl: typeof fetch, extra: Record<string, unknown> = {}, env: Record<string, string> = {}) {
  return {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
    fetchImpl: impl,
    timeoutMs: 5000,
    maxAttempts: 1,
    sleep: noSleep,
    serverKeys: { openrouter: 'k-or', gemini: 'k-gem', groq: 'k-groq' } as Partial<Record<ProviderId, string>>,
    env: { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'gemini,groq,openrouter', ...env } as NodeJS.ProcessEnv,
    ...extra,
  };
}
const input = (extra: Record<string, unknown> = {}) => ({ messages: [{ role: 'user' as const, content: 'bonjour' }], subject: 'ip:test', ...extra });
const reset = () => { CircuitBreaker.reset(); resetSharedAiState(); };
const attemptedFallbacks = (fallbacks: Array<{ reason: string; model?: string }>) =>
  fallbacks.filter((f) => !/Aucune clé disponible/i.test(f.reason));

describe('callJson : classification et tentatives', () => {
  const ctx = (f: typeof fetch, extra: Partial<AiAdapterContext> = {}): AiAdapterContext => ({
    decision: assessRequest({ text: 'x', env: {} as NodeJS.ProcessEnv, allProviders: ['openrouter'] }),
    apiKey: 'k', fetchImpl: f, timeoutMs: 4000, sleep: noSleep, ...extra,
  });
  const opts = { provider: 'openrouter' as const, url: 'https://x.test/v1', headers: {}, body: {} };

  it('402 = crédit épuisé, jamais retenté', async () => {
    const f = fakeFetch(() => json(402, { error: { message: 'Insufficient credits' } }));
    await assert.rejects(callJson(ctx(f.impl, { maxAttempts: 3 }), opts), (e: any) => e instanceof AiProviderError && e.kind === 'credit');
    assert.equal(f.calls.length, 1);
  });

  it('429 « insufficient_quota » = crédit, 429 simple = rate_limit avec Retry-After et reset', async () => {
    await assert.rejects(callJson(ctx(fakeFetch(() => json(429, { error: { message: 'You exceeded your current quota, insufficient_quota' } })).impl), opts), (e: any) => e.kind === 'credit');
    const f = fakeFetch(() => json(429, { error: { message: 'slow' } }, { 'retry-after': '30', 'x-ratelimit-reset-requests': '1m30s' }));
    await assert.rejects(callJson(ctx(f.impl, { maxAttempts: 3 }), opts), (e: any) => e.kind === 'rate_limit' && e.retryAfterSec === 30 && e.resetSec === 90);
    assert.equal(f.calls.length, 1, 'un 429 long ne se retente pas : on bascule');
  });

  it('429 avec Retry-After ≤ 2 s est retenté une fois puis réussit', async () => {
    const f = fakeFetch((_u, _b, n) => (n === 1 ? json(429, {}, { 'retry-after': '1' }) : json(200, { ok: true })));
    const r = await callJson(ctx(f.impl), opts);
    assert.deepEqual(r.json, { ok: true });
    assert.equal(f.calls.length, 2);
  });

  it('404 = modèle introuvable, jamais retenté', async () => {
    const f = fakeFetch(() => json(404, { error: { message: 'No endpoints found for foo/bar' } }));
    await assert.rejects(callJson(ctx(f.impl, { maxAttempts: 3 }), opts), (e: any) => e.kind === 'not_found');
    assert.equal(f.calls.length, 1);
  });

  it('503 retenté avec attente exponentielle, puis succès', async () => {
    const waits: number[] = [];
    const f = fakeFetch((_u, _b, n) => (n < 2 ? json(503, { error: { message: 'busy' } }) : json(200, { ok: 1 })));
    const r = await callJson(ctx(f.impl, { sleep: async (ms) => { waits.push(ms); } }), opts);
    assert.deepEqual(r.json, { ok: 1 });
    assert.equal(f.calls.length, 2);
    assert.equal(waits.length, 1);
    assert.ok(waits[0] >= 250);
  });

  it('401 n\'est pas retenté ; 5xx persistant s\'arrête au nombre de tentatives', async () => {
    const f401 = fakeFetch(() => json(401, {}));
    await assert.rejects(callJson(ctx(f401.impl, { maxAttempts: 3 }), opts), (e: any) => e.kind === 'auth');
    assert.equal(f401.calls.length, 1);
    const f500 = fakeFetch(() => json(500, { error: { message: 'x' } }));
    await assert.rejects(callJson(ctx(f500.impl, { maxAttempts: 3 }), opts), (e: any) => e.kind === 'http' && e.status === 500);
    assert.equal(f500.calls.length, 3);
  });

  it('délai dépassé : un fetch qui ne répond jamais est interrompu (AbortController)', async () => {
    let aborted = false;
    const hang = (async (_u: any, init: any) => new Promise((_res, rej) => {
      init.signal.addEventListener('abort', () => { aborted = true; const e: any = new Error('abort'); e.name = 'AbortError'; rej(e); });
    })) as unknown as typeof fetch;
    await assert.rejects(callJson(ctx(hang, { timeoutMs: 80, maxAttempts: 1 }), opts), (e: any) => e.kind === 'timeout');
    assert.equal(aborted, true);
  });

  it('délai dépassé pendant la LECTURE du corps (en-têtes reçus, corps jamais fini)', async () => {
    const slowBody = (async (_u: any, init: any) => ({
      ok: true, status: 200, headers: new Headers(),
      text: () => new Promise((_res, rej) => init.signal.addEventListener('abort', () => { const e: any = new Error('abort'); e.name = 'AbortError'; rej(e); })),
    })) as unknown as typeof fetch;
    await assert.rejects(callJson(ctx(slowBody, { timeoutMs: 80, maxAttempts: 1 }), opts), (e: any) => e.kind === 'timeout');
  });

  it('HTTP 200 + corps { error } (OpenRouter) : classé selon error.code, jamais pris pour un succès', async () => {
    const e429 = fakeFetch(() => json(200, { error: { code: 429, message: 'Provider returned error: rate-limited upstream' } }));
    await assert.rejects(callJson(ctx(e429.impl), opts), (e: any) => e.kind === 'rate_limit');
    const e402 = fakeFetch(() => json(200, { error: { code: 402, message: 'Insufficient credits' } }));
    await assert.rejects(callJson(ctx(e402.impl), opts), (e: any) => e.kind === 'credit');
  });
});

describe('bascule automatique vers le modèle suivant', () => {
  beforeEach(reset);

  const scenarios: Array<[string, (u: string, b: any) => Response | Promise<Response>]> = [
    ['429', () => json(429, { error: { message: 'rate' } }, { 'retry-after': '40' })],
    ['404', () => json(404, { error: { message: 'model not found' } })],
    ['réponse vide', () => json(200, { steps: [{ type: 'model_output', content: [{ type: 'text', text: '' }] }] })],
    ['5xx', () => json(503, { error: { message: 'down' } })],
  ];
  for (const [label, failing] of scenarios) {
    it(`${label} sur gemini-3.8-flash ⇒ gemini-3.5-flash (repli rapide, gratuit)`, async () => {
      const f = fakeFetch((u, b) => {
        if (isGemini(u) && b?.model === 'gemini-3.8-flash') return failing(u, b);
        if (isGemini(u)) return json(200, gem('lite ok'));
        return json(500, {});
      });
      const out = await runOrchestrated(input(), deps(f.impl));
      assert.equal(out.model, 'gemini-3.5-flash');
      assert.equal(out.tier, 'free');
      assert.equal(attemptedFallbacks(out.fallbacks)[0].model, 'gemini-3.8-flash');
    });
  }

  it('402 (crédit) sur Gemini ⇒ tout le compte Gemini est sauté, bascule sur Groq gratuit, sans retenter', async () => {
    const f = fakeFetch((u) => (isGemini(u) ? json(402, { error: { message: 'Insufficient credits' } }) : json(200, oai('groq ok', 'openai/gpt-oss-120b'))));
    const out = await runOrchestrated(input(), deps(f.impl, {}, {}));
    assert.equal(out.provider, 'groq');
    assert.equal(out.tier, 'free');
    assert.equal(f.calls.filter((c) => isGemini(c.url)).length, 1, 'une seule tentative Gemini : pas de retry sur 402');
  });

  it('délai dépassé ⇒ modèle suivant', async () => {
    const f = fakeFetch((u, b) => {
      if (isGemini(u) && b?.model === 'gemini-3.8-flash') {
        const e: any = new Error('abort'); e.name = 'AbortError'; throw e;
      }
      return json(200, gem('lite ok'));
    });
    const out = await runOrchestrated(input(), deps(f.impl));
    assert.equal(out.model, 'gemini-3.5-flash');
    assert.match(attemptedFallbacks(out.fallbacks)[0].reason, /Délai dépassé/);
  });

  it('chaîne complète : Gemini ×3 épuisés ⇒ Groq gratuit ; tout gratuit KO ⇒ OpenRouter payant en DERNIER', async () => {
    const order: string[] = [];
    const f = fakeFetch((u, b) => {
      order.push(isGemini(u) ? `gemini:${b.model}` : u.includes('groq') ? `groq:${b.model}` : `openrouter:${b.model ?? b.models?.join('|')}`);
      if (u.includes('openrouter') && b?.model === 'openai/gpt-4o-mini') return json(200, oai('payant ok', 'openai/gpt-4o-mini'));
      return json(429, { error: { message: 'rate' } }, { 'retry-after': '40' });
    });
    const out = await runOrchestrated(input(), deps(f.impl));
    assert.deepEqual(order, ['gemini:gemini-3.8-flash', 'gemini:gemini-3.5-flash', 'gemini:gemini-3.5-flash-lite', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3-flash-preview', 'gemini:gemma-4-26b-a4b-it', 'openrouter:openrouter/free', 'openrouter:openai/gpt-4o-mini']);
    assert.equal(out.tier, 'paid');
    assert.ok(out.paidBudget && out.paidBudget.capEur === 0.5);
  });

  it('un palier gratuit qui répond n\'appelle JAMAIS le payant', async () => {
    const f = fakeFetch((u) => (isGemini(u) ? json(200, gem('ok')) : json(500, {})));
    const out = await runOrchestrated(input(), deps(f.impl));
    assert.equal(out.tier, 'free');
    assert.equal(out.paidBudget, undefined);
    assert.ok(f.calls.every((c) => isGemini(c.url)));
  });
});

describe('plafond de dépense payante', () => {
  beforeEach(reset);
  const allFreeFail = (u: string, b: any) =>
    u.includes('openrouter') && b?.model === 'openai/gpt-4o-mini' ? json(200, oai('payant', 'openai/gpt-4o-mini')) : json(429, {}, { 'retry-after': '40' });

  it('plafond à 0 € : étape payante refusée clairement, AUCUN appel payant', async () => {
    const f = fakeFetch(allFreeFail);
    await assert.rejects(runOrchestrated(input(), deps(f.impl, {}, { AI_PAID_BUDGET_EUR_PER_DAY: '0' })), (e: any) => {
      assert.ok(e instanceof AiOrchestratorError);
      assert.ok(JSON.stringify(e.fallbacks).includes('Budget payant plafonné'));
      return true;
    });
    assert.ok(!f.calls.some((c) => c.body?.model === 'openai/gpt-4o-mini'), 'aucun appel payant émis');
  });

  it('la dépense payante s\'accumule puis le plafond coupe', async () => {
    const guard = new PaidBudgetGuard();
    const f = fakeFetch(allFreeFail);
    const env = { AI_PAID_BUDGET_EUR_PER_DAY: '0.0001' };
    await assert.rejects(runOrchestrated(input(), deps(f.impl, { paidBudget: guard }, env)));
    assert.equal(guard.spentToday(), 0);
    const g2 = new PaidBudgetGuard();
    g2.record(0.49);
    assert.equal(g2.check(0.02, { AI_PAID_BUDGET_EUR_PER_DAY: '0.5' } as NodeJS.ProcessEnv).allowed, false);
    assert.equal(g2.check(0.005, { AI_PAID_BUDGET_EUR_PER_DAY: '0.5' } as NodeJS.ProcessEnv).allowed, true);
  });

  it('solde OpenRouter réel insuffisant (/key) : étape payante refusée', async () => {
    const f = fakeFetch((u, b) => (u.endsWith('/api/v1/key') ? json(200, { data: { limit_remaining: 0.2 } }) : allFreeFail(u, b)));
    const catalog = new OpenRouterCatalog(f.impl);
    await assert.rejects(runOrchestrated(input(), deps(f.impl, { freeCatalog: catalog })), (e: any) => JSON.stringify(e.fallbacks).includes('Budget payant OpenRouter insuffisant'));
    assert.ok(!f.calls.some((c) => c.body?.model === 'openai/gpt-4o-mini'));
  });

  it('une clé personnelle de l\'utilisateur ne consomme pas le plafond serveur', async () => {
    const guard = new PaidBudgetGuard();
    const f = fakeFetch(allFreeFail);
    const out = await runOrchestrated(input({ apiKeys: { openrouter: 'k-user' } }), deps(f.impl, { paidBudget: guard }, { AI_PAID_BUDGET_EUR_PER_DAY: '0' }));
    assert.equal(out.tier, 'paid');
    assert.equal(guard.spentToday(), 0);
  });
});

describe('pauses par fournisseur + clé + modèle', () => {
  beforeEach(reset);

  it('429 sur un modèle : seul ce modèle est mis en pause, le suivant (même fournisseur) reste utilisable', async () => {
    const f = fakeFetch((u, b) => (b?.model === 'gemini-3.8-flash' ? json(429, {}, { 'retry-after': '120' }) : json(200, gem('lite'))));
    const cooldowns = new CooldownStore();
    const d = deps(f.impl, { cooldowns });
    await runOrchestrated(input(), d);
    const callsAfterFirst = f.calls.length;
    const out = await runOrchestrated(input(), d);
    assert.equal(out.model, 'gemini-3.5-flash');
    assert.match(attemptedFallbacks(out.fallbacks)[0].reason, /En pause 1\d\d s \(rate_limit\)/);
    const flashCalls = f.calls.slice(callsAfterFirst).filter((c: any) => c.body?.model === 'gemini-3.8-flash');
    assert.equal(flashCalls.length, 0, 'le modèle en pause n\'est pas rappelé');
  });

  it('la pause expire (horloge injectée) et le modèle redevient candidat', async () => {
    let now = 1_000_000;
    const cooldowns = new CooldownStore(() => now);
    const f = fakeFetch((_u, b) => (b?.model === 'gemini-3.8-flash' && now < 1_050_000 ? json(429, {}, { 'retry-after': '60' }) : json(200, gem('ok'))));
    const d = deps(f.impl, { cooldowns });
    assert.equal((await runOrchestrated(input(), d)).model, 'gemini-3.5-flash');
    now += 61_000;
    assert.equal((await runOrchestrated(input(), d)).model, 'gemini-3.8-flash');
  });

  it('402 : pause de TOUT le compte OpenRouter (crédit), 404 : pause du seul modèle, sans ouvrir le disjoncteur', async () => {
    const f = fakeFetch((u, b) => (u.includes('openrouter') ? json(402, { error: { message: 'Insufficient credits' } }) : json(500, {})));
    const cooldowns = new CooldownStore();
    await assert.rejects(runOrchestrated(input({ provider: 'openrouter' }), deps(f.impl, { cooldowns }, { AI_PAID_BUDGET_EUR_PER_DAY: '5' })));
    assert.ok(cooldowns.active('openrouter', 'k-or', 'openrouter/free'));
    assert.ok(cooldowns.active('openrouter', 'k-or', 'openai/gpt-4o-mini'), 'le crédit épuisé couvre tous les modèles du compte');
    assert.equal(CircuitBreaker.getHealth(`openrouter:x:y`) !== 'TEMPORARILY_UNAVAILABLE', true);

    const e404 = new AiProviderError('groq', 'not_found', 'x', { status: 404 });
    assert.equal(cooldownPlan(e404)?.scope, 'model');
    assert.equal(cooldownPlan(new AiProviderError('groq', 'credit', 'x'))?.scope, 'account');
    assert.equal(cooldownPlan(new AiProviderError('groq', 'timeout', 'x')), null);
    assert.ok((cooldownPlan(new AiProviderError('gemini', 'rate_limit', 'Quota exceeded for metric per day'))?.seconds ?? 0) >= 3600);
    assert.equal(cooldownPlan(new AiProviderError('groq', 'rate_limit', 'x', { resetSec: 90 }))?.seconds, 90);
  });

  it('x-ratelimit-remaining: 0 sur un succès ⇒ pause préventive du modèle', async () => {
    const f = fakeFetch(() => json(200, oai('ok', 'openai/gpt-oss-120b'), { 'x-ratelimit-remaining-requests': '0', 'x-ratelimit-reset-requests': '20s' }));
    const cooldowns = new CooldownStore();
    const out = await runOrchestrated(input({ provider: 'groq' }), deps(f.impl, { cooldowns }));
    assert.equal(out.provider, 'groq');
    const p = cooldowns.active('groq', 'k-groq', 'openai/gpt-oss-120b');
    assert.ok(p && p.remainingSec <= 20 && p.remainingSec > 0);
  });
});

describe('catalogue OpenRouter vivant + repli `models`', () => {
  beforeEach(reset);
  const MODELS = {
    data: [
      { id: 'a/small:free', context_length: 8000, pricing: { prompt: '0', completion: '0' }, architecture: { input_modalities: ['text'], output_modalities: ['text'] } },
      { id: 'b/big:free', context_length: 131072, pricing: { prompt: '0', completion: '0' }, architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] } },
      { id: 'c/image:free', context_length: 999999, pricing: { prompt: '0', completion: '0' }, architecture: { input_modalities: ['text'], output_modalities: ['image'] } },
      { id: 'd/paid', context_length: 5, pricing: { prompt: '0.1', completion: '0.1' }, architecture: { input_modalities: ['text'], output_modalities: ['text'] } },
      { id: 'openrouter/free', context_length: 200000, pricing: { prompt: '0', completion: '0' } },
    ],
  };

  it('parseFreeModels : gratuits texte→texte seulement, triés par contexte', () => {
    assert.deepEqual(parseFreeModels(MODELS).map((m) => m.id), ['b/big:free', 'a/small:free']);
  });

  it('cache TTL, rafraîchissement forcé, stale-on-error, modèle retiré exclu', async () => {
    let now = 0;
    let fail = false;
    const f = fakeFetch(() => (fail ? json(500, {}) : json(200, MODELS)));
    const cat = new OpenRouterCatalog(f.impl, { ttlMs: 1000, now: () => now });
    assert.equal((await cat.freeModels()).length, 2);
    await cat.freeModels();
    assert.equal(f.calls.length, 1, 'servi depuis le cache');
    now = 2000; fail = true;
    assert.equal((await cat.freeModels()).length, 2, 'liste périmée conservée si le rafraîchissement échoue');
    cat.markRemoved('b/big:free');
    assert.deepEqual((await cat.freeModels()).map((m) => m.id), ['a/small:free']);
    assert.deepEqual(await cat.fallbackChain(), ['a/small:free', 'openrouter/free']);
  });

  it('sans catalogue joignable : repli sur le routeur gratuit', async () => {
    const f = fakeFetch(() => json(500, {}));
    assert.deepEqual(await new OpenRouterCatalog(f.impl).fallbackChain(), ['openrouter/free']);
  });

  it('étape OpenRouter gratuite : un seul appel avec `models` = [gratuits vivants…, openrouter/free] (3 max)', async () => {
    const f = fakeFetch((u) => {
      if (u.endsWith('/api/v1/models')) return json(200, MODELS);
      if (isGemini(u)) return json(429, {}, { 'retry-after': '60' });
      if (u.includes('groq')) return json(429, {}, { 'retry-after': '60' });
      return json(200, oai('depuis le repli', 'a/small:free'));
    });
    const out = await runOrchestrated(input(), deps(f.impl, { freeCatalog: new OpenRouterCatalog(f.impl) }));
    const orCall = f.calls.find((c) => c.url.includes('chat/completions') && c.url.includes('openrouter'));
    assert.deepEqual(orCall?.body.models, ['b/big:free', 'a/small:free', 'openrouter/free']);
    assert.equal(orCall?.body.model, undefined);
    assert.equal(out.provider, 'openrouter');
    assert.equal(out.tier, 'free');
    assert.equal(out.costEur, 0);
  });

  it('OpenRouter HTTP 200 + corps { error } ⇒ bascule (jamais traité comme une réponse)', async () => {
    const f = fakeFetch((u, b) => {
      if (u.includes('openrouter')) return b?.model === 'openai/gpt-4o-mini' ? json(200, oai('payant', 'openai/gpt-4o-mini')) : json(200, { error: { code: 429, message: 'Provider returned error' } });
      return json(429, {}, { 'retry-after': '60' });
    });
    const out = await runOrchestrated(input(), deps(f.impl));
    assert.equal(out.tier, 'paid');
    assert.ok(out.fallbacks.some((x) => x.provider === 'openrouter' && /quota atteint/.test(x.reason)));
  });
});

describe('classement gratuit / payant et rotation', () => {
  it('tierOf', () => {
    const env = {} as NodeJS.ProcessEnv;
    assert.equal(tierOf('gemini', 'gemini-3.5-flash', env), 'free');
    assert.equal(tierOf('gemini', 'gemini-3.1-pro-preview', env), 'paid');
    assert.equal(tierOf('groq', 'openai/gpt-oss-120b', env), 'free');
    assert.equal(tierOf('openrouter', 'openrouter/free', env), 'free');
    assert.equal(tierOf('openrouter', 'x/y:free', env), 'free');
    assert.equal(tierOf('openrouter', 'openai/gpt-4o-mini', env), 'paid');
    assert.equal(tierOf('qwen', 'qwen3.8-flash', env), 'free');
    assert.equal(tierOf('qwen', 'qwen-plus', env), 'paid');
    assert.equal(tierOf('openai', 'gpt-4o', env), 'paid');
    assert.equal(tierOf('deepseek', 'deepseek-chat', env), 'paid');
    assert.equal(tierOf('agnes', 'agnes-3.0-flash', { AI_AGNES_TIER: 'free' } as NodeJS.ProcessEnv), 'free');
  });

  it('orderFreeFirst : tri stable, gratuits avant payants, tête épinglée conservée', () => {
    const env = {} as NodeJS.ProcessEnv;
    const list = [
      { provider: 'openai' as ProviderId, model: 'gpt-4o' },
      { provider: 'openrouter' as ProviderId, model: 'openai/gpt-4o-mini' },
      { provider: 'groq' as ProviderId, model: 'openai/gpt-oss-120b' },
      { provider: 'gemini' as ProviderId, model: 'gemini-3.5-flash' },
    ];
    assert.deepEqual(orderFreeFirst(list, env).map((c) => c.model), ['openai/gpt-oss-120b', 'gemini-3.5-flash', 'gpt-4o', 'openai/gpt-4o-mini']);
    assert.deepEqual(orderFreeFirst(list, env, 1).map((c) => c.model), ['gpt-4o', 'openai/gpt-oss-120b', 'gemini-3.5-flash', 'openai/gpt-4o-mini']);
  });

  it('rotation round-robin opt-in : le premier palier gratuit tourne, le payant reste dernier', () => {
    const env = { AI_FREE_ROTATION: 'round_robin' } as NodeJS.ProcessEnv;
    const list = candidatesFor('BALANCED', env);
    const firsts = new Set<string>();
    for (let i = 0; i < 6; i += 1) firsts.add(rotateFree(list, env)[0].model);
    assert.ok(firsts.size > 1);
    for (let i = 0; i < 4; i += 1) assert.equal(rotateFree(list, env).at(-1)?.model, 'openai/gpt-4o-mini');
    assert.equal(rotateFree(list, {} as NodeJS.ProcessEnv)[0].model, list[0].model, 'désactivée par défaut');
  });
});

describe('limites mesurées 02/11/2026', () => {
  it('Mistral 429 avec limite 0 req/min ⇒ crédit (pause du compte), pas un simple 429', async () => {
    const { zeroQuotaPlan } = await import('../server/ai/adapters/common');
    assert.equal(zeroQuotaPlan(new Headers({ 'x-ratelimit-limit-req-minute': '0' })), true);
    assert.equal(zeroQuotaPlan(new Headers({ 'x-ratelimit-limit-req-minute': '60' })), false);
    assert.equal(zeroQuotaPlan(new Headers({})), false);
  });
  it('Qwen : modèle par défaut gratuit (qwen3.8-flash), jamais qwen-plus payant', async () => {
    const { defaultModelFor } = await import('../server/ai/orchestrator');
    const { tierOf } = await import('../server/ai/freeTier');
    const m = defaultModelFor('qwen', {} as NodeJS.ProcessEnv);
    assert.equal(m, 'qwen3.8-flash');
    assert.equal(tierOf('qwen', m, {} as NodeJS.ProcessEnv), 'free');
  });
});
