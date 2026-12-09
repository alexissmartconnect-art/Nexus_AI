import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { OFFICIAL_PROVIDERS } from '../src/components/SettingsModal';
import { WORKFLOW_PROVIDERS_CATALOG } from '../src/components/workflows/workflowConstants';
import { PROVIDER_METADATA, MASTER_MODELS_CATALOG } from '../src/lib/pricing';
import { INITIAL_API_KEYS } from '../src/data/defaultData';

describe('Official API Providers Architecture & Whitelist Tests', () => {
  const allowedProviderIds = [
    'gemini',
    'openrouter',
    'anthropic',
    'openai',
    'deepseek',
    'mistral',
    'groq',
    'qwen',
    'agnes',
    // Ajoutés avec le sélecteur de région (Asie) : consoles distinctes International / Chine, clés non interchangeables.
    'minimax',
    'krea',
    // Hugging Face Inference Providers (routeur compatible OpenAI, jeton BYOK), ajouté le 30/10/2026.
    'huggingface',
    'ifm',
    'zai',
    // Meta Muse (BYOK payant, ajouté le 09/12/2026).
    'meta',
    'cloudflare',
    'pollinations',
  ];

  test('1. OFFICIAL_PROVIDERS contains the official providers including Pollinations', () => {
    assert.equal(OFFICIAL_PROVIDERS.length, 17, 'Must contain exactly 17 official providers');
    const ids = OFFICIAL_PROVIDERS.map((p) => p.id);
    for (const allowed of allowedProviderIds) {
      assert.ok(ids.includes(allowed as any), `Provider ${allowed} must be present`);
    }

    // Verify deprecated providers are absent
    const deprecated = ['venice', 'ollama', 'waha'];
    for (const dep of deprecated) {
      assert.ok(!ids.includes(dep as any), `Deprecated provider ${dep} must not be in OFFICIAL_PROVIDERS`);
    }
  });

  test('2. INITIAL_API_KEYS contains exclusively the official providers', () => {
    for (const k of INITIAL_API_KEYS) {
      assert.ok(
        allowedProviderIds.includes(k.provider),
        `INITIAL_API_KEYS contains unauthorized provider: ${k.provider}`
      );
    }
  });

  test('3. PROVIDER_METADATA maps the official providers with official endpoints and details', () => {
    for (const provId of allowedProviderIds) {
      const meta = PROVIDER_METADATA[provId as keyof typeof PROVIDER_METADATA];
      assert.ok(meta, `Metadata for ${provId} must exist`);
      assert.ok(meta.label.length > 0, `Label for ${provId} must not be empty`);
      assert.ok(meta.keyUrl.startsWith('https://'), `keyUrl for ${provId} must be a valid secure URL`);
    }
  });

  test('4. WORKFLOW_PROVIDERS_CATALOG is restricted strictly to the 5 official workflow providers', () => {
    assert.equal(WORKFLOW_PROVIDERS_CATALOG.length, 5, 'Workflow providers must be exactly 5');
    const workflowProvIds = WORKFLOW_PROVIDERS_CATALOG.map((p) => p.id);
    for (const allowed of ['gemini', 'openrouter', 'mistral', 'groq', 'agnes']) {
      assert.ok(workflowProvIds.includes(allowed), `Workflow catalog must include ${allowed}`);
    }
  });

  test('5. MASTER_MODELS_CATALOG contains premier models for all official providers', () => {
    const catalogProviders = ['gemini', 'openrouter', 'mistral', 'groq', 'agnes'];
    for (const provId of catalogProviders) {
      const models = MASTER_MODELS_CATALOG.filter(
        (m) => m.provider === provId || (provId === 'gemini' && m.provider === 'google')
      );
      assert.ok(models.length > 0, `At least one model must be present for provider ${provId}`);
    }

    // Specific flagship models
    assert.ok(
      MASTER_MODELS_CATALOG.some((m) => m.id === 'gemini-3.8-flash' || m.id.includes('gemini')),
      'Gemini Flash must exist'
    );
    assert.ok(
      MASTER_MODELS_CATALOG.some((m) => m.id === 'openrouter/free'),
      'OpenRouter Free router must exist'
    );
    assert.ok(
      MASTER_MODELS_CATALOG.some((m) => m.id === 'groq/openai/gpt-oss-120b'),
      'Groq GPT-OSS 120B must exist'
    );
    assert.ok(
      MASTER_MODELS_CATALOG.some((m) => m.id === 'mistral/codestral-latest' || m.id.includes('codestral')),
      'Mistral Codestral must exist'
    );
    assert.ok(
      MASTER_MODELS_CATALOG.some((m) => m.id === 'agnes/agnes-2.5-flash'),
      'Agnes 2.5 Flash must exist'
    );
    assert.ok(MASTER_MODELS_CATALOG.some((m) => m.id === 'IFM/K2-Horizon-375B-A23B'), 'IFM K2 Horizon must exist');
    assert.ok(MASTER_MODELS_CATALOG.some((m) => m.id === 'glm-4.7-flash'), 'GLM-4.7-Flash must exist');
    assert.ok(MASTER_MODELS_CATALOG.some((m) => m.id === 'glm-4.6v-flash'), 'GLM-4.6V-Flash must exist');
    assert.ok(MASTER_MODELS_CATALOG.some((m) => m.id === '@cf/meta/llama-3.1-8b-instruct-fp8-fast'), 'Cloudflare Llama must exist');
  });
});
