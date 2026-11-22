// Réponses locales déterministes ; aucune clé réelle ni connexion fournisseur.
const original = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const target = String(url);
  if (target.startsWith('http://127.0.0.1:') || target.startsWith('http://localhost:')) return original(url, init);
  const headers = init.headers || {};
  const key = headers.Authorization || headers.authorization;
  const valid = key === 'Bearer cle-fictive-12345678';
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
  if (target.startsWith('https://gen.pollinations.ai/')) {
    if (key !== 'Bearer sk_fictif_pollinations') return json({ error: 'fake auth' }, 401);
    if (target.endsWith('/account/key')) return json({ valid: true, type: 'secret' });
    if (target.endsWith('/v1/images/generations') && init.method === 'POST') {
      const body = JSON.parse(init.body);
      if (body.model !== 'black-forest-labs/flux.1-schnell') return json({ error: 'wrong model' }, 400);
      const image = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(128, 1)]).toString('base64');
      return json({ data: [{ b64_json: image }] });
    }
    if (target.endsWith('/v1/images/edits') && init.method === 'POST') {
      if (init.body.get('model') !== 'openai/gpt-image-1-mini' || !init.body.get('image')) return json({ error: 'missing image' }, 400);
      const image = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(128, 1)]).toString('base64');
      return json({ data: [{ b64_json: image }] });
    }
    throw new Error('Unexpected Pollinations request');
  }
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
