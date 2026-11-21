/**
 * Kimi / DeepSeek via OpenRouter : modèles équivalents, bascule du DeepSeek direct (sans clé, 401, 402),
 * adapter OpenRouter (slug, raisonnement, plancher de jetons) et plafonds de dépense. AUCUN réseau : fetch injecté.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { runOrchestrated, candidatesFor, defaultModelFor, AiOrchestratorError } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { resetSharedAiState } from '../server/ai/freeTier';
import { toOpenRouterSlug, OPENROUTER_REASONING_MIN_TOKENS, OPENROUTER_FREE_ROUTER_MIN_TOKENS } from '../server/ai/adapters/openrouter';
import {
  DEEPSEEK_DIRECT_FLASH,
  OPENROUTER_DEEPSEEK_FLASH,
  OPENROUTER_DEEPSEEK_PRO,
  OPENROUTER_KIMI,
  deepseekDirectToOpenRouter,
  isOpenRouterReasoningFamily,
  normalizeDeepseekDirectModel,
  stripRoutingPrefix,
} from '../src/lib/modelDefaults';
import { MASTER_MODELS_CATALOG } from '../src/lib/pricing';
import type { ProviderId } from '../server/ai/types';

type Call = { url: string; body: any };
function fakeFetch(handler: (url: string, body: any) => Response) {
  const calls: Call[] = [];
  const impl = (async (url: any, init: any) => {
    let body: any;
    try { body = init?.body ? JSON.parse(String(init.body)) : undefined; } catch { body = undefined; }
    calls.push({ url: String(url), body });
    return handler(String(url), body);
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const OK_OR = { model: 'deepseek/deepseek-v4.1-flash', choices: [{ message: { content: 'Bonjour via OpenRouter' } }], usage: { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 } };
const OK_DS = { model: 'deepseek-flash', choices: [{ message: { content: 'Bonjour DeepSeek direct' } }], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } };
const isOr = (u: string) => u.includes('openrouter.ai');

function deps(impl: typeof fetch, keys: Partial<Record<ProviderId, string>>) {
  return {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
    fetchImpl: impl,
    timeoutMs: 5000,
    serverKeys: keys,
    env: { AI_ZDR_MODE: 'strict' } as NodeJS.ProcessEnv,
  };
}
const req = (extra: Record<string, unknown> = {}) => ({
  messages: [{ role: 'user' as const, content: 'Bonjour' }],
  subject: 'uid:kd',
  provider: 'deepseek' as ProviderId,
  ...extra,
});

describe('noms et équivalences DeepSeek / Kimi', () => {
  it('anciens noms directs → nom officiel actuel, noms inconnus intacts', () => {
    for (const old of ['deepseek-chat', 'deepseek-reasoner', 'deepseek/deepseek-chat', 'deepseek-v4-flash', 'deepseek-v4-flash-vision-exp', '']) {
      assert.equal(normalizeDeepseekDirectModel(old), DEEPSEEK_DIRECT_FLASH, old);
    }
    assert.equal(normalizeDeepseekDirectModel('deepseek-v4-pro'), 'deepseek-v4-pro');
    assert.equal(normalizeDeepseekDirectModel('deepseek/futur-model'), 'futur-model');
    assert.equal(defaultModelFor('deepseek', {} as NodeJS.ProcessEnv), DEEPSEEK_DIRECT_FLASH);
  });

  it('équivalent OpenRouter du DeepSeek direct', () => {
    assert.equal(deepseekDirectToOpenRouter('deepseek-chat'), OPENROUTER_DEEPSEEK_FLASH);
    assert.equal(deepseekDirectToOpenRouter('deepseek-flash'), OPENROUTER_DEEPSEEK_FLASH);
    assert.equal(deepseekDirectToOpenRouter('deepseek-v4-pro'), OPENROUTER_DEEPSEEK_PRO);
  });

  it('slug openrouter/vendeur/modèle nettoyé ; openrouter/free et auto conservés', () => {
    assert.equal(stripRoutingPrefix('openrouter/moonshotai/kimi-k2.5', 'openrouter'), 'moonshotai/kimi-k2.5');
    assert.equal(stripRoutingPrefix('openrouter/free', 'openrouter'), 'openrouter/free');
    assert.equal(stripRoutingPrefix('openrouter/auto', 'openrouter'), 'openrouter/auto');
    assert.equal(toOpenRouterSlug('openrouter/deepseek/deepseek-v4-pro'), 'deepseek/deepseek-v4-pro');
    assert.equal(toOpenRouterSlug('openrouter/free'), 'openrouter/free');
    assert.equal(isOpenRouterReasoningFamily('moonshotai/kimi-k3'), true);
    assert.equal(isOpenRouterReasoningFamily('meta-llama/llama-3.3-70b-instruct:free'), false);
  });

  it('catalogue : Kimi et DeepSeek V4 via OpenRouter sont sélectionnables, payants, avec prix', () => {
    for (const id of ['openrouter/deepseek/deepseek-v4.1-flash', 'openrouter/deepseek/deepseek-v4-pro', 'openrouter/moonshotai/kimi-k2.5', 'openrouter/moonshotai/kimi-k3']) {
      const m = MASTER_MODELS_CATALOG.find((x) => x.id === id) as any;
      assert.ok(m, id);
      assert.equal(m.provider, 'openrouter');
      assert.equal(m.freeTier, false);
      assert.ok(m.pricing.promptPerM > 0 && m.pricing.completionPerM > 0);
    }
    assert.ok(OPENROUTER_KIMI.startsWith('moonshotai/'));
  });
});

describe('bascule DeepSeek direct → DeepSeek via OpenRouter', () => {
  beforeEach(() => { CircuitBreaker.reset(); resetSharedAiState(); });

  it('sans clé DeepSeek mais avec clé OpenRouter : bascule, message clair, privacy deny+zdr', async () => {
    const f = fakeFetch((u) => (isOr(u) ? json(200, OK_OR) : json(500, {})));
    const out = await runOrchestrated(req({ apiKeys: { openrouter: 'k-or' } }), deps(f.impl, {}));
    assert.equal(out.provider, 'openrouter');
    assert.equal(out.text, 'Bonjour via OpenRouter');
    assert.ok(f.calls.every((c) => isOr(c.url)), 'aucun appel DeepSeek direct sans clé');
    assert.equal(f.calls[0].body.model, OPENROUTER_DEEPSEEK_FLASH);
    assert.equal(f.calls[0].body.provider.data_collection, 'deny');
    assert.equal(f.calls[0].body.provider.zdr, true);
    assert.ok(out.fallbacks.some((x: any) => /Bascule automatique sur DeepSeek via OpenRouter/.test(x.reason)));
  });

  it('DeepSeek direct 402 (solde) : bascule sur OpenRouter avec message « Solde DeepSeek direct insuffisant »', async () => {
    const f = fakeFetch((u) => (isOr(u) ? json(200, OK_OR) : json(402, { error: { message: 'Insufficient Balance' } })));
    const out = await runOrchestrated(req({ apiKeys: { deepseek: 'k-ds', openrouter: 'k-or' } }), deps(f.impl, {}));
    assert.equal(out.provider, 'openrouter');
    assert.equal(f.calls.filter((c) => !isOr(c.url)).length, 1);
    assert.ok(out.fallbacks.some((x: any) => /Solde DeepSeek direct insuffisant \(HTTP 402\)\. Bascule automatique/.test(x.reason)));
  });

  it('DeepSeek direct 401 : bascule sur OpenRouter', async () => {
    const f = fakeFetch((u) => (isOr(u) ? json(200, OK_OR) : json(401, { error: { message: 'Authentication Fails' } })));
    const out = await runOrchestrated(req({ apiKeys: { deepseek: 'bad', openrouter: 'k-or' } }), deps(f.impl, {}));
    assert.equal(out.provider, 'openrouter');
    assert.ok(out.fallbacks.some((x: any) => /Clé DeepSeek refusée/.test(x.reason)));
  });

  it('DeepSeek direct OK : AUCUN appel OpenRouter (pas de dépense inutile)', async () => {
    const f = fakeFetch((u) => (isOr(u) ? json(200, OK_OR) : json(200, OK_DS)));
    const out = await runOrchestrated(req({ apiKeys: { deepseek: 'k-ds', openrouter: 'k-or' } }), deps(f.impl, {}));
    assert.equal(out.provider, 'deepseek');
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].body.model, DEEPSEEK_DIRECT_FLASH);
  });

  it('modèle legacy deepseek-chat demandé : envoyé sous le nom officiel deepseek-flash', async () => {
    const f = fakeFetch(() => json(200, OK_DS));
    await runOrchestrated(req({ model: 'deepseek-chat', apiKeys: { deepseek: 'k-ds' } }), deps(f.impl, {}));
    assert.equal(f.calls[0].body.model, DEEPSEEK_DIRECT_FLASH);
  });

  it('sans clé OpenRouter : pas de bascule, erreur explicite', async () => {
    const f = fakeFetch(() => json(402, { error: { message: 'Insufficient Balance' } }));
    await assert.rejects(
      runOrchestrated(req({ apiKeys: { deepseek: 'k-ds' } }), deps(f.impl, {})),
      (e: unknown) => e instanceof AiOrchestratorError,
    );
    assert.ok(f.calls.every((c) => !isOr(c.url)));
  });

  it('mode gratuit seul (freeOnly) : jamais de bascule vers un modèle payant OpenRouter', async () => {
    const f = fakeFetch((u) => (isOr(u) ? json(200, OK_OR) : json(402, {})));
    const out = await runOrchestrated(req({ freeOnly: true, apiKeys: { deepseek: 'k-ds', openrouter: 'k-or' } }), deps(f.impl, {}));
    assert.equal(out.tier, 'free');
    assert.ok(f.calls.every((c) => !String(c.body?.model ?? '').startsWith('deepseek/')), 'aucun modèle DeepSeek payant via OpenRouter');
    assert.ok(!out.fallbacks.some((x: any) => /Bascule automatique sur DeepSeek via OpenRouter/.test(x.reason)));
  });

  it("clé OpenRouter SERVEUR : le plafond de dépense quotidien s'applique au DeepSeek payant de secours", async () => {
    const f = fakeFetch((u) => (isOr(u) ? json(200, OK_OR) : json(500, {})));
    const d = deps(f.impl, { openrouter: 'k-or-server' });
    d.env = { AI_ZDR_MODE: 'strict', AI_PAID_BUDGET_EUR_PER_DAY: '0' } as NodeJS.ProcessEnv;
    const out = await runOrchestrated(req(), d);
    assert.equal(out.tier, 'free', 'plafond à 0 : seul le palier gratuit répond');
    assert.ok(f.calls.every((c) => !String(c.body?.model ?? '').startsWith('deepseek/')));
  });

  it('candidatesFor : la cascade automatique ne contient aucun DeepSeek/Kimi payant par défaut', () => {
    const c = candidatesFor('BALANCED', {} as NodeJS.ProcessEnv) as any[];
    assert.ok(!c.some((x) => /^(deepseek|moonshotai)\//.test(String(x.model)) || x.provider === 'deepseek'));
  });
});

describe('adapter OpenRouter : Kimi / DeepSeek', () => {
  beforeEach(() => { CircuitBreaker.reset(); resetSharedAiState(); });

  it('slug nettoyé, effort de raisonnement bas, plancher de max_tokens, privacy deny+zdr', async () => {
    const f = fakeFetch(() => json(200, { model: 'moonshotai/kimi-k2.5', choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
    await runOrchestrated(
      { messages: [{ role: 'user', content: 'Bonjour' }], subject: 'uid:kd2', provider: 'openrouter', model: 'openrouter/moonshotai/kimi-k2.5', maxOutputTokens: 20, apiKeys: { openrouter: 'k-or' } } as any,
      deps(f.impl, {}),
    );
    const b = f.calls[0].body;
    assert.equal(b.model, 'moonshotai/kimi-k2.5');
    assert.deepEqual(b.reasoning, { effort: 'low' });
    assert.equal(b.max_tokens, OPENROUTER_REASONING_MIN_TOKENS);
    assert.equal(b.provider.data_collection, 'deny');
    assert.equal(b.provider.zdr, true);
  });

  it('modèles non-raisonnement : max_tokens et corps inchangés', async () => {
    const f = fakeFetch(() => json(200, { model: 'x', choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
    await runOrchestrated(
      { messages: [{ role: 'user', content: 'Bonjour' }], subject: 'uid:kd3', provider: 'openrouter', model: 'inclusionai/ling-3.2-flash:free', maxOutputTokens: 50, apiKeys: { openrouter: 'k-or' } } as any,
      deps(f.impl, {}),
    );
    assert.equal(f.calls[0].body.max_tokens, 50);
    assert.equal(f.calls[0].body.reasoning, undefined);
  });

  it('routeur openrouter/free : un max_tokens trop bas est relevé pour éviter une réponse vide', async () => {
    const f = fakeFetch(() => json(200, { model: 'inclusionai/ling-3.2-flash:free', choices: [{ message: { content: 'OK' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
    await runOrchestrated(
      { messages: [{ role: 'user', content: 'Bonjour' }], subject: 'uid:or-free-floor', provider: 'openrouter', model: 'openrouter/free', maxOutputTokens: 16, apiKeys: { openrouter: 'k-or' } } as any,
      deps(f.impl, {}),
    );
    assert.equal(f.calls[0].body.model, 'openrouter/free');
    assert.equal(f.calls[0].body.max_tokens, OPENROUTER_FREE_ROUTER_MIN_TOKENS);
    assert.ok(f.calls[0].body.max_tokens > 16);
  });
});
