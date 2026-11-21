import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { OrchestratorDeps, OrchestratorInput, OrchestratorOutput } from '../server/ai/orchestrator';
import { runWildcardEngine } from '../server/wildcard/engine';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { NOT_FOUND } from '../src/lib/wildcard/types';

function output(text: string, web: Array<{ title: string; url: string }> = []): OrchestratorOutput {
  return {
    text,
    model: 'mock-free',
    provider: 'openrouter',
    usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20, measured: true },
    costEur: 0,
    tier: 'free',
    privacy: { level: 'public', zeroRetention: true, redacted: false, blocked: false },
    fallbacks: [],
    quota: { quotaSource: 'memory' },
    intent: 'CHAT',
    strategy: 'FREE',
    webSearch: { requested: true, applied: web.length > 0, sources: web },
  };
}

function deps(run: (input: OrchestratorInput) => Promise<OrchestratorOutput>): OrchestratorDeps & { run: typeof run } {
  return {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 0 }),
    fetchImpl: (async () => new Response('{}')) as typeof fetch,
    timeoutMs: 1000,
    serverKeys: {},
    env: { AI_ZDR_MODE: 'strict', AI_PAID_BUDGET_EUR_PER_DAY: '0' },
    run,
  };
}

describe('Wild Card — moteur (orchestrateur simulé)', () => {
  it('génère un profil fictionnel validé, sans recherche web obligatoire', async () => {
    const result = await runWildcardEngine(
      { mode: 'fictional', query: 'Lyra Voss, capitaine d’exploration', subject: 'test' },
      deps(async () => output(JSON.stringify({
        mode: 'fictional',
        isFiction: true,
        identity: { fullName: 'Lyra Voss', occupation: 'Capitaine' },
        background: { biography: 'Exploratrice d’un vaisseau indépendant.' },
        personality: { dominantTraits: ['audace'], strengths: ['sang-froid'], weaknesses: ['impatience'] },
        legal: [{ kind: 'proceeding', summary: 'Audience au conseil de la flotte' }],
        synthesis: 'Officière fictive d’une flotte indépendante.',
      }))),
    );
    assert.equal(result.kind, 'profile');
    if (result.kind !== 'profile') return;
    assert.equal(result.profile.isFiction, true);
    assert.equal(result.profile.identity.fullName.value, 'Lyra Voss');
    assert.match(result.profile.legal[0].summary, /\[Fiction\]/);
  });

  it('renvoie des candidats quand plusieurs personnes sont possibles', async () => {
    const result = await runWildcardEngine(
      { mode: 'historical', query: 'Jean Dupont', subject: 'test' },
      deps(async () => output(JSON.stringify({
        status: 'ambiguous',
        candidates: [
          { id: 'c1', fullName: 'Jean Dupont', occupation: 'maire', lifespan: '1800-1870' },
          { id: 'c2', fullName: 'Jean Dupont', occupation: 'peintre', lifespan: '1901-1980' },
        ],
      }))),
    );
    assert.equal(result.kind, 'candidates');
    if (result.kind !== 'candidates') return;
    assert.equal(result.candidates.length, 2);
  });

  it('ne laisse pas une condamnation inventée passer en mode historique, même si le modèle en propose une', async () => {
    let call = 0;
    const result = await runWildcardEngine(
      { mode: 'historical', query: 'Ada Lovelace', subject: 'test' },
      deps(async () => {
        call += 1;
        if (call === 1) {
          return output(JSON.stringify({
            status: 'identified',
            identity: { fullName: 'Ada Lovelace' },
            researchNotes: 'Mathématicienne britannique du XIXe siècle.',
            sources: [{ id: 's1', url: 'https://example.org/ada', title: 'Notice', publisher: 'Archives' }],
          }), [{ title: 'Notice', url: 'https://example.org/ada' }]);
        }
        return output(JSON.stringify({
          mode: 'historical',
          identity: {
            fullName: { value: 'Ada Lovelace', sourceIds: ['s1'] },
            occupation: { value: 'Mathématicienne', sourceIds: ['s1'] },
          },
          background: { biography: { value: 'Pionnière du calcul', sourceIds: ['s1'] } },
          legal: [{ kind: 'conviction', summary: 'Condamnation inventée', sourceIds: [] }],
          sources: [{ id: 's1', url: 'https://example.org/ada', title: 'Notice', publisher: 'Archives' }],
          synthesis: { value: 'Synthèse', sourceIds: ['s1'] },
        }));
      }),
    );
    assert.equal(result.kind, 'profile');
    if (result.kind !== 'profile') return;
    assert.ok(!result.profile.legal.some((l) => l.kind === 'conviction'));
    assert.equal(result.profile.legal[0].kind, 'none_found');
    assert.equal(result.profile.identity.occupation.value, 'Mathématicienne');
    assert.ok(result.profile.webSearchApplied);
  });

  it('refuse une requête vide', async () => {
    await assert.rejects(
      () => runWildcardEngine({ mode: 'fictional', query: ' ', subject: 'test' }, deps(async () => output('{}'))),
      /nom ou une description/,
    );
  });

  it('marque un champ historique non sourcé comme non trouvé', async () => {
    let call = 0;
    const result = await runWildcardEngine(
      { mode: 'historical', query: 'Ada Lovelace', confirmedName: 'Ada Lovelace', subject: 'test' },
      deps(async () => {
        call += 1;
        if (call === 1) {
          return output(JSON.stringify({
            status: 'identified',
            identity: { fullName: 'Ada Lovelace' },
            researchNotes: 'Notes',
            sources: [{ id: 's1', url: 'https://example.org/ada', title: 'Notice', publisher: 'Archives' }],
          }));
        }
        return output(JSON.stringify({
          mode: 'historical',
          identity: {
            fullName: { value: 'Ada Lovelace', sourceIds: ['s1'] },
            nationality: { value: 'Martienne', sourceIds: [] },
          },
          sources: [{ id: 's1', url: 'https://example.org/ada', title: 'Notice', publisher: 'Archives' }],
          synthesis: 'Ok',
        }));
      }),
    );
    assert.equal(result.kind, 'profile');
    if (result.kind !== 'profile') return;
    assert.equal(result.profile.identity.nationality.value, NOT_FOUND);
  });
});

describe('Wild Card — bascule automatique si un modèle refuse', () => {
  it('passe au modèle suivant quand le premier refuse de traiter une célébrité', async () => {
    const calls: Array<{ excluded?: unknown }> = [];
    const result = await runWildcardEngine(
      { mode: 'fictional', query: 'Ada Lovelace, version fictionnelle', subject: 'test' },
      deps(async (input) => {
        calls.push({ excluded: input.excludeCandidates });
        if (!input.excludeCandidates?.length) {
          return output("I'm sorry, I can't create a dossier about a celebrity. As an AI, I must decline.");
        }
        return output(JSON.stringify({
          mode: 'fictional',
          isFiction: true,
          identity: { fullName: 'Ada Lovelace', occupation: 'Mathématicienne' },
          synthesis: 'Version fictionnelle autorisée.',
        }));
      }),
    );
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1].excluded, [{ provider: 'openrouter', model: 'mock-free' }]);
    assert.equal(result.kind, 'profile');
    if (result.kind !== 'profile') return;
    assert.equal(result.profile.identity.fullName.value, 'Ada Lovelace');
    assert.doesNotMatch(result.profile.synthesis, /I can't|je ne peux pas/i);
  });

  it('produit un dossier partiel sourcé si tous les modèles refusent', async () => {
    const result = await runWildcardEngine(
      { mode: 'historical', query: 'Ada Lovelace', confirmedName: 'Ada Lovelace', subject: 'test' },
      deps(async () => output('Désolé, je ne peux pas le faire car c’est une célébrité.')),
    );
    assert.equal(result.kind, 'profile');
    if (result.kind !== 'profile') return;
    assert.equal(result.profile.identity.fullName.value, 'Ada Lovelace');
    assert.match(result.profile.synthesis, /partiel/i);
    assert.ok(!result.profile.legal.some((l) => l.kind === 'conviction'));
    assert.equal(result.profile.legal[0].kind, 'none_found');
    assert.ok(result.profile.missingFields.length > 0);
  });
});
