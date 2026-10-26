/**
 * Audit C — catalogues : remplacement automatique d'un modèle retiré (404/model_not_found/deprecated)
 * et catalogue vivant (TTL, borne, isolation par clé/région). AUCUN réseau : fetch est injecté.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { findSuccessor, modelFamily, modelVersion, successorNotice } from '../server/ai/modelSuccessor';
import { LiveModelCatalog, modelsRequestFor, parseModelIds, isCatalogProvider } from '../server/ai/liveCatalog';
import { runOrchestrated } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { resetSharedAiState } from '../server/ai/freeTier';
import { classifyHttpFailure } from '../server/ai/adapters/common';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('successeur d\'un modèle retiré', () => {
  it('compare la famille et la version', () => {
    assert.equal(modelFamily('gemini-2.5-flash'), modelFamily('gemini-3.5-flash'));
    assert.notEqual(modelFamily('gemini-2.5-flash'), modelFamily('gemini-2.5-pro'));
    assert.deepEqual(modelVersion('qwen3.5-plus'), [3, 5]);
  });

  it('choisit la plus haute version stable de la même famille', () => {
    const live = ['acme-1-pro', 'acme-2-pro', 'acme-3-pro', 'acme-4-pro-preview', 'acme-3-pro-2026-01-01', 'acme-3-flash'];
    const s = findSuccessor('acme-1-pro', live);
    assert.deepEqual(s, { model: 'acme-3-pro', source: 'live-catalog' });
  });

  it('ignore les alias risqués (preview/latest) et les instantanés datés', () => {
    assert.equal(findSuccessor('acme-1-pro', ['acme-2-pro-preview', 'acme-pro-latest', 'acme-2-pro-2026-03-01']), null);
  });

  it('un modèle déjà tenté n\'est jamais re-proposé (pas de boucle)', () => {
    assert.equal(findSuccessor('acme-1-pro', ['acme-2-pro'], { exclude: new Set(['acme-2-pro']) }), null);
  });

  it('utilise d\'abord la table statique de redirection', () => {
    const s = findSuccessor('gemini-2.0-flash', null);
    assert.equal(s?.source, 'static-redirect');
    assert.ok(s?.model && s.model !== 'gemini-2.0-flash');
  });

  it('sans catalogue ni redirection : aucun successeur inventé ; message français explicite', () => {
    assert.equal(findSuccessor('acme-9-ultra', null), null);
    assert.match(successorNotice('openai', 'gpt-old', { model: 'gpt-new', source: 'live-catalog' }), /introuvable.*bascule automatique vers « gpt-new ».*Pause de 6 h/);
  });

  it('classe 404 / model_not_found / deprecated / decommissioned comme not_found', () => {
    for (const body of ['model_not_found', 'The model `x` has been deprecated', 'model decommissioned', 'models/x is not found for API version', 'The model does not exist']) {
      const e = classifyHttpFailure({ provider: 'openai' }, 400, body, {});
      assert.equal(e.kind, 'not_found', body);
    }
    assert.equal(classifyHttpFailure({ provider: 'openai' }, 404, 'nope', {}).kind, 'not_found');
  });
});

describe('catalogue vivant /models', () => {
  const mk = (ids: string[], calls: string[] = []) =>
    (async (url: any, init: any) => {
      calls.push(`${url}|${JSON.stringify(init?.headers ?? {})}`);
      return json(200, { data: ids.map((id) => ({ id })) });
    }) as unknown as typeof fetch;

  it('construit la requête vers le bon hôte, clé en en-tête (jamais dans l\'URL)', () => {
    const g = modelsRequestFor({ provider: 'gemini', apiKey: 'K' })!;
    assert.match(g.url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models/);
    assert.ok(!g.url.includes('K') || !g.url.includes('key='));
    assert.equal(g.headers['x-goog-api-key'], 'K');
    const a = modelsRequestFor({ provider: 'anthropic', apiKey: 'K' })!;
    assert.match(a.url, /^https:\/\/api\.anthropic\.com\/v1\/models/);
    const q = modelsRequestFor({ provider: 'qwen', apiKey: 'K', region: { id: 'china' } })!;
    assert.match(q.url, /^https:\/\/dashscope\.aliyuncs\.com\//);
    assert.equal(modelsRequestFor({ provider: 'qwen', apiKey: 'K', region: { id: 'europe' } }), null, 'Europe sans Workspace ID');
    assert.equal(isCatalogProvider('openai'), true);
    assert.equal(isCatalogProvider('cloudflare'), false);
  });

  it('analyse les formats Gemini et OpenAI-compatibles', () => {
    assert.deepEqual(parseModelIds('gemini', { models: [{ name: 'models/gemini-3.5-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/x', supportedGenerationMethods: ['countTokens'] }] }), ['gemini-3.5-flash']);
    assert.deepEqual(parseModelIds('openai', { data: [{ id: 'a' }, { id: 'b' }] }), ['a', 'b']);
  });

  it('cache borné par TTL : un seul appel dans la fenêtre, un rafraîchissement après expiration', async () => {
    let t = 1_000;
    const calls: string[] = [];
    const cat = new LiveModelCatalog({ ttlMs: 1000, now: () => t });
    const req = { provider: 'openai' as const, apiKey: 'K1', fetchImpl: mk(['m1'], calls) };
    await cat.list(req);
    await cat.list(req);
    assert.equal(calls.length, 1);
    t += 1500;
    await cat.list({ ...req, fetchImpl: mk(['m2'], calls) });
    assert.equal(calls.length, 2);
    assert.deepEqual(await cat.list(req), ['m2']);
  });

  it('isolation par clé et par région : aucune fuite entre comptes', async () => {
    const cat = new LiveModelCatalog({ ttlMs: 60_000 });
    const a = await cat.list({ provider: 'openai', apiKey: 'KA', fetchImpl: mk(['only-a']) });
    const b = await cat.list({ provider: 'openai', apiKey: 'KB', fetchImpl: mk(['only-b']) });
    assert.deepEqual(a, ['only-a']);
    assert.deepEqual(b, ['only-b']);
    assert.equal(cat.size(), 2);
    assert.notEqual(
      LiveModelCatalog.cacheKey({ provider: 'qwen', apiKey: 'K', region: { id: 'international' } }),
      LiveModelCatalog.cacheKey({ provider: 'qwen', apiKey: 'K', region: { id: 'china' } })
    );
    assert.ok(!LiveModelCatalog.cacheKey({ provider: 'openai', apiKey: 'SECRETKEY' }).includes('SECRETKEY'));
  });

  it('taille bornée (éviction) et dernière liste conservée si le fournisseur tombe', async () => {
    const small = new LiveModelCatalog({ ttlMs: 1000, maxEntries: 2 });
    for (const k of ['a', 'b', 'c']) await small.list({ provider: 'openai', apiKey: k, fetchImpl: mk([k]) });
    assert.equal(small.size(), 2);

    let t = 0;
    const cat = new LiveModelCatalog({ ttlMs: 1000, now: () => t });
    await cat.list({ provider: 'openai', apiKey: 'K', fetchImpl: mk(['keep']) });
    t = 5000;
    const down = (async () => json(500, {})) as unknown as typeof fetch;
    assert.deepEqual(await cat.list({ provider: 'openai', apiKey: 'K', fetchImpl: down }), ['keep']);
    t = 5000 + 25 * 3_600_000;
    assert.equal(await cat.list({ provider: 'openai', apiKey: 'K', fetchImpl: down }), null, 'liste trop ancienne (> 24 h) abandonnée');
  });

  it('les requêtes simultanées sont dédupliquées', async () => {
    const calls: string[] = [];
    const cat = new LiveModelCatalog({ ttlMs: 1000 });
    const req = { provider: 'groq' as const, apiKey: 'K', fetchImpl: mk(['x'], calls) };
    await Promise.all([cat.list(req), cat.list(req), cat.list(req)]);
    assert.equal(calls.length, 1);
  });
});

describe('orchestrateur : bascule automatique sur 404 modèle', () => {
  beforeEach(() => { CircuitBreaker.reset(); resetSharedAiState(); });

  it('un modèle retiré (404) bascule vers le successeur du catalogue vivant, avec message, puis pause sur l\'ancien', async () => {
    const chatModels: string[] = [];
    const impl = (async (url: any, init: any) => {
      const u = String(url);
      if (u.endsWith('/models')) return json(200, { data: [{ id: 'acme-zed-1' }, { id: 'acme-zed-2' }] });
      const body = JSON.parse(String(init?.body ?? '{}'));
      chatModels.push(body.model);
      if (body.model === 'acme-zed-1') return json(404, { error: { message: 'model_not_found' } });
      return json(200, { model: body.model, choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
    }) as unknown as typeof fetch;
    const deps: any = {
      quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
      fetchImpl: impl,
      timeoutMs: 5000,
      serverKeys: { groq: 'k-groq' },
      env: { AI_ZDR_MODE: 'client' } as NodeJS.ProcessEnv,
      liveCatalog: new LiveModelCatalog({ ttlMs: 60_000 }),
    };
    const run = () => runOrchestrated({ messages: [{ role: 'user', content: 'bonjour' }], subject: 'ip:t', provider: 'groq', model: 'acme-zed-1', zeroRetentionPreference: false } as any, deps);
    const out: any = await run().catch((e: any) => { throw new Error(e.message + ' ' + JSON.stringify(e.fallbacks) + ' calls=' + chatModels.join(',')); });
    assert.equal(out.model, 'acme-zed-2');
    assert.ok(out.fallbacks.some((f: any) => /bascule automatique vers « acme-zed-2 »/.test(f.reason)), JSON.stringify(out.fallbacks));
    const firstCalls = chatModels.filter((m) => m === 'acme-zed-1').length;
    assert.equal(firstCalls, 1);
    await run();
    assert.equal(chatModels.filter((m) => m === 'acme-zed-1').length, firstCalls, 'pause (cooldown) : l\'ancien modèle n\'est pas rappelé');
  });
});
