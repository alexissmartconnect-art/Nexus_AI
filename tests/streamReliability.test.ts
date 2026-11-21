/**
 * Fiabilité du flux mot à mot sur /api/ai/run : adaptateur OpenAI-compat,
 * cascade unique, pas de bascule après le premier jeton, redirection Cloudflare.
 * Aucun réseau réel.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseOpenAiSseLine, runOpenAiCompatible } from '../server/ai/adapters/openaiCompat';
import { runOrchestrated } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { resetSharedAiState } from '../server/ai/freeTier';
import { CLOUDFLARE_LLAMA_8B, redirectDeadModel } from '../src/lib/modelDefaults';
import { streamOrchestratedChat } from '../src/lib/orchestratorEngine';
import type { AiAdapterContext, ProviderId } from '../server/ai/types';

function sseBody(parts: Array<Record<string, unknown> | string>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const chunks = parts.map((p) => (typeof p === 'string' ? p : `data: ${JSON.stringify(p)}\n\n`));
  chunks.push('data: [DONE]\n\n');
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
}

function sseResponse(parts: Array<Record<string, unknown> | string>, status = 200): Response {
  return new Response(sseBody(parts), { status, headers: { 'content-type': 'text/event-stream' } });
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const ctxBase = (fetchImpl: typeof fetch, onDelta?: (c: string) => void): AiAdapterContext => ({
  decision: { level: 'public', zeroRetention: true, allowedProviders: ['groq', 'ifm', 'zai', 'cloudflare', 'openrouter', 'gemini'], reasons: ['test'] } as AiAdapterContext['decision'],
  apiKey: 'test-key',
  fetchImpl,
  timeoutMs: 5000,
  ...(onDelta ? { onDelta } : {}),
});

describe('parseOpenAiSseLine', () => {
  it('extrait le jeton, le raisonnement IFM et [DONE]', () => {
    assert.deepEqual(parseOpenAiSseLine('data: {"choices":[{"delta":{"content":"Bon"}}]}')?.content, 'Bon');
    assert.equal(parseOpenAiSseLine('data: {"choices":[{"delta":{"reasoning_content":"hmm"}}]}')?.reasoning, 'hmm');
    assert.equal(parseOpenAiSseLine('data: [DONE]')?.done, true);
    assert.equal(parseOpenAiSseLine('event: ping'), null);
  });
});

describe('runOpenAiCompatible : flux puis repli', () => {
  it('émet les jetons au fur et à mesure et assemble le texte', async () => {
    const seen: string[] = [];
    const impl = (async () =>
      sseResponse([
        { choices: [{ delta: { content: 'Bon' } }] },
        { choices: [{ delta: { content: 'jour' } }], model: 'openai/gpt-oss-120b', usage: { prompt_tokens: 2, completion_tokens: 2, total_tokens: 4 } },
      ])) as unknown as typeof fetch;
    const out = await runOpenAiCompatible(
      'groq',
      'https://example.test/chat/completions',
      { provider: 'groq', model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: 'hi' }] },
      ctxBase(impl, (c) => seen.push(c)),
    );
    assert.deepEqual(seen, ['Bon', 'jour']);
    assert.equal(out.text, 'Bonjour');
    assert.equal(out.provider, 'groq');
    assert.equal(out.model, 'openai/gpt-oss-120b');
    assert.equal(out.usage.totalTokens, 4);
  });

  it('si le flux échoue avant tout jeton, repli en une seule réponse (aucun onDelta)', async () => {
    const seen: string[] = [];
    let calls = 0;
    const impl = (async (_url: string, init: RequestInit) => {
      calls += 1;
      const body = JSON.parse(String(init.body));
      if (body.stream === true) return jsonResponse(400, { error: { message: 'stream unsupported' } });
      return jsonResponse(200, { model: 'glm-4.7-flash', choices: [{ message: { content: 'OK bloc' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
    }) as unknown as typeof fetch;
    const out = await runOpenAiCompatible(
      'zai',
      'https://example.test/chat/completions',
      { provider: 'zai', model: 'glm-4.7-flash', messages: [{ role: 'user', content: 'hi' }] },
      ctxBase(impl, (c) => seen.push(c)),
    );
    assert.equal(calls, 2);
    assert.deepEqual(seen, []);
    assert.equal(out.text, 'OK bloc');
  });

  it('un 403 « flux non géré » bascule en une seule réponse', async () => {
    const seen: string[] = [];
    let calls = 0;
    const impl = (async (_url: string, init: RequestInit) => {
      calls += 1;
      const body = JSON.parse(String(init.body));
      if (body.stream === true) return jsonResponse(403, { error: { message: 'token model is not configured for token management' } });
      return jsonResponse(200, { model: 'IFM/K2-Horizon-375B-A23B', choices: [{ message: { content: 'pong' } }], usage: { total_tokens: 2, prompt_tokens: 1, completion_tokens: 1 } });
    }) as unknown as typeof fetch;
    const out = await runOpenAiCompatible(
      'ifm',
      'https://example.test/chat/completions',
      { provider: 'ifm', model: 'IFM/K2-Horizon-375B-A23B', messages: [{ role: 'user', content: 'hi' }] },
      ctxBase(impl, (c) => seen.push(c)),
    );
    assert.equal(calls, 2);
    assert.deepEqual(seen, []);
    assert.equal(out.text, 'pong');
  });

  it('un 401 en ouverture de flux n’est pas relancé en mode bloc', async () => {
    const impl = (async () => jsonResponse(401, { error: { message: 'invalid api key' } })) as unknown as typeof fetch;
    await assert.rejects(
      runOpenAiCompatible(
        'ifm',
        'https://example.test/chat/completions',
        { provider: 'ifm', model: 'IFM/K2-Horizon-375B-A23B', messages: [{ role: 'user', content: 'hi' }] },
        ctxBase(impl, () => undefined),
      ),
      (err: any) => err?.kind === 'auth' && err?.status === 401,
    );
  });
});

describe('runOrchestrated : onDelta et fournisseur servi', () => {
  beforeEach(() => {
    CircuitBreaker.reset();
    resetSharedAiState();
  });

  function deps(impl: typeof fetch, onDelta?: (c: string) => void) {
    return {
      quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
      fetchImpl: impl,
      timeoutMs: 5000,
      serverKeys: {} as Partial<Record<ProviderId, string>>,
      env: { AI_ZDR_MODE: 'strict' } as NodeJS.ProcessEnv,
      ...(onDelta ? { onDelta } : {}),
    };
  }

  it('transmet les jetons et servedProvider est celui qui a répondu', async () => {
    const seen: string[] = [];
    const impl = (async (url: string) => {
      if (String(url).includes('ifm')) {
        return sseResponse([
          { choices: [{ delta: { content: 'IF' } }] },
          { choices: [{ delta: { content: 'M' } }], model: 'IFM/K2-Horizon-375B-A23B', usage: { total_tokens: 3, prompt_tokens: 2, completion_tokens: 1 } },
        ]);
      }
      return jsonResponse(500, { error: 'ne doit pas être appelé' });
    }) as unknown as typeof fetch;
    const out = await runOrchestrated(
      {
        messages: [{ role: 'user', content: 'ping' }],
        subject: 'ip:test',
        provider: 'ifm',
        model: 'IFM/K2-Horizon-375B-A23B',
        pinnedOnly: true,
        freeOnly: true,
        apiKeys: { ifm: 'user-ifm' },
        zeroRetentionPreference: true,
      },
      deps(impl, (c) => seen.push(c)),
    );
    assert.deepEqual(seen, ['IF', 'M']);
    assert.equal(out.text, 'IFM');
    assert.equal(out.provider, 'ifm');
  });

  it('après un premier jeton, un second fournisseur n’est pas appelé (pas de texte mélangé)', async () => {
    const seen: string[] = [];
    const urls: string[] = [];
    const encoder = new TextEncoder();
    const impl = (async (url: string) => {
      urls.push(String(url));
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"A"}}]}\n\n'));
            // Laisser le lecteur consommer le premier jeton avant la coupure.
            setTimeout(() => controller.error(new Error('coupure milieu de flux')), 20);
          },
        }),
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      );
    }) as unknown as typeof fetch;
    const out = await runOrchestrated(
      {
        messages: [{ role: 'user', content: 'ping' }],
        subject: 'ip:test',
        apiKeys: { ifm: 'user-ifm', zai: 'user-zai' },
        zeroRetentionPreference: true,
        freeOnly: true,
      },
      deps(impl, (c) => seen.push(c)),
    );
    assert.deepEqual(seen, ['A']);
    assert.equal(out.text, 'A');
    assert.equal(out.provider, 'ifm');
    assert.equal(urls.length, 1, 'un seul fournisseur après le premier jeton');
  });
});

describe('Cloudflare : modèle retiré redirigé', () => {
  it('llama-3.1-8b-instruct pointe vers fp8-fast', () => {
    assert.equal(redirectDeadModel('@cf/meta/llama-3.1-8b-instruct'), CLOUDFLARE_LLAMA_8B);
    assert.equal(CLOUDFLARE_LLAMA_8B, '@cf/meta/llama-3.1-8b-instruct-fp8-fast');
  });
});

describe('streamOrchestratedChat : /api/ai/run + Accept SSE + repli done:true', () => {
  it('envoie Accept: text/event-stream et affiche le texte au fur et à mesure', async () => {
    const seen: string[] = [];
    const headers: Record<string, string> = {};
    const orig = globalThis.fetch;
    globalThis.fetch = (async (url: any, init: any) => {
      assert.equal(String(url), '/api/ai/run');
      Object.assign(headers, init.headers);
      const body = JSON.parse(String(init.body));
      assert.equal(body.stream, true);
      return sseResponse([
        { text: 'Hel', done: false },
        { text: 'lo', done: false },
        { text: 'Hello', done: true, provider: 'groq', model: 'openai/gpt-oss-120b' },
      ]);
    }) as typeof fetch;
    try {
      const served = await streamOrchestratedChat(
        'groq',
        'openai/gpt-oss-120b',
        [{ role: 'user', content: 'hi', id: 'm1', createdAt: 0, model: 'openai/gpt-oss-120b' } as any],
        [],
        undefined,
        (t) => seen.push(t),
      );
      assert.deepEqual(seen, ['Hel', 'lo']);
      assert.equal(served?.provider, 'groq');
      assert.equal(headers.Accept, 'text/event-stream');
    } finally {
      globalThis.fetch = orig;
    }
  });

  it('si aucun jeton, prend le texte de l’événement final', async () => {
    const seen: string[] = [];
    const orig = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(`data: ${JSON.stringify({ text: 'Bloc complet', done: true, provider: 'gemini', model: 'gemini-3.5-flash' })}\n\n`, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      })) as typeof fetch;
    try {
      const served = await streamOrchestratedChat(
        'gemini',
        'gemini-3.5-flash',
        [{ role: 'user', content: 'hi', id: 'm1', createdAt: 0, model: 'gemini-3.5-flash' } as any],
        [],
        undefined,
        (t) => seen.push(t),
      );
      assert.deepEqual(seen, ['Bloc complet']);
      assert.equal(served?.provider, 'gemini');
    } finally {
      globalThis.fetch = orig;
    }
  });
});
