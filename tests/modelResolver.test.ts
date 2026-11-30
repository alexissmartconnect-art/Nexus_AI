/**
 * Règle d'or « les modèles viennent de l'API » : alias logiques Gemini, remplacement automatique sur 404
 * (modèle recommandé par Google ou suivant de la liste), mémorisation et cache isolés par uid + clé.
 * AUCUN réseau : fetch est injecté. La liste ci-dessous reprend la forme réelle de GET /v1beta/models (30/11/2026).
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  GeminiModelDirectory,
  ModelReplacementStore,
  aliasOfGeminiModel,
  callGeminiWithModelReplacement,
  isModelGoneError,
  parseGeminiAlias,
  parseGeminiModelInfos,
  parseRecommendedModel,
  pickGeminiAlias,
} from '../server/ai/modelResolver';
import { runOrchestrated } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { resetSharedAiState } from '../server/ai/freeTier';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const GC = ['generateContent', 'countTokens'];
const m = (id: string, methods = GC) => ({ name: `models/${id}`, supportedGenerationMethods: methods });

const GOOGLE_LIST = {
  models: [
    m('gemini-2.5-flash'), m('gemini-2.5-pro'), m('gemini-2.5-flash-lite'), m('gemini-flash-latest'), m('gemini-pro-latest'),
    m('gemini-3-flash-preview'), m('gemini-3.1-pro-preview'), m('gemini-3.1-pro-preview-customtools'),
    m('gemini-3.1-flash-lite-preview'), m('gemini-3.1-flash-lite'), m('gemini-3.5-flash'), m('gemini-3.5-flash-lite'),
    m('gemini-3.6-flash'), m('gemini-3.7-flash'), m('gemini-3.8-flash'),
    m('gemini-2.5-flash-image'), m('gemini-3-pro-image'), m('gemini-3.1-flash-image'), m('gemini-3.1-flash-lite-image'),
    m('gemini-3.1-flash-tts-preview'), m('gemini-3.8-flash-tts'), m('gemini-3.8-flash-lite-tts'),
    m('gemini-omni-flash-preview'), m('gemini-omni-1.1-flash'), m('gemini-omni-1.2-flash'),
    m('gemini-3.1-flash-live-preview', ['bidiGenerateContent']), m('gemini-3.8-live', ['bidiGenerateContent']),
    m('gemini-embedding-2', ['embedContent']),
  ],
};
const GOOGLE_404 = 'This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.8-flash for the latest features and improvements.';

describe('alias logiques Gemini → meilleur modèle actuel de la liste', () => {
  const infos = parseGeminiModelInfos(GOOGLE_LIST);

  it('résout chaque alias depuis GET /models (stables d\'abord, version la plus récente)', () => {
    assert.equal(pickGeminiAlias('flash', infos), 'gemini-3.8-flash');
    assert.equal(pickGeminiAlias('flash-lite', infos), 'gemini-3.5-flash-lite');
    assert.equal(pickGeminiAlias('image', infos), 'gemini-3.1-flash-lite-image');
    assert.equal(pickGeminiAlias('tts', infos), 'gemini-3.8-flash-lite-tts');
    assert.equal(pickGeminiAlias('live', infos), 'gemini-3.8-live', 'Live : méthode bidiGenerateContent');
    assert.equal(pickGeminiAlias('video', infos), 'gemini-omni-1.2-flash');
  });

  it('une préversion n\'est retenue que si c\'est le seul choix (2.5-pro arrêté → 3.1-pro-preview)', () => {
    assert.equal(pickGeminiAlias('pro', infos), 'gemini-3.1-pro-preview');
    assert.equal(pickGeminiAlias('flash', [{ id: 'gemini-9-flash-preview', methods: GC }, { id: 'gemini-8-flash', methods: GC }]), 'gemini-8-flash');
    assert.equal(pickGeminiAlias('flash', [{ id: 'gemini-9-flash-preview', methods: GC }]), 'gemini-9-flash-preview');
  });

  it('un modèle mémorisé comme retiré est écarté', () => {
    assert.equal(pickGeminiAlias('flash', infos, { isDead: (id) => id === 'gemini-3.8-flash' }), 'gemini-3.7-flash');
  });

  it('vidéo : Veo (predictLongRunning) seulement si aucun Omni n\'est listé', () => {
    const veoOnly = [{ id: 'veo-4.0-generate-001', methods: ['predictLongRunning'] }, { id: 'veo-4.1-generate-preview', methods: ['predictLongRunning'] }];
    assert.equal(pickGeminiAlias('video', veoOnly), 'veo-4.0-generate-001');
    assert.equal(pickGeminiAlias('video', [...veoOnly, { id: 'gemini-omni-1.2-flash', methods: GC }]), 'gemini-omni-1.2-flash');
    assert.equal(pickGeminiAlias('video', [{ id: 'veo-3.1-generate-preview', methods: ['predictLongRunning'] }]), null, 'Veo 3.1 Preview arrêté (22/10/2026)');
  });

  it('reconnaît les alias et laisse passer les vrais noms', () => {
    assert.equal(parseGeminiAlias('gemini-flash'), 'flash');
    assert.equal(parseGeminiAlias('alias:video'), 'video');
    assert.equal(parseGeminiAlias('gemini-lite'), 'flash-lite');
    assert.equal(parseGeminiAlias('pro'), 'pro');
    assert.equal(parseGeminiAlias('gemini-3.8-flash'), null);
    assert.equal(parseGeminiAlias('gemini-flash-latest'), null, 'alias Google réel : appelé tel quel');
    assert.equal(aliasOfGeminiModel('gemini-2.5-flash'), 'flash');
    assert.equal(aliasOfGeminiModel('gemini-3.1-flash-lite-image'), 'image');
  });
});

describe('lecture du modèle recommandé dans une erreur', () => {
  it('message réel de Google (404 no longer available)', () => {
    assert.equal(parseRecommendedModel(GOOGLE_404, 'gemini-2.5-flash'), 'gemini-3.8-flash');
    assert.equal(isModelGoneError(404, GOOGLE_404), true);
    assert.equal(isModelGoneError(404, 'Model is not found: models/x for api version v1beta'), true);
  });
  it('aucun nom inventé quand le message n\'en donne pas', () => {
    assert.equal(parseRecommendedModel('Model is not found: models/gemini-9-flash for api version v1beta', 'gemini-9-flash'), null);
    assert.equal(parseRecommendedModel('Please use the API key from AI Studio.'), null);
    assert.equal(isModelGoneError(503, 'The model is overloaded'), false);
  });
});

describe('cache et remplacements isolés par uid + clé', () => {
  it('la liste est mise en cache par uid : un autre uid relit GET /models', async () => {
    const calls: string[] = [];
    const impl = (async (url: any, init: any) => {
      calls.push(String(url));
      assert.equal(init?.cache, 'no-store');
      return json(200, GOOGLE_LIST);
    }) as unknown as typeof fetch;
    const dir = new GeminiModelDirectory(new ModelReplacementStore());
    assert.equal((await dir.resolveAlias('flash', { apiKey: 'K', uid: 'uid:a', fetchImpl: impl })).model, 'gemini-3.8-flash');
    await dir.resolveAlias('pro', { apiKey: 'K', uid: 'uid:a', fetchImpl: impl });
    assert.equal(calls.length, 1, 'même uid + même clé : cache');
    await dir.resolveAlias('flash', { apiKey: 'K', uid: 'uid:b', fetchImpl: impl });
    assert.equal(calls.length, 2, 'autre uid : aucune entrée partagée');
  });

  it('API injoignable : repli statique vérifié', async () => {
    const down = (async () => json(500, {})) as unknown as typeof fetch;
    const dir = new GeminiModelDirectory(new ModelReplacementStore());
    const r = await dir.resolveAlias('video', { apiKey: 'K', uid: 'u', fetchImpl: down });
    assert.deepEqual(r, { model: 'gemini-omni-1.2-flash', source: 'static-fallback' });
  });

  it('un remplacement mémorisé ne fuit jamais vers un autre uid ni une autre clé', () => {
    const store = new ModelReplacementStore();
    store.remember('gemini', 'uid:a', 'K', 'gemini-2.5-flash', 'gemini-3.8-flash');
    assert.equal(store.lookup('gemini', 'uid:a', 'K', 'gemini-2.5-flash'), 'gemini-3.8-flash');
    assert.equal(store.lookup('gemini', 'uid:b', 'K', 'gemini-2.5-flash'), null);
    assert.equal(store.lookup('gemini', 'uid:a', 'K2', 'gemini-2.5-flash'), null);
    store.remember('gemini', 'uid:a', 'K', 'gemini-3.8-flash', 'gemini-4-flash');
    assert.equal(store.lookup('gemini', 'uid:a', 'K', 'gemini-2.5-flash'), 'gemini-4-flash', 'chaîne suivie');
  });

  it('expire après le TTL (un modèle remis en service est réessayé)', () => {
    let t = 0;
    const store = new ModelReplacementStore({ ttlMs: 1000, now: () => t });
    store.remember('groq', 'u', 'K', 'a-1', 'a-2');
    t = 2000;
    assert.equal(store.lookup('groq', 'u', 'K', 'a-1'), null);
  });
});

describe('appel direct protégé : une seule nouvelle tentative puis mémorisation', () => {
  it('sans recommandation : suivant de la liste, puis appel direct au remplaçant', async () => {
    const list = { models: [m('gemini-9.0-flash'), m('gemini-9.2-flash'), m('gemini-9.5-flash-preview')] };
    const impl = (async () => json(200, list)) as unknown as typeof fetch;
    const dir = new GeminiModelDirectory(new ModelReplacementStore());
    const called: string[] = [];
    const call = async (model: string) => {
      called.push(model);
      if (model === 'gemini-9.0-flash') throw Object.assign(new Error('Model is not found: models/gemini-9.0-flash for api version v1beta'), { status: 404 });
      return `ok:${model}`;
    };
    const first = await callGeminiWithModelReplacement({ model: 'gemini-9.0-flash', apiKey: 'K', uid: 'u', fetchImpl: impl, directory: dir }, call);
    assert.deepEqual(first, { result: 'ok:gemini-9.2-flash', model: 'gemini-9.2-flash', replacedFrom: 'gemini-9.0-flash' });
    const second = await callGeminiWithModelReplacement({ model: 'gemini-9.0-flash', apiKey: 'K', uid: 'u', fetchImpl: impl, directory: dir }, call);
    assert.equal(second.model, 'gemini-9.2-flash');
    assert.deepEqual(called, ['gemini-9.0-flash', 'gemini-9.2-flash', 'gemini-9.2-flash'], 'ancien nom appelé une seule fois');
  });

  it('une panne passagère n\'est pas un retrait : erreur remontée, rien de mémorisé', async () => {
    const dir = new GeminiModelDirectory(new ModelReplacementStore());
    const impl = (async () => json(200, GOOGLE_LIST)) as unknown as typeof fetch;
    await assert.rejects(
      callGeminiWithModelReplacement({ model: 'gemini-3.8-flash', apiKey: 'K', uid: 'u', fetchImpl: impl, directory: dir }, async () => {
        throw Object.assign(new Error('The model is overloaded'), { status: 503 });
      }),
      /overloaded/
    );
    assert.equal(dir.replacements.lookup('gemini', 'u', 'K', 'gemini-3.8-flash'), null);
  });
});

describe('orchestrateur : 404 « no longer available » → modèle recommandé, mémorisé par uid', () => {
  beforeEach(() => { CircuitBreaker.reset(); resetSharedAiState(); });

  it('réessaie une fois avec le modèle recommandé, puis ne rappelle plus l\'ancien nom pour ce compte', async () => {
    const called: string[] = [];
    const impl = (async (url: any, init: any) => {
      const u = String(url);
      if (/\/models\?pageSize=/.test(u)) return json(200, { models: [m('gemini-9.0-flash'), m('gemini-9.8-flash')] });
      const body = JSON.parse(String(init?.body ?? '{}'));
      const model = body.model ?? decodeURIComponent(u.match(/models\/([^:]+):/)?.[1] ?? '');
      called.push(model);
      if (model === 'gemini-9.0-flash') {
        return json(404, { error: { code: 404, message: 'This model models/gemini-9.0-flash is no longer available to new users. Please update your code to use models/gemini-9.8-flash for the latest features.', status: 'NOT_FOUND' } });
      }
      return json(200, { output_text: 'ok', usage: { total_input_tokens: 3, total_output_tokens: 1, total_thought_tokens: 2, total_tokens: 6 } });
    }) as unknown as typeof fetch;
    const dir = new GeminiModelDirectory(new ModelReplacementStore());
    const deps: any = {
      quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
      fetchImpl: impl,
      timeoutMs: 5000,
      serverKeys: {},
      env: { AI_ZDR_MODE: 'client' } as NodeJS.ProcessEnv,
      geminiDirectory: dir,
    };
    const run = (subject: string) => runOrchestrated({ messages: [{ role: 'user', content: 'bonjour' }], subject, provider: 'gemini', model: 'gemini-9.0-flash', apiKeys: { gemini: 'K' }, zeroRetentionPreference: false } as any, deps);
    const out: any = await run('uid:a').catch((e: any) => { throw new Error(`${e.message} ${JSON.stringify(e.fallbacks)} calls=${called.join(',')}`); });
    assert.equal(out.model, 'gemini-9.8-flash');
    assert.equal(out.usage.thoughtsTokens, 2, 'jetons de réflexion transmis');
    assert.equal(out.usage.completionTokens, 3, 'réflexion comptée au tarif de sortie');
    const oldCalls = called.filter((x) => x === 'gemini-9.0-flash').length;
    assert.ok(oldCalls >= 1 && oldCalls <= 2, `ancien modèle tenté une seule fois (interactions puis generateContent) : ${called.join(',')}`);
    assert.equal(dir.replacements.lookup('gemini', 'uid:a', 'K', 'gemini-9.0-flash'), 'gemini-9.8-flash');

    const again: any = await run('uid:a');
    assert.equal(again.model, 'gemini-9.8-flash');
    assert.equal(called.filter((x) => x === 'gemini-9.0-flash').length, oldCalls, 'remplacement mémorisé : ancien nom plus jamais appelé');
    assert.ok(again.fallbacks.some((f: any) => /remplacement mémorisé « gemini-9\.8-flash »/.test(f.reason)));

    assert.equal(dir.replacements.lookup('gemini', 'uid:b', 'K', 'gemini-9.0-flash'), null, 'autre compte : rien de partagé');
  });

  it('alias « gemini-flash » résolu depuis GET /models de la clé', async () => {
    const called: string[] = [];
    const impl = (async (url: any, init: any) => {
      const u = String(url);
      if (/\/models\?pageSize=/.test(u)) return json(200, GOOGLE_LIST);
      const body = JSON.parse(String(init?.body ?? '{}'));
      called.push(body.model);
      return json(200, { output_text: 'ok', usage: { total_input_tokens: 1, total_output_tokens: 1, total_tokens: 2 } });
    }) as unknown as typeof fetch;
    const deps: any = {
      quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
      fetchImpl: impl,
      timeoutMs: 5000,
      serverKeys: {},
      env: { AI_ZDR_MODE: 'client' } as NodeJS.ProcessEnv,
      geminiDirectory: new GeminiModelDirectory(new ModelReplacementStore()),
    };
    const out: any = await runOrchestrated({ messages: [{ role: 'user', content: 'bonjour' }], subject: 'uid:a', provider: 'gemini', model: 'gemini-flash', apiKeys: { gemini: 'K' }, zeroRetentionPreference: false } as any, deps);
    assert.equal(out.model, 'gemini-3.8-flash');
    assert.equal(called[0], 'gemini-3.8-flash');
  });
});
