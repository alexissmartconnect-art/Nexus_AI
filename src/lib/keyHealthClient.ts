/**
 * Interprétation côté navigateur de la réponse de `POST /api/health/provider`.
 * Règle : « Clé rejetée » UNIQUEMENT quand le fournisseur a refusé la clé. Une panne de notre serveur,
 * un 401/429/5xx, une réponse non JSON, un délai ou un réseau coupé = « clé non testée », jamais « invalide ».
 */
export type KeyHealthUiState = 'valid' | 'rejected' | 'no_balance' | 'not_tested' | 'no_key' | 'masked';

export interface KeyHealthVerdict {
  state: KeyHealthUiState;
  /** Vrai seulement pour `valid`. */
  ok: boolean;
  message: string;
  httpStatus?: number;
  /** Latence réellement mesurée (jamais inventée). */
  latency?: number;
  suggestOpenRouter?: boolean;
}

const OPENROUTER_HINT =
  ' Astuce : utilisez DeepSeek ou Kimi via OpenRouter (une seule clé OpenRouter, crédits sur https://openrouter.ai/credits).';

export function interpretKeyHealth(input: {
  httpStatus?: number | null;
  /** Corps JSON décodé, ou null si la réponse n'était pas du JSON. */
  data?: Record<string, any> | null;
  networkError?: string | null;
  measuredMs?: number;
}): KeyHealthVerdict {
  const { httpStatus, data, networkError, measuredMs } = input;
  const latency = typeof data?.latency === 'number' ? data.latency : measuredMs;

  if (networkError) {
    return { state: 'not_tested', ok: false, latency, message: `Clé non testée : réseau ou serveur injoignable (${networkError}). Cela ne dit rien sur la validité de la clé.` };
  }
  if (!data || typeof data !== 'object') {
    return {
      state: 'not_tested', ok: false, latency, httpStatus: httpStatus ?? undefined,
      message: `Clé non testée : le serveur a répondu sans données exploitables (HTTP ${httpStatus ?? '?'}). Cela ne dit rien sur la validité de la clé.`,
    };
  }

  const text = typeof data.error === 'string' && data.error ? data.error : typeof data.message === 'string' ? data.message : '';
  const status = typeof data.status === 'string' ? data.status : '';

  if (status === 'valid' || (!status && data.ok === true)) {
    return { state: 'valid', ok: true, latency, httpStatus: httpStatus ?? undefined, message: text || 'Prêt à l’emploi' };
  }
  if (status === 'no_balance') {
    return {
      state: 'no_balance', ok: false, latency, httpStatus: httpStatus ?? undefined, suggestOpenRouter: data.suggestOpenRouter === true || undefined,
      message: text || `Clé valide mais solde insuffisant (HTTP 402).${OPENROUTER_HINT}`,
    };
  }
  if (status === 'masked_key') return { state: 'masked', ok: false, latency, httpStatus: httpStatus ?? undefined, message: text };
  if (status === 'no_key') return { state: 'no_key', ok: false, latency, httpStatus: httpStatus ?? undefined, message: text || 'Aucune clé à tester.' };
  if (status === 'config_missing') {
    // Réglage manquant (ex. Account ID) : la clé n'a pas été refusée, le message dit quoi faire.
    return { state: 'not_tested', ok: false, latency, httpStatus: httpStatus ?? undefined, message: text || 'Réglage manquant : clé non testée.' };
  }
  if (status === 'unreachable' || status === 'server_error') {
    return { state: 'not_tested', ok: false, latency, httpStatus: httpStatus ?? undefined, message: `Clé non testée (${text || 'erreur serveur'}). Cela ne dit rien sur la validité de la clé.` };
  }
  if (status === 'invalid') {
    return { state: 'rejected', ok: false, latency, httpStatus: httpStatus ?? undefined, message: text || 'Clé refusée par le fournisseur.' };
  }

  // Ancien serveur sans `status` : on déduit du code HTTP.
  const code = httpStatus ?? 0;
  if (code === 401 || code === 403 || code === 404 || code === 408 || code === 429 || code >= 500) {
    const why = data.code === 'AUTH_REQUIRED' ? 'session expirée : reconnectez-vous'
      : code === 429 ? 'trop de requêtes, réessayez dans une minute'
      : code === 404 ? 'route de test introuvable (serveur pas à jour ?)'
      : `erreur serveur HTTP ${code}`;
    return { state: 'not_tested', ok: false, latency, httpStatus: code, message: `Clé non testée (${text || why}). Cela ne dit rien sur la validité de la clé.` };
  }
  if (code === 400 && typeof data.latency !== 'number') {
    return { state: 'no_key', ok: false, latency, httpStatus: code, message: text || 'Aucune clé à tester.' };
  }
  return { state: 'rejected', ok: false, latency, httpStatus: code || undefined, message: text || 'Clé refusée par le fournisseur.' };
}
