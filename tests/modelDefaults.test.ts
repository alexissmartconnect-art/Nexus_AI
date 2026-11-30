/**
 * Modèles par défaut, chaînes de repli par tâche, modèles morts et déduction du fournisseur.
 * AUCUN réseau : fetch est injecté.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEAD_MODEL_REDIRECTS,
  MODEL_DEFAULTS,
  TASK_CHAINS,
  inferProviderFromModelId,
  isDeadModel,
  redirectDeadModel,
  stripRoutingPrefix,
} from '../src/lib/modelDefaults';
import { candidatesFor, runOrchestrated } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { resetSharedAiState } from '../server/ai/freeTier';
import { normalizeGeminiModel, VERIFIED_MODELS, cleanOpenRouterModelName } from '../server/config/models';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const OK_CHAT = { model: 'x', choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } };

function deps(handler: (url: string, body: any) => Response, keys: Record<string, string>) {
  const calls: { url: string; body: any }[] = [];
  const impl = (async (url: any, init: any) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url: String(url), body });
    return handler(String(url), body);
  }) as unknown as typeof fetch;
  return {
    calls,
    deps: {
      quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
      fetchImpl: impl,
      timeoutMs: 5000,
      serverKeys: keys,
      env: { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'groq,openai,gemini,openrouter,agnes' } as NodeJS.ProcessEnv,
    },
  };
}

describe('Défauts et chaînes par tâche', () => {
  it('chat : gemini-3.8-flash → 3.5-flash (repli rapide) → flash-lite → Groq gpt-oss-120b → OpenRouter gpt-4o-mini → Agnes 3.0', () => {
    assert.deepEqual(
      TASK_CHAINS.chat.map((c) => `${c.provider}:${c.model}`),
      ['gemini:gemini-3.8-flash', 'gemini:gemini-3.5-flash', 'gemini:gemini-3.5-flash-lite', 'groq:openai/gpt-oss-120b', 'openrouter:openai/gpt-4o-mini', 'agnes:agnes-3.0-flash']
    );
    assert.equal(MODEL_DEFAULTS.chat, 'gemini-3.8-flash');
  });

  it('Notes, Web Studio, STT et ORB utilisent gemini-3.5-flash-lite ; Web Studio replie sur gemini-3-flash-preview', () => {
    for (const k of ['notes', 'webStudio', 'stt', 'orbChat'] as const) assert.equal(TASK_CHAINS[k][0].model, 'gemini-3.5-flash-lite');
    assert.equal(TASK_CHAINS.webStudio[1].model, 'gemini-3-flash-preview');
    assert.deepEqual(TASK_CHAINS.stt[1], { provider: 'groq', model: 'whisper-large-v3-turbo' });
    assert.deepEqual(TASK_CHAINS.orbChat[1], { provider: 'groq', model: 'openai/gpt-oss-120b' });
    assert.equal(MODEL_DEFAULTS.live, 'gemini-3.8-live');
    assert.equal(MODEL_DEFAULTS.tts, 'gemini-3.8-flash-lite-tts');
  });

  it('images : Agnes en premier', () => {
    assert.equal(TASK_CHAINS.image[0].provider, 'agnes');
    assert.equal(TASK_CHAINS.image[0].model, 'agnes-image-2.0-flash');
  });

  it('aucune chaîne ne contient un modèle mort', () => {
    for (const [task, chain] of Object.entries(TASK_CHAINS)) {
      for (const c of chain) assert.equal(isDeadModel(c.model), false, `${task}: ${c.model}`);
    }
  });
});

describe('Modèles morts', () => {
  const cases: Array<[string, string]> = [
    ['gemini-2.0-flash', 'gemini-3.8-flash'],
    ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite'],
    ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b'],
    ['groq/llama-3.1-8b-instant', 'groq/openai/gpt-oss-20b'],
    ['groq/mixtral-8x7b-32768', 'groq/openai/gpt-oss-20b'],
    ['anthropic/claude-3.7-sonnet', 'anthropic/claude-sonnet-4.5'],
    ['deepseek/deepseek-r1', 'deepseek/deepseek-chat'],
    ['mistralai/mistral-large-2411', 'mistralai/mistral-large-4-0'],
    ['meta-llama/llama-3.3-70b-instruct:free', 'openrouter/free'],
    ['agnes-2.0-flash', 'agnes-3.0-flash'],
    ['agnes-1.5-flash', 'agnes-3.0-flash'],
  ];
  for (const [dead, live] of cases) {
    it(`${dead} → ${live}`, () => {
      assert.equal(redirectDeadModel(dead), live);
      assert.equal(isDeadModel(live), false);
    });
  }

  it('les modèles vivants et inconnus ne sont pas touchés', () => {
    // gemini-3.8-flash / 3.7-flash / 3.1-flash-lite : de nouveau en service (appel réel du 30/11/2026), plus redirigés.
    for (const m of ['gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.1-flash-lite', 'gemini-3.8-live', 'gemini-3.8-flash-lite-tts', 'openai/gpt-oss-120b', 'agnes-2.5-flash', 'mon-modele-perso']) {
      assert.equal(redirectDeadModel(m), m);
    }
    assert.ok(Object.keys(DEAD_MODEL_REDIRECTS).every((k) => k === k.toLowerCase()));
  });

  it('serveur : normalizeGeminiModel et alias OpenRouter ne produisent plus de modèle mort', () => {
    assert.equal(normalizeGeminiModel('gemini-3.8-flash'), 'gemini-3.8-flash');
    assert.equal(normalizeGeminiModel('gemini-2.5-flash'), 'gemini-3.8-flash'); // model-guard:legacy-alias
    assert.equal(normalizeGeminiModel('veo-3.1-generate-preview'), 'gemini-omni-1.2-flash');
    assert.equal(VERIFIED_MODELS.gemini.flash, 'gemini-3.8-flash');
    assert.equal(cleanOpenRouterModelName('anthropic/claude-3.7-sonnet'), 'anthropic/claude-sonnet-4.5');
    assert.equal(cleanOpenRouterModelName('deepseek-r1'), 'deepseek/deepseek-chat');
  });
});

describe('Déduction du fournisseur', () => {
  it('openai/gpt-oss-* est servi par Groq, pas par OpenAI (« Clé OpenAI manquante »)', () => {
    assert.equal(inferProviderFromModelId('openai/gpt-oss-20b'), 'groq');
    assert.equal(inferProviderFromModelId('openai/gpt-oss-120b'), 'groq');
    assert.equal(inferProviderFromModelId('groq/openai/gpt-oss-120b'), 'groq');
  });
  it('slugs OpenRouter et préfixes de routage', () => {
    assert.equal(inferProviderFromModelId('openai/gpt-4o-mini'), 'openrouter');
    assert.equal(inferProviderFromModelId('openrouter/openai/gpt-4o-mini'), 'openrouter');
    assert.equal(inferProviderFromModelId('openrouter/free'), 'openrouter');
    assert.equal(inferProviderFromModelId('agnes-3.0-flash'), 'agnes');
    assert.equal(inferProviderFromModelId('agnes/agnes-3.0-flash'), 'agnes');
    assert.equal(inferProviderFromModelId('gemini-3.5-flash'), 'gemini');
    assert.equal(inferProviderFromModelId('qwen3.8-flash'), 'qwen');
    assert.equal(inferProviderFromModelId('qwen/qwen3.8-27b'), 'groq');
    assert.equal(inferProviderFromModelId('gpt-4o'), 'openai');
    assert.equal(inferProviderFromModelId('whisper-large-v3-turbo'), 'groq');
    assert.equal(inferProviderFromModelId('IFM/K2-Horizon-375B-A23B'), 'ifm');
    assert.equal(inferProviderFromModelId('ifm/k2-horizon-375b-a23b'), 'ifm');
    assert.equal(inferProviderFromModelId('glm-4.7-flash'), 'zai');
    assert.equal(inferProviderFromModelId('glm-4.6v-flash'), 'zai');
    assert.equal(inferProviderFromModelId('@cf/meta/llama-3.1-8b-instruct'), 'cloudflare');
  });
  it('stripRoutingPrefix garde openrouter/free et retire groq/', () => {
    assert.equal(stripRoutingPrefix('groq/openai/gpt-oss-120b', 'groq'), 'openai/gpt-oss-120b');
    assert.equal(stripRoutingPrefix('openrouter/free', 'openrouter'), 'openrouter/free');
    assert.equal(stripRoutingPrefix('IFM/K2-Horizon-375B-A23B', 'ifm'), 'IFM/K2-Horizon-375B-A23B');
  });
});

describe('Orchestrateur serveur : nouvelle cascade', () => {
  it('BALANCED gratuit en premier : IFM, Z.ai, Gemini flash, Groq, lite, réserves, OpenRouter :free, Cloudflare, puis gpt-4o-mini payant en dernier', () => {
    assert.deepEqual(
      candidatesFor('BALANCED', {} as NodeJS.ProcessEnv).map((c) => `${c.provider}:${c.model}`),
      ['ifm:IFM/K2-Horizon-375B-A23B', 'zai:glm-4.7-flash', 'gemini:gemini-3.8-flash', 'gemini:gemini-3.5-flash', 'gemini:gemini-3.5-flash-lite', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3-flash-preview', 'gemini:gemma-4-26b-a4b-it', 'openrouter:openrouter/free', 'cloudflare:@cf/meta/llama-3.1-8b-instruct-fp8-fast', 'openrouter:openai/gpt-4o-mini']
    );
    for (const s of ['FREE', 'ECO', 'MAX_QUALITY', 'BALANCED'] as const) {
      for (const c of candidatesFor(s, {} as NodeJS.ProcessEnv)) assert.equal(isDeadModel(c.model), false, `${s}: ${c.model}`);
    }
  });

  it('AI_MODEL_OPENROUTER_FALLBACK=openrouter/free garde un repli strictement gratuit', () => {
    const c = candidatesFor('BALANCED', { AI_MODEL_OPENROUTER_FALLBACK: 'openrouter/free' } as NodeJS.ProcessEnv);
    assert.ok(c.some((x) => x.model === 'openrouter/free'));
    assert.ok(!c.some((x) => x.model === 'openai/gpt-4o-mini'));
  });

  it('demander llama-3.3-70b-versatile envoie gpt-oss-120b à Groq (jamais le modèle mort)', async () => {
    CircuitBreaker.reset(); resetSharedAiState();
    const d = deps(() => json(200, OK_CHAT), { groq: 'k-groq' });
    const out = await runOrchestrated(
      { messages: [{ role: 'user', content: 'bonjour' }], provider: 'groq', model: 'groq/llama-3.3-70b-versatile', apiKeys: {}, subject: 's1' } as never,
      d.deps
    );
    assert.equal(d.calls[0].url, 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(d.calls[0].body.model, 'openai/gpt-oss-120b');
    assert.equal(out.provider, 'groq');
  });

  it('openai/gpt-oss-20b sans provider explicite part chez Groq avec le bon identifiant', async () => {
    CircuitBreaker.reset(); resetSharedAiState();
    const d = deps(() => json(200, OK_CHAT), { groq: 'k-groq', openai: 'k-openai' });
    await runOrchestrated(
      { messages: [{ role: 'user', content: 'bonjour' }], model: 'openai/gpt-oss-20b', apiKeys: {}, subject: 's2' } as never,
      d.deps
    );
    assert.match(d.calls[0].url, /api\.groq\.com/);
    assert.equal(d.calls[0].body.model, 'openai/gpt-oss-20b');
  });
});
