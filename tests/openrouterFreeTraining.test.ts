/**
 * Modèles OpenRouter `:free` : entraînement accepté pour EUX SEULS (décision d'Alex, 02/12/2026).
 * Les modèles payants et tous les autres fournisseurs gardent ZDR. AUCUN réseau : fetch injecté.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { run, OPENROUTER_FREE_MIN_TOKENS } from '../server/ai/adapters/openrouter';
import { parseFreeModels, isPlainChatModel } from '../server/ai/openrouterCatalog';
import { assessRequest, openRouterProviderFilter, retentionOf } from '../server/ai/policy';
import { mayTrainOnData, FREE_TRAINING_LABEL } from '../src/lib/freeModelPolicy';
import { AiProviderError, type AiAdapterContext, type AiRunRequest } from '../server/ai/types';

type Call = { body: any };
const ok = (text: string, model = 'a/x:free') =>
  new Response(JSON.stringify({ model, choices: [{ message: { content: text } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }), { status: 200, headers: { 'content-type': 'application/json' } });

function harness(handler: (call: Call, signal?: AbortSignal) => Promise<Response> | Response) {
  const calls: Call[] = [];
  const fetchImpl = (async (_url: any, init: any) => {
    const call = { body: JSON.parse(String(init.body)) };
    calls.push(call);
    return handler(call, init.signal);
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}
const hangs = (signal?: AbortSignal) => new Promise<Response>((_, reject) => signal?.addEventListener('abort', () => reject(Object.assign(new Error('abort'), { name: 'AbortError' }))));

const publicDecision = assessRequest({ text: 'bonjour', env: { AI_ZDR_MODE: 'strict' } as NodeJS.ProcessEnv });
const personalDecision = assessRequest({ text: 'écris à jean.dupont@exemple.fr', env: { AI_ZDR_MODE: 'strict' } as NodeJS.ProcessEnv });

const ctxFor = (fetchImpl: typeof fetch, extra: Partial<AiAdapterContext> = {}): AiAdapterContext => ({
  decision: publicDecision,
  apiKey: 'k-test',
  fetchImpl,
  timeoutMs: 5000,
  maxAttempts: 1,
  ...extra,
} as AiAdapterContext);

const req = (model: string, fallbackModels?: string[], extra: Partial<AiRunRequest> = {}): AiRunRequest => ({
  provider: 'openrouter',
  model,
  messages: [{ role: 'user', content: 'bonjour' }],
  ...(fallbackModels ? { fallbackModels } : {}),
  ...extra,
} as AiRunRequest);

describe('OpenRouter :free — filtre de confidentialité', () => {
  it('modèle :free sur contenu public : aucun filtre zdr/deny envoyé', async () => {
    const h = harness(() => ok('pong'));
    await run(req('nvidia/nemotron-3.5-lightning:free'), ctxFor(h.fetchImpl));
    assert.equal(h.calls[0].body.provider, undefined);
  });

  it('modèle payant : ZDR strict conservé, même avec un contenu public', async () => {
    const h = harness(() => ok('pong', 'openai/gpt-5-nano'));
    await run(req('openai/gpt-5-nano'), ctxFor(h.fetchImpl));
    assert.deepEqual(h.calls[0].body.provider, { data_collection: 'deny', zdr: true });
  });

  it('chaîne mêlant gratuit et payant : ZDR conservé', () => {
    assert.deepEqual(openRouterProviderFilter(['a/x:free', 'openai/gpt-5-nano'], publicDecision), { data_collection: 'deny', zdr: true });
  });

  it('contenu personnel : même un modèle :free garde ZDR (l’entraînement ne s’applique qu’au public)', async () => {
    const h = harness(() => ok('pong'));
    await run(req('a/x:free'), ctxFor(h.fetchImpl, { decision: personalDecision }));
    assert.deepEqual(h.calls[0].body.provider, { data_collection: 'deny', zdr: true });
  });

  it('les autres fournisseurs restent classés ZDR / paid-only / collects comme avant', () => {
    assert.equal(retentionOf('groq'), 'paid-only');
    assert.equal(retentionOf('gemini'), 'paid-only');
    assert.equal(retentionOf('cloudflare'), 'collects');
    assert.equal(retentionOf('ifm'), 'zero');
  });
});

describe('OpenRouter :free — robustesse', () => {
  it('max_tokens relevé : 20 jetons ne donnent plus une réponse vide', async () => {
    const h = harness(() => ok('pong'));
    await run(req('nvidia/nemotron-3.5-lightning:free', undefined, { maxOutputTokens: 20 }), ctxFor(h.fetchImpl));
    assert.equal(h.calls[0].body.max_tokens, OPENROUTER_FREE_MIN_TOKENS);
  });

  it('un modèle payant garde son max_tokens', async () => {
    const h = harness(() => ok('pong', 'openai/gpt-5-nano'));
    await run(req('openai/gpt-5-nano', undefined, { maxOutputTokens: 20 }), ctxFor(h.fetchImpl));
    assert.equal(h.calls[0].body.max_tokens, 20);
  });

  it('modèle muet (délai) : on passe au suivant sans attendre le délai total', async () => {
    const h = harness((call, signal) => (call.body.models?.[0] === 'liquid/slow:free' ? hangs(signal) : ok('pong', 'b/fast:free')));
    const started = Date.now();
    const out = await run(req('liquid/slow:free', ['b/fast:free', 'c/other:free']), ctxFor(h.fetchImpl, { timeoutMs: 3000 }));
    assert.equal(out.text, 'pong');
    assert.equal(out.model, 'b/fast:free');
    assert.deepEqual(h.calls[0].body.models, ['liquid/slow:free', 'b/fast:free', 'c/other:free']);
    assert.deepEqual(h.calls[1].body.models, ['b/fast:free', 'c/other:free']);
    assert.ok(Date.now() - started < 5000);
    assert.equal(h.calls[1].body.provider, undefined);
  });

  it('réponse 200 vide : on passe au modèle suivant', async () => {
    let n = 0;
    const h = harness(() => ok(n++ === 0 ? '' : 'pong', 'b/fast:free'));
    const out = await run(req('a/empty:free', ['b/fast:free']), ctxFor(h.fetchImpl));
    assert.equal(out.text, 'pong');
    assert.equal(h.calls.length, 2);
  });

  it('clé refusée (401) : pas de bascule, l’erreur remonte', async () => {
    const h = harness(() => new Response(JSON.stringify({ error: { message: 'User not found.' } }), { status: 401, headers: { 'content-type': 'application/json' } }));
    await assert.rejects(run(req('a/x:free', ['b/y:free']), ctxFor(h.fetchImpl)), (e: unknown) => e instanceof AiProviderError && e.kind === 'auth');
    assert.equal(h.calls.length, 1);
  });
});

describe('OpenRouter :free — choix dynamique des modèles', () => {
  const m = (id: string, extra: Record<string, unknown> = {}) => ({
    id, context_length: 1000, pricing: { prompt: '0', completion: '0' },
    architecture: { input_modalities: ['text'], output_modalities: ['text'] },
    supported_parameters: ['max_tokens', 'temperature'], ...extra,
  });
  const NOW = Date.parse('2026-12-02T10:00:00Z');

  it('exclut les modèles « outils seulement » (sans max_tokens) et les modèles expirés', () => {
    const list = parseFreeModels({
      data: [
        m('scaledown/toolcall:free', { supported_parameters: ['tool_choice', 'tools'], description: 'Toolcall … never generates text or content' }),
        m('old/gone:free', { expiration_date: '2026-11-01' }),
        m('soon/gone:free', { expiration_date: '2026-12-31' }),
        m('nvidia/nemotron-3.5-lightning:free'),
        m('sans/params:free', { supported_parameters: undefined }),
      ],
    }, NOW).map((x) => x.id).sort();
    assert.deepEqual(list, ['nvidia/nemotron-3.5-lightning:free', 'sans/params:free', 'soon/gone:free']);
  });

  it('isPlainChatModel : description « contrainte aux outils » exclue même avec max_tokens', () => {
    assert.equal(isPlainChatModel(m('x:free', { description: 'is constrained to the tools you supply' }), NOW), false);
    assert.equal(isPlainChatModel(m('y:free'), NOW), true);
  });
});

describe('OpenRouter :free — mention dans l’interface', () => {
  it('seuls les modèles OpenRouter gratuits portent la mention', () => {
    assert.equal(mayTrainOnData('openrouter', 'nvidia/nemotron-3.5-lightning:free'), true);
    assert.equal(mayTrainOnData('openrouter', 'openrouter/free'), true);
    assert.equal(mayTrainOnData(undefined, 'google/gemma-4-26b-a4b-it:free'), true);
    assert.equal(mayTrainOnData('openrouter', 'openai/gpt-5-nano'), false);
    assert.equal(mayTrainOnData('groq', 'openai/gpt-oss-120b'), false);
    assert.equal(mayTrainOnData('gemini', 'gemini-3.5-flash'), false);
    assert.equal(mayTrainOnData('ifm', 'IFM/K2-Horizon-375B-A23B'), false);
    assert.ok(FREE_TRAINING_LABEL.startsWith('Gratuit') && /entraînement/.test(FREE_TRAINING_LABEL));
  });
});
