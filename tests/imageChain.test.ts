import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { generateImageChain, imageChainSteps, ImageChainError } from '../server/ai/imageChain';
import { CooldownStore, PaidBudgetGuard, tierOf } from '../server/ai/freeTier';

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

describe('chaîne image (gratuit d\'abord, payant en dernier)', () => {
  it('ordre des étapes : Agnes 2.0, 2.1, 2.5, Gemini image (Pollinations et payant absents par défaut)', () => {
    assert.deepEqual(imageChainSteps({ agnesKey: 'a', geminiKey: 'g', openrouterKey: 'o' }, {}).map((s) => `${s.provider}:${s.model}`), ['agnes:agnes-image-2.0-flash', 'agnes:agnes-image-2.1-flash', 'agnes:agnes-image-2.5-flash', 'gemini:gemini-3.1-flash-lite-image']);
    assert.deepEqual(imageChainSteps({ agnesKey: 'a', agnesModel: 'agnes-image-2.1-flash' }, {}).map((s) => s.model), ['agnes-image-2.1-flash', 'agnes-image-2.0-flash', 'agnes-image-2.5-flash']);
  });

  it('ordre complet : tous les gratuits avant le payant, payant en tout dernier', () => {
    const steps = imageChainSteps({ agnesKey: 'a', geminiKey: 'g', cloudflareToken: 'c', cloudflareAccountId: 'acc', openrouterKey: 'o', allowPublicFree: true, allowPaid: true }, {});
    assert.deepEqual(steps.map((s) => s.provider), ['agnes', 'agnes', 'agnes', 'cloudflare', 'gemini', 'pollinations', 'openrouter']);
    assert.deepEqual(steps.map((s) => s.tier), ['free', 'free', 'free', 'free', 'free', 'free', 'paid']);
  });

  it('Agnes image est GRATUIT (jamais compté comme payant), sauf surcharge opérateur', () => {
    assert.equal(tierOf('agnes', 'agnes-image-2.0-flash', {}), 'free');
    assert.equal(tierOf('agnes', 'agnes-image-2.5-flash', {}), 'free');
    assert.equal(tierOf('agnes', 'agnes-image-2.0-flash', { AI_AGNES_TIER: 'paid' } as NodeJS.ProcessEnv), 'paid');
  });

  it('retouche d\'image : seul Agnes est utilisé (les autres ignoreraient les images)', () => {
    const steps = imageChainSteps({ agnesKey: 'a', geminiKey: 'g', cloudflareToken: 'c', cloudflareAccountId: 'x', inputImages: ['data:image/png;base64,AA'], allowPublicFree: true }, {});
    assert.ok(steps.length > 0 && steps.every((s) => s.provider === 'agnes'));
  });

  it('Cloudflare FLUX gratuit sert quand Agnes est en panne', async () => {
    const png = Buffer.from('89504e470d0a1a0a' + '00'.repeat(2000), 'hex');
    const c = chain((u) => (u.includes('cloudflare') ? json(200, { result: { image: png.toString('base64') } }) : json(500, {})), { geminiKey: '', cloudflareToken: 'cf', cloudflareAccountId: 'acc' });
    const out = await c.run();
    assert.equal(out.provider, 'cloudflare');
    assert.equal(out.tier, 'free');
    assert.equal(out.costEur, 0);
    assert.ok(out.image.startsWith('data:'));
  });

  it('Pollinations : jamais appelé sans autorisation, étiqueté filigrane quand autorisé', async () => {
    const png = Buffer.alloc(2000, 1);
    const handler = (u: string) => (u.includes('pollinations') ? new Response(png, { status: 200, headers: { 'content-type': 'image/png' } }) : json(500, {}));
    const off = chain(handler);
    await assert.rejects(off.run(), ImageChainError);
    assert.ok(!off.calls.some((x) => x.url.includes('pollinations')));
    const on = chain(handler, { allowPublicFree: true });
    const out = await on.run();
    assert.equal(out.provider, 'pollinations');
    assert.equal(out.watermark, true);
    assert.equal(out.tier, 'free');
  });

  it('étape payante : refusée sans autorisation, sous plafond, comptée dans le budget', async () => {
    const ok = { data: [{ b64_json: 'QUJD', media_type: 'image/jpeg' }], usage: { cost: 0.0336 } };
    const handler = (u: string) => (u.includes('openrouter') ? json(200, ok) : json(500, {}));
    const noOpt = chain(handler, { openrouterKey: 'or' });
    await assert.rejects(noOpt.run(), ImageChainError);
    assert.ok(!noOpt.calls.some((x) => x.url.includes('openrouter')), 'aucune dépense sans allowPaid');
    const budget = new PaidBudgetGuard();
    const paid = chain(handler, { openrouterKey: 'or', allowPaid: true, budget });
    const out = await paid.run();
    assert.equal(out.provider, 'openrouter');
    assert.equal(out.tier, 'paid');
    assert.ok(out.costEur > 0 && budget.spentToday() > 0);
    const capped = chain(handler, { openrouterKey: 'or', allowPaid: true, budget: new PaidBudgetGuard(), env: { AI_PAID_BUDGET_EUR_PER_DAY: '0.01' } as NodeJS.ProcessEnv });
    await assert.rejects(capped.run(), (e: any) => e instanceof ImageChainError && e.attempts.some((a) => a.kind === 'budget'));
    assert.ok(!capped.calls.some((x) => x.url.includes('openrouter')), 'plafond atteint : aucun appel payant');
  });

  it('disjoncteur : 3 échecs techniques consécutifs mettent l\'étape en pause', async () => {
    const cooldowns = new CooldownStore();
    const c = chain(() => json(500, { error: { message: 'down' } }), { cooldowns, geminiKey: '' });
    for (let i = 0; i < 3; i++) await assert.rejects(c.run(), ImageChainError);
    const before = c.calls.length;
    await assert.rejects(c.run(), ImageChainError);
    assert.equal(c.calls.length, before, 'pause : plus aucun appel vers les étapes ouvertes');
  });

  it('clé refusée (401) : pause longue, message français', async () => {
    const cooldowns = new CooldownStore();
    const c = chain(() => json(401, { error: { message: 'bad key' } }), { cooldowns, geminiKey: '' });
    await assert.rejects(c.run(), (e: any) => e instanceof ImageChainError && e.status === 401 && /clé refusée/.test(e.message));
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
    assert.equal(out.attempts.filter((a) => a.kind === 'timeout').length, 3);
  });

  it('tout échoue : erreur claire avec chaque tentative (jamais un faux succès), 429 si quota partout', async () => {
    const c = chain(() => json(429, { error: { message: 'quota' } }, { 'retry-after': '30' }));
    await assert.rejects(c.run(), (e: any) => e instanceof ImageChainError && e.status === 429 && e.attempts.length === 4 && /agnes-image-2\.0-flash/.test(e.message) && /quota atteint/.test(e.message));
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
  it('Pollinations n\'est appelé que depuis la chaîne image, derrière allowPublicFree', () => {
    for (const f of ['server.ts', ...walk('server')]) {
      const src = readFileSync(f, 'utf8');
      if (/(?:image|text)\.pollinations\.ai\//.test(src)) assert.ok(f.endsWith('imageChain.ts'), `${f} appelle Pollinations hors chaîne`);
    }
    const chainSrc = readFileSync('server/ai/imageChain.ts', 'utf8');
    assert.ok(/if \(input\.allowPublicFree\) add\('pollinations'/.test(chainSrc));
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
