/**
 * Test de clé API : états explicites. Une clé n'est « rejetée » que si le FOURNISSEUR l'a refusée ;
 * une erreur serveur, un délai ou un solde insuffisant ne doivent jamais passer pour « clé invalide ».
 */
export type KeyHealthStatus =
  | 'valid'          // le fournisseur accepte la clé
  | 'invalid'        // le fournisseur refuse la clé (401/403)
  | 'no_balance'     // clé valide mais solde / crédits insuffisants (402)
  | 'unreachable'    // délai dépassé / fournisseur injoignable : clé non testée
  | 'server_error'   // erreur de NOTRE serveur : clé non testée
  | 'no_key'         // aucune clé à tester
  | 'masked_key'     // la valeur enregistrée est un masque d'affichage (••••), pas une clé
  | 'config_missing'; // réglage requis absent ou mal formé : clé non refusée

export const OPENROUTER_SUGGESTION =
  'Astuce : utilisez DeepSeek ou Kimi via OpenRouter avec une seule clé OpenRouter (https://openrouter.ai/keys, crédits sur https://openrouter.ai/credits) — choisissez les modèles « deepseek/… » ou « moonshotai/kimi-… » dans OpenRouter.';

/** Valeur qui ressemble à un masque d'affichage (« sk-c••••4735 », « ***1234 », « …a1b2 »), jamais à une vraie clé. */
export function looksMaskedSecret(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (!v) return false;
  return /[\u2022\u25CF\u2026\u2217]/.test(v) || /\*{3,}/.test(v);
}

/**
 * « Solde insuffisant » seulement sur une formulation explicite du fournisseur (402, insufficient balance/credits…).
 * Jamais sur un simple mot « solde » / « crédit » : nos propres messages en contenaient (« passerelle … de solde »),
 * ce qui affichait « Clé valide • solde insuffisant » sur des cartes gratuites (Cloudflare, fal.ai).
 */
const NO_BALANCE_RE = /\b402\b|insufficient[ _-]?(balance|credits?|funds|quota)|exhausted[ _-]?balance|payment required|quota exceeded|spending cap|solde insuffisant|cr[ée]dits? (épuisés?|insuffisants?)/i;

/** Ajoute `status` à une réponse de test de clé qui n'en porte pas (réponses historiques des branches par fournisseur). */
export function withHealthStatus(httpStatus: number, body: unknown): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const b = body as Record<string, unknown>;
  if (typeof b.status === 'string') return body;
  let status: KeyHealthStatus;
  if (b.ok === true) status = 'valid';
  else if (httpStatus === 504) status = 'unreachable';
  else if (httpStatus >= 500) status = 'server_error';
  else if (httpStatus === 400 && !('latency' in b)) status = 'no_key';
  else if (typeof b.error === 'string' && NO_BALANCE_RE.test(b.error)) status = 'no_balance';
  else status = 'invalid';
  return { ...b, status };
}

export interface DeepSeekBalanceResult {
  status: 'ok' | 'no_balance' | 'unknown';
  detail?: string;
}

/**
 * `GET /models` répond OK même avec un solde nul : seul `GET /user/balance` dit si les appels passeront.
 * Gratuit (lecture seule). Toute réponse inattendue donne « unknown » : on ne conclut jamais « solde nul » sans preuve.
 */
export async function checkDeepSeekBalance(
  apiBase: string,
  key: string,
  fetchImpl: (url: string, init?: any) => Promise<any>,
  timeoutMs = 6000,
): Promise<DeepSeekBalanceResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(`${apiBase}/user/balance`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: controller.signal,
    });
    if (!resp) return { status: 'unknown' };
    if (resp.status === 402) return { status: 'no_balance' };
    if (!resp.ok) return { status: 'unknown' };
    const data = await resp.json().catch(() => null);
    if (!data || typeof data !== 'object') return { status: 'unknown' };
    const infos = Array.isArray(data.balance_infos) ? data.balance_infos : [];
    const totals = infos.map((i: any) => Number(i?.total_balance)).filter((n: number) => Number.isFinite(n));
    if (data.is_available === false || (totals.length > 0 && totals.every((n: number) => n <= 0))) {
      return { status: 'no_balance', detail: infos.map((i: any) => `${i?.total_balance} ${i?.currency || ''}`.trim()).join(', ') || undefined };
    }
    if (data.is_available === undefined && totals.length === 0) return { status: 'unknown' };
    return { status: 'ok', detail: infos.map((i: any) => `${i?.total_balance} ${i?.currency || ''}`.trim()).join(', ') || undefined };
  } catch {
    return { status: 'unknown' };
  } finally {
    clearTimeout(timer);
  }
}
