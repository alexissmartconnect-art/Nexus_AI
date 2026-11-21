import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TeamProviderError,
  formatTeamProgressLine,
  parsePlannedTasks,
  planAndRunTeam,
  providersForTask,
  runTeam,
  type TeamAvailableProvider,
  type TeamMemberRunner,
  type TeamProgressEvent,
  type TeamTaskInput,
} from '../src/lib/heavyTeamEngine';
import { parseChatMentions } from '../src/lib/teamOrchestrator';
import { providerKeyUrl, providerDocsUrl } from '../src/lib/providerUrls';
import { providersFromVault } from '../src/lib/heavyTeamChat';

const FREE: TeamAvailableProvider[] = [
  { provider: 'ifm', model: 'IFM/K2-Horizon-375B-A23B', free: true },
  { provider: 'zai', model: 'glm-4.6v-flash', free: true, supportsVision: true },
  { provider: 'groq', model: 'openai/gpt-oss-120b', free: true },
  { provider: 'cloudflare', model: '@cf/meta/llama-3.1-8b-instruct-fp8-fast', free: true },
];

function delayed(text: string, provider: string, ms: number, started: string[]): TeamMemberRunner {
  return async (input) => {
    started.push(`${input.taskId}:${input.provider}`);
    await new Promise((r) => setTimeout(r, ms));
    if (input.signal?.aborted) {
      const err = new Error('Annulé');
      err.name = 'AbortError';
      throw err;
    }
    return { text, provider: input.provider, model: input.model };
  };
}

describe('runTeam', () => {
  it('exécute deux tâches en parallèle sur des fournisseurs différents', async () => {
    const startedAt: number[] = [];
    const runMember: TeamMemberRunner = async (input) => {
      startedAt.push(Date.now());
      await new Promise((r) => setTimeout(r, 80));
      return { text: `ok ${input.taskId}`, provider: input.provider, model: input.model };
    };
    const t0 = Date.now();
    const out = await runTeam({
      tasks: [
        { id: 'a', title: 'Plan', prompt: 'plan', need: 'reasoning' },
        { id: 'b', title: 'Image', prompt: 'img', need: 'vision' },
      ],
      roles: [{ id: 'worker', kind: 'worker' }],
      runMember,
      availableProviders: FREE,
      maxParallel: 2,
    });
    const elapsed = Date.now() - t0;
    assert.equal(out.results[0].status, 'done');
    assert.equal(out.results[1].status, 'done');
    assert.equal(out.results[0].provider, 'ifm');
    assert.equal(out.results[1].provider, 'zai');
    assert.ok(Math.abs(startedAt[0] - startedAt[1]) < 50, 'les deux tâches doivent démarrer ensemble');
    assert.ok(elapsed < 200, `le parallèle doit durer ~80 ms, pas la somme (réel ${elapsed} ms)`);
  });

  it('réaffecte une tâche après un 429, sans inventer de texte', async () => {
    const tried: string[] = [];
    const runMember: TeamMemberRunner = async (input) => {
      tried.push(input.provider);
      if (input.provider === 'ifm') throw new TeamProviderError('ifm', 'quota', { status: 429 });
      return { text: 'travail zai', provider: input.provider, model: input.model };
    };
    const events: TeamProgressEvent[] = [];
    const out = await runTeam({
      tasks: [{ id: 't1', title: 'Rédaction', prompt: 'écrire', need: 'reasoning' }],
      roles: [{ id: 'worker', kind: 'worker' }],
      runMember,
      availableProviders: FREE,
      onProgress: (e) => events.push(e),
    });
    assert.equal(out.results[0].status, 'done');
    assert.equal(out.results[0].text, 'travail zai');
    assert.equal(out.results[0].provider, 'zai');
    assert.ok(tried[0] === 'ifm' && tried.includes('zai'));
    assert.ok(out.results[0].attempts.some((a) => a.provider === 'ifm' && a.reassigned));
    assert.ok(events.some((e) => e.status === 'reassigned' && e.provider === 'ifm'));
  });

  it('annule les tâches restantes et n’invente aucun résultat', async () => {
    const ac = new AbortController();
    const runMember = delayed('ne devrait pas sortir', 'ifm', 400, []);
    const p = runTeam({
      tasks: [
        { id: 'a', title: 'A', prompt: 'a' },
        { id: 'b', title: 'B', prompt: 'b' },
      ],
      roles: [{ id: 'worker', kind: 'worker' }],
      runMember,
      availableProviders: FREE,
      signal: ac.signal,
    });
    await new Promise((r) => setTimeout(r, 30));
    ac.abort();
    const out = await p;
    assert.equal(out.cancelled, true);
    assert.ok(out.results.every((r) => r.status === 'cancelled' || r.status === 'error' || r.status === 'done'));
    assert.ok(out.results.some((r) => r.status === 'cancelled'));
    assert.ok(out.results.every((r) => r.status !== 'done' || r.text));
    assert.ok(out.results.filter((r) => r.status !== 'done').every((r) => !r.text));
  });

  it('si tous les fournisseurs échouent, aucun texte n’est inventé', async () => {
    const runMember: TeamMemberRunner = async (input) => {
      throw new TeamProviderError(input.provider, 'down', { status: 500 });
    };
    const out = await runTeam({
      tasks: [{ id: 't1', title: 'X', prompt: 'x' }],
      roles: [{ id: 'worker', kind: 'worker' }],
      runMember,
      availableProviders: FREE,
    });
    assert.equal(out.results[0].status, 'error');
    assert.equal(out.results[0].text, undefined);
    assert.ok(out.results[0].error);
  });

  it('ignore les fournisseurs payants tant que allowPaid est faux', () => {
    const pool: TeamAvailableProvider[] = [
      { provider: 'anthropic', model: 'claude', free: false },
      { provider: 'ifm', model: 'IFM/K2-Horizon-375B-A23B', free: true },
    ];
    const ranked = providersForTask({ id: 't', title: 't', prompt: 't', need: 'reasoning' }, pool, { allowPaid: false });
    assert.deepEqual(ranked.map((p) => p.provider), ['ifm']);
  });

  it('préfère Z.ai pour une tâche vision', () => {
    const ranked = providersForTask({ id: 't', title: 't', prompt: 't', need: 'vision' }, FREE);
    assert.equal(ranked[0].provider, 'zai');
  });

  it('planAndRunTeam reprend le brief tel quel si le plan n’est pas du JSON', async () => {
    const runMember: TeamMemberRunner = async (input) => {
      if (input.role === 'coordinator') return { text: 'Je n’ai pas pu planifier.', provider: input.provider };
      return { text: `travail: ${input.prompt}`, provider: input.provider };
    };
    const out = await planAndRunTeam({
      brief: 'Rédige un plan de site vitrine.',
      roles: [{ id: 'coordinator', kind: 'coordinator' }, { id: 'worker', kind: 'worker' }],
      runMember,
      availableProviders: FREE,
    });
    assert.equal(out.results.length, 1);
    assert.equal(out.results[0].status, 'done');
    assert.match(out.results[0].text || '', /Rédige un plan de site vitrine/);
  });

  it('parsePlannedTasks n’accepte que des tâches complètes', () => {
    assert.deepEqual(parsePlannedTasks('pas du json'), []);
    const tasks = parsePlannedTasks('Voici : [{"id":"t1","title":"A","prompt":"faire A","need":"code"},{"title":"","prompt":"x"}]');
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].id, 't1');
    assert.equal(tasks[0].need, 'code');
  });

  it('formatTeamProgressLine affiche un temps réel, pas un pourcentage', () => {
    const line = formatTeamProgressLine({ taskId: 't1', provider: 'ifm', status: 'running', step: 'appel en cours', elapsedMs: 4200 });
    assert.match(line, /ifm/);
    assert.match(line, /4 s/);
    assert.doesNotMatch(line, /%/);
  });

  it('formatTeamProgressLine affiche le titre de la tâche, pas l’id technique', () => {
    const line = formatTeamProgressLine({
      taskId: 't1',
      title: 'Plan du site',
      provider: 'ifm',
      status: 'running',
      step: 'appel en cours',
      elapsedMs: 1200,
    });
    assert.match(line, /Plan du site/);
    assert.doesNotMatch(line, /\bt1\b/);
  });

  it('les événements de progression portent le titre de la tâche', async () => {
    const events: Array<{ taskId: string; title?: string }> = [];
    await runTeam({
      tasks: [{ id: 't1', title: 'Architecture', prompt: 'arch' }],
      runMember: async () => ({ text: 'ok', provider: 'groq', model: 'x' }),
      availableProviders: [{ provider: 'groq', free: true }],
      onProgress: (e) => events.push(e),
    });
    assert.ok(events.some((e) => e.title === 'Architecture' && e.taskId === 't1'));
  });
});

describe('Mentions Chat et liens fournisseurs', () => {
  it('@lourd et @equipe-parallele activent le mode projet lourd, @equipe reste le relais', () => {
    assert.equal(parseChatMentions('aide @lourd sur ce dossier').targetMode, 'heavy_team');
    assert.equal(parseChatMentions('@projet-lourd lance ça').targetMode, 'heavy_team');
    assert.equal(parseChatMentions('@equipe-parallele go').targetMode, 'heavy_team');
    assert.equal(parseChatMentions('@équipe-parallèle go').targetMode, 'heavy_team');
    assert.equal(parseChatMentions('@equipe en relais').targetMode, 'squad_relay');
    assert.equal(parseChatMentions('@consensus').targetMode, 'consensus');
  });

  it('URLs officielles de création de clé', () => {
    assert.equal(providerKeyUrl('ifm'), 'https://platform.ifm.ai/api-keys');
    assert.equal(providerKeyUrl('zai'), 'https://z.ai/manage-apikey/apikey-list');
    assert.equal(providerKeyUrl('cloudflare'), 'https://dash.cloudflare.com/profile/api-tokens');
    assert.ok(providerDocsUrl('ifm').startsWith('https://docs.ifm.ai'));
    assert.ok(providerDocsUrl('zai').startsWith('https://docs.z.ai'));
    assert.ok(providerDocsUrl('cloudflare').includes('developers.cloudflare.com'));
    assert.equal(providerKeyUrl('zai', 'china'), 'https://open.bigmodel.cn/usercenter/proj-mgmt/apikeys');
  });

  it('providersFromVault n’expose que les clés réellement renseignées', () => {
    const out = providersFromVault([
      { id: 'k_ifm', provider: 'ifm', service: 'IFM', key: 'sk-ifm', notes: '', date: '' },
      { id: 'k_zai', provider: 'zai', service: 'Z.ai', key: '', notes: '', date: '' },
    ] as any);
    assert.deepEqual(out.map((p) => p.provider), ['ifm']);
  });
});
