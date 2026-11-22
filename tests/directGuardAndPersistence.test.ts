import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { FileQuotaStore } from '../server/ai/fileQuotaStore';
import { AiQuota, MemoryQuotaStore, createQuotaStoreFromEnv, docIdFor, parisDay, EMPTY_COUNTER } from '../server/ai/quota';
import { CostGuard } from '../server/cost/costGuard';
import { createDirectRouteGuard, DIRECT_GUARDED_PATHS } from '../server/cost/directGuard';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-quota-'));

describe('FileQuotaStore : les budgets survivent à un redémarrage', () => {
  it('relit les compteurs écrits par une instance précédente', async () => {
    const dir = tmp();
    const a = new FileQuotaStore(dir);
    await a.save('doc1', { ...EMPTY_COUNTER, calls: 3, costEur: 0.42 });
    const b = new FileQuotaStore(dir); // « redémarrage »
    assert.deepEqual(await b.load('doc1'), { ...EMPTY_COUNTER, calls: 3, costEur: 0.42 });
    assert.equal(await b.load('absent'), null);
  });
  it('fichier en 0600, écriture atomique (pas de .tmp résiduel), purge des jours anciens, réglages conservés', async () => {
    const dir = tmp();
    const old = docIdFor('uid:u1', '_budget_eur', '2020-01-01');
    const caps = docIdFor('uid:u1', '_media_cost_caps', 'settings');
    const a = new FileQuotaStore(dir);
    await a.save(old, { ...EMPTY_COUNTER, costEur: 9 });
    await a.save(caps, { ...EMPTY_COUNTER, calls: 1, promptTokens: 2000, completionTokens: 5000 });
    const file = path.join(dir, 'counters.json');
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600); // POSIX only : les bits de mode n'existent pas sur Windows
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
    const b = new FileQuotaStore(dir);
    assert.equal(await b.load(old), null);
    assert.equal((await b.load(caps))?.promptTokens, 2000);
  });
  it('fichier corrompu : mis de côté, démarrage à vide, jamais d\'exception', async () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'counters.json'), '{pas du json');
    const warn = console.warn; console.warn = () => {};
    try {
      const s = new FileQuotaStore(dir);
      assert.equal(await s.load('x'), null);
      await s.save('x', { ...EMPTY_COUNTER, calls: 1 });
    } finally { console.warn = warn; }
    assert.ok(fs.readdirSync(dir).some((f) => f.includes('.corrupt-')));
  });
  it('écritures concurrentes : aucune perte', async () => {
    const dir = tmp();
    const s = new FileQuotaStore(dir);
    await Promise.all(Array.from({ length: 30 }, (_, i) => s.save(`d${i}`, { ...EMPTY_COUNTER, calls: i + 1 })));
    const r = new FileQuotaStore(dir);
    for (let i = 0; i < 30; i++) assert.equal((await r.load(`d${i}`))?.calls, i + 1);
  });
  it('budget IA du jour et plafonds média conservés après redémarrage', async () => {
    const dir = tmp();
    const store1 = new FileQuotaStore(dir);
    const q1 = new AiQuota({ store: store1, budgetEurPerDay: 1 });
    await q1.commit('uid:a', 'openrouter', { promptTokens: 1, completionTokens: 1, measured: true, costEur: 1.5 });
    const q2 = new AiQuota({ store: new FileQuotaStore(dir), budgetEurPerDay: 1 });
    await q2.prime('uid:a', ['openrouter']);
    const d = q2.peek('uid:a', 'openrouter');
    assert.equal(d.allowed, false);
    assert.equal(d.allowed === false && d.reason, 'budget');

    const g1 = new CostGuard({ store: new FileQuotaStore(dir), audit: () => {} });
    await g1.setCaps('uid:a', { perGenerationEur: 2, perDayEur: 5 });
    const g2 = new CostGuard({ store: new FileQuotaStore(dir), audit: () => {} });
    assert.deepEqual(await g2.getCaps('uid:a'), { perGenerationEur: 2, perDayEur: 5 });
  });
  it('createQuotaStoreFromEnv : fichier hors tests, mémoire en test ou si demandé', () => {
    const saved = process.env.NEXUS_TEST;
    delete process.env.NEXUS_TEST;
    try {
      assert.ok(createQuotaStoreFromEnv({ QUOTA_DATA_DIR: tmp() } as any) instanceof FileQuotaStore);
      assert.ok(createQuotaStoreFromEnv({ QUOTA_PERSISTENCE: 'memory' } as any) instanceof MemoryQuotaStore);
      assert.ok(createQuotaStoreFromEnv({ NEXUS_TEST: '1' } as any) instanceof MemoryQuotaStore);
      assert.equal(createQuotaStoreFromEnv({ FIRESTORE_PROJECT_ID: 'p', FIRESTORE_ACCESS_TOKEN: 't' } as any).kind, 'firestore');
    } finally { if (saved !== undefined) process.env.NEXUS_TEST = saved; }
  });
});

describe('garde des routes directes', () => {
  async function serve(opts: Partial<Parameters<typeof createDirectRouteGuard>[0]> & { hold?: Promise<void> }) {
    const store = opts.store ?? new MemoryQuotaStore();
    const app = express();
    const guard = createDirectRouteGuard({ store, subjectOf: async (req) => `uid:${req.get('x-test-user') || 'u'}`, ...opts });
    app.post('/p', guard, async (_req, res) => { await opts.hold; res.json({ ok: true }); });
    const server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/p`;
    return { base, store, close: () => new Promise<void>((r) => server.close(() => r())) };
  }
  const post = (base: string, user = 'u') => fetch(base, { method: 'POST', headers: { 'x-test-user': user } });

  it('plafond journalier par utilisateur, sans effet sur les autres', async () => {
    const s = await serve({ maxPerDay: 3, maxConcurrent: 0 });
    for (let i = 0; i < 3; i++) assert.equal((await post(s.base)).status, 200);
    const r = await post(s.base);
    assert.equal(r.status, 429);
    assert.equal((await r.json()).code, 'DAILY_CALL_CAP');
    assert.equal((await post(s.base, 'autre')).status, 200);
    await s.close();
  });
  it('le compteur survit à un redémarrage (store partagé)', async () => {
    const store = new MemoryQuotaStore();
    const s1 = await serve({ store, maxPerDay: 2, maxConcurrent: 0 });
    await post(s1.base); await post(s1.base);
    await s1.close();
    const s2 = await serve({ store, maxPerDay: 2, maxConcurrent: 0 });
    assert.equal((await post(s2.base)).status, 429);
    await s2.close();
  });
  it('appels simultanés limités, libérés à la fin', async () => {
    let release!: () => void;
    const hold = new Promise<void>((r) => { release = r; });
    const s = await serve({ maxPerDay: 0, maxConcurrent: 2, hold });
    const a = post(s.base), b = post(s.base);
    await new Promise((r) => setTimeout(r, 50));
    const c = await post(s.base);
    assert.equal(c.status, 429);
    assert.equal((await c.json()).code, 'TOO_MANY_CONCURRENT');
    release();
    assert.equal((await a).status, 200); assert.equal((await b).status, 200);
    assert.equal((await post(s.base)).status, 200);
    await s.close();
  });
  it('le jour de comptage est celui de Paris', async () => {
    const store = new MemoryQuotaStore();
    const s = await serve({ store, maxPerDay: 5, maxConcurrent: 0 });
    await post(s.base);
    assert.equal((await store.load(docIdFor('uid:u', '_direct_calls', parisDay(Date.now()))))?.calls, 1);
    await s.close();
  });
});

describe('couverture statique des routes directes de server.ts', () => {
  const src = fs.readFileSync('server.ts', 'utf8');
  const covered = (p: string) => DIRECT_GUARDED_PATHS.some((g) => p === g || p.startsWith(`${g}/`));
  it('toute route POST qui appelle un fournisseur payant est gardée (plafond d\'appels ou garde de coût)', () => {
    const exempt = new Set([ // vérifications de clé / ping : aucun contenu généré, coût nul
      '/api/health/provider', '/api/openrouter/status', '/api/proxy/ping', '/api/krea/status', '/api/minimax/status',
      '/api/agent/cockpit/test', '/api/proton/messages', '/api/proton/calendar/create-ics',
    ]);
    const re = /^\s*app\.post\((\[[^\]]*\]|'[^']*')/gm;
    const ms = [...src.matchAll(re)];
    const missing: string[] = [];
    ms.forEach((m, i) => {
      const body = src.slice(m.index!, i + 1 < ms.length ? ms[i + 1].index! : src.length);
      if (!/fetchT\(|safeFetch|fetch\(|generateContent/.test(body)) return;
      const paths = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
      for (const p of paths) if (!exempt.has(p) && !covered(p)) missing.push(p);
    });
    assert.deepEqual(missing, [], 'ajouter la route à DIRECT_GUARDED_PATHS');
  });
  it('/api/minimax/video/create passe par le garde de coût AVANT l\'appel fournisseur, et rend la réservation en cas d\'échec', () => {
    const a = src.indexOf("app.post('/api/minimax/video/create'");
    const body = src.slice(a, src.indexOf('// MiniMax Video Generation V2 Query Status API'));
    const grant = body.indexOf("authorizeOrRespond(req, res, sharedCostGuard(), { modelId: 'minimax:video-01'");
    assert.ok(grant > 0, 'garde de coût absent');
    assert.ok(grant < body.indexOf('fetchT('), 'le garde doit précéder l\'appel au fournisseur');
    assert.ok((body.match(/releaseCost\?\.\(\)/g) || []).length >= 4, 'chaque échec doit libérer la réservation');
  });
});
