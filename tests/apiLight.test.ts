/**
 * « API légères » : une seule cascade (serveur), une requête client par tentative, membres d'équipe épinglés,
 * relais après 429, payant seulement à la fin, Stop. AUCUN appel réseau réel : le serveur est exécuté en mémoire
 * (vrai parseRunBody + runOrchestrated) et les fournisseurs sont simulés.
 */
import { describe, it, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map<string, string>();
const g = globalThis as any;
const hadStorage = 'localStorage' in g;
if (!hadStorage) {
  g.localStorage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null), setItem: (k: string, v: string) => mem.set(k, String(v)),
    removeItem: (k: string) => mem.delete(k), clear: () => mem.clear(), key: (i: number) => [...mem.keys()][i] ?? null,
    get length() { return mem.size; },
  };
}

const { parseRunBody } = await import('../server/ai/routes.ts');
const { runOrchestrated, AiOrchestratorError, gateDirectStream } = await import('../server/ai/orchestrator.ts');
const { AiQuota, MemoryQuotaStore } = await import('../server/ai/quota.ts');
const { resetSharedAiState, CooldownStore } = await import('../server/ai/freeTier.ts');
const { CircuitBreaker } = await import('../src/lib/aiRouter/circuitBreaker.ts');
const eng = await import('../src/lib/orchestratorEngine.ts');
const { runTeam, TeamProviderError } = await import('../src/lib/heavyTeamEngine.ts');

const HOSTS: Array<[string, string]> = [
  ['generativelanguage', 'gemini'], ['openrouter.ai', 'openrouter'], ['api.groq.com', 'groq'], ['api.z.ai', 'zai'],
  ['dashscope', 'qwen'], ['agnes-ai', 'agnes'],
];
const VAULT = { gemini: 'test-gem', groq: 'test-groq', openrouter: 'test-or', zai: 'test-zai', qwen: 'test-qwen' };
const CLIENT_KEYS = Object.entries(VAULT).map(([provider, key], i) => ({ id: `k${i}`, provider, key }));

let failing = new Set<string>();
let upstream: string[] = [];
let client: string[] = [];
const json = (s: number, b: unknown, h: Record<string, string> = {}) =>
  new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json', ...h } });

const providerFetch = (async (url: any, init: any) => {
  const p = HOSTS.find(([h]) => String(url).includes(h))?.[1] ?? 'autre';
  if ((init?.method || 'GET').toUpperCase() !== 'POST') return json(200, { data: [] });
  upstream.push(p);
  if (failing.has(p)) return json(429, { error: { message: 'rate limit' } }, { 'retry-after': '60' });
  const text = `Réponse de ${p}`;
  if (p === 'gemini') {
    return json(200, { output_text: text, steps: [{ type: 'model_output', content: [{ type: 'text', text }] }], usage: { total_input_tokens: 4, total_output_tokens: 3, total_tokens: 7 }, candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 3, totalTokenCount: 7 } });
  }
  const model = JSON.parse(String(init.body || '{}')).model || p;
  return json(200, { model, choices: [{ message: { content: text } }], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } });
}) as typeof fetch;

const deps = () => ({ quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }), fetchImpl: providerFetch, timeoutMs: 5000, serverKeys: {}, env: { AI_ZDR_MODE: 'off' } as any, maxAttempts: 2, sleep: async () => {} });

const realFetch = g.fetch;
g.fetch = (async (url: any, init: any) => {
  const u = String(url);
  client.push(u);
  const body = JSON.parse(String(init?.body || '{}'));
  const input = parseRunBody(body);
  const stream = body.stream === true;
  try {
    const out = await runOrchestrated({ ...input, apiKeys: { ...VAULT, ...(input.apiKeys || {}) }, subject: 'uid:test' }, deps());
    if (!stream) return json(200, { ...out, choices: [{ message: { role: 'assistant', content: out.text } }] });
    const sse = `data: ${JSON.stringify({ text: out.text, done: false })}\n\ndata: ${JSON.stringify({ ...out, done: true })}\n\ndata: [DONE]\n\n`;
    return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  } catch (e: any) {
    const st = e instanceof AiOrchestratorError ? e.status : 500;
    if (stream && st !== 402) return new Response(`data: ${JSON.stringify({ error: e.message, done: true, status: st, code: e.code })}\n\n`, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    return json(st, { error: e.message, code: e.code });
  }
}) as typeof fetch;
after(() => { g.fetch = realFetch; });

const msgs = (t: string) => [{ id: `m${Math.random()}`, role: 'user', content: t, time: '' }] as any;
beforeEach(() => {
  failing = new Set(); upstream = []; client = [];
  resetSharedAiState(); CircuitBreaker.reset(); mem.clear();
});

describe('parseRunBody : épinglage et préférences', () => {
  it('pinnedOnly / freeOnly / preferredModels sont lus et bornés', () => {
    const out = parseRunBody({ messages: [{ role: 'user', content: 'x' }], pinnedOnly: true, freeOnly: true, preferredModels: ['a', 2, ' b ', ...Array(20).fill('c')] }) as any;
    assert.equal(out.pinnedOnly, true);
    assert.equal(out.freeOnly, true);
    assert.deepEqual(out.preferredModels.slice(0, 2), ['a', 'b']);
    assert.ok(out.preferredModels.length <= 8);
    const plain = parseRunBody({ messages: [{ role: 'user', content: 'x' }], pinnedOnly: 'yes' }) as any;
    assert.equal(plain.pinnedOnly, undefined);
  });
});

describe('Chat : une seule cascade, libellé = fournisseur servi', () => {
  it('succès : 1 requête client, 1 appel fournisseur, modèle demandé = modèle servi', async () => {
    let text = '';
    const served = await eng.streamOrchestratedChat('gemini', 'gemini-3.5-flash', msgs('bonjour'), CLIENT_KEYS as any, undefined, (c: string) => { text += c; }, () => {});
    assert.equal(client.length, 1);
    assert.deepEqual(upstream, ['gemini']);
    assert.equal(served?.provider, 'gemini');
    assert.match(text, /Réponse de gemini/);
  });

  it('gemini 429 : relais serveur, toujours 1 requête client, libellé = zai (pas gemini)', async () => {
    failing = new Set(['gemini']);
    let text = '';
    const served = await eng.streamOrchestratedChat('gemini', 'gemini-3.5-flash', msgs('bonjour'), CLIENT_KEYS as any, undefined, (c: string) => { text += c; }, () => {});
    assert.equal(client.length, 1);
    assert.equal(upstream[0], 'gemini');
    assert.ok(served && served.provider !== 'gemini', `servi : ${served?.provider}`);
    assert.match(text, new RegExp(`Réponse de ${served!.provider}`));
  });

  it('toutes les clés en panne : 1 seule requête client, erreur finale sans second passage', async () => {
    failing = new Set(Object.keys(VAULT));
    await assert.rejects(
      eng.streamOrchestratedChat('gemini', 'gemini-3.5-flash', msgs('x'), CLIENT_KEYS as any, undefined, () => {}, () => {}),
      (err: unknown) => { assert.equal(eng.streamFailureNeedsFallback(err), false); return true; },
    );
    assert.equal(client.length, 1);
  });

  it('outil sans flux : runOnServer fait UNE requête et renvoie le fournisseur servi', async () => {
    failing = new Set(['gemini']);
    const r = await eng.executeOrchestratedChat({ messages: msgs('outil'), selectedModel: 'gemini-3.5-flash', apiKeys: CLIENT_KEYS as any, suppressMcpTools: true });
    assert.equal(client.length, 1);
    assert.notEqual(r.provider, 'gemini');
    assert.match(r.text, new RegExp(`Réponse de ${r.provider}`));
  });
});

describe('Équipe : membres épinglés, relais après 429', () => {
  it('membre épinglé groq : groq répond, rien d’autre n’est appelé', async () => {
    const r = await eng.runOnServer({ messages: msgs('équipe'), apiKeys: CLIENT_KEYS as any, provider: 'groq', model: 'groq/openai/gpt-oss-120b', pinnedOnly: true, freeOnly: true });
    assert.equal(r.provider, 'groq');
    assert.deepEqual(upstream, ['groq']);
  });

  it('membre épinglé groq en 429 : erreur 429 (pas de bascule silencieuse), 1 seul appel fournisseur', async () => {
    failing = new Set(['groq']);
    await assert.rejects(
      eng.runOnServer({ messages: msgs('équipe'), apiKeys: CLIENT_KEYS as any, provider: 'groq', model: 'groq/openai/gpt-oss-120b', pinnedOnly: true, freeOnly: true }),
      (err: any) => err instanceof eng.ServerRunError && err.status === 429,
    );
    assert.deepEqual(upstream, ['groq']);
    assert.equal(client.length, 1);
  });

  it('runTeam : un 429 réaffecte la tâche à un autre gratuit, visible dans la progression', async () => {
    const events: any[] = [];
    const out = await runTeam({
      tasks: [{ id: 't1', title: 'Rédiger', prompt: 'a', preferredProvider: 'groq' }],
      availableProviders: [{ provider: 'groq', free: true }, { provider: 'gemini', free: true }],
      runMember: async ({ provider }) => {
        if (provider === 'groq') throw new TeamProviderError('groq', 'quota', { status: 429 });
        return { text: 'ok', provider };
      },
      onProgress: (e) => events.push(e),
    });
    assert.equal(out.results[0].status, 'done');
    assert.equal(out.results[0].provider, 'gemini');
    assert.ok(events.some((e) => e.status === 'reassigned' && e.provider === 'groq'));
  });

  it('payant/dernier recours : seulement APRÈS le travail en parallèle, une tâche à la fois, arrêt après refus', async () => {
    let workersDone = 0; let open = 0; let maxOpen = 0; const order: string[] = [];
    const out = await runTeam({
      tasks: [1, 2, 3].map((i) => ({ id: `t${i}`, title: `T${i}`, prompt: `p${i}` })),
      availableProviders: [{ provider: 'groq', free: true }],
      runMember: async () => { workersDone++; throw new TeamProviderError('groq', 'panne', { status: 503 }); },
      lastResort: async ({ taskId }) => {
        assert.equal(workersDone >= 3, true, 'le dernier recours attend la fin des membres');
        open++; maxOpen = Math.max(maxOpen, open); order.push(taskId);
        await new Promise((r) => setTimeout(r, 5));
        open--;
        if (taskId === 't2') throw Object.assign(new Error('Accord payant refusé'), { code: 'PAID_CONFIRMATION_REQUIRED' });
        return { text: `ok ${taskId}`, provider: 'openai' };
      },
    });
    assert.equal(maxOpen, 1);
    assert.deepEqual(order, ['t1', 't2'], 'après un refus de payer, on ne redemande pas');
    assert.equal(out.results[0].status, 'done');
    assert.equal(out.results[2].status, 'error');
  });

  it('Stop : toutes les requêtes en vol sont annulées, état « annulé »', async () => {
    const ctrl = new AbortController();
    const seen: AbortSignal[] = [];
    const p = runTeam({
      tasks: [1, 2].map((i) => ({ id: `t${i}`, title: `T${i}`, prompt: `p${i}` })),
      availableProviders: [{ provider: 'groq', free: true }, { provider: 'gemini', free: true }],
      signal: ctrl.signal,
      runMember: ({ signal, provider }) => new Promise((_, reject) => {
        seen.push(signal!);
        signal!.addEventListener('abort', () => reject(Object.assign(new Error('stop'), { name: 'AbortError' })), { once: true });
        void provider;
      }),
    });
    await new Promise((r) => setTimeout(r, 10));
    ctrl.abort();
    const out = await p;
    assert.equal(out.cancelled, true);
    assert.ok(seen.length >= 2 && seen.every((s) => s.aborted));
  });
});

describe('Routes de flux directes : même politique que /api/ai/run', () => {
  it('un 429 met le fournisseur en pause : la tentative suivante est refusée sans appel', () => {
    const cooldowns = new CooldownStore();
    const base = { provider: 'qwen' as any, model: 'qwen-plus', messages: [{ role: 'user', content: 'x' }], apiKey: 'k-test', ownKey: true, env: { AI_ZDR_MODE: 'off' } as any, cooldowns };
    const first = gateDirectStream(base);
    assert.equal(first.ok, true);
    (first as any).recordFailure(429, 60);
    const second = gateDirectStream(base) as any;
    assert.equal(second.ok, false);
    assert.equal(second.status, 429);
  });
});
