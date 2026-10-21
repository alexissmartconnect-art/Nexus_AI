import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildArenaSessionMetrics } from '../src/lib/arenaMetrics';
import type { ArenaComparison } from '../src/types';

const makeRound = (id: string, models: ArenaComparison['models'], winnerModelId?: string): ArenaComparison => ({
  id,
  prompt: 'Question de comparaison',
  timestamp: '12:00',
  models,
  winnerModelId,
});

describe('buildArenaSessionMetrics — données observées uniquement', () => {
  it('agrège latence, coûts estimés, votes et erreurs ; ignore les cache hits dans les moyennes', () => {
    const history: ArenaComparison[] = [
      makeRound('r1', [
        { modelId: 'gemini-a', modelLabel: 'Gemini A', response: 'Réponse A', latency: 100, costEur: 0.01 },
        { modelId: 'groq-b', modelLabel: 'Groq B', response: '', latency: 50, error: '429' },
      ], 'gemini-a'),
      makeRound('r2', [
        { modelId: 'gemini-a', modelLabel: 'Gemini A', response: 'Réponse issue du cache', latency: 2, costEur: 0, cacheHit: true },
        { modelId: 'groq-b', modelLabel: 'Groq B', response: 'Réponse B', latency: 300, costEur: 0.03 },
      ]),
    ];

    const rows = buildArenaSessionMetrics(history, (id) => id.split('-')[0]);
    const gemini = rows.find((row) => row.id === 'gemini-a');
    const groq = rows.find((row) => row.id === 'groq-b');
    assert.ok(gemini);
    assert.ok(groq);
    assert.equal(gemini.attempts, 2);
    assert.equal(gemini.successes, 2);
    assert.equal(gemini.cacheHits, 1);
    assert.equal(gemini.averageLatencyMs, 100);
    assert.equal(gemini.averageEstimatedCostEur, 0.01);
    assert.equal(gemini.winRate, 100);
    assert.equal(groq.failures, 1);
    assert.equal(groq.averageLatencyMs, 300);
    assert.equal(groq.averageEstimatedCostEur, 0.03);
    assert.equal(groq.winRate, null, 'pas de vote enregistré pour la seconde comparaison');
  });

  it('ne fabrique pas de données quand l’historique est vide et laisse le coût inconnu', () => {
    assert.deepEqual(buildArenaSessionMetrics([]), []);
    const rows = buildArenaSessionMetrics([
      makeRound('r', [{ modelId: 'unknown/model', modelLabel: 'Unknown model', response: 'Réponse réelle', latency: 100 }]),
    ]);
    assert.equal(rows[0].averageEstimatedCostEur, null);
    assert.equal(rows[0].winRate, null);
  });
});
