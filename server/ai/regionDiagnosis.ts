/**
 * Diagnostic de région pour les fournisseurs à clés régionales (Qwen/Model Studio, MiniMax…).
 *
 * Quand une clé est refusée (401/invalid_api_key) sur la région choisie, on interroge `/models` sur les AUTRES
 * régions DU MÊME FOURNISSEUR (hôtes du registre, jamais un autre fournisseur) : si l'une répond 200, la clé
 * appartient à cette région et l'utilisateur reçoit le message
 * « Cette clé semble être pour la région X ; choisis la bonne région ou crée une clé ici : <lien> ».
 *
 * Un 403 de QUOTA (AllocationQuota.FreeTierOnly) n'est PAS un problème de région : aucun sondage, message de quota.
 * La clé n'est ni journalisée ni mise en cache en clair (le cache est indexé par un hash).
 */
import { createHash } from 'node:crypto';
import {
  classifyAuthFailure,
  listProviderRegions,
  normalizeProviderRegion,
  providerHasRegions,
  regionMismatchMessage,
  type ProviderRegionId,
} from '../config/providerUrls';
import { AiProviderError, type ProviderId } from './types';

const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 200;
const cache = new Map<string, { at: number; region: ProviderRegionId | null }>();

function cacheKey(provider: string, apiKey: string, current: string): string {
  return createHash('sha256').update(`${provider}\0${current}\0${apiKey}`).digest('hex');
}

/** Région (autre que `current`) sur laquelle la clé répond 200 à `/models`, sinon null. */
export async function detectKeyRegion(args: {
  provider: string;
  apiKey: string;
  current?: unknown;
  fetchImpl: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
}): Promise<ProviderRegionId | null> {
  const { provider, apiKey, fetchImpl } = args;
  const now = args.now ?? Date.now;
  const current = normalizeProviderRegion(provider, args.current);
  if (!current || !providerHasRegions(provider) || !apiKey) return null;
  const ck = cacheKey(provider, apiKey, current);
  const hit = cache.get(ck);
  if (hit && now() - hit.at < CACHE_TTL_MS) return hit.region;

  let found: ProviderRegionId | null = null;
  for (const r of listProviderRegions(provider)) {
    if (r.id === current || !r.probeUrl) continue;
    try {
      const res = await fetchImpl(r.probeUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(args.timeoutMs ?? 4000),
      });
      if (res.ok) {
        found = r.id;
        break;
      }
    } catch {
      /* hôte injoignable : on essaie la région suivante */
    }
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(ck, { at: now(), region: found });
  return found;
}

export function resetRegionDiagnosisCache(): void {
  cache.clear();
}

/**
 * Remplace une erreur `auth` générique par un message de région précis quand c'est pertinent.
 * Les autres erreurs (dont le quota gratuit épuisé) sont renvoyées telles quelles.
 */
export async function explainAuthError(
  err: AiProviderError,
  ctx: { provider: ProviderId; apiKey: string; region?: unknown; fetchImpl: typeof fetch; timeoutMs?: number }
): Promise<AiProviderError> {
  if (err.kind !== 'auth' || !providerHasRegions(ctx.provider)) return err;
  if (classifyAuthFailure(err.status ?? 0, err.message) !== 'region_or_invalid_key') return err;
  const detected = await detectKeyRegion({ provider: ctx.provider, apiKey: ctx.apiKey, current: ctx.region, fetchImpl: ctx.fetchImpl, timeoutMs: ctx.timeoutMs });
  return new AiProviderError(ctx.provider, 'auth', regionMismatchMessage(ctx.provider, ctx.region, detected), { status: err.status });
}
