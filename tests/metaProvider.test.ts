/**
 * Meta Muse (Meta Model API) — BYOK payant. AUCUN réseau : fetch est injecté.
 * Docs vérifiées le 09/12/2026 : dev.meta.ai/docs/{models,pricing-rate-limits,protocols/chat-completions},
 * dev.meta.ai/help/policies-and-privacy/zero-data-retention.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../server/ai/adapters/meta';
import { META_DEFAULT_MODEL, isMetaTrainingModel, metaPricePerM, metaReasoningEffort, parseMetaModels } from '../server/ai/metaCatalog';
import { modelsRequestFor, parseModelIds, isCatalogProvider } from '../server/ai/liveCatalog';
import { findSuccessor } from '../server/ai/modelSuccessor';
import { assessRequest, retentionOf } from '../server/ai/policy';
import { CAPABILITIES } from '../server/ai/capability';
import { tierOf, estimateCallEur, resetSharedAiState } from '../server/ai/freeTier';
import { defaultModelFor, priceEur, runOrchestrated, AiOrchestratorError, TEXT_PROVIDERS, candidatesFor } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { checkNewProviderHealth } from '../server/ai/newProviderHealth';
import { inferProviderFromModel } from '../server/ai/routes';
import { inferProviderFromModelId } from '../src/lib/modelDefaults';
import { probeKey } from '../scripts/lib/keyProbes.mjs';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { AiProviderError } from '../server/ai/types';

// Réponse réelle de GET /v1/models (09/12/2026) : `created` vaut 0, des modèles non texte et des variantes Contributor y figurent.
const MODELS = {
  object: 'list',
  data: [
    'muse-ember-1.1', 'muse-ember-1.0', 'muse-wonder-1.0', 'sam-3.1', 'muse-spark-1.3-contributor', 'muse-voice-transcribe-1.0',
    'muse-spark-1.3', 'muse-image-1.0', 'muse-spark-1.2-contributor', 'muse-spark-1.2', 'muse-spark-1.1',
  ].map((id) => ({ id, object: 'model', created: 0, owned_by: 'meta' })),
};

type Call = { url: string; init: any };
function mockFetch(handler: (url: string, init: any) => Response) {
  const calls: Call[] = [];
  const f = (async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  }) as unknown as typeof fetch;
  return { f, calls };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const decision = assessRequest({ text: 'bonjour', env: { AI_ZDR_MODE: 'client' }, zeroRetentionPreference: false, allProviders: ['meta'], paidProviders: ['meta'] }) as any;
const OK = { model: 'muse-wonder-1.0', choices: [{ message: { content: 'Bonjour !' } }], usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 } };

describe('Meta Muse — liste vivante et filtres', () => {
  it('ne garde que les modèles de texte Standard (ni image, voix, SAM, ni « contributor »)', () => {
    const ids = parseMetaModels(MODELS);
    assert.deepEqual(ids.sort(), ['muse-ember-1.0', 'muse-ember-1.1', 'muse-spark-1.1', 'muse-spark-1.2', 'muse-spark-1.3', 'muse-wonder-1.0']);
    assert.ok(ids.every((id) => !isMetaTrainingModel(id)));
    assert.deepEqual(parseModelIds('meta', MODELS).sort(), ids.sort());
  });
  it('le catalogue vivant lit GET /v1/models avec la clé de l’utilisateur', () => {
    assert.ok(isCatalogProvider('meta'));
    const r = modelsRequestFor({ provider: 'meta', apiKey: 'meta_user_key_123' });
    assert.equal(r?.url, 'https://api.meta.ai/v1/models');
    assert.equal(r?.headers.Authorization, 'Bearer meta_user_key_123');
  });
  it('un modèle retiré a un successeur dans la liste vivante (même famille, version supérieure)', () => {
    const live = parseMetaModels({ data: [{ id: 'muse-spark-1.3' }, { id: 'muse-spark-1.2' }, { id: 'muse-wonder-1.1' }, { id: 'muse-wonder-1.0' }] });
    assert.equal(findSuccessor('muse-spark-1.1', live)?.model, 'muse-spark-1.3');
    assert.equal(findSuccessor('muse-wonder-1.0', live)?.model, 'muse-wonder-1.1');
  });
  it('repli documenté et reconnaissance du fournisseur par le nom du modèle', () => {
    assert.equal(META_DEFAULT_MODEL, 'muse-wonder-1.0');
    assert.equal(defaultModelFor('meta', {}), 'muse-wonder-1.0');
    assert.equal(defaultModelFor('meta', { AI_MODEL_META: 'muse-spark-1.3' }), 'muse-spark-1.3');
    assert.equal(inferProviderFromModelId('muse-spark-1.3'), 'meta');
    assert.equal(inferProviderFromModel('meta/muse-wonder-1.0'), 'meta');
  });
});

describe('Meta Muse — politique, palier et coût', () => {
  it('classe « collects » : jamais choisi quand la rétention zéro est exigée, même avec une clé personnelle', () => {
    assert.equal(retentionOf('meta'), 'collects');
    assert.equal(CAPABILITIES.meta.retention, 'collects');
    const strict = assessRequest({ text: 'bonjour', env: { AI_ZDR_MODE: 'strict' }, allProviders: TEXT_PROVIDERS, paidProviders: ['meta', 'gemini'] });
    assert.ok(!strict.allowedProviders.includes('meta'));
    const protectedByDefault = assessRequest({ text: 'bonjour', env: { AI_ZDR_MODE: 'client' }, allProviders: TEXT_PROVIDERS, paidProviders: ['meta'] });
    assert.ok(!protectedByDefault.allowedProviders.includes('meta'));
    const consented = assessRequest({ text: 'bonjour', env: { AI_ZDR_MODE: 'client' }, zeroRetentionPreference: false, allProviders: TEXT_PROVIDERS, paidProviders: ['meta'] });
    assert.ok(consented.allowedProviders.includes('meta'));
    const sensitive = assessRequest({ text: 'écris à jean.dupont@example.com, mon IBAN FR7630006000011234567890189', env: { AI_ZDR_MODE: 'client' }, zeroRetentionPreference: false, allProviders: TEXT_PROVIDERS, paidProviders: ['meta'] });
    assert.ok(!sensitive.allowedProviders.includes('meta'));
  });
  it('toujours PAYANT (aucun palier gratuit, la promo Ember 1.1 est ignorée)', () => {
    assert.equal(CAPABILITIES.meta.freeTier, false);
    for (const m of ['muse-wonder-1.0', 'muse-spark-1.3', 'muse-ember-1.1', 'inconnu']) assert.equal(tierOf('meta', m, {}), 'paid');
  });
  it('tarifs Standard publiés, jamais ceux des variantes Contributor', () => {
    assert.deepEqual(metaPricePerM('muse-wonder-1.0'), { inputPerM: 4, outputPerM: 20 });
    assert.deepEqual(metaPricePerM('muse-spark-1.3'), { inputPerM: 1.25, outputPerM: 4.25 });
    assert.deepEqual(metaPricePerM('muse-ember-1.0'), { inputPerM: 0.1, outputPerM: 0.5 });
    assert.equal(metaPricePerM('muse-spark-1.3-contributor'), null);
    assert.equal(metaPricePerM('autre'), null);
    const eur = priceEur('meta', 'muse-wonder-1.0', { promptTokens: 1_000_000, completionTokens: 1_000_000, totalTokens: 2_000_000, measured: true });
    assert.equal(eur.known, true);
    assert.ok(eur.costEur! > 20 && eur.costEur! < 26, String(eur.costEur));
    assert.equal(priceEur('meta', 'muse-wonder-1.0', { promptTokens: 1, completionTokens: 1, totalTokens: 2, measured: false }).known, false);
    assert.ok(estimateCallEur('muse-spark-1.3', 3000, 1000) < estimateCallEur('muse-wonder-1.0', 3000, 1000));
  });
  it('n’entre jamais dans les cascades gratuites par défaut', () => {
    for (const s of ['FREE', 'ECO', 'BALANCED', 'MAX_QUALITY'] as const) assert.ok(!candidatesFor(s, {}).some((c) => c.provider === 'meta'));
  });
  it('effort de raisonnement : « low » par défaut (le défaut Meta est « max »), surcharge validée', () => {
    assert.equal(metaReasoningEffort({}), 'low');
    assert.equal(metaReasoningEffort({ AI_META_REASONING_EFFORT: 'high' }), 'high');
    assert.equal(metaReasoningEffort({ AI_META_REASONING_EFFORT: 'none' }), 'low'); // « none » = HTTP 400 chez Meta
  });
});

describe('Meta Muse — adaptateur (mock, aucun réseau)', () => {
  it('Chat Completions avec la clé de l’utilisateur, effort low, jamais de variante Contributor', async () => {
    const m = mockFetch(() => json(200, OK));
    const r = await run(
      { provider: 'meta', model: 'meta/muse-spark-1.3-contributor', messages: [{ role: 'user', content: 'bonjour' }], maxOutputTokens: 200 },
      { decision, apiKey: 'meta_user_A_secret', fetchImpl: m.f, timeoutMs: 5000, maxAttempts: 1 },
    );
    assert.equal(r.text, 'Bonjour !');
    assert.equal(r.provider, 'meta');
    assert.deepEqual([r.usage.promptTokens, r.usage.completionTokens, r.usage.measured], [10, 4, true]);
    assert.equal(m.calls.length, 1);
    assert.equal(m.calls[0].url, 'https://api.meta.ai/v1/chat/completions');
    assert.equal(m.calls[0].init.headers.Authorization, 'Bearer meta_user_A_secret');
    const body = JSON.parse(m.calls[0].init.body);
    assert.equal(body.model, 'muse-spark-1.3');
    assert.equal(body.reasoning_effort, 'low');
    assert.equal(body.stream, false);
    assert.equal(body.max_tokens, 200);
  });
  it('flux SSE : les jetons arrivent au fil de l’eau (format OpenAI)', async () => {
    const sse = [
      'data: {"choices":[{"delta":{"role":"assistant","content":"Bon"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"jour"}}]}\n\n',
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":5,"completion_tokens":2,"total_tokens":7}}\n\n',
      'data: [DONE]\n\n',
    ];
    const f = (async () => new Response(new ReadableStream({ start(c) { for (const s of sse) c.enqueue(new TextEncoder().encode(s)); c.close(); } }), { status: 200, headers: { 'content-type': 'text/event-stream' } })) as unknown as typeof fetch;
    const got: string[] = [];
    const r = await run(
      { provider: 'meta', model: 'muse-wonder-1.0', messages: [{ role: 'user', content: 'x' }] },
      { decision, apiKey: 'meta_user_A_secret', fetchImpl: f, timeoutMs: 5000, maxAttempts: 1, onDelta: (c) => got.push(c) },
    );
    assert.equal(r.text, 'Bonjour');
    assert.deepEqual(got, ['Bon', 'jour']);
    assert.equal(r.usage.totalTokens, 7);
  });
  it('402 « billing_not_configured » (réponse réelle sans moyen de paiement) = erreur de crédit actionnable', async () => {
    const body = { output: [], error: { code: 'billing_not_configured', message: 'Billing verification failed. Billing Issue.', param: null, type: 'billing_error' } };
    const m = mockFetch(() => json(402, body));
    await assert.rejects(
      run({ provider: 'meta', model: 'muse-wonder-1.0', messages: [{ role: 'user', content: 'x' }] }, { decision, apiKey: 'meta_user_A_secret', fetchImpl: m.f, timeoutMs: 5000, maxAttempts: 1 }),
      (e: any) => e instanceof AiProviderError && e.kind === 'credit' && e.status === 402,
    );
  });
});

describe('Meta Muse — orchestrateur (BYOK, paiement, politique)', () => {
  beforeEach(() => { CircuitBreaker.reset(); resetSharedAiState(); });
  const deps = (f: typeof fetch, env: Record<string, string>) => ({
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
    fetchImpl: f, timeoutMs: 5000, serverKeys: {}, env: env as NodeJS.ProcessEnv,
  });
  const base = { messages: [{ role: 'user' as const, content: 'bonjour' }], subject: 'uid:meta-test', provider: 'meta' as const, model: 'muse-wonder-1.0', pinnedOnly: true, apiKeys: { meta: 'meta_user_A_secret' } };

  it('repli automatique de la cascade : payant, donc sans accord aucune génération n’est envoyée et une estimation ≈ est renvoyée', async () => {
    const m = mockFetch(() => json(200, OK));
    const cascade = { messages: base.messages, subject: base.subject, apiKeys: base.apiKeys, zeroRetentionPreference: false, requirePaidConfirmation: true };
    await assert.rejects(
      runOrchestrated(cascade, deps(m.f, { AI_ZDR_MODE: 'client', AI_PAID_BUDGET_EUR_PER_DAY: '1' })),
      (e: any) => e instanceof AiOrchestratorError && e.code === 'PAID_CONFIRMATION_REQUIRED' && Boolean(e.paid?.quote),
    );
    assert.ok(m.calls.every((c) => !c.url.endsWith('/chat/completions')));
  });
  it('choix explicite de Meta sur sa propre clé : passe, avec l’estimation « ≈ » indiquée', async () => {
    const m = mockFetch(() => json(200, OK));
    const out: any = await runOrchestrated({ ...base, zeroRetentionPreference: false, requirePaidConfirmation: true }, deps(m.f, { AI_ZDR_MODE: 'client', AI_PAID_BUDGET_EUR_PER_DAY: '1' }));
    assert.equal(out.provider, 'meta');
    assert.match(String(out.costNotice || ''), /≈/);
    assert.equal(m.calls.filter((c) => c.url === 'https://api.meta.ai/v1/chat/completions').length, 1);
  });
  it('sous rétention zéro : refusé par la politique, rien n’est envoyé à Meta', async () => {
    const m = mockFetch(() => json(200, OK));
    await assert.rejects(runOrchestrated({ ...base }, deps(m.f, { AI_ZDR_MODE: 'strict', AI_PAID_BUDGET_EUR_PER_DAY: '1' })), (e: any) => e instanceof AiOrchestratorError);
    assert.equal(m.calls.length, 0);
  });
  it('sans clé de l’utilisateur : aucune clé serveur n’est injectée', async () => {
    const m = mockFetch(() => json(200, OK));
    await assert.rejects(runOrchestrated({ ...base, apiKeys: {}, zeroRetentionPreference: false }, deps(m.f, { AI_ZDR_MODE: 'client', META_API_KEY: 'server_secret_should_not_leak' })));
    assert.ok(m.calls.every((c) => !String(c.init?.headers?.Authorization || '').includes('server_secret')));
  });
});

describe('Meta Muse — vérification de clé (lecture seule)', () => {
  it('GET /v1/models : clé reconnue sans aucune génération', async () => {
    const m = mockFetch(() => json(200, MODELS));
    const r = await checkNewProviderHealth({ provider: 'meta', apiKey: 'meta_user_A_secret', fetchImpl: m.f });
    assert.equal(r.ok, true);
    assert.equal(r.status, 'valid');
    assert.equal(m.calls.length, 1);
    assert.equal(m.calls[0].url, 'https://api.meta.ai/v1/models');
    assert.equal(m.calls[0].init.method, 'GET');
    assert.ok(!JSON.stringify(r).includes('meta_user_A_secret'));
  });
  it('401 = clé refusée ; sans clé = message clair', async () => {
    const m = mockFetch(() => json(401, { error: { message: 'bad key' } }));
    assert.equal((await checkNewProviderHealth({ provider: 'meta', apiKey: 'meta_bad_key_0000', fetchImpl: m.f })).status, 'invalid');
    assert.equal((await checkNewProviderHealth({ provider: 'meta', apiKey: '', fetchImpl: m.f })).status, 'no_key');
  });
  it('sonde du test réel (live-smoke) : GET /models seulement', async () => {
    const m = mockFetch(() => json(200, MODELS));
    const v = await probeKey('meta', 'meta_user_A_secret', { fetchImpl: m.f });
    assert.equal(v.state, 'ok');
    assert.equal(m.calls[0].url, 'https://api.meta.ai/v1/models');
    assert.equal(m.calls[0].init.method ?? 'GET', 'GET');
  });
});
