import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { generateImageChain, imageChainSteps, ImageChainError } from '../server/ai/imageChain';
import { CooldownStore } from '../server/ai/freeTier';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const okAgnes = { data: [{ url: 'https://cdn.example/img.png', revised_prompt: 'p' }], task_id: 't1' };
const okGemini = { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'QUJD' } }] } }] };

function chain(handler: (url: string, body: any) => Response | Promise<Response>, extra: Record<string, unknown> = {}) {
  const calls: Array<{ url: string; model?: string }> = [];
  const fetchImpl = (async (url: any, init: any) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ url: String(url), model: body.model ?? String(url).match(/models\/([^:]+):/)?.[1] });
    return handler(String(url), body);
  }) as unknown as typeof fetch;
  const run = () => generateImageChain({ prompt: 'un chat', width: 512, height: 512, agnesKey: 'k-ag', geminiKey: 'k-gem', fetchImpl, maxAttempts: 1, sleep: async () => {}, cooldowns: new CooldownStore(), env: {} as NodeJS.ProcessEnv, ...extra });
  return { run, calls };
}

describe('chaîne image (Agnes d\'abord, aucun Pollinations)', () => {
  it('ordre des étapes : Agnes 2.0, Agnes 2.1, Gemini image', () => {
    assert.deepEqual(imageChainSteps({ agnesKey: 'a', geminiKey: 'g' }).map((s) => `${s.provider}:${s.model}`), ['agnes:agnes-image-2.0-flash', 'agnes:agnes-image-2.1-flash', 'gemini:gemini-3.1-flash-lite-image']);
    assert.deepEqual(imageChainSteps({ agnesKey: 'a', agnesModel: 'agnes-image-2.1-flash' }).map((s) => s.model), ['agnes-image-2.1-flash', 'agnes-image-2.0-flash']);
  });

  it('Agnes répond : un seul appel, pas de Gemini', async () => {
    const c = chain(() => json(200, okAgnes));
    const out = await c.run();
    assert.equal(out.model, 'agnes-image-2.0-flash');
    assert.equal(out.image, 'https://cdn.example/img.png');
    assert.equal(c.calls.length, 1);
  });

  it('429 / 404 / 5xx / vide sur Agnes 2.0 ⇒ Agnes 2.1', async () => {
    for (const bad of [json(429, {}, { 'retry-after': '30' }), json(404, { error: { message: 'model not found' } }), json(500, { error: { message: 'get_channel_failed' } }), json(200, { data: [] })]) {
      const c = chain((_u, b) => (b.model === 'agnes-image-2.0-flash' ? bad.clone() : json(200, okAgnes)));
      const out = await c.run();
      assert.equal(out.model, 'agnes-image-2.1-flash');
      assert.equal(out.attempts[0].ok, false);
    }
  });

  it('402 sur Agnes : pas de reprise, bascule sur Gemini', async () => {
    const c = chain((u) => (u.includes('agnes') ? json(402, { error: { message: 'Insufficient credits' } }) : json(200, okGemini)));
    const out = await c.run();
    assert.equal(out.provider, 'gemini');
    assert.ok(out.image.startsWith('data:image/png;base64,'));
    assert.equal(c.calls.filter((x) => x.url.includes('agnes')).length, 1, 'le crédit épuisé met tout le compte Agnes en pause');
  });

  it('délai dépassé (fetch suspendu) ⇒ étape suivante, avec message de délai', async () => {
    const fetchImpl = (async (u: any, init: any) => {
      if (String(u).includes('agnes')) return new Promise((_r, rej) => init.signal.addEventListener('abort', () => { const e: any = new Error('a'); e.name = 'AbortError'; rej(e); }));
      return json(200, okGemini);
    }) as unknown as typeof fetch;
    const out = await generateImageChain({ prompt: 'x', width: 64, height: 64, agnesKey: 'k', geminiKey: 'g', fetchImpl, timeoutMs: 60, maxAttempts: 1, sleep: async () => {}, cooldowns: new CooldownStore(), env: {} as NodeJS.ProcessEnv });
    assert.equal(out.provider, 'gemini');
    assert.equal(out.attempts.filter((a) => a.kind === 'timeout').length, 2);
  });

  it('tout échoue : erreur claire avec chaque tentative (jamais un faux succès), 429 si quota partout', async () => {
    const c = chain(() => json(429, { error: { message: 'quota' } }, { 'retry-after': '30' }));
    await assert.rejects(c.run(), (e: any) => e instanceof ImageChainError && e.status === 429 && e.attempts.length === 3 && /agnes-image-2\.0-flash/.test(e.message));
    const c2 = chain(() => json(500, { error: { message: 'down' } }));
    await assert.rejects(c2.run(), (e: any) => e instanceof ImageChainError && e.status === 502);
    assert.ok(![...c.calls, ...c2.calls].some((x) => /pollinations/.test(x.url)));
  });

  it('aucune clé : 400 explicite, aucun appel réseau', async () => {
    const c = chain(() => json(200, okAgnes), { agnesKey: '', geminiKey: '' });
    await assert.rejects(c.run(), (e: any) => e instanceof ImageChainError && e.status === 400);
    assert.equal(c.calls.length, 0);
  });
});

describe('garde-fous du code serveur', () => {
  const walk = (dir: string, out: string[] = []) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p, out);
      else if (p.endsWith('.ts')) out.push(p);
    }
    return out;
  };
  it('aucun appel à Pollinations côté serveur', () => {
    for (const f of ['server.ts', ...walk('server')]) {
      const src = readFileSync(f, 'utf8');
      assert.ok(!/(?:image|text)\.pollinations\.ai\//.test(src), `${f} appelle Pollinations`);
    }
  });
  it('server.ts : aucun fetch nu sans délai (tous passent par fetchT / safeFetch)', () => {
    const src = readFileSync('server.ts', 'utf8');
    const bare = src.split('\n').map((l, i) => [l, i + 1] as const).filter(([l]) => /(?<![\w.])await fetch\(/.test(l));
    assert.deepEqual(bare.map(([, n]) => n), []);
  });
  it('aucun libellé « Vérifié » trompeur dans les réponses d\'image', () => {
    assert.ok(!/Quota gratuit opérationnel \(Vérifié\)/.test(readFileSync('server.ts', 'utf8')));
  });
});
