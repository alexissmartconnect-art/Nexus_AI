/**
 * Gemini Omni (vidéo Google) : options officielles, corps no-store, coût exact, erreurs claires, isolation par compte.
 * AUCUN réseau, AUCUN appel payant : fetch injecté et compté.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { createAdminAuthContextMiddleware } from '../server/middleware/auth';
import { registerCostRoutes } from '../server/cost/routes';
import { CostGuard } from '../server/cost/costGuard';
import { MemoryQuotaStore } from '../server/ai/quota';
import { registerOmniVideoRoutes } from '../server/ai/omniVideoRoutes';
import { GeminiModelDirectory, ModelReplacementStore } from '../server/ai/modelResolver';
import {
  OmniJobStore, OmniVideoError, buildOmniBody, extractOmniVideo, generateOmniVideo, mapOmniError, parseOmniOptions,
} from '../server/ai/omniVideo';
import { builtinTariffs, estimateCost, tariffs } from '../src/lib/mediaTariffs';
import { GEMINI_VIDEO_MODELS, geminiVideoRealCostUsd } from '../src/lib/geminiOfficialPricing';
import { parseOmniChatCommand } from '../src/lib/omniVideoClient';
import { buildModelPrompt } from '../src/lib/videoPromptFormats';

const PNG = `data:image/png;base64,${Buffer.alloc(3000, 1).toString('base64')}`;
const MP4 = Buffer.alloc(4096, 7);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const okInteraction = (model = 'gemini-omni-1.2-flash') => ({
  id: 'v1_x', status: 'completed', model, object: 'interaction',
  steps: [{ type: 'user_input', content: [{ type: 'text', text: 'x' }] }, { type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', data: MP4.toString('base64') }] }],
  usage: { total_input_tokens: 1000, total_output_tokens: 46336, total_thought_tokens: 0, total_tokens: 47336 },
});
const base = { prompt: 'A glowing holographic orb', seconds: 8, resolution: '720p', aspectRatio: '9:16' };

describe('Omni : options (doc officielle)', () => {
  it('accepte 16:9 / 9:16, 3–15 s, 360p→4K ; refuse le reste en français', () => {
    const o = parseOmniOptions(base);
    assert.equal(o.model, 'gemini-omni-1.2-flash');
    assert.equal(o.mode, 'text');
    assert.throws(() => parseOmniOptions({ ...base, aspectRatio: '1:1' }), /16:9.*9:16/);
    assert.throws(() => parseOmniOptions({ ...base, seconds: 16 }), /3 à 15 s/);
    assert.throws(() => parseOmniOptions({ ...base, seconds: 2 }), /3 à 15 s/);
    assert.throws(() => parseOmniOptions({ ...base, resolution: '480p' }), /Résolution/);
    assert.throws(() => parseOmniOptions({ ...base, model: 'genie-4' }), /temps réel/);
    assert.throws(() => parseOmniOptions({ ...base, images: Array(7).fill(PNG) }), /6 images/);
    assert.throws(() => parseOmniOptions({ ...base, images: ['https://exemple.fr/a.png'] }), /data URL/);
  });
  it('première + dernière image : exactement 2 images et 10 s max', () => {
    assert.equal(parseOmniOptions({ ...base, mode: 'frames', images: [PNG, PNG], seconds: 10 }).mode, 'frames');
    assert.throws(() => parseOmniOptions({ ...base, mode: 'frames', images: [PNG, PNG], seconds: 12 }), /3 à 10 s/);
    assert.throws(() => parseOmniOptions({ ...base, mode: 'frames', images: [PNG] }), /exactement 2/);
    assert.equal(parseOmniOptions({ ...base, images: [PNG] }).mode, 'image');
    assert.equal(parseOmniOptions({ ...base, images: [PNG, PNG, PNG] }).mode, 'reference');
  });
  it('corps Interactions : store false, images avant le texte, URI au-delà de 720p', () => {
    const b: any = buildOmniBody(parseOmniOptions({ ...base, images: [PNG] }));
    assert.equal(b.store, false);
    assert.equal(b.input[0].type, 'image');
    assert.equal(b.input.at(-1).type, 'text');
    assert.deepEqual(b.response_format, { type: 'video', delivery: 'inline', duration: '8s', aspect_ratio: '9:16', resolution: '720p' });
    assert.equal((buildOmniBody(parseOmniOptions({ ...base, resolution: '1080p' })) as any).response_format.delivery, 'uri');
  });
});

describe('Omni : prix officiels et coût réel', () => {
  it('tarifs Google présents (Omni 1.2 / 1.1), pas de Veo, pas de Genie (monde interactif)', () => {
    const ids = tariffs.list('video').filter((t) => t.provider === 'gemini').map((t) => t.id).sort();
    assert.deepEqual(ids, ['gemini:gemini-omni-1.1-flash', 'gemini:gemini-omni-1.2-flash']);
    assert.ok(!tariffs.list('video').some((t) => /veo-3\.1-(?:fast-|lite-)?generate/.test(t.id)));
    const e = estimateCost(builtinTariffs.get('gemini:gemini-omni-1.2-flash')!, { seconds: 8, resolution: '720p', audio: true });
    assert.equal(e.usd, 5792 * 8 * 12 / 1e6);
    assert.equal(e.free, false);
    assert.equal(e.approx, true, 'devis ≈ : la réflexion du modèle s’ajoute');
    assert.throws(() => estimateCost(builtinTariffs.get('gemini:gemini-omni-1.2-flash')!, { seconds: 20, resolution: '720p' }), /hors limites/);
  });
  it('coût réel = jetons renvoyés × grille ; null si Google ne communique rien', () => {
    assert.equal(geminiVideoRealCostUsd('gemini-omni-1.2-flash', { inputTokens: 1000, outputTokens: 46336 }), Number(((1000 * 1.5 + 46336 * 12) / 1e6).toFixed(6)));
    assert.equal(geminiVideoRealCostUsd('gemini-omni-1.2-flash', { inputTokens: 10 }), null);
    assert.equal(geminiVideoRealCostUsd('modele-inconnu', { outputTokens: 1 }), null);
    assert.equal(GEMINI_VIDEO_MODELS['genie-4'].clip, false);
  });
});

describe('Omni : erreurs fournisseur en français', () => {
  it('plafond, palier payant, quota, sécurité, clé', () => {
    assert.equal(mapOmniError(429, 'Your project has exceeded its monthly spending cap').code, 'SPEND_CAP');
    assert.match(mapOmniError(429, 'spend cap').message, /ai\.studio\/spend/);
    assert.equal(mapOmniError(403, 'This model is not available on the free tier').code, 'PAID_TIER');
    assert.equal(mapOmniError(429, 'RESOURCE_EXHAUSTED').code, 'QUOTA');
    assert.equal(mapOmniError(400, 'Request blocked by safety filters').code, 'SAFETY');
    assert.equal(mapOmniError(400, 'API key not valid. Please pass a valid API key.').code, 'AUTH');
  });
  it('réponse sans vidéo = erreur claire, jamais un faux succès', async () => {
    const fetchImpl = (async () => json({ steps: [{ type: 'model_output', content: [{ type: 'text', text: 'non' }] }] })) as unknown as typeof fetch;
    await assert.rejects(
      generateOmniVideo({ apiKey: 'k', options: parseOmniOptions(base), fetchImpl, confirmedUsd: 1, directory: new GeminiModelDirectory(new ModelReplacementStore()) }),
      (e: any) => e instanceof OmniVideoError && e.code === 'EMPTY',
    );
  });
});

describe('Omni : génération (fetch simulé)', () => {
  it('inline : vidéo + jetons + coût réel ; un seul appel, store false', async () => {
    const bodies: any[] = [];
    const fetchImpl = (async (url: any, init: any) => { bodies.push({ url: String(url), body: init?.body && JSON.parse(init.body) }); return json(okInteraction()); }) as unknown as typeof fetch;
    const out = await generateOmniVideo({ apiKey: 'k', options: parseOmniOptions(base), fetchImpl, confirmedUsd: 0.6, directory: new GeminiModelDirectory(new ModelReplacementStore()) });
    assert.equal(bodies.length, 1);
    assert.match(bodies[0].url, /\/interactions$/);
    assert.equal(bodies[0].body.store, false);
    assert.equal(out.bytes.length, MP4.length);
    assert.equal(out.realUsd, Number(((1000 * 1.5 + 46336 * 12) / 1e6).toFixed(6)));
    assert.equal(out.usage.reported, true);
  });
  it('1080p (URI) : téléchargement puis suppression du fichier chez Google', async () => {
    const seen: string[] = [];
    const fetchImpl = (async (url: any, init: any) => {
      const u = String(url);
      seen.push(`${init?.method || 'GET'} ${u.replace(/^.*\/v1beta/, '')}`);
      if (u.endsWith('/interactions')) return json({ steps: [{ type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc123:download?alt=media' }] }] });
      if (u.endsWith('/files/abc123') && init?.method !== 'DELETE') return json({ state: 'ACTIVE' });
      if (u.includes(':download')) return new Response(MP4, { status: 200 });
      return json({});
    }) as unknown as typeof fetch;
    const out = await generateOmniVideo({ apiKey: 'k', options: parseOmniOptions({ ...base, resolution: '1080p' }), fetchImpl, confirmedUsd: 1, directory: new GeminiModelDirectory(new ModelReplacementStore()), sleep: async () => undefined });
    assert.equal(out.bytes.length, MP4.length);
    assert.ok(seen.includes('DELETE /files/abc123'));
    assert.equal(out.realUsd, null);
  });
  it('modèle retiré : remplaçant recommandé UNE fois si son prix est publié et ≤ montant confirmé', async () => {
    const models: string[] = [];
    const fetchImpl = (async (url: any, init: any) => {
      const m = JSON.parse(init.body).model;
      models.push(m);
      if (m === 'gemini-omni-1.1-flash') return json({ error: { message: 'Model gemini-omni-1.1-flash is no longer available. Please use gemini-omni-1.2-flash instead.' } }, 404);
      return json(okInteraction(m));
    }) as unknown as typeof fetch;
    const out = await generateOmniVideo({ apiKey: 'k', uid: 'u1', options: parseOmniOptions({ ...base, model: 'gemini-omni-1.1-flash' }), fetchImpl, confirmedUsd: 0.9, directory: new GeminiModelDirectory(new ModelReplacementStore()) });
    assert.deepEqual(models, ['gemini-omni-1.1-flash', 'gemini-omni-1.2-flash']);
    assert.equal(out.model, 'gemini-omni-1.2-flash');
    assert.equal(out.replacedFrom, 'gemini-omni-1.1-flash');
  });
  it('remplaçant au prix inconnu : rien n’est relancé (pas de coût inventé)', async () => {
    let calls = 0;
    const fetchImpl = (async () => { calls++; return json({ error: { message: 'Model gemini-omni-1.2-flash is no longer available. Please use gemini-omni-9.9-flash instead.' } }, 404); }) as unknown as typeof fetch;
    await assert.rejects(
      generateOmniVideo({ apiKey: 'k', options: parseOmniOptions(base), fetchImpl, confirmedUsd: 1, directory: new GeminiModelDirectory(new ModelReplacementStore()) }),
      (e: any) => e instanceof OmniVideoError && e.code === 'PRICE_UNKNOWN',
    );
    assert.equal(calls, 1);
  });
});

describe('Omni : tâches par compte', () => {
  it('une tâche n’est visible que par son propriétaire ; 2 rendus simultanés max', () => {
    const store = new OmniJobStore();
    const o = parseOmniOptions(base);
    const j = store.create('uid:a', o);
    assert.equal(store.get(j.id, 'uid:b'), null);
    assert.equal(store.get(j.id, 'uid:a')?.id, j.id);
    store.create('uid:a', o);
    assert.throws(() => store.create('uid:a', o), /Deux vidéos/);
    assert.ok(store.create('uid:b', o));
  });
  it('expire après 1 h', () => {
    let now = 0;
    const store = new OmniJobStore({ now: () => now });
    const j = store.create('uid:a', parseOmniOptions(base));
    now = 61 * 60_000;
    assert.equal(store.get(j.id, 'uid:a'), null);
  });
});

describe('Omni : prompts et chat', () => {
  it('/omni, /veo et /video lisent format et durée', () => {
    assert.deepEqual(parseOmniChatCommand('/omni un orbe holographique 9:16 6s'), { prompt: 'un orbe holographique', aspectRatio: '9:16', seconds: 6 });
    assert.equal(parseOmniChatCommand('/veo une ville')?.seconds, 8);
    assert.equal(parseOmniChatCommand('bonjour'), null);
  });
  it('format de prompt Omni : interdits dans le prompt (pas de négatif séparé), durées 3–15 s', () => {
    const r = buildModelPrompt('gemini-omni-flash', { idea: 'A holographic orb pulses', negative: 'on-screen text', durationSec: 15, aspect: '9:16' });
    assert.match(r.prompt, /Do not include: on-screen text\./);
    assert.equal(r.negativePrompt, undefined);
    assert.equal(r.params.duration, 15);
    assert.ok(!r.warnings.some((w) => /négatif/.test(w)));
  });
});

async function withApp(fn: (base: string, h: { calls: any[]; guard: CostGuard }) => Promise<void>, reply: () => Response = () => json(okInteraction())) {
  const calls: any[] = [];
  const fetchImpl = (async (url: any, init: any) => {
    calls.push({ url: String(url), key: init?.headers?.['x-goog-api-key'], body: init?.body ? JSON.parse(init.body) : undefined });
    return reply();
  }) as unknown as typeof fetch;
  const guard = new CostGuard({ store: new MemoryQuotaStore(), env: { NEXUS_TEST: '1' } as NodeJS.ProcessEnv, audit: () => undefined });
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use(createAdminAuthContextMiddleware({ force: true, verify: async (t) => ({ sub: t.split('.')[1] } as any) }));
  const deps = { fetchImpl, timeoutMs: 3000, serverKeys: { gemini: 'CLE_SERVEUR' }, env: { AI_ZDR_MODE: 'off' } as NodeJS.ProcessEnv, quota: undefined as any } as any;
  registerCostRoutes(app, deps, guard);
  registerOmniVideoRoutes(app, deps, { guard, jobs: new OmniJobStore(), directory: new GeminiModelDirectory(new ModelReplacementStore()) });
  const srv = await new Promise<any>((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  try { await fn(`http://127.0.0.1:${(srv.address() as AddressInfo).port}`, { calls, guard }); }
  finally { await new Promise<void>((r) => srv.close(() => r())); }
}
const hdr = (uid?: string, key?: string) => ({ 'Content-Type': 'application/json', ...(uid ? { 'x-id-token': `a.${uid}.c` } : {}), ...(key ? { 'x-gemini-api-key': key } : {}) });
const post = (b: string, path: string, body: unknown, uid?: string, key?: string) => fetch(`${b}${path}`, { method: 'POST', headers: hdr(uid, key), body: JSON.stringify(body) });
const COST = { modelId: 'gemini:gemini-omni-1.2-flash', seconds: 8, resolution: '720p', audio: true };
const waitDone = async (b: string, id: string, uid: string) => {
  for (let i = 0; i < 50; i++) {
    const d: any = await (await fetch(`${b}/api/ai/omni-video/${id}`, { headers: hdr(uid) })).json();
    if (d.status !== 'processing') return d;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('timeout');
};

describe('Omni : routes (devis, plafond, propriétaire)', () => {
  it('sans jeton de confirmation : refusé, aucun appel Google', async () => {
    await withApp(async (b, h) => {
      await post(b, '/api/cost/caps', { perGenerationEur: 1, perDayEur: 2 }, 'u1');
      const r = await post(b, '/api/ai/omni-video', base, 'u1', 'CLE_UTILISATEUR');
      assert.ok(r.status >= 400);
      assert.equal(h.calls.length, 0);
    });
  });
  it('devis affiché : « ≈ » et mention des jetons de réflexion', async () => {
    await withApp(async (b) => {
      await post(b, '/api/cost/caps', { perGenerationEur: 1, perDayEur: 2 }, 'u1');
      const q: any = await (await post(b, '/api/cost/quote', COST, 'u1')).json();
      const quote = q.quote ?? q;
      assert.match(quote.message, /≈ .*réflexion non inclus/);
      assert.equal(quote.estimate.approx, true);
    });
  });
  it('plafond par défaut 0 : la confirmation elle-même est refusée', async () => {
    await withApp(async (b) => {
      const r = await post(b, '/api/cost/confirm', COST, 'u1');
      assert.equal(r.status, 402);
    });
  });
  it('confirmé : 202 immédiat, rendu en tâche de fond avec la clé de l’UTILISATEUR, coût réel, vidéo au seul propriétaire', async () => {
    await withApp(async (b, h) => {
      await post(b, '/api/cost/caps', { perGenerationEur: 1, perDayEur: 2 }, 'u1');
      const { token } = await (await post(b, '/api/cost/confirm', COST, 'u1')).json() as any;
      const r = await post(b, '/api/ai/omni-video', { ...base, costConfirmToken: token }, 'u1', 'CLE_UTILISATEUR');
      assert.equal(r.status, 202);
      const { jobId, cost } = await r.json() as any;
      assert.equal(cost.approx, true);
      assert.match(cost.text, /≈ .*réflexion non inclus/);
      const d = await waitDone(b, jobId, 'u1');
      assert.equal(d.status, 'done');
      assert.equal(d.cost.real, true);
      assert.match(d.cost.text, /Coût réel/);
      assert.equal(h.calls.length, 1);
      assert.equal(h.calls[0].key, 'CLE_UTILISATEUR');
      assert.equal(h.calls[0].body.store, false);
      const v = await fetch(`${b}${d.videoUrl}`, { headers: hdr('u1') });
      assert.equal(v.status, 200);
      assert.equal((await v.arrayBuffer()).byteLength, MP4.length);
      assert.equal((await fetch(`${b}${d.videoUrl}`, { headers: hdr('u2') })).status, 404);
      assert.equal((await fetch(`${b}/api/ai/omni-video/${jobId}`, { headers: hdr('u2') })).status, 404);
    });
  });
  it('jamais la clé du serveur : sans clé utilisateur → erreur claire, aucun appel', async () => {
    await withApp(async (b, h) => {
      const r = await post(b, '/api/ai/omni-video', base, 'u1');
      assert.equal(r.status, 400);
      assert.match(((await r.json()) as any).error, /clé Gemini/);
      assert.equal(h.calls.length, 0);
    });
  });
  it('non connecté : refusé', async () => {
    await withApp(async (b) => {
      assert.equal((await post(b, '/api/ai/omni-video', base, undefined, 'k')).status, 401);
    });
  });
  it('plafond Google atteint : échec en français avec le lien ai.studio/spend, réservation remboursée', async () => {
    await withApp(async (b, h) => {
      await post(b, '/api/cost/caps', { perGenerationEur: 1, perDayEur: 2 }, 'u1');
      const { token } = await (await post(b, '/api/cost/confirm', COST, 'u1')).json() as any;
      const { jobId } = await (await post(b, '/api/ai/omni-video', { ...base, costConfirmToken: token }, 'u1', 'k')).json() as any;
      const d = await waitDone(b, jobId, 'u1');
      assert.equal(d.status, 'failed');
      assert.equal(d.code, 'SPEND_CAP');
      assert.equal(d.helpUrl, 'https://ai.studio/spend');
      assert.equal(await h.guard.spentToday('uid:u1'), 0);
    }, () => json({ error: { message: 'Your project has exceeded its spending cap.' } }, 429));
  });
  it('liste des modèles sans clé : table de prix officielle, Genie marqué non lançable', async () => {
    await withApp(async (b) => {
      const d: any = await (await fetch(`${b}/api/ai/omni-video/models`, { headers: hdr('u1') })).json();
      assert.equal(d.keyMissing, true);
      assert.equal(d.models.find((m: any) => m.id === 'genie-4').launchable, false);
      assert.equal(d.models.find((m: any) => m.id === 'gemini-omni-1.2-flash').pricePerSecondUsd['720p'], 0.069504);
    });
  });
  it('liste dynamique (GET /models de la clé) : modèle inconnu = « prix non communiqué »', async () => {
    await withApp(async (b) => {
      const d: any = await (await fetch(`${b}/api/ai/omni-video/models`, { headers: hdr('u1', 'k') })).json();
      assert.equal(d.source, 'live-catalog');
      assert.equal(d.defaultModel, 'gemini-omni-1.2-flash');
      const unknown = d.models.find((m: any) => m.id === 'gemini-omni-2.0-flash');
      assert.equal(unknown.priceText, 'prix non communiqué');
      assert.equal(unknown.launchable, false);
      assert.ok(!d.models.some((m: any) => /^veo-/.test(m.id)));
    }, () => json({ models: [
      { name: 'models/gemini-omni-1.2-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-omni-2.0-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/veo-3.1-generate-preview', supportedGenerationMethods: ['predictLongRunning'] },
      { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
    ] }));
  });
});
