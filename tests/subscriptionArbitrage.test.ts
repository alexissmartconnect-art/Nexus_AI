import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fallbackJson from '../src/data/pricing-fallback.json' with { type: 'json' };
import type { ExpenseRecord } from '../src/types.ts';
import type { PricingCatalog } from '../src/lib/pricingCatalog.ts';
import {
  computeArbitrage,
  formatEur,
  loadSubscriptionPrefs,
  mergePrefs,
  monthlyApiSpendEur,
  parseExpenseDate,
  sanitizePrefs,
  saveSubscriptionPrefs,
  type SubscriptionPrefs,
} from '../src/lib/subscriptionArbitrage.ts';
import {
  applyAccountSettingsToRuntime,
  collectRuntimeAccountSettings,
  loadLocalAccountSettings,
} from '../src/lib/accountState.ts';
import { MASTER_MODELS_CATALOG, applyPricingCatalogToModels, calculateCostEur, getUsdToEur, setUsdToEur, DEFAULT_USD_TO_EUR } from '../src/lib/pricing.ts';

class MemoryStorage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  key(i: number) { return Array.from(this.map.keys())[i] ?? null; }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  setItem(k: string, v: string) { this.map.set(k, String(v)); }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

const catalog = fallbackJson as unknown as PricingCatalog;
const NOW = new Date('2026-10-27T10:00:00+01:00');
const exp = (id: number, date: string, amount: number): ExpenseRecord => ({ id, date, amount, desc: 'x' });
const prefs = (selected: string[], overrides: SubscriptionPrefs['overrides'] = {}): SubscriptionPrefs => ({ selected, overrides, updatedAt: 1 });

describe('dépenses du mois', () => {
  test('dates fr-FR « jj/mm/aaaa » (avec ou sans heure) et ISO', () => {
    assert.deepEqual(parseExpenseDate('27/10/2026'), { year: 2026, month: 10 });
    assert.deepEqual(parseExpenseDate('03/10/2026, 14:05:09'), { year: 2026, month: 10 });
    assert.deepEqual(parseExpenseDate('2026-10-05T10:00:00Z'), { year: 2026, month: 10 });
    assert.equal(parseExpenseDate('31/13/2026'), null);
    assert.equal(parseExpenseDate('n’importe quoi'), null);
    assert.equal(parseExpenseDate(undefined), null);
  });

  test('somme uniquement le mois et l’année courants, ignore montants invalides', () => {
    const r = monthlyApiSpendEur(
      [exp(1, '02/10/2026', 3.5), exp(2, '27/10/2026, 09:00:00', 1.25), exp(3, '30/09/2026', 99), exp(4, '15/10/2025', 99), exp(5, '10/10/2026', NaN), exp(6, 'bad', 5)],
      NOW,
    );
    assert.deepEqual(r, { totalEur: 4.75, count: 2 });
  });
});

describe('Arbitrage Abonnements — calcul', () => {
  test('état vide : aucun abonnement coché → pas de chiffre inventé', () => {
    const r = computeArbitrage({ catalog, prefs: prefs([]), expenses: [exp(1, '02/10/2026', 5)], now: NOW });
    assert.equal(r.state, 'empty');
    assert.equal(r.netEur, null);
    assert.equal(r.pricesUpdatedAt, null);
    assert.match(r.headline, /Aucun abonnement/);
  });

  test('abonnements cochés mais aucune dépense API ce mois-ci : total affiché, pas d’économie', () => {
    const r = computeArbitrage({ catalog, prefs: prefs(['claude_pro']), expenses: [exp(1, '30/09/2026', 5)], now: NOW });
    assert.equal(r.state, 'no_usage');
    assert.equal(r.netEur, null);
    assert.match(r.detail, /Aucune dépense API suivie ce mois-ci/);
    assert.equal(r.subscriptionsTotalEur, Math.round(20 * catalog.fx.rate * 100) / 100);
  });

  test('économie nette = abonnements (EUR via le taux du catalogue) − dépenses API réelles du mois', () => {
    const r = computeArbitrage({
      catalog,
      prefs: prefs(['chatgpt_plus', 'claude_pro', 'google_ai_pro']),
      expenses: [exp(1, '05/10/2026', 8), exp(2, '20/10/2026', 2.5), exp(3, '28/09/2026', 40)],
      now: NOW,
    });
    const usd = Math.round(20 * catalog.fx.rate * 100) / 100;
    const expectedTotal = Math.round((usd + usd + 21.99) * 100) / 100;
    assert.equal(r.subscriptionsTotalEur, expectedTotal);
    assert.equal(r.apiSpendEur, 10.5);
    assert.equal(r.netEur, Math.round((expectedTotal - 10.5) * 100) / 100);
    assert.equal(r.state, 'ready');
    assert.match(r.headline, /^Économie mensuelle : \+/);
    assert.match(r.detail, /3 abonnements séparés/);
  });

  test('dépenses supérieures aux abonnements : surcoût, pas une économie négative déguisée', () => {
    const r = computeArbitrage({ catalog, prefs: prefs(['google_ai_plus']), expenses: [exp(1, '05/10/2026', 30)], now: NOW });
    assert.ok(r.netEur! < 0);
    assert.match(r.headline, /^Surcoût mensuel : −/);
  });

  test('le total suit le catalogue : un prix mis à jour change le résultat sans toucher au code', () => {
    const cheaper: PricingCatalog = { ...catalog, subscriptions: catalog.subscriptions.map((s) => (s.id === 'google_ai_pro' ? { ...s, amount: 10, verifiedAt: '2026-10-27' } : s)) };
    const a = computeArbitrage({ catalog, prefs: prefs(['google_ai_pro']), expenses: [exp(1, '05/10/2026', 1)], now: NOW });
    const b = computeArbitrage({ catalog: cheaper, prefs: prefs(['google_ai_pro']), expenses: [exp(1, '05/10/2026', 1)], now: NOW });
    assert.equal(a.subscriptionsTotalEur, 21.99);
    assert.equal(b.subscriptionsTotalEur, 10);
    const rate2: PricingCatalog = { ...catalog, fx: { ...catalog.fx, rate: 1 } };
    assert.equal(computeArbitrage({ catalog: rate2, prefs: prefs(['claude_pro']), expenses: [], now: NOW }).subscriptionsTotalEur, 20);
  });

  test('prix saisi à la main : prioritaire, hors bornes ignoré', () => {
    const r = computeArbitrage({ catalog, prefs: prefs(['claude_pro'], { claude_pro: { amount: 15, currency: 'EUR' } }), expenses: [exp(1, '05/10/2026', 5)], now: NOW });
    assert.equal(r.subscriptionsTotalEur, 15);
    assert.equal(r.netEur, 10);
    assert.equal(r.lines[0].overridden, true);
    const bad = sanitizePrefs({ selected: ['claude_pro'], overrides: { claude_pro: { amount: 99999, currency: 'EUR' }, x: { amount: -3, currency: 'USD' } }, updatedAt: 5 });
    assert.deepEqual(bad.overrides, {});
  });

  test('date « Tarifs mis à jour le » = la plus ancienne vérification des lignes cochées ; alerte > 45 jours', () => {
    const mixed: PricingCatalog = {
      ...catalog,
      subscriptions: catalog.subscriptions.map((s) => (s.id === 'claude_pro' ? { ...s, verifiedAt: '2026-08-01', status: 'unverified' as const } : { ...s, verifiedAt: '2026-10-20' })),
    };
    const r = computeArbitrage({ catalog: mixed, prefs: prefs(['claude_pro', 'chatgpt_plus']), expenses: [], now: NOW });
    assert.equal(r.pricesUpdatedAt, '2026-08-01');
    assert.equal(r.stale, true);
    assert.deepEqual(r.needsAttention, ['Claude Pro']);
    const only = computeArbitrage({ catalog: mixed, prefs: prefs(['chatgpt_plus']), expenses: [], now: NOW });
    assert.equal(only.pricesUpdatedAt, '2026-10-20');
    assert.equal(only.stale, false);
    assert.deepEqual(only.needsAttention, []);
  });

  test('abonnement inconnu du catalogue : ignoré sans erreur', () => {
    const r = computeArbitrage({ catalog, prefs: prefs(['inexistant']), expenses: [], now: NOW });
    assert.equal(r.state, 'empty');
  });

  test('format monétaire français', () => {
    assert.equal(formatEur(55), '55,00 €');
    assert.equal(formatEur(55, true), '+55,00 €');
    assert.equal(formatEur(-3.456), '−3,46 €');
  });
});

describe('choix par compte (isolation, synchronisation)', () => {
  beforeEach(() => { (globalThis as any).localStorage = new MemoryStorage(); });

  test('chaque compte a ses propres choix', () => {
    saveSubscriptionPrefs('alice', prefs(['claude_pro']));
    saveSubscriptionPrefs('bob', prefs(['google_ai_pro']));
    assert.deepEqual(loadSubscriptionPrefs('alice').selected, ['claude_pro']);
    assert.deepEqual(loadSubscriptionPrefs('bob').selected, ['google_ai_pro']);
    assert.deepEqual(loadSubscriptionPrefs('carol').selected, []);
    assert.deepEqual(loadSubscriptionPrefs(null).selected, []);
  });

  test('valeur corrompue ou malveillante : nettoyée', () => {
    (globalThis as any).localStorage.setItem('cockpit_usr_alice_subscription_prefs', '{nope');
    assert.deepEqual(loadSubscriptionPrefs('alice').selected, []);
    const s = sanitizePrefs({ selected: ['ok_id', '<script>', 5, 'ok_id'], overrides: 'x', updatedAt: 'hier' });
    assert.deepEqual(s, { selected: ['ok_id'], overrides: {}, updatedAt: 0 });
  });

  test('fusion entre appareils : le choix le plus récent gagne', () => {
    const a = { selected: ['claude_pro'], overrides: {}, updatedAt: 10 };
    const b = { selected: ['chatgpt_plus'], overrides: {}, updatedAt: 20 };
    assert.deepEqual(mergePrefs(a, b).selected, ['chatgpt_plus']);
    assert.deepEqual(mergePrefs(b, a).selected, ['chatgpt_plus']);
  });

  test('synchronisation : collectés dans les réglages du compte, appliqués sur un autre appareil sans écraser du plus récent', () => {
    saveSubscriptionPrefs('alice', prefs(['claude_pro']));
    const settings = collectRuntimeAccountSettings('alice');
    assert.deepEqual(settings.subscriptionPrefs!.selected, ['claude_pro']);

    (globalThis as any).localStorage = new MemoryStorage();
    applyAccountSettingsToRuntime('alice', settings);
    assert.deepEqual(loadSubscriptionPrefs('alice').selected, ['claude_pro']);
    assert.deepEqual(loadLocalAccountSettings('alice').subscriptionPrefs!.selected, ['claude_pro']);
    assert.deepEqual(loadSubscriptionPrefs('bob').selected, []);

    const newer = saveSubscriptionPrefs('alice', prefs(['google_ai_plus']));
    applyAccountSettingsToRuntime('alice', { ...settings, subscriptionPrefs: { ...settings.subscriptionPrefs!, updatedAt: newer.updatedAt - 1000 } });
    assert.deepEqual(loadSubscriptionPrefs('alice').selected, ['google_ai_plus'], 'un réglage serveur plus ancien n’écrase pas le choix local récent');
  });
});

describe('tarifs des modèles et change dynamiques', () => {
  test('le catalogue met à jour les tarifs et le taux utilisés par calculateCostEur, et se rétablit', () => {
    const model = MASTER_MODELS_CATALOG.find((m) => m.cost !== 'free' && (m.pricing?.promptPerM ?? 0) > 0)!;
    const id = model.id;
    const original = { ...model.pricing! };
    const freeIds = MASTER_MODELS_CATALOG.filter((m) => m.cost === 'free').map((m) => m.id);
    const before = calculateCostEur(id, 1_000_000, 0);
    try {
      applyPricingCatalogToModels({
        fx: { ...catalog.fx, rate: 0.5 },
        models: [{ id, promptPerM: 10, completionPerM: 20, source: { url: 'u', label: 'l' }, sourceKey: 'k', verifiedAt: '2026-10-27' }],
      });
      assert.equal(getUsdToEur(), 0.5);
      assert.equal(calculateCostEur(id, 1_000_000, 0), 5);
      assert.deepEqual(MASTER_MODELS_CATALOG.filter((m) => m.cost === 'free').map((m) => m.id), freeIds, 'le drapeau gratuit n’est jamais modifié');
      applyPricingCatalogToModels({ fx: { ...catalog.fx, rate: 0.9 }, models: [] });
      assert.deepEqual(model.pricing, original, 'absent du catalogue : tarif d’origine rétabli');
      assert.equal(calculateCostEur(id, 1_000_000, 0), Number((original.promptPerM * 0.9).toFixed(5)));
    } finally {
      setUsdToEur(DEFAULT_USD_TO_EUR);
      model.pricing = original;
    }
    assert.ok(before >= 0);
  });

  test('taux invalide ignoré', () => {
    setUsdToEur(5);
    setUsdToEur(NaN);
    assert.equal(getUsdToEur(), DEFAULT_USD_TO_EUR);
  });

  test('plus aucun taux 0,92 codé en dur dans le code serveur ni les calculs de coût', () => {
    for (const f of ['server.ts', 'server/ai/imageChain.ts', 'server/ai/orchestrator.ts', 'server/ai/freeTier.ts']) {
      const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
      assert.doesNotMatch(src, /USD_TO_EUR\b|\* 0\.92\b/, f);
    }
  });
});

describe('carte « Arbitrage Abonnements »', () => {
  beforeEach(() => { (globalThis as any).localStorage = new MemoryStorage(); });

  test('rendu : état vide clair, date de mise à jour et cases à cocher issues du catalogue', async () => {
    const { SubscriptionArbitrageCard } = await import('../src/components/SubscriptionArbitrageCard.tsx');
    const html = renderToStaticMarkup(React.createElement(SubscriptionArbitrageCard, { uid: undefined, expenses: [] }));
    assert.match(html, /Arbitrage Abonnements/);
    assert.match(html, /Aucun abonnement sélectionné/);
    assert.match(html, /Tarifs mis à jour le|Tarifs du catalogue au/);
    for (const s of catalog.subscriptions) assert.ok(html.includes(s.label), s.label);
    assert.equal((html.match(/type="checkbox"/g) || []).length, catalog.subscriptions.length);
  });

  test('rendu : résultat chiffré quand des abonnements sont cochés pour ce compte', async () => {
    saveSubscriptionPrefs('alice', prefs(['google_ai_pro']));
    const { SubscriptionArbitrageCard } = await import('../src/components/SubscriptionArbitrageCard.tsx');
    const month = new Date();
    const date = `05/${String(month.getMonth() + 1).padStart(2, '0')}/${month.getFullYear()}`;
    const html = renderToStaticMarkup(React.createElement(SubscriptionArbitrageCard, { uid: 'alice', expenses: [exp(1, date, 1.99)] }));
    assert.match(html, /Économie mensuelle : \+20,00 €\/mois/);
    const other = renderToStaticMarkup(React.createElement(SubscriptionArbitrageCard, { uid: 'bob', expenses: [exp(1, date, 1.99)] }));
    assert.match(other, /Aucun abonnement sélectionné/);
  });
});
