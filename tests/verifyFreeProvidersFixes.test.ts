import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tierOf, isZaiFreeModel } from '../server/ai/freeTier';
import { priceEur } from '../server/ai/orchestrator';
import { toOpenAiMessages } from '../server/ai/adapters/openaiCompat';
import { runTeam } from '../src/lib/heavyTeamEngine';
import { parseChatMentions } from '../src/lib/teamOrchestrator';
import { executeOrchestratedChat } from '../src/lib/orchestratorEngine';

const usage = { promptTokens: 1000, completionTokens: 1000, totalTokens: 2000, measured: true } as any;

describe('vérification : fournisseurs gratuits', () => {
  it('seuls les modèles Z.ai Flash sont gratuits (GLM-5.x / FlashX / 4.6V restent payants)', () => {
    assert.equal(tierOf('zai', 'glm-4.7-flash'), 'free');
    assert.equal(tierOf('zai', 'glm-4.6v-flash'), 'free');
    assert.equal(tierOf('zai', 'glm-4.5-flash'), 'free');
    for (const m of ['glm-5.3', 'glm-5.3-flash', 'glm-4.7-flashx', 'glm-4.6v', 'glm-4.5']) {
      assert.equal(tierOf('zai', m), 'paid', m);
      assert.equal(isZaiFreeModel(m), false, m);
      assert.notDeepEqual(priceEur('zai', m, usage), { costEur: 0, known: true }, m);
    }
    assert.deepEqual(priceEur('zai', 'glm-4.7-flash', usage), { costEur: 0, known: true });
    assert.equal(tierOf('ifm', 'IFM/K2-Horizon-375B-A23B'), 'free');
  });

  it('reasoning_content n’est rejoué que pour IFM (Groq & co. refusent les champs inconnus)', () => {
    const req: any = { provider: 'groq', model: 'x', messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b', reasoning_content: '' }] };
    assert.equal('reasoning_content' in toOpenAiMessages(req)[1], false);
    assert.equal((toOpenAiMessages(req, { includeReasoning: true })[1] as any).reasoning_content, '');
  });

  it('le Chat envoie vraiment IFM / Z.ai / Cloudflare au serveur (pas Gemini à la place)', async () => {
    const calls: any[] = [];
    const orig = globalThis.fetch;
    globalThis.fetch = (async (_url: any, init: any) => {
      const body = JSON.parse(init?.body || '{}');
      calls.push(body);
      return new Response(JSON.stringify({ text: 'ok', provider: body.provider, model: body.model }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as any;
    try {
      for (const [model, provider] of [['IFM/K2-Horizon-375B-A23B', 'ifm'], ['glm-4.7-flash', 'zai'], ['@cf/meta/llama-3.1-8b-instruct-fp8-fast', 'cloudflare']]) {
        calls.length = 0;
        const r = await executeOrchestratedChat({ messages: [{ id: '1', role: 'user', content: 'salut', time: '' } as any], selectedModel: model, apiKeys: [], suppressMcpTools: true } as any);
        assert.equal(calls[0].provider, provider);
        assert.equal(r.provider, provider);
      }
    } finally {
      globalThis.fetch = orig;
    }
  });

  it('@équipe-parallèle (accents) déclenche bien le projet lourd', () => {
    assert.equal(parseChatMentions('@équipe-parallèle fais un plan').targetMode, 'heavy_team');
    assert.equal(parseChatMentions('@lourd fais un plan').targetMode, 'heavy_team');
    assert.equal(parseChatMentions('@equipe fais un plan').targetMode, 'squad_relay');
  });
});

describe('vérification : runTeam', () => {
  const providers = [
    { provider: 'ifm', free: true },
    { provider: 'zai', free: true },
    { provider: 'groq', free: true },
  ];

  it('répartit les tâches entre fournisseurs en parallèle au lieu de faire la queue derrière le premier', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const used: string[] = [];
    const out = await runTeam({
      tasks: [1, 2, 3].map((i) => ({ id: `t${i}`, title: `T${i}`, prompt: `p${i}` })),
      roles: [{ id: 'worker', kind: 'worker' }],
      availableProviders: providers,
      runMember: async ({ provider }) => {
        inFlight++; maxInFlight = Math.max(maxInFlight, inFlight); used.push(provider);
        await new Promise((r) => setTimeout(r, 20));
        inFlight--;
        return { text: `ok ${provider}`, provider };
      },
    });
    assert.equal(out.results.every((r) => r.status === 'done'), true);
    assert.equal(maxInFlight, 3);
    assert.deepEqual([...new Set(used)].sort(), ['groq', 'ifm', 'zai']);
  });

  it('un délai fournisseur (AbortError sans Stop) bascule au suivant au lieu d’annuler toute l’équipe', async () => {
    const out = await runTeam({
      tasks: [{ id: 't1', title: 'T1', prompt: 'p' }],
      roles: [{ id: 'worker', kind: 'worker' }],
      availableProviders: providers,
      runMember: async ({ provider }) => {
        if (provider === 'ifm') throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'AbortError' });
        return { text: 'ok', provider };
      },
    });
    assert.equal(out.cancelled, false);
    assert.equal(out.results[0].status, 'done');
    assert.equal(out.results[0].provider, 'zai');
  });

  it('chaque fournisseur est tenté une seule fois, puis échec explicite sans texte inventé', async () => {
    let calls = 0;
    const out = await runTeam({
      tasks: [{ id: 't1', title: 'T1', prompt: 'p' }],
      roles: [{ id: 'worker', kind: 'worker' }],
      availableProviders: providers,
      runMember: async () => { calls++; throw Object.assign(new Error('429 rate limit'), { status: 429 }); },
    });
    assert.equal(calls, 3);
    assert.equal(out.results[0].status, 'error');
    assert.equal(out.results[0].text, undefined);
  });

  it('le Stop pendant l’attente d’une place annule réellement', async () => {
    const ac = new AbortController();
    const seen: AbortSignal[] = [];
    const p = runTeam({
      tasks: [1, 2].map((i) => ({ id: `t${i}`, title: `T${i}`, prompt: 'p' })),
      roles: [{ id: 'worker', kind: 'worker' }],
      availableProviders: [{ provider: 'ifm', free: true }],
      signal: ac.signal,
      runMember: ({ signal }) => new Promise((_, reject) => {
        seen.push(signal!);
        signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      }),
    });
    await new Promise((r) => setTimeout(r, 10));
    ac.abort();
    const out = await p;
    assert.equal(out.cancelled, true);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].aborted, true);
  });
});
