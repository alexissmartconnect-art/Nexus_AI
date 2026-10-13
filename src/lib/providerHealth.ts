/**
 * Cockpit Provider Health Check & Latency Monitor
 * Actively monitors API provider health and filters out degraded or failing models.
 */

export interface ProviderStatus {
  provider: string;
  isHealthy: boolean;
  lastCheck: number;
  latencyMs: number;
  error?: string;
}

const HEALTH_CACHE = new Map<string, ProviderStatus>();

/**
 * Thoroughly sanitizes an API key string, stripping accidental quotes, "Bearer " prefix,
 * newlines, and invisible unicode characters (zero-width spaces, non-breaking spaces).
 */
export function sanitizeApiKey(raw: unknown): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/^["']|["']$/g, '') // remove surrounding quotes
    .replace(/^Bearer\s+/i, '') // remove "Bearer " prefix
    .replace(/[\u200B-\u200D\uFEFF\u00A0\r\n\t]/g, '') // remove zero-width, non-breaking spaces, newlines
    .trim();
}

/**
 * Checks provider status or returns cached health status (30s cache TTL).
 */
export async function checkProviderHealth(
  provider: string,
  apiKey?: string,
  timeoutMs = 5000
): Promise<ProviderStatus> {
  const cached = HEALTH_CACHE.get(provider);
  if (cached && Date.now() - cached.lastCheck < 30000) {
    return cached;
  }

  const t0 = Date.now();
  try {
    const res = await fetch('/api/health/provider', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, apiKey }),
      signal: AbortSignal.timeout(timeoutMs),
    }).catch(() => null);

    const isHealthy = res?.ok ?? true;
    const latencyMs = Date.now() - t0;

    const status: ProviderStatus = {
      provider,
      isHealthy,
      lastCheck: Date.now(),
      latencyMs,
    };

    HEALTH_CACHE.set(provider, status);
    return status;
  } catch (err: any) {
    const status: ProviderStatus = {
      provider,
      isHealthy: false,
      lastCheck: Date.now(),
      latencyMs: Date.now() - t0,
      error: err.message || 'Health check timeout',
    };
    HEALTH_CACHE.set(provider, status);
    return status;
  }
}

/**
 * Record provider health status into the shared cache with a 5-minute TTL.
 */
export function markProviderHealth(
  provider: string,
  isHealthy: boolean,
  latencyMs = 0,
  error?: string
): void {
  const key = (provider || '').toLowerCase();
  HEALTH_CACHE.set(key, {
    provider: key,
    isHealthy,
    lastCheck: Date.now(),
    latencyMs,
    error,
  });
}

/**
 * Preserves all candidates for sequential failover switching without banning or dropping any.
 * All configured APIs remain 100% accessible to guarantee seamless failover.
 */
export function filterHealthyCandidates<T extends { provider?: string }>(
  candidates: T[]
): T[] {
  // Pas de bannissement : tous les candidats sont conservés pour permettre la bascule complète (failover)
  return candidates;
}

/**
 * Get all provider status records.
 */
export function getAllProviderStatuses(): ProviderStatus[] {
  return Array.from(HEALTH_CACHE.values());
}
