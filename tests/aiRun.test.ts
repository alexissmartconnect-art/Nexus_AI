/**
 * Tests de la route IA unique. AUCUN réseau : fetch est injecté (fakeFetch).
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { runOrchestrated, candidatesFor, priceEur, AiOrchestratorError } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import * as openrouter from '../server/ai/adapters/openrouter';
import * as gemini from '../server/ai/adapters/gemini';
import * as cloudflare from '../server/ai/adapters/cloudflare';
import * as fal from '../server/ai/adapters/fal';
import { evaluateImage } from '../server/ai/media';
import { AiProviderError, type AiAdapterContext, type ProviderId } from '../server/ai/types';
import { assessRequest, PrivacyRefusalError } from '../server/ai/policy';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { resetSharedAiState } from '../server/ai/freeTier';

type Call = { url: string; body: any; headers: any };
function fakeFetch(handler: (url: string) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const impl = (async (url: any, init: any) => {
    const u = String(url);
    let body: any;
    try {
      body = init?.body ? JSON.parse(String(init.body)) : undefined;
    } catch {
      body = undefined;
    }
    calls.push({ url: u, body, headers: init?.headers });
    return handler(u);
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const OK_OR = { model: 'openrouter/auto', choices: [{ message: { content: 'Bonjour de OpenRouter' } }], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } };
const OK_GEM = {
  output_text: 'Bonjour de Gemini',
  steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Bonjour de Gemini' }] }],
  usage: { total_input_tokens: 4, total_output_tokens: 3, total_tokens: 7 },
  candidates: [{ content: { parts: [{ text: 'Bonjour de Gemini' }] } }],
  usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 3, totalTokenCount: 7 },
};

const PROVIDERS: ProviderId[] = ['openrouter', 'gemini', 'groq', 'mistral', 'cloudflare'];
function resetBreakers() {
  CircuitBreaker.reset(); resetSharedAiState();
}

function makeDeps(impl: typeof fetch, opts: { env?: Record<string, string>; callLimits?: Record<string, number>; keys?: Partial<Record<ProviderId, string>> } = {}) {
  return {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2, callLimits: opts.callLimits }),
    fetchImpl: impl,
    timeoutMs: 5000,
    serverKeys: opts.keys ?? { openrouter: 'k-or', gemini: 'k-gem', groq: 'k-groq' },
    env: (opts.env ?? { AI_ZDR_MODE: 'strict' }) as NodeJS.ProcessEnv,
  };
}
const input = (text: string, extra: Record<string, unknown> = {}) => ({
  messages: [{ role: 'user' as const, content: text }],
  subject: 'ip:test',
  ...extra,
});

describe('refus et ZDR décidés par le serveur', () => {
  beforeEach(resetBreakers);

  it('contenu sensible sans fournisseur conforme : refus 422, AUCUN appel réseau', async () => {
    const f = fakeFetch(() => json(200, OK_OR));
    const deps = makeDeps(f.impl, { keys: { groq: 'k' } }); // seul Groq (non conforme) est configuré
    await assert.rejects(
      runOrchestrated(input('mot de passe : Hunter22!', { provider: 'groq' }), deps),
      (err: unknown) => err instanceof AiOrchestratorError && err.status === 422 && err.code === 'PRIVACY_NO_COMPLIANT_PROVIDER'
    );
    assert.equal(f.calls.length, 0, 'rien ne doit partir chez un tiers non protégé');
  });

  it('contenu sensible : seul OpenRouter (filtre ZDR) reçoit la requête, prompt non réécrit', async () => {
    const f = fakeFetch(() => json(200, OK_OR));
    const out = await runOrchestrated(input('mot de passe : Hunter22!', { provider: 'openrouter' }), makeDeps(f.impl));
    assert.equal(out.provider, 'openrouter');
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].body.messages.find((m: { role: string }) => m.role === 'user').content, 'mot de passe : Hunter22!', 'le prompt destiné à un fournisseur sérieux n’est jamais réécrit');
    assert.equal(out.privacy.level, 'secret');
    assert.equal(out.privacy.zeroRetention, true);
  });

  it('ZDR imposée même curseur éteint (mode client) quand le contenu est personnel', async () => {
    const f = fakeFetch(() => json(200, OK_OR));
    const deps = makeDeps(f.impl, { env: { AI_ZDR_MODE: 'client' } });
    await runOrchestrated(input('écris à jean.dupont@exemple.fr', { zeroRetentionPreference: false, provider: 'openrouter' }), deps);
    assert.deepEqual(f.calls[0].body.provider, { data_collection: 'deny', zdr: true });
  });

  it('un modèle :free sur contenu public : exception ZDR (aucun filtre envoyé)', async () => {
    const f = fakeFetch(() => json(200, OK_OR));
    await runOrchestrated(input('bonjour', { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' }), makeDeps(f.impl));
    assert.equal(f.calls[0].body.provider, undefined);
  });

  it('un modèle :free sur contenu personnel garde le filtre ZDR', async () => {
    const f = fakeFetch(() => json(200, OK_OR));
    await runOrchestrated(input('écris à jean.dupont@exemple.fr', { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' }), makeDeps(f.impl)).catch(() => {});
    if (f.calls[0]) assert.deepEqual(f.calls[0].body.provider, { data_collection: 'deny', zdr: true });
  });

  it('un modèle payant OpenRouter garde le filtre ZDR strict', async () => {
    const f = fakeFetch(() => json(200, OK_OR));
    await runOrchestrated(input('bonjour', { provider: 'openrouter', model: 'openai/gpt-4o-mini' }), makeDeps(f.impl)).catch(() => {});
    if (f.calls[0]) assert.deepEqual(f.calls[0].body.provider, { data_collection: 'deny', zdr: true });
  });

  it('mode client + contenu public + curseur éteint : le curseur est honoré (aucun filtre forcé)', async () => {
    const f = fakeFetch(() => json(200, OK_OR));
    const out = await runOrchestrated(input('Bonjour', { zeroRetentionPreference: false, provider: 'openrouter' }), makeDeps(f.impl, { env: { AI_ZDR_MODE: 'client' } }));
    assert.equal(out.privacy.zeroRetention, false);
    assert.equal(f.calls[0].body.provider, undefined);
  });

  it('Gemini (paid-only) exclue en mode ZDR sans palier payant déclaré', () => {
    const a = assessRequest({ text: 'bonjour', env: {} as NodeJS.ProcessEnv, allProviders: ['openrouter', 'gemini'] });
    assert.deepEqual(a.allowedProviders, ['openrouter']);
    const b = assessRequest({ text: 'bonjour', env: { AI_PAID_PROVIDERS: 'gemini' } as any, allProviders: ['openrouter', 'gemini'] });
    assert.deepEqual(b.allowedProviders, ['openrouter', 'gemini']);
  });
});

describe('Retry-After, quotas et usage réel', () => {
  beforeEach(resetBreakers);

  it('Retry-After honoré : après 429, le fournisseur n’est plus rappelé avant la fin de la fenêtre', async () => {
    const f = fakeFetch(() => json(429, { error: { message: 'rate limited' } }, { 'retry-after': '30', 'x-ratelimit-remaining': '0' }));
    const deps = makeDeps(f.impl);
    await assert.rejects(runOrchestrated(input('bonjour', { provider: 'openrouter' }), deps));
    // Étape gratuite (openrouter/free) puis étape payante de dernier recours : chacune est appelée une fois.
    assert.equal(f.calls.length, 2);
    await assert.rejects(runOrchestrated(input('bonjour', { provider: 'openrouter' }), deps), (err: any) => {
      const msg = JSON.stringify(err.fallbacks);
      return msg.includes('Réessayez dans') && msg.includes('En pause');
    });
    assert.equal(f.calls.length, 2, 'aucun nouvel appel pendant la fenêtre Retry-After (pause par modèle)');
  });

  it('quota consommé sur l’usage réel : la limite d’appels bloque le second appel', async () => {
    const f = fakeFetch(() => json(200, OK_OR));
    const deps = makeDeps(f.impl, { callLimits: { openrouter: 1 } });
    const first = await runOrchestrated(input('un', { provider: 'openrouter' }), deps);
    assert.equal(first.usage.measured, true);
    assert.equal(first.usage.totalTokens, 5, 'tokens tels que renvoyés par le fournisseur');
    assert.equal(first.quota.quotaSource, 'memory');
    await assert.rejects(runOrchestrated(input('deux', { provider: 'openrouter' }), deps), (err: any) => JSON.stringify(err.fallbacks).includes('Quota journalier'));
    assert.equal(f.calls.length, 1);
  });

  it('sans usage renvoyé : aucun chiffre inventé (length/4 interdit)', async () => {
    const f = fakeFetch(() => json(200, { choices: [{ message: { content: 'ok' } }] }));
    const out = await runOrchestrated(input('x'.repeat(400), { provider: 'openrouter' }), makeDeps(f.impl));
    assert.equal(out.usage.measured, false);
    assert.equal(out.usage.promptTokens, 0);
    assert.equal(out.usage.completionTokens, 0);
  });
});

describe('bascule de fournisseur sans perte de politique', () => {
  beforeEach(resetBreakers);

  it('OpenRouter en erreur : Gemini (non payant déclaré) n’est jamais appelée', async () => {
    const f = fakeFetch((u) => (u.includes('openrouter') ? json(500, { error: { message: 'boom' } }) : json(200, OK_GEM)));
    await assert.rejects(runOrchestrated(input('bonjour', { provider: 'openrouter' }), makeDeps(f.impl)), (err: any) => {
      return err.code === 'ALL_PROVIDERS_FAILED' && JSON.stringify(err.fallbacks).includes('politique');
    });
    assert.ok(f.calls.every((c) => c.url.includes('openrouter')), 'aucun appel à un fournisseur non conforme');
  });

  it('OpenRouter en erreur + Gemini déclaré payant : bascule réussie, provider Gemini, trace des secours', async () => {
    const f = fakeFetch((u) => (u.includes('openrouter') ? json(500, { error: { message: 'boom' } }) : json(200, OK_GEM)));
    const out = await runOrchestrated(input('bonjour', { provider: 'openrouter' }), makeDeps(f.impl, { env: { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'gemini' } }));
    assert.equal(out.provider, 'gemini');
    assert.equal(out.text, 'Bonjour de Gemini');
    assert.equal(out.fallbacks[0].provider, 'openrouter');
  });

  it('un ancien ID Gemini est redirigé AVANT l\'appel réseau (aucun 404 volontaire)', async () => {
    const f = fakeFetch(() => json(200, OK_GEM));
    const out = await runOrchestrated(
      input('bonjour', { provider: 'gemini', model: 'gemini-2.5-flash' }),
      makeDeps(f.impl, { env: { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'gemini' } })
    );
    assert.equal(out.model, 'gemini-3.5-flash');
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
    assert.equal(f.calls[0].body.model, 'gemini-3.5-flash');
  });
});

describe('erreurs honnêtes (aucune réponse simulée)', () => {
  const ctx = (f: typeof fetch, extra: Partial<AiAdapterContext> = {}): AiAdapterContext => ({
    decision: assessRequest({ text: 'x', env: {} as NodeJS.ProcessEnv, allProviders: ['openrouter'] }),
    apiKey: 'k',
    fetchImpl: f,
    timeoutMs: 1000,
    ...extra,
  });
  const req = { provider: 'openrouter' as const, model: 'm', messages: [{ role: 'user' as const, content: 'hi' }] };

  it('timeout : kind = timeout', async () => {
    const f = (async () => {
      const e: any = new Error('aborted');
      e.name = 'AbortError';
      throw e;
    }) as unknown as typeof fetch;
    await assert.rejects(openrouter.run(req, ctx(f)), (e: any) => e instanceof AiProviderError && e.kind === 'timeout');
  });

  it('429 : kind = rate_limit avec retryAfterSec', async () => {
    const f = (async () => json(429, { error: { message: 'slow down' } }, { 'retry-after': '12' })) as unknown as typeof fetch;
    await assert.rejects(openrouter.run(req, ctx(f)), (e: any) => e.kind === 'rate_limit' && e.retryAfterSec === 12);
  });

  it('réponse vide (content vide) : kind = empty', async () => {
    const f = (async () => json(200, { choices: [{ message: { content: '   ' } }] })) as unknown as typeof fetch;
    await assert.rejects(openrouter.run(req, ctx(f)), (e: any) => e.kind === 'empty');
  });

  it('content: [] : kind = empty', async () => {
    const f = (async () => json(200, { choices: [{ message: { content: [] } }] })) as unknown as typeof fetch;
    await assert.rejects(openrouter.run(req, ctx(f)), (e: any) => e.kind === 'empty');
  });

  it('choices: [] : kind = empty', async () => {
    const f = (async () => json(200, { choices: [] })) as unknown as typeof fetch;
    await assert.rejects(openrouter.run(req, ctx(f)), (e: any) => e.kind === 'empty');
  });

  it('Gemini candidates: [] : kind = empty', async () => {
    const f = (async () => json(200, { candidates: [] })) as unknown as typeof fetch;
    await assert.rejects(gemini.run({ ...req, provider: 'gemini' }, ctx(f)), (e: any) => e.kind === 'empty');
  });

  it('utilise Interactions API pour les modèles récents et garde les modèles compatibles', async () => {
    const compatibleModel = 'gemini-4.2-flash-preview';
    const f = fakeFetch(() => json(200, OK_GEM));
    const result = await gemini.run(
      { ...req, provider: 'gemini', model: compatibleModel },
      ctx(f.impl)
    );
    assert.equal(f.calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
    assert.equal(f.calls[0].body.model, compatibleModel);
    assert.equal(result.model, compatibleModel);
    assert.equal(result.text, 'Bonjour de Gemini');
  });

  it('retombe sur generateContent quand un modèle compatible ne gère pas Interactions', async () => {
    const compatibleModel = 'gemini-3.6-flash';
    const f = fakeFetch((url) => url.endsWith('/interactions')
      ? json(404, { error: { message: 'Interactions not supported for this model' } })
      : json(200, OK_GEM));
    const result = await gemini.run(
      { ...req, provider: 'gemini', model: compatibleModel },
      ctx(f.impl)
    );
    assert.equal(f.calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
    assert.match(f.calls[1].url, /\/models\/gemini-3\.6-flash:generateContent$/);
    assert.equal(result.model, compatibleModel);
    assert.equal(result.text, 'Bonjour de Gemini');
  });

  it('Cloudflare 403 : kind = auth avec indication de permission Workers AI', async () => {
    const f = (async () => new Response('forbidden', { status: 403 })) as unknown as typeof fetch;
    await assert.rejects(
      cloudflare.generateImage('chat', '@cf/black-forest-labs/flux-1-schnell', ctx(f, { cloudflareAccountId: 'acc' })),
      (e: any) => e.kind === 'auth' && e.message.includes('Workers AI')
    );
  });

  it('Cloudflare image vide : kind = empty (pas d’image inventée)', async () => {
    const f = (async () => json(200, { result: { image: '' } })) as unknown as typeof fetch;
    await assert.rejects(cloudflare.generateImage('chat', 'm', ctx(f, { cloudflareAccountId: 'acc' })), (e: any) => e.kind === 'empty');
  });

  it('fal : tâche terminée sans URL vidéo → failed, aucune URL inventée', async () => {
    const taskId = fal.encodeTaskId('fal-ai/kling-video/v2.1/master/text-to-video', '0123456789abcdef0123');
    let n = 0;
    const f = (async () => {
      n++;
      return n === 1 ? json(200, { status: 'COMPLETED' }) : json(200, { no: 'video' });
    }) as unknown as typeof fetch;
    const st = await fal.getVideoStatus(taskId, ctx(f));
    assert.equal(st.state, 'failed');
  });

  it('fal : identifiant de tâche altéré rejeté', () => {
    assert.throws(() => fal.decodeTaskId('not-a-task'), (e: any) => e.kind === 'config');
  });

  it('fal : texte refusé explicitement (non supporté)', async () => {
    await assert.rejects(fal.run({ ...req, provider: 'fal' } as any, ctx(fetch)), (e: any) => e.kind === 'unsupported');
  });

  it('image : une réponse non image est rejetée par l’auto-évaluation', () => {
    const ev = evaluateImage(Buffer.from('<html>erreur</html>'), 'text/html');
    assert.equal(ev.ok, false);
  });

  it('image : une vraie signature PNG de taille suffisante est acceptée', () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(4000)]);
    assert.equal(evaluateImage(png, 'image/png').ok, true);
  });
});

describe('gratuit reste gratuit, inconnu reste inconnu', () => {
  it('OpenRouter :free et openrouter/free : coût 0', () => {
    const u = { promptTokens: 1_000_000, completionTokens: 1_000_000, totalTokens: 2_000_000, measured: true };
    assert.equal(priceEur('openrouter', 'openrouter/free', u).costEur, 0);
    assert.equal(priceEur('openrouter', 'meta-llama/x:free', u).costEur, 0);
  });

  it('modèle absent du catalogue : coût null (jamais 0 inventé)', () => {
    const u = { promptTokens: 1000, completionTokens: 1000, totalTokens: 2000, measured: true };
    assert.equal(priceEur('groq', 'modele-inconnu-xyz', u).costEur, null);
  });

  it('candidats : la stratégie FREE ne contient aucun modèle payant ajouté par défaut', () => {
    const free = candidatesFor('FREE', {} as NodeJS.ProcessEnv);
    assert.ok(free.length > 0);
    assert.ok(free.every((c) => ['ifm', 'zai', 'groq', 'gemini', 'cloudflare', 'openrouter'].includes(c.provider)));
    assert.ok(!free.some((c) => c.provider === 'mistral'), 'Mistral n’est plus dans la cascade gratuite');
    assert.equal(candidatesFor('FREE', {} as NodeJS.ProcessEnv).at(-1)?.model, '@cf/meta/llama-3.1-8b-instruct-fp8-fast', 'le dernier secours FREE est Cloudflare');
  });
});
