/**
 * Routes /api/cost/* et vidéo OpenRouter payante : AUCUN réseau, AUCUN appel payant (fetch injecté, compté).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { createAdminAuthContextMiddleware } from '../server/middleware/auth';
import { registerCostRoutes } from '../server/cost/routes';
import { CostGuard } from '../server/cost/costGuard';
import { MemoryQuotaStore } from '../server/ai/quota';
import { isOpenRouterContentUrl } from '../server/cost/openrouterVideo';
import { builtinTariffs, tariffsFromOpenRouterVideoModels } from '../src/lib/mediaTariffs';

const OR_MODEL = { id: 'acme/vid-test', name: 'Acme Vid', supported_resolutions: ['720p'], supported_durations: [4, 8], pricing_skus: { duration_seconds_without_audio_720p: '0.1' }, generate_audio: false };

async function withApp(fn: (base: string, h: { calls: string[]; guard: CostGuard }) => Promise<void>) {
  const calls: string[] = [];
  const fetchImpl = (async (url: any) => {
    calls.push(String(url));
    if (String(url).includes('/videos/models')) return new Response(JSON.stringify({ data: [OR_MODEL] }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (String(url).endsWith('/videos')) return new Response(JSON.stringify({ id: 'job_123', status: 'pending' }), { status: 202, headers: { 'content-type': 'application/json' } });
    return new Response('{}', { status: 404 });
  }) as unknown as typeof fetch;
  builtinTariffs.upsert(tariffsFromOpenRouterVideoModels([OR_MODEL]));
  const guard = new CostGuard({ store: new MemoryQuotaStore(), env: { NEXUS_TEST: '1' } as NodeJS.ProcessEnv, audit: () => undefined });
  const app = express();
  app.use(express.json());
  // Identité vérifiée simulée : le jeton « a.<uid>.c » donne le compte <uid> (aucun Firebase réel).
  app.use(createAdminAuthContextMiddleware({ force: true, verify: async (t) => ({ sub: t.split('.')[1] } as any) }));
  registerCostRoutes(app, { fetchImpl, timeoutMs: 3000, serverKeys: {}, env: { AI_ZDR_MODE: 'off' } as NodeJS.ProcessEnv, quota: undefined as any } as any, guard);
  const srv = await new Promise<any>((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  try { await fn(`http://127.0.0.1:${(srv.address() as AddressInfo).port}`, { calls, guard }); }
  finally { await new Promise<void>((r) => srv.close(() => r())); }
}
const post = (base: string, path: string, body: unknown, uid?: string) =>
  fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(uid ? { 'x-id-token': `a.${uid}.c` } : {}) }, body: JSON.stringify(body) });

describe('/api/cost', () => {
  it('liste les modèles vidéo avec badge Gratuit / Payant ≈ x €, gratuits d’abord', async () => {
    await withApp(async (base) => {
      const r = await fetch(`${base}/api/cost/models?kind=video`);
      assert.equal(r.status, 200);
      const body: any = await r.json();
      assert.equal(body.models[0].free, true);
      assert.equal(body.models[0].badge, 'Gratuit');
      const paid = body.models.find((m: any) => m.id === 'agnes:agnes-video-2.5');
      assert.match(paid.badge, /^Payant ≈ .*€\/vidéo$/);
      assert.ok(body.models.some((m: any) => m.id === 'openrouter:acme/vid-test'));
    });
  });
  it('devis : message français + alternative gratuite ; aucun appel fournisseur', async () => {
    await withApp(async (base, h) => {
      await post(base, '/api/cost/caps', { perGenerationEur: 1, perDayEur: 3 }, 'u1');
      const r = await post(base, '/api/cost/quote', { modelId: 'agnes:agnes-video-2.5', seconds: 5, resolution: '720p' }, 'u1');
      const q: any = await r.json();
      assert.equal(q.free, false);
      assert.match(q.message, /Continuer \?/);
      assert.equal(q.alternative.modelId, 'agnes:agnes-video-2.5-flash');
      assert.equal(h.calls.filter((c) => !c.includes('/videos/models')).length, 0);
    });
  });
  it('confirmation refusée tant que le plafond est à 0 ; accordée ensuite, puis jeton unique', async () => {
    await withApp(async (base) => {
      const body = { modelId: 'agnes:agnes-video-2.5', seconds: 5, resolution: '720p' };
      const refused = await post(base, '/api/cost/confirm', body, 'u1');
      assert.equal(refused.status, 402);
      assert.equal(((await refused.json()) as any).code, 'PAID_DISABLED');
      const caps = await post(base, '/api/cost/caps', { perGenerationEur: 1, perDayEur: 3 }, 'u1');
      assert.equal(caps.status, 200);
      const ok: any = await (await post(base, '/api/cost/confirm', body, 'u1')).json();
      assert.ok(ok.token);
    });
  });
  it('plafonds : réservés aux comptes connectés, bornés, et propres à chaque utilisateur', async () => {
    await withApp(async (base) => {
      assert.equal((await post(base, '/api/cost/caps', { perDayEur: 5 })).status, 401);
      assert.equal((await post(base, '/api/cost/caps', { perDayEur: -3 }, 'u1')).status, 400);
      await post(base, '/api/cost/caps', { perGenerationEur: 1, perDayEur: 4 }, 'u1');
      const s1: any = await (await fetch(`${base}/api/cost/summary`, { headers: { 'x-id-token': 'a.u1.c' } })).json();
      const s2: any = await (await fetch(`${base}/api/cost/summary`, { headers: { 'x-id-token': 'a.u2.c' } })).json();
      assert.equal(s1.caps.perDayEur, 4);
      assert.equal(s2.caps.perDayEur, 0);
    });
  });
  it('modèle inconnu : 400, pas de tarif inventé', async () => {
    await withApp(async (base) => {
      const r = await post(base, '/api/cost/quote', { modelId: 'x:nope', seconds: 5 }, 'u1');
      assert.equal(r.status, 400);
      assert.equal(((await r.json()) as any).code, 'UNKNOWN_MODEL');
    });
  });
});

describe('vidéo OpenRouter payante', () => {
  const req = { prompt: 'Un chat sur un toit', model: 'acme/vid-test', seconds: 4, resolution: '720p', apiKey: 'sk-or-test-key-123456' };
  it('sans compte connecté : 401 ; sans jeton : 402 et AUCUN appel fournisseur', async () => {
    await withApp(async (base, h) => {
      assert.equal((await post(base, '/api/media/openrouter-video', req)).status, 401);
      await post(base, '/api/cost/caps', { perGenerationEur: 1, perDayEur: 3 }, 'u1');
      const r = await post(base, '/api/media/openrouter-video', req, 'u1');
      assert.equal(r.status, 402);
      assert.equal(((await r.json()) as any).code, 'CONFIRMATION_REQUIRED');
      assert.equal(h.calls.some((c) => /\/videos$/.test(c)), false);
    });
  });
  it('avec jeton valide : soumission, coût estimé renvoyé, jeton non rejouable ; échec = réservation rendue', async () => {
    await withApp(async (base, h) => {
      await post(base, '/api/cost/caps', { perGenerationEur: 1, perDayEur: 3 }, 'u1');
      const token = ((await (await post(base, '/api/cost/confirm', { modelId: 'openrouter:acme/vid-test', seconds: 4, resolution: '720p' }, 'u1')).json()) as any).token;
      const ok = await post(base, '/api/media/openrouter-video', { ...req, costConfirmToken: token }, 'u1');
      assert.equal(ok.status, 202);
      const body: any = await ok.json();
      assert.equal(body.taskId, 'job_123');
      assert.equal(body.cost.free, false);
      assert.match(body.cost.text, /Coût estimé/);
      assert.equal(body.privacy.zeroRetention, false);
      assert.equal(h.calls.filter((c) => /\/videos$/.test(c)).length, 1);
      const replay = await post(base, '/api/media/openrouter-video', { ...req, costConfirmToken: token }, 'u1');
      assert.equal(replay.status, 402);
      assert.equal(h.calls.filter((c) => /\/videos$/.test(c)).length, 1);
      assert.ok((await h.guard.spentToday('uid:u1')) > 0);
    });
  });
  it('modèle absent de la table : 400 sans appel', async () => {
    await withApp(async (base, h) => {
      const r = await post(base, '/api/media/openrouter-video', { ...req, model: 'evil/unknown' }, 'u1');
      assert.equal(r.status, 400);
      assert.equal(h.calls.some((c) => /\/videos$/.test(c)), false);
    });
  });
  it('proxy de contenu : seules les URL https openrouter.ai sont acceptées (SSRF)', () => {
    assert.equal(isOpenRouterContentUrl('https://openrouter.ai/api/v1/videos/job_123/content?index=0'), true);
    for (const bad of ['http://openrouter.ai/x', 'https://evil.example/x', 'https://openrouter.ai.evil.example/x', 'https://127.0.0.1/x', 'https://169.254.169.254/latest', 'file:///etc/passwd', 'https://user@evil.example/', '']) {
      assert.equal(isOpenRouterContentUrl(bad), false, bad);
    }
  });
});
