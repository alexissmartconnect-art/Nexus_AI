// Réponses locales déterministes ; aucune clé réelle ni connexion fournisseur.
const original = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const target = String(url);
  if (target.startsWith('http://127.0.0.1:') || target.startsWith('http://localhost:')) return original(url, init);
  const headers = init.headers || {};
  const key = headers.Authorization || headers.authorization;
  const valid = key === 'Bearer cle-fictive-12345678';
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
  if (!valid) return json({ error: 'fake auth' }, 401);
  if (target === 'https://api.ifm.ai/v1/chat/completions' || target === 'https://open.bigmodel.cn/api/paas/v4/chat/completions') {
    const expected = target.includes('ifm.ai') ? 'IFM/K2-Horizon-375B-A23B' : 'glm-4.7-flash';
    if (init.method !== 'POST' || JSON.parse(init.body).model !== expected) return json({ error: 'wrong request' }, 400);
    return json({ choices: [{ message: { content: 'ok' } }] });
  }
  if (target === 'https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/v1/chat/completions' && init.method === 'POST') return json({ choices: [{ message: { content: 'ok' } }] });
  if (target === 'https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/models/search?per_page=1' && init.method === 'GET') {
    return json({ success: true, result: [] });
  }
  throw new Error(`Unexpected mocked request: ${target}`);
};
