import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { connectAwaitingSetup, openLiveWithReplacement, chooseLiveModel, LiveSetupError, type LiveCallbacks } from '../server/live/geminiLiveSession';
import { GeminiModelDirectory } from '../server/ai/modelResolver';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const bidi = (id: string) => ({ name: `models/${id}`, supportedGenerationMethods: ['bidiGenerateContent'] });
const LIST = { models: [bidi('gemini-3.8-live'), bidi('gemini-3.8-live-extended-thinking'), bidi('gemini-4-live'), bidi('gemini-4-live-translate'), bidi('gemini-3.1-flash-live-preview')] };
const KEY = 'AIzaSyTESTTESTTESTTESTTESTTESTTESTTEST0';
const noop: LiveCallbacks = { onmessage: () => {}, onerror: () => {}, onclose: () => {} };

describe('session Live : attente de la configuration', () => {
  it('rendue seulement après setupComplete ; les messages suivants sont relayés', async () => {
    const got: any[] = [];
    let cbs!: LiveCallbacks;
    const p = connectAwaitingSetup(async (c) => { cbs = c; return { close() {} }; }, { ...noop, onmessage: (m) => got.push(m) });
    await new Promise((r) => setTimeout(r, 5));
    let resolved = false;
    void p.then(() => { resolved = true; });
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(resolved, false, 'pas prête avant setupComplete');
    cbs.onmessage({ setupComplete: {} });
    await p;
    cbs.onmessage({ serverContent: { turnComplete: true } });
    assert.equal(got.length, 1);
  });

  it('SDK qui ne rend jamais la main (modèle retiré, constaté le 07/12/2026) : fermeture 1008 → erreur typée, pas d’attente infinie', async () => {
    let cbs!: LiveCallbacks;
    const p = connectAwaitingSetup((c) => { cbs = c; return new Promise(() => {}); }, noop);
    cbs.onclose({ code: 1008, reason: 'models/gemini-3.8-live is not found for API version v1beta, or is not supported for bidiGenerateContent.' });
    await assert.rejects(p, (e: any) => e instanceof LiveSetupError && e.code === 1008 && e.modelGone === true);
  });

  it('délai dépassé : rejet et session fermée', async () => {
    let closed = false;
    const keepAlive = setTimeout(() => {}, 1000); // le minuteur du module est « unref » (ne retient pas le serveur)
    const p = connectAwaitingSetup(async () => ({ close: () => { closed = true; } }), noop, 30);
    await assert.rejects(p, /Délai/);
    clearTimeout(keepAlive);
    assert.equal(closed, true);
  });

  it('clé refusée : pas un « modèle retiré »', () => {
    assert.equal(new LiveSetupError(1007, 'API key not valid').modelGone, false);
  });
});

describe('session Live : règle d’or (modèle issu de l’API, remplacement automatique)', () => {
  const fetchImpl = (async () => json(LIST)) as unknown as typeof fetch;

  it('alias « live » → meilleur modèle stable listé pour la clé (préversions et traduction écartées)', async () => {
    const directory = new GeminiModelDirectory();
    assert.deepEqual(await chooseLiveModel({ apiKey: KEY, uid: 'u1', thinking: false, directory, fetchImpl }), { model: 'gemini-4-live' });
    assert.deepEqual(await chooseLiveModel({ apiKey: KEY, uid: 'u1', thinking: true, directory, fetchImpl }), { model: 'gemini-4-live', thinkingLevel: 'LOW' });
  });

  it('modèle retiré à l’ouverture → remplaçant recommandé essayé une fois et mémorisé pour ce compte seulement', async () => {
    const directory = new GeminiModelDirectory();
    const tried: string[] = [];
    const open = async ({ model }: { model: string }) => {
      tried.push(model);
      if (model === 'gemini-4-live') throw new LiveSetupError(1008, 'models/gemini-4-live is no longer available. Please update your code to use models/gemini-4.1-live.');
      return { close() {} };
    };
    const r = await openLiveWithReplacement({ apiKey: KEY, uid: 'u1', thinking: false, open, directory, fetchImpl });
    assert.equal(r.model, 'gemini-4.1-live');
    assert.deepEqual(tried, ['gemini-4-live', 'gemini-4.1-live']);
    assert.equal(directory.replacements.lookup('gemini', 'u1', KEY, 'gemini-4-live'), 'gemini-4.1-live');
    assert.equal(directory.replacements.lookup('gemini', 'u2', KEY, 'gemini-4-live'), null, 'jamais partagé entre comptes');
  });

  it('autre erreur (quota, clé) : aucun changement de modèle', async () => {
    const directory = new GeminiModelDirectory();
    const tried: string[] = [];
    const open = async ({ model }: { model: string }) => {
      tried.push(model);
      throw new LiveSetupError(1011, 'RESOURCE_EXHAUSTED: quota');
    };
    await assert.rejects(openLiveWithReplacement({ apiKey: KEY, uid: 'u1', thinking: false, open, directory, fetchImpl }), /quota/);
    assert.deepEqual(tried, ['gemini-4-live']);
  });
});
