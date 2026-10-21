import type { ArenaComparison } from '../types';

export interface ArenaSessionMetric {
  id: string;
  name: string;
  provider: string;
  attempts: number;
  successes: number;
  failures: number;
  cacheHits: number;
  wins: number;
  judgedComparisons: number;
  averageLatencyMs: number | null;
  averageEstimatedCostEur: number | null;
  winRate: number | null;
}

/**
 * Aggregates only values observed in the supplied session history. Cached
 * responses are excluded from latency/cost averages; missing prices stay unknown.
 */
export function buildArenaSessionMetrics(
  history: ArenaComparison[],
  providerFor: (modelId: string) => string = (modelId) => modelId.split('/')[0] || 'inconnu'
): ArenaSessionMetric[] {
  type MutableMetric = Omit<ArenaSessionMetric, 'averageLatencyMs' | 'averageEstimatedCostEur' | 'winRate'> & {
    latencyTotal: number;
    latencyCount: number;
    costTotal: number;
    costCount: number;
  };
  const stats = new Map<string, MutableMetric>();

  for (const round of history) {
    const hasVote = Boolean(round.winnerModelId);
    for (const row of round.models) {
      const metric = stats.get(row.modelId) || {
        id: row.modelId,
        name: row.modelLabel || row.modelId,
        provider: providerFor(row.modelId),
        attempts: 0,
        successes: 0,
        failures: 0,
        cacheHits: 0,
        wins: 0,
        judgedComparisons: 0,
        latencyTotal: 0,
        latencyCount: 0,
        costTotal: 0,
        costCount: 0,
      };
      metric.attempts++;
      if (row.error || !row.response?.trim()) {
        metric.failures++;
        stats.set(row.modelId, metric);
        continue;
      }

      metric.successes++;
      if (row.cacheHit) {
        metric.cacheHits++;
      } else {
        if (Number.isFinite(row.latency) && row.latency >= 0) {
          metric.latencyTotal += row.latency;
          metric.latencyCount++;
        }
        if (typeof row.costEur === 'number' && Number.isFinite(row.costEur) && row.costEur >= 0) {
          metric.costTotal += row.costEur;
          metric.costCount++;
        }
      }
      if (hasVote) {
        metric.judgedComparisons++;
        if (round.winnerModelId === row.modelId) metric.wins++;
      }
      stats.set(row.modelId, metric);
    }
  }

  return [...stats.values()]
    .map((metric) => ({
      id: metric.id,
      name: metric.name,
      provider: metric.provider,
      attempts: metric.attempts,
      successes: metric.successes,
      failures: metric.failures,
      cacheHits: metric.cacheHits,
      wins: metric.wins,
      judgedComparisons: metric.judgedComparisons,
      averageLatencyMs: metric.latencyCount ? Math.round(metric.latencyTotal / metric.latencyCount) : null,
      averageEstimatedCostEur: metric.costCount ? Number((metric.costTotal / metric.costCount).toFixed(5)) : null,
      winRate: metric.judgedComparisons ? Number(((metric.wins / metric.judgedComparisons) * 100).toFixed(1)) : null,
    }))
    .sort((a, b) => b.wins - a.wins || b.successes - a.successes || (a.averageLatencyMs ?? Number.POSITIVE_INFINITY) - (b.averageLatencyMs ?? Number.POSITIVE_INFINITY));
}
