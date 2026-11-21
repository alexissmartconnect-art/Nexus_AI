import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  applyFreeFirstPolicy,
  isFreeOpenRouterModel,
  isFreeReliableModel,
} from '../src/lib/freeModelPolicy';
import { candidatesFor, runOrchestrated } from '../server/ai/orchestrator';
import { CAPABILITIES } from '../server/ai/capability';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { resetSharedAiState } from '../server/ai/freeTier';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function makeDeps(fetchImpl: typeof fetch, keys: Record<string, string>) {
  CircuitBreaker.reset(); resetSharedAiState();
  return {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
    fetchImpl,
    timeoutMs: 5000,
    serverKeys: keys,
    env: { AI_ZDR_MODE: 'strict' } as NodeJS.ProcessEnv,
  } as never;
}

const baseInput = {
  messages: [{ role: 'user' as const, content: 'Dis bonjour en une phrase.' }],
  subject: 'user:test-free-policy',
};

describe('Politique gratuit fiable — classification', () => {
  it('OpenRouter : seuls :free et le routeur free sont gratuits (auto = payant)', () => {
    assert.equal(isFreeOpenRouterModel('openrouter/free'), true);
    assert.equal(isFreeOpenRouterModel('meta-llama/llama-3.3-70b-instruct:free'), true);
    assert.equal(isFreeOpenRouterModel('openrouter/auto'), false);
    assert.equal(isFreeOpenRouterModel('anthropic/claude-sonnet-5.5'), false);
    assert.equal(isFreeOpenRouterModel(''), false);
  });

  it('fournisseurs : Gemini Flash/Lite oui, Pro non ; payants toujours non', () => {
    assert.equal(isFreeReliableModel('gemini', 'gemini-3.8-flash'), true);
    assert.equal(isFreeReliableModel('gemini', 'gemini-3.1-flash-lite'), true);
    assert.equal(isFreeReliableModel('gemini', 'gemini-3.1-pro-preview'), false);
    assert.equal(isFreeReliableModel('groq', 'llama-3.3-70b-versatile'), true);
    assert.equal(isFreeReliableModel('mistral', 'codestral-2501'), false);
    assert.equal(isFreeReliableModel('ifm', 'IFM/K2-Horizon-375B-A23B'), true);
    assert.equal(isFreeReliableModel('zai', 'glm-4.7-flash'), true);
    assert.equal(isFreeReliableModel('openai', 'gpt-4o'), false);
    assert.equal(isFreeReliableModel('anthropic', 'claude-3-7-sonnet'), false);
    assert.equal(isFreeReliableModel('deepseek', 'deepseek-chat'), false);
    assert.equal(isFreeReliableModel('qwen', 'qwen3.8-max'), false);
    assert.equal(isFreeReliableModel('agnes', 'agnes-2.5-flash'), false);
  });

  it('applyFreeFirstPolicy : gratuits d’abord, Agnes en secours, Pollinations jamais silencieux, payants retirés', () => {
    const out = applyFreeFirstPolicy([
      { provider: 'openrouter', model: 'openrouter/auto' },
      { provider: 'agnes', model: 'agnes-2.5-flash' },
      { provider: 'gemini', model: 'gemini-3.5-flash' },
      { provider: 'openai', model: 'gpt-4o' },
      { provider: 'groq', model: 'openai/gpt-oss-120b' },
      { provider: 'gemini', model: 'gemini-3.1-pro-preview' },
      { provider: 'pollinations', model: 'pollinations/mistral-nemo' },
    ]);
    assert.deepEqual(
      out.map((c) => `${c.provider}:${c.model}`),
      [
        'gemini:gemini-3.5-flash',
        'groq:openai/gpt-oss-120b',
        'agnes:agnes-2.5-flash',
      ]
    );
  });

  it('choix explicite de l’utilisateur conservé en tête, même payant ou Agnes', () => {
    const out = applyFreeFirstPolicy(
      [
        { provider: 'anthropic', model: 'claude-3-7-sonnet' },
        { provider: 'groq', model: 'llama-3.3-70b-versatile' },
        { provider: 'openai', model: 'gpt-4o' },
      ],
      { preserveFirst: true }
    );
    assert.deepEqual(out.map((c) => c.provider), ['anthropic', 'groq']);
  });
});

describe('Politique gratuit fiable — serveur', () => {
  it('candidatesFor BALANCED/FREE/ECO : que des paliers gratuits, jamais openrouter/auto', () => {
    for (const strategy of ['BALANCED', 'FREE', 'ECO'] as const) {
      for (const c of candidatesFor(strategy, {} as NodeJS.ProcessEnv)) {
        assert.notEqual(c.model, 'openrouter/auto', `${strategy} contient openrouter/auto`);
        assert.ok(CAPABILITIES[c.provider]?.freeTier, `${strategy} contient ${c.provider} (payant)`);
        assert.notEqual(c.provider, 'agnes');
      }
    }
  });

  it('clé payante personnelle (OpenAI) jamais tentée automatiquement ; Agnes répond en secours', async () => {
    const hosts: string[] = [];
    const fetchImpl = (async (url: string) => {
      hosts.push(String(url));
      if (String(url).includes('agnes-ai')) {
        return jsonResponse({ choices: [{ message: { content: 'Secours Agnes.' } }], usage: { total_tokens: 5 } });
      }
      return jsonResponse({ error: { message: 'indisponible' } }, 503);
    }) as unknown as typeof fetch;
    const out = await runOrchestrated(
      { ...baseInput, apiKeys: { openai: 'k-oa', agnes: 'k-ag' } },
      makeDeps(fetchImpl, {})
    );
    assert.equal(out.provider, 'agnes');
    assert.ok(!hosts.some((h) => h.includes('api.openai.com')), 'OpenAI ne doit pas être appelé automatiquement');
    // Agnes est bien le DERNIER appel réseau (secours après les gratuits tentés).
    assert.ok(hosts[hosts.length - 1].includes('agnes-ai'));
  });

  it('Agnes explicitement demandé reste essayé en premier (choix délibéré)', async () => {
    const hosts: string[] = [];
    const fetchImpl = (async (url: string) => {
      hosts.push(String(url));
      return jsonResponse({ choices: [{ message: { content: 'OK.' } }], usage: { total_tokens: 5 } });
    }) as unknown as typeof fetch;
    const out = await runOrchestrated(
      { ...baseInput, provider: 'agnes', model: 'agnes-2.5-flash', apiKeys: { agnes: 'k-ag', groq: 'k-gr' } },
      makeDeps(fetchImpl, {})
    );
    assert.equal(out.provider, 'agnes');
    assert.ok(hosts[0].includes('agnes-ai'));
  });
});

describe('Politique gratuit fiable — gardes de câblage', () => {
  it('le moteur client laisse la politique gratuit-d’abord au serveur (aucun payant choisi automatiquement)', () => {
    const engine = read('src/lib/orchestratorEngine.ts');
    // Cascade unique côté serveur : en mode auto, le client n’envoie un modèle que s’il est gratuit fiable (ou Agnes),
    // sinon le serveur choisit (gratuit d’abord, payant seulement avec accord explicite).
    assert.match(engine, /autoPicked && route\.provider && route\.model && !isFreeReliableModel\(route\.provider, route\.model\)/);
    assert.doesNotMatch(engine, /applyFreeFirstPolicy\(/);
  });

  it('priorité par défaut et délégation : aucun modèle payant automatique', () => {
    const pricing = read('src/lib/pricing.ts');
    const block = pricing.slice(pricing.indexOf('const DEFAULT_PRIORITY_ORDER'), pricing.indexOf('];', pricing.indexOf('const DEFAULT_PRIORITY_ORDER')));
    assert.ok(!/claude|gpt-4o|deepseek-r1|pro-preview/.test(block), 'DEFAULT_PRIORITY_ORDER doit être 100 % gratuit (+ Agnes secours)');
    const worker = pricing.slice(pricing.indexOf('const pickBestWorker'), pricing.indexOf('const hasVideo'));
    assert.ok(!/openrouter\/auto|gpt-4o|claude-3-7|qwen3\.8-max|deepseek\/deepseek-chat/.test(worker), 'pickBestWorker ne doit retourner que du gratuit');
  });

  it('transcription d’analyse : Whisper payant retiré de l’automatique', () => {
    const t = read('server/ai/transcription.ts');
    assert.ok(!t.includes("providerKeys.openai) {\n    whisperCandidates.push"));
    assert.ok(!/whisperCandidates\.push\(\{ provider: 'openai'/.test(t));
  });

  it('les écrans ne retombent plus sur openrouter/auto', () => {
    for (const f of ['src/components/OrchestratorView.tsx', 'src/components/NexusVoiceOrbScreen.tsx', 'src/components/NexusOrbHomeView.tsx']) {
      assert.ok(!read(f).includes("'openrouter/auto'"), f);
    }
  });
});
