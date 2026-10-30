import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

function expect(actual: any) {
  return {
    toBe: (v: any) => assert.equal(actual, v),
    toEqual: (v: any) => assert.deepEqual(actual, v),
    toBeUndefined: () => assert.equal(actual, undefined),
    toBeGreaterThan: (v: number) => assert.ok(actual > v, `${actual} > ${v}`),
    toBeLessThan: (v: number) => assert.ok(actual < v, `${actual} < ${v}`),
    toMatchObject: (v: Record<string, unknown>) => { for (const k of Object.keys(v)) assert.deepEqual(actual?.[k], v[k], k); },
    not: { toContain: (v: any) => assert.ok(!actual.includes(v)) },
  };
}
import { HfRouterCatalog, hfWireModel, parseHfModels, resolveHfModel, sharedHfCatalog } from '../server/ai/huggingfaceCatalog';
import { run } from '../server/ai/adapters/huggingface';
import { tierOf, estimateCallEur } from '../server/ai/freeTier';
import { modelsRequestFor } from '../server/ai/liveCatalog';
import { createProviderKeyCollector } from '../server/ai/providerKeys';
import { assessRequest } from '../server/ai/policy';

const CATALOG = {
  data: [
    { id: 'openai/gpt-oss-120b', architecture: { output_modalities: ['text'] }, providers: [
      { provider: 'groq', status: 'live', pricing: { input: 0.15, output: 0.6 } },
      { provider: 'novita', status: 'live', pricing: { input: 0.1, output: 0.5 } },
    ] },
    { id: 'Qwen/Qwen3.6-27B', architecture: { output_modalities: ['text'] }, providers: [{ provider: 'deepinfra', status: 'live', pricing: { input: 0.2, output: 0.8 } }] },
    { id: 'old/retired', providers: [{ provider: 'x', status: 'error' }] },
    { id: 'black-forest-labs/FLUX.1-dev', architecture: { output_modalities: ['image'] }, providers: [{ provider: 'fal-ai', status: 'live' }] },
  ],
};

function mockFetch(handler: (url: string, init: any) => { status: number; body: unknown }) {
  const calls: Array<{ url: string; init: any }> = [];
  const f = (async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    const r = handler(String(url), init);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { f, calls };
}

const decision = assessRequest({ text: 'bonjour', env: {}, allProviders: ['huggingface'], paidProviders: ['huggingface'] }) as any;

describe('Hugging Face — catalogue vivant', () => {
  it('garde le prix le plus bas des fournisseurs live et ignore les modèles hors service', () => {
    const e = parseHfModels(CATALOG);
    expect(e.map((x) => x.id)).not.toContain('old/retired');
    expect(e.find((x) => x.id === 'openai/gpt-oss-120b')).toMatchObject({ inputPerM: 0.1, outputPerM: 0.5, free: false });
  });
  it('remplace un modèle retiré par un successeur (même auteur, sinon défaut) sans jamais lever', () => {
    const e = parseHfModels(CATALOG);
    expect(resolveHfModel('huggingface/Qwen/Qwen2-old', e)).toBe('Qwen/Qwen3.6-27B');
    expect(resolveHfModel('unknown/model', e)).toBe('openai/gpt-oss-120b');
    expect(resolveHfModel('openai/gpt-oss-120b:groq', e)).toBe('openai/gpt-oss-120b');
    expect(resolveHfModel('x/y', null)).toBe('x/y');
  });
  it('politique :cheapest par défaut, suffixe explicite conservé', () => {
    expect(hfWireModel('huggingface/openai/gpt-oss-120b', 'openai/gpt-oss-120b')).toBe('openai/gpt-oss-120b:cheapest');
    expect(hfWireModel('openai/gpt-oss-120b:fastest', 'openai/gpt-oss-120b')).toBe('openai/gpt-oss-120b:fastest');
  });
  it('la liste est lue SANS jeton (aucune clé utilisateur envoyée) et reste disponible en cas d’échec', async () => {
    let now = 0;
    const cat = new HfRouterCatalog({ now: () => now, ttlMs: 10 });
    const ok = mockFetch(() => ({ status: 200, body: CATALOG }));
    expect((await cat.list(ok.f))?.length).toBe(3);
    expect(ok.calls[0].init.headers.Authorization).toBeUndefined();
    now = 100;
    const ko = mockFetch(() => ({ status: 500, body: {} }));
    expect((await cat.list(ko.f))?.length).toBe(3);
  });
  it('catalogue par clé : /models du routeur avec Bearer', () => {
    expect(modelsRequestFor({ provider: 'huggingface', apiKey: 'hf_test_123456' })?.url).toBe('https://router.huggingface.co/v1/models');
  });
});

describe('Hugging Face — palier et coût', () => {
  beforeEach(() => sharedHfCatalog.reset());
  it('PAYANT par défaut (compte gratuit = 0 crédit) ; AI_HF_TIER=free pour un compte PRO', () => {
    expect(tierOf('huggingface', 'openai/gpt-oss-120b', {})).toBe('paid');
    expect(tierOf('huggingface', 'openai/gpt-oss-120b', { AI_HF_TIER: 'free' })).toBe('free');
  });
  it('estimation de coût basée sur le prix vivant le plus bas', async () => {
    await sharedHfCatalog.list(mockFetch(() => ({ status: 200, body: CATALOG })).f);
    const eur = estimateCallEur('openai/gpt-oss-120b', 3_000_000, 1_000_000);
    const fallbackEur = estimateCallEur('inconnu/zzz', 3_000_000, 1_000_000);
    expect(eur).toBeGreaterThan(0);
    expect(eur).toBeLessThan(fallbackEur);
  });
});

describe('Hugging Face — adaptateur (mock, aucun réseau)', () => {
  beforeEach(() => sharedHfCatalog.reset());
  it('appelle le routeur compatible OpenAI avec le jeton de l’utilisateur et :cheapest', async () => {
    const m = mockFetch((url) =>
      url.endsWith('/models')
        ? { status: 200, body: CATALOG }
        : { status: 200, body: { model: 'openai/gpt-oss-120b', choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 } } }
    );
    const r = await run(
      { provider: 'huggingface', model: 'huggingface/openai/gpt-oss-120b', messages: [{ role: 'user', content: 'bonjour' }] },
      { decision, apiKey: 'hf_user_A_secret', fetchImpl: m.f, timeoutMs: 5000, maxAttempts: 1 }
    );
    expect(r.text).toBe('ok');
    const chat = m.calls.find((c) => c.url.endsWith('/chat/completions'))!;
    expect(chat.url).toBe('https://router.huggingface.co/v1/chat/completions');
    expect(chat.init.headers.Authorization).toBe('Bearer hf_user_A_secret');
    expect(JSON.parse(chat.init.body).model).toBe('openai/gpt-oss-120b:cheapest');
  });
  it('modèle retiré (404) : nouvelle tentative avec un successeur du catalogue', async () => {
    const models: string[] = [];
    const m = mockFetch((url, init) => {
      if (url.endsWith('/models')) return { status: 200, body: CATALOG };
      const mdl = JSON.parse(init.body).model;
      models.push(mdl);
      return mdl.startsWith('openai/') ? { status: 404, body: { error: 'model not found' } } : { status: 200, body: { choices: [{ message: { content: 'ok2' } }] } };
    });
    const r = await run(
      { provider: 'huggingface', model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: 'x' }] },
      { decision, apiKey: 'hf_user_A_secret', fetchImpl: m.f, timeoutMs: 5000, maxAttempts: 1 }
    );
    expect(r.text).toBe('ok2');
    expect(models).toEqual(['openai/gpt-oss-120b:cheapest', 'Qwen/Qwen3.6-27B:cheapest']);
  });
});

describe('Hugging Face — clés hermétiques par compte', () => {
  it('le jeton vient du coffre du compte, jamais de HF_TOKEN serveur pour un non-admin', async () => {
    const collect = createProviderKeyCollector({
      resolveAccountKeys: async () => ({ huggingface: 'hf_vault_userB_123' }),
      isAdminUser: () => false,
      allowServerFallback: true,
      isValidGeminiKey: () => true,
      env: { HF_TOKEN: 'hf_server_secret_999' },
    });
    expect((await collect({ headers: {} } as any)).huggingface).toBe('hf_vault_userB_123');
    const collectNoVault = createProviderKeyCollector({
      resolveAccountKeys: async () => ({}),
      isAdminUser: () => false,
      allowServerFallback: true,
      isValidGeminiKey: () => true,
      env: { HF_TOKEN: 'hf_server_secret_999' },
    });
    expect((await collectNoVault({ headers: {} } as any)).huggingface).toBeUndefined();
  });
});
