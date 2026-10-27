import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import fallbackJson from '../src/data/pricing-fallback.json' with { type: 'json' };
import { refreshCatalog } from '../server/pricing/refresher.ts';
import { PricingStore } from '../server/pricing/store.ts';
import { createPricingRouter } from '../server/routes/pricing.ts';
import { ECB_SOURCE, LITELLM_SOURCE, OPENROUTER_SOURCE, type PricingCatalog } from '../src/lib/pricingCatalog.ts';

/** Aucun vrai réseau : toutes les lectures passent par ce transport simulé. */
const fallback = fallbackJson as unknown as PricingCatalog;
const OPENAI_PAGE = 'https://developers.openai.com/codex/pricing';
const CLAUDE_PAGE = 'https://claude.com/pricing';
const GOOGLE_PAGE = 'https://gemini.google/subscriptions/';

interface World {
  ecbRate?: string;
  plus?: string;
  claudePro?: string;
  googleDown?: boolean;
  gpt4oPrompt?: number;
  openrouterDown?: boolean;
  litellmDown?: boolean;
  calls: string[];
}

function makeFetch(w: World) {
  return async (url: string): Promise<string> => {
    w.calls.push(url);
    if (url === ECB_SOURCE.url) {
      if (!w.ecbRate) throw new Error('HTTP 503');
      return `<Cube time='2026-11-27'><Cube currency='USD' rate='${w.ecbRate}'/></Cube>`;
    }
    if (url === OPENROUTER_SOURCE.url) {
      if (w.openrouterDown) throw new Error('HTTP 500');
      return JSON.stringify({ data: [{ id: 'openai/gpt-4o', pricing: { prompt: String(w.gpt4oPrompt ?? 2.5e-6), completion: '0.00001' } }] });
    }
    if (url === LITELLM_SOURCE.url) {
      if (w.litellmDown) throw new Error('HTTP 500');
      return JSON.stringify({ 'gemini/gemini-3.5-flash': { input_cost_per_token: 1.6e-6, output_cost_per_token: 9e-6 } });
    }
    if (url === OPENAI_PAGE) return `<p>Plus Power a few focused coding sessions each week. ${w.plus ?? '$20'} /month</p><p>Pro Choose the Pro plan that fits your usage. From $100 /month</p>`;
    if (url === CLAUDE_PAGE) return `<p>Pro For everyday work $17 Per month with annual discount. ${w.claudePro ?? '$20'} if billed monthly.</p><p>Max For people who work with Claude all day From $100</p>`;
    if (url === GOOGLE_PAGE) {
      if (w.googleDown) throw new Error('HTTP 403');
      return '<p>Google AI Plus € 5,49 EUR/mois</p><p>Google AI Pro € 21,99 EUR/mois</p><p>Google AI Ultra 99,99 €/mois</p>';
    }
    throw new Error(`URL inattendue dans le test : ${url}`);
  };
}

const MODEL_IDS = ['openrouter/openai/gpt-4o', 'gemini-3.5-flash', 'agnes-1.5-pro'];
const NOW = new Date('2026-11-27T08:00:00Z');
const sub = (c: PricingCatalog, id: string) => c.subscriptions.find((s) => s.id === id)!;

describe('actualisation des tarifs (sources simulées)', () => {
  test('lecture complète : abonnements, modèles et change mis à jour, datés et sourcés', async () => {
    const w: World = { ecbRate: '1.1000', calls: [] };
    const out = await refreshCatalog(fallback, { modelIds: MODEL_IDS, now: () => NOW, fetchText: makeFetch(w) });
    assert.equal(sub(out, 'google_ai_plus').amount, 5.49);
    assert.equal(sub(out, 'google_ai_plus').verifiedAt, '2026-11-27');
    assert.equal(sub(out, 'google_ai_plus').verifiedBy, 'auto');
    assert.equal(sub(out, 'chatgpt_plus').status, 'verified');
    assert.equal(out.fx.date, '2026-11-27');
    assert.ok(Math.abs(out.fx.rate - 0.90909) < 1e-4);
    assert.equal(out.models.find((m) => m.id === 'gemini-3.5-flash')!.promptPerM, 1.6);
    assert.equal(out.models.find((m) => m.id === 'agnes-1.5-pro'), undefined, 'sans source publique : on ne devine pas');
    assert.ok(out.lastRefresh);
  });

  test('chaque page n’est lue qu’une fois, même pour plusieurs plans', async () => {
    const w: World = { ecbRate: '1.1', calls: [] };
    await refreshCatalog(fallback, { modelIds: MODEL_IDS, now: () => NOW, fetchText: makeFetch(w) });
    for (const url of [OPENAI_PAGE, CLAUDE_PAGE, GOOGLE_PAGE]) assert.equal(w.calls.filter((c) => c === url).length, 1, url);
  });

  test('idempotent : relancé aussitôt, mêmes valeurs', async () => {
    const w: World = { ecbRate: '1.1', calls: [] };
    const deps = { modelIds: MODEL_IDS, now: () => NOW, fetchText: makeFetch(w) };
    const a = await refreshCatalog(fallback, deps);
    const b = await refreshCatalog(a, deps);
    assert.deepEqual({ ...b, lastRefresh: undefined }, { ...a, lastRefresh: undefined });
  });

  test('page en panne : ancien prix conservé, marqué « non relu », les autres sources continuent', async () => {
    const w: World = { ecbRate: '1.1', googleDown: true, calls: [] };
    const out = await refreshCatalog(fallback, { modelIds: MODEL_IDS, now: () => NOW, fetchText: makeFetch(w) });
    const g = sub(out, 'google_ai_plus');
    assert.equal(g.amount, sub(fallback, 'google_ai_plus').amount);
    assert.equal(g.verifiedAt, sub(fallback, 'google_ai_plus').verifiedAt, 'la date de vérification ne bouge pas');
    assert.equal(g.status, 'unverified');
    assert.match(g.note || '', /non relu|illisible/i);
    assert.equal(sub(out, 'chatgpt_plus').verifiedAt, '2026-11-27');
    assert.equal(out.lastRefresh!.sources.sub_google_ai_plus.ok, false);
  });

  test('prix aberrant (+150 %) : refusé, ancien prix conservé, ligne « à vérifier »', async () => {
    const w: World = { ecbRate: '1.1', plus: '$50', calls: [] };
    const out = await refreshCatalog(fallback, { modelIds: MODEL_IDS, now: () => NOW, fetchText: makeFetch(w) });
    assert.equal(sub(out, 'chatgpt_plus').amount, 20);
    assert.equal(sub(out, 'chatgpt_plus').status, 'to_review');
  });

  test('taux de change aberrant : refusé, ancien taux conservé', async () => {
    const w: World = { ecbRate: '2.9', calls: [] };
    const out = await refreshCatalog(fallback, { modelIds: MODEL_IDS, now: () => NOW, fetchText: makeFetch(w) });
    assert.equal(out.fx.rate, fallback.fx.rate);
  });

  test('modèles : variation > ×4 par rapport à la lecture automatique précédente refusée', async () => {
    const w: World = { ecbRate: '1.1', calls: [] };
    const first = await refreshCatalog(fallback, { modelIds: MODEL_IDS, now: () => NOW, fetchText: makeFetch(w) });
    const w2: World = { ecbRate: '1.1', gpt4oPrompt: 2.5e-5, calls: [] };
    const second = await refreshCatalog(first, { modelIds: MODEL_IDS, now: () => NOW, fetchText: makeFetch(w2) });
    assert.equal(second.models.find((m) => m.id === 'openrouter/openai/gpt-4o')!.promptPerM, 2.5);
  });

  test('toutes les sources en panne : ne lève pas, tout est conservé', async () => {
    const w: World = { openrouterDown: true, litellmDown: true, googleDown: true, calls: [] };
    const failing = async (u: string) => {
      if (u === OPENAI_PAGE || u === CLAUDE_PAGE) throw new Error('réseau coupé');
      return makeFetch(w)(u);
    };
    const out = await refreshCatalog(fallback, { modelIds: MODEL_IDS, now: () => NOW, fetchText: failing });
    assert.equal(out.fx.rate, fallback.fx.rate);
    assert.equal(Object.values(out.lastRefresh!.sources).some((s) => s.ok), false);
    assert.equal(sub(out, 'claude_pro').amount, 20);
  });
});

describe('PricingStore : rattrapage mensuel, verrou, cache', () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pricing-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  const mk = (w: World, now: () => Date, extra: Partial<ConstructorParameters<typeof PricingStore>[0]> = {}) =>
    new PricingStore({ dir, modelIds: () => MODEL_IDS, now, refreshDeps: { fetchText: makeFetch(w) }, fallback, log: () => {}, ...extra });

  test('démarrage sans cache et repli ancien (> 30 jours) : actualisation immédiate, cache écrit', async () => {
    const w: World = { ecbRate: '1.1', calls: [] };
    let applied = 0;
    const store = mk(w, () => NOW, { onCatalog: () => { applied++; } });
    assert.equal(store.isDue(), true);
    store.start();
    await store.refreshNow();
    store.stop();
    assert.ok(fs.existsSync(path.join(dir, 'catalog.json')));
    assert.ok(applied >= 2, 'appliqué au démarrage puis après actualisation');
    assert.equal(store.get().fx.date, '2026-11-27');
    // Un nouveau process relit le cache.
    const again = mk({ calls: [] }, () => NOW);
    assert.equal(again.get().fx.date, '2026-11-27');
    assert.equal(again.isDue(), false);
  });

  test('pas d’actualisation avant 30 jours, puis rattrapage une fois l’échéance passée', async () => {
    const w: World = { ecbRate: '1.1', calls: [] };
    let t = NOW;
    const store = mk(w, () => t);
    await store.refreshNow();
    const callsAfterFirst = w.calls.length;
    t = new Date(NOW.getTime() + 29 * 86_400_000);
    assert.equal(store.isDue(), false);
    store.getAndRefreshIfDue();
    assert.equal(w.calls.length, callsAfterFirst);
    t = new Date(NOW.getTime() + 31 * 86_400_000);
    assert.equal(store.isDue(), true);
    store.getAndRefreshIfDue();
    await store.refreshNow();
    assert.ok(w.calls.length > callsAfterFirst);
  });

  test('appels simultanés : une seule actualisation (promesse partagée)', async () => {
    const w: World = { ecbRate: '1.1', calls: [] };
    const store = mk(w, () => NOW);
    await Promise.all([store.refreshNow(), store.refreshNow(), store.refreshNow()]);
    assert.equal(w.calls.filter((c) => c === ECB_SOURCE.url).length, 1);
  });

  test('verrou fichier détenu par un autre process : pas d’actualisation ; verrou périmé : repris', async () => {
    const w: World = { ecbRate: '1.1', calls: [] };
    fs.writeFileSync(path.join(dir, 'refresh.lock'), String(NOW.getTime() - 60_000));
    const store = mk(w, () => NOW);
    await store.refreshNow();
    assert.equal(w.calls.length, 0);
    fs.writeFileSync(path.join(dir, 'refresh.lock'), String(NOW.getTime() - 3_600_000));
    const store2 = mk(w, () => NOW);
    await store2.refreshNow();
    assert.ok(w.calls.length > 0);
    assert.equal(fs.existsSync(path.join(dir, 'refresh.lock')), false, 'verrou libéré');
  });

  test('échec total : cache non écrasé, nouvelle tentative pas avant 6 h', async () => {
    const dead: World = { openrouterDown: true, litellmDown: true, calls: [] };
    const failing = async (u: string) => { dead.calls.push(u); throw new Error('réseau coupé'); };
    let t = NOW;
    const store = new PricingStore({ dir, modelIds: () => MODEL_IDS, now: () => t, refreshDeps: { fetchText: failing }, fallback, log: () => {} });
    await store.refreshNow();
    assert.equal(fs.existsSync(path.join(dir, 'catalog.json')), false);
    assert.equal(store.isDue(), false, 'pas de martèlement juste après un échec');
    t = new Date(NOW.getTime() + 7 * 3_600_000);
    assert.equal(store.isDue(), true);
  });

  test('lecture partielle (une page en panne) : nouvelle tentative le lendemain, pas dans un mois', async () => {
    const w: World = { ecbRate: '1.1', googleDown: true, calls: [] };
    let t = NOW;
    const store = mk(w, () => t);
    await store.refreshNow();
    t = new Date(NOW.getTime() + 7 * 3_600_000);
    assert.equal(store.isDue(), false);
    t = new Date(NOW.getTime() + 25 * 3_600_000);
    assert.equal(store.isDue(), true);
  });

  test('cache corrompu : ignoré, le repli sert', () => {
    fs.writeFileSync(path.join(dir, 'catalog.json'), '{ pas du json');
    const store = mk({ calls: [] }, () => NOW);
    assert.equal(store.get().fx.rate, fallback.fx.rate);
  });
});

describe('routes /api/pricing', () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pricing-route-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  async function withApp(admin: boolean, fn: (base: string, calls: string[]) => Promise<void>) {
    const w: World = { ecbRate: '1.1', calls: [] };
    const store = new PricingStore({ dir, modelIds: () => MODEL_IDS, now: () => NOW, refreshDeps: { fetchText: makeFetch(w) }, fallback, log: () => {} });
    const app = express();
    app.use('/api/pricing', createPricingRouter(store, () => admin));
    const srv: Server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    try {
      await fn(`http://127.0.0.1:${(srv.address() as AddressInfo).port}`, w.calls);
    } finally {
      await store.refreshNow();
      await new Promise<void>((r) => srv.close(() => r()));
    }
  }

  test('GET catalogue : renvoie le catalogue (jamais de secret) et lance le rattrapage dû en arrière-plan', async () => {
    await withApp(false, async (base) => {
      const res = await fetch(`${base}/api/pricing/catalog`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.catalog.schemaVersion, 1);
      assert.equal(body.catalog.subscriptions.length, 6);
      assert.equal(body.refreshing, true, 'le repli date de plus de 30 jours en 2026-11-27 : actualisation lancée');
      assert.doesNotMatch(JSON.stringify(body), /api[_-]?key|secret|token/i);
    });
  });

  test('POST refresh : refusé aux comptes non administrateurs, accepté à l’administrateur', async () => {
    await withApp(false, async (base, calls) => {
      const res = await fetch(`${base}/api/pricing/refresh`, { method: 'POST' });
      assert.equal(res.status, 403);
      assert.equal(calls.length, 0);
    });
    await withApp(true, async (base, calls) => {
      const res = await fetch(`${base}/api/pricing/refresh`, { method: 'POST' });
      assert.equal(res.status, 200);
      assert.ok(calls.length > 0);
      assert.equal((await res.json()).catalog.fx.date, '2026-11-27');
    });
  });
});
