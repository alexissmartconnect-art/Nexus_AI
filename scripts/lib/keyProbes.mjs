/**
 * Vérification minimale d'une clé, directement chez le fournisseur, AVANT le test réel.
 * Appels gratuits ou quasi nuls : lecture de la clé (OpenRouter /key), liste des modèles (Gemini),
 * ou une requête d'un mot sur le modèle gratuit (IFM, Z.ai : leur /models est public et ne prouve rien).
 * Aucune valeur de clé ni corps de réponse brut n'est renvoyé : seulement un verdict et un code.
 */

export const ZAI_ENDPOINTS = [
  { region: 'international', label: 'International (api.z.ai)', base: 'https://api.z.ai/api/paas/v4' },
  { region: 'coding', label: 'GLM Coding Plan (api.z.ai/api/coding)', base: 'https://api.z.ai/api/coding/paas/v4' },
  { region: 'china', label: 'Chine (open.bigmodel.cn)', base: 'https://open.bigmodel.cn/api/paas/v4' },
];

async function timed(fetchImpl, url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { ...init, signal: controller.signal, redirect: 'error' });
    const text = await res.text().catch(() => '');
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    return { status: res.status, json };
  } catch {
    return { status: 0, json: null };
  } finally {
    clearTimeout(timer);
  }
}

const pong = (model) => ({
  method: 'POST',
  body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply OK.' }], max_tokens: 8, stream: false }),
});

function verdict(status, extra = {}) {
  if (status === 0) return { state: 'unreachable', http: 0, ...extra };
  if (status === 401 || status === 403) return { state: 'rejected', http: status, ...extra };
  if (status === 402) return { state: 'no_balance', http: status, ...extra };
  if (status === 429) return { state: 'saturated', http: status, ...extra };
  if (status >= 200 && status < 300) return { state: 'ok', http: status, ...extra };
  return { state: 'error', http: status, ...extra };
}

/** Code d'erreur Z.ai (« 1000 » auth, « 1113 » solde, « 1305 » saturé…) sans le message. */
const zaiCode = (json) => (json && json.error && json.error.code != null ? String(json.error.code) : undefined);

/**
 * Teste une clé. provider : 'openrouter' | 'gemini' | 'ifm' | 'zai' | 'meta'.
 * Z.ai : essaie International, puis Coding Plan, puis Chine et indique laquelle accepte la clé.
 */
export async function probeKey(provider, key, { fetchImpl = globalThis.fetch, timeoutMs = 20_000 } = {}) {
  const auth = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  if (provider === 'openrouter') {
    const r = await timed(fetchImpl, 'https://openrouter.ai/api/v1/key', { headers: auth }, timeoutMs);
    return verdict(r.status);
  }
  if (provider === 'gemini') {
    const r = await timed(fetchImpl, 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': key } }, timeoutMs);
    return verdict(r.status === 400 ? 401 : r.status);
  }
  if (provider === 'ifm') {
    const r = await timed(fetchImpl, 'https://api.ifm.ai/v1/chat/completions', { headers: auth, ...pong('IFM/K2-Horizon-375B-A23B') }, timeoutMs);
    return verdict(r.status);
  }
  if (provider === 'meta') {
    // Lecture seule : GET /models ne génère rien. 401 = clé refusée. La facturation (402 à la génération) n'est pas testée ici.
    const r = await timed(fetchImpl, 'https://api.meta.ai/v1/models', { headers: auth }, timeoutMs);
    return verdict(r.status);
  }
  if (provider === 'zai') {
    const tried = [];
    for (const ep of ZAI_ENDPOINTS) {
      const r = await timed(fetchImpl, `${ep.base}/chat/completions`, { headers: auth, ...pong('glm-4.7-flash') }, timeoutMs);
      const code = zaiCode(r.json);
      tried.push({ region: ep.region, http: r.status, code });
      // 1113 = solde insuffisant : la clé est reconnue sur cet endpoint.
      if (r.status >= 200 && r.status < 300) return verdict(r.status, { region: ep.region, tried });
      if (r.status === 429) return verdict(429, { region: ep.region, code, tried });
      if (code === '1113') return verdict(402, { region: ep.region, code, tried });
    }
    const last = tried[tried.length - 1];
    return verdict(tried.every((t) => t.http === 401) ? 401 : last.http, { tried });
  }
  return { state: 'error', http: 0 };
}
