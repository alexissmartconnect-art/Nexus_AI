/**
 * Test de clé fal.ai pour `POST /api/health/provider` (repris de fix/cloudflare-key-diagnostic, 21/11).
 * Lecture seule, aucune génération. « invalid » seulement si fal.ai refuse la clé ; « no_balance » seulement
 * sur solde chiffré renvoyé par fal.ai. Avant : la carte fal.ai n'avait aucun test (« diagnostic non disponible »).
 */
import type { KeyHealthStatus } from './keyHealth';

type FetchLike = (url: string, init?: any) => Promise<any>;

export interface ProviderKeyCheck {
  httpStatus: number;
  body: { ok: boolean; status: KeyHealthStatus; provider: 'fal'; error?: string; message?: string; latency?: number; providerStatus?: number; remainingCredits?: number };
}

export const FAL_API_BASE = 'https://api.fal.ai/v1';
export const FAL_KEYS_URL = 'https://fal.ai/dashboard/keys';

async function timedFetch(f: FetchLike, url: string, init: any, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await f(url, { ...init, signal: controller.signal }).catch(() => null);
  } finally {
    clearTimeout(timer);
  }
}

/** fal.ai : format officiel « key_id:key_secret » (fal.ai/dashboard/keys). */
export function looksLikeFalKey(key: string): boolean {
  return /^[^\s:]{8,}:[^\s:]{8,}$/.test(key.trim());
}

/**
 * fal.ai : `GET /v1/models?limit=1` avec `Authorization: Key …` (401 = clé refusée, aucune génération), puis, si la clé
 * a la permission facturation, `GET /v1/account/billing?expand=credits`. « Solde insuffisant » seulement si fal renvoie
 * un solde chiffré ≤ 0 ; un 403 sur la facturation = permission absente, pas un solde nul.
 */
export async function checkFalKey(input: { key?: string; fetchImpl: FetchLike; timeoutMs?: number }): Promise<ProviderKeyCheck> {
  const key = (input.key || '').trim();
  const timeoutMs = input.timeoutMs ?? 8000;
  const base = { provider: 'fal' as const };
  if (!key) return { httpStatus: 400, body: { ...base, ok: false, status: 'no_key', error: `Aucune clé fal.ai enregistrée. Créez-en une : ${FAL_KEYS_URL}` } };
  if (!looksLikeFalKey(key)) {
    return { httpStatus: 200, body: { ...base, ok: false, status: 'config_missing',
      error: `Format de clé fal.ai inattendu : une clé fal.ai complète ressemble à « identifiant:secret » (avec les deux-points). Recopiez la clé entière depuis ${FAL_KEYS_URL}` } };
  }
  const headers = { Authorization: `Key ${key}` };
  const t0 = Date.now();
  const r = await timedFetch(input.fetchImpl, `${FAL_API_BASE}/models?limit=1`, { headers }, timeoutMs);
  if (!r) return { httpStatus: 504, body: { ...base, ok: false, status: 'unreachable', latency: Date.now() - t0, error: 'fal.ai injoignable (délai dépassé) : clé non testée.' } };
  if (r.status === 401 || r.status === 403) {
    return { httpStatus: 200, body: { ...base, ok: false, status: 'invalid', providerStatus: r.status, latency: Date.now() - t0,
      error: `Clé fal.ai refusée par fal.ai (HTTP ${r.status}) : clé invalide, révoquée ou incomplète. Créez une clé (portée « API ») sur ${FAL_KEYS_URL}` } };
  }
  if (!r.ok) {
    return { httpStatus: 200, body: { ...base, ok: false, status: 'unreachable', providerStatus: r.status, latency: Date.now() - t0, error: `fal.ai a répondu HTTP ${r.status} : clé non testée.` } };
  }
  const latency = Date.now() - t0;
  const b = await timedFetch(input.fetchImpl, `${FAL_API_BASE}/account/billing?expand=credits`, { headers }, timeoutMs);
  const bd = b && b.ok ? await b.json().catch(() => null) : null;
  const balance = Number(bd?.credits?.current_balance);
  const currency = typeof bd?.credits?.currency === 'string' ? bd.credits.currency : 'USD';
  if (bd && Number.isFinite(balance)) {
    if (balance <= 0) {
      return { httpStatus: 200, body: { ...base, ok: false, status: 'no_balance', latency, remainingCredits: balance,
        error: `Clé fal.ai valide, mais solde fal.ai à ${balance} ${currency} : les générations seront refusées. Rechargez sur https://fal.ai/dashboard/billing` } };
    }
    return { httpStatus: 200, body: { ...base, ok: true, status: 'valid', latency, remainingCredits: balance,
      message: `Clé fal.ai valide • solde ${balance} ${currency} (payant à l’usage)` } };
  }
  return { httpStatus: 200, body: { ...base, ok: true, status: 'valid', latency,
    message: 'Clé fal.ai valide (solde non lisible avec cette clé : il faut une clé avec la permission facturation pour l’afficher)' } };
}
