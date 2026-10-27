import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fallbackJson from '../src/data/pricing-fallback.json' with { type: 'json' };
import {
  SUBSCRIPTION_SPECS,
  extractSubscriptionPrice,
  htmlToText,
  isPricingCatalog,
  isStale,
  mergeCatalogs,
  modelSourceKeys,
  parseEcbXml,
  parseLitellmPrices,
  parseOpenErApi,
  parseOpenRouterModels,
  resolveModelPrices,
  validateFx,
  validateModelPrice,
  validateSubscriptionPrice,
  type PricingCatalog,
} from '../src/lib/pricingCatalog.ts';

const spec = (id: string) => SUBSCRIPTION_SPECS.find((s) => s.id === id)!;

describe('catalogue de tarifs — extraction des abonnements depuis le texte des pages', () => {
  test('ChatGPT Plus / Pro : « $20 /month », « From $100 /month »', () => {
    const text = 'Free $0 Plus Power a few focused coding sessions each week. $20 /month Pro Choose the Pro plan that fits your usage. From $100 /month';
    assert.deepEqual(pick(extractSubscriptionPrice(text, spec('chatgpt_plus'))), { amount: 20, currency: 'USD' });
    assert.deepEqual(pick(extractSubscriptionPrice(text, spec('chatgpt_pro'))), { amount: 100, currency: 'USD' });
  });

  test('Claude Pro : prend le prix mensuel, pas le prix annuel remisé', () => {
    const text = 'Pro For everyday work $17 Per month with annual subscription discount ($200 billed up front). $20 if billed monthly. Try Claude Max For people who work with Claude all day From $100';
    assert.deepEqual(pick(extractSubscriptionPrice(text, spec('claude_pro'))), { amount: 20, currency: 'USD' });
    assert.deepEqual(pick(extractSubscriptionPrice(text, spec('claude_max'))), { amount: 100, currency: 'USD' });
  });

  test('Google AI : euros avec virgule, et ne lit jamais le prix du plan voisin', () => {
    const text = 'Google AI Plus € 4,99 EUR/mois Google AI Pro € 21,99 EUR/mois Google AI Ultra 99,99 €/mois';
    assert.deepEqual(pick(extractSubscriptionPrice(text, spec('google_ai_plus'))), { amount: 4.99, currency: 'EUR' });
    assert.deepEqual(pick(extractSubscriptionPrice(text, spec('google_ai_pro'))), { amount: 21.99, currency: 'EUR' });
  });

  test('Google AI : version anglaise en dollars', () => {
    const text = 'Google AI Pro $19.99 USD/month Google AI Ultra $249.99/month';
    assert.deepEqual(pick(extractSubscriptionPrice(text, spec('google_ai_pro'))), { amount: 19.99, currency: 'USD' });
  });

  test('plan introuvable ou page modifiée : échec explicite, jamais de valeur inventée', () => {
    const none = extractSubscriptionPrice('Une page sans rapport.', spec('claude_pro'));
    assert.equal(none.ok, false);
    assert.match(String(none.reason), /introuvable/);
    const noPrice = extractSubscriptionPrice('Pro For everyday work gratuit pour toujours', spec('claude_pro'));
    assert.equal(noPrice.ok, false);
    assert.match(String(noPrice.reason), /aucun prix/);
  });

  test('htmlToText retire script/style et décode les entités, en temps linéaire', () => {
    const html = '<html><style>.a{x:1}</style><script>var p="$99 /month"</script><p>Plus&nbsp;Power &amp; <b>$20</b> /month</p></html>';
    assert.equal(htmlToText(html), 'Plus Power & $20 /month');
    const big = '<script>' + 'a'.repeat(2_000_000) + '</script>'.repeat(1) + '<p>ok</p>';
    const t0 = Date.now();
    assert.equal(htmlToText(big), 'ok');
    assert.ok(Date.now() - t0 < 1500);
  });
});

const pick = (r: { ok: boolean; amount?: number; currency?: string }) => ({ amount: r.amount, currency: r.currency });

describe('catalogue de tarifs — bornes et variations', () => {
  test('abonnement : bornes absolues et variation mensuelle ±50 %', () => {
    const prev = { amount: 20, currency: 'USD' as const };
    assert.equal(validateSubscriptionPrice({ amount: 22, currency: 'USD' }, prev, 0.9).ok, true);
    assert.equal(validateSubscriptionPrice({ amount: 0, currency: 'USD' }, prev, 0.9).ok, false);
    assert.equal(validateSubscriptionPrice({ amount: 5000, currency: 'USD' }, prev, 0.9).ok, false);
    assert.equal(validateSubscriptionPrice({ amount: 45, currency: 'USD' }, prev, 0.9).ok, false);
    assert.equal(validateSubscriptionPrice({ amount: NaN, currency: 'USD' }, prev, 0.9).ok, false);
  });

  test('abonnement : la variation se compare en USD quand la devise change', () => {
    // 20 USD ≈ 18 EUR : une lecture à 18 € est la même valeur, pas une variation.
    assert.equal(validateSubscriptionPrice({ amount: 18, currency: 'EUR' }, { amount: 20, currency: 'USD' }, 0.9).ok, true);
    assert.equal(validateSubscriptionPrice({ amount: 40, currency: 'EUR' }, { amount: 20, currency: 'USD' }, 0.9).ok, false);
  });

  test('modèle : refuse nul, négatif, hors bornes et variation > ×4 ; accepte une première lecture plausible', () => {
    assert.equal(validateModelPrice({ promptPerM: 1.5, completionPerM: 9 }).ok, true);
    assert.equal(validateModelPrice({ promptPerM: 0, completionPerM: 0 }).ok, false);
    assert.equal(validateModelPrice({ promptPerM: -1, completionPerM: 5 }).ok, false);
    assert.equal(validateModelPrice({ promptPerM: 5000, completionPerM: 1 }).ok, false);
    const prev = { promptPerM: 1, completionPerM: 4 };
    assert.equal(validateModelPrice({ promptPerM: 3, completionPerM: 10 }, prev).ok, true);
    assert.equal(validateModelPrice({ promptPerM: 5, completionPerM: 4 }, prev).ok, false);
    assert.equal(validateModelPrice({ promptPerM: 1, completionPerM: 0.5 }, prev).ok, false);
  });

  test('change : bornes et variation ±15 %', () => {
    assert.equal(validateFx(0.9, 0.92).ok, true);
    assert.equal(validateFx(1.9).ok, false);
    assert.equal(validateFx(0.2).ok, false);
    assert.equal(validateFx(0.6, 0.9).ok, false);
  });

  test('obsolescence : plus de 45 jours', () => {
    const now = new Date('2026-10-27T10:00:00Z');
    assert.equal(isStale('2026-09-20', now), false);
    assert.equal(isStale('2026-09-01', now), true);
  });
});

describe('catalogue de tarifs — lecture des sources machine', () => {
  test('OpenRouter, litellm, BCE, open.er-api', () => {
    const or = parseOpenRouterModels({ data: [{ id: 'openai/gpt-4o', pricing: { prompt: '0.0000025', completion: '0.00001' } }, { id: 'x' }, { nope: 1 }] });
    assert.equal(or.size, 1);
    assert.equal(or.get('openai/gpt-4o')!.prompt, 0.0000025);
    const ll = parseLitellmPrices({ 'gemini/gemini-3.5-flash': { input_cost_per_token: 1.5e-6, output_cost_per_token: 9e-6 }, sample_spec: { foo: 1 } });
    assert.equal(ll.size, 1);
    assert.deepEqual(parseEcbXml("<Cube time='2026-10-27'><Cube currency='USD' rate='1.1150'/></Cube>")!.date, '2026-10-27');
    assert.ok(Math.abs(parseEcbXml("<Cube time='2026-10-27'><Cube currency='USD' rate='1.1150'/></Cube>")!.rate - 0.89686) < 1e-4);
    assert.equal(parseEcbXml('<html>erreur</html>'), null);
    assert.equal(parseOpenErApi({ result: 'error' }), null);
    assert.equal(parseOpenErApi({ result: 'success', time_last_update_unix: 1790000000, rates: { EUR: 0.9 } })!.rate, 0.9);
  });

  test('correspondance modèle → source : par règle, jamais par supposition', () => {
    assert.deepEqual(modelSourceKeys('openrouter/openai/gpt-4o')[0], { source: 'openrouter', key: 'openai/gpt-4o' });
    assert.equal(modelSourceKeys('gemini-3.5-flash')[0].key, 'gemini/gemini-3.5-flash');
    assert.equal(modelSourceKeys('qwen3.8-flash')[0].key, 'dashscope/qwen3.8-flash');
    for (const none of ['openrouter/free', 'openrouter/auto', 'pollinations/openai', 'openrouter/google/gemma:free', 'agnes-1.5-pro']) {
      assert.deepEqual(modelSourceKeys(none), [], none);
    }
  });

  test('resolveModelPrices : accepte, refuse la variation excessive, signale les modèles sans source', () => {
    const openrouter = new Map([['openai/gpt-4o', { prompt: 2.5e-6, completion: 1e-5 }], ['deepseek/x', { prompt: 9e-5, completion: 9e-5 }]]);
    const previous = [{ id: 'openrouter/deepseek/x', promptPerM: 0.2, completionPerM: 0.4, source: { url: 'u', label: 'l' }, sourceKey: 'deepseek/x', verifiedAt: '2026-09-27' }];
    const r = resolveModelPrices({
      modelIds: ['openrouter/openai/gpt-4o', 'openrouter/deepseek/x', 'openrouter/inconnu/y', 'agnes-1.5-pro'],
      openrouter,
      litellm: null,
      previous,
      today: '2026-10-27',
    });
    assert.deepEqual(r.accepted.map((m) => [m.id, m.promptPerM, m.completionPerM]), [['openrouter/openai/gpt-4o', 2.5, 10]]);
    assert.equal(r.rejected.length, 1);
    assert.match(r.rejected[0].reason, /×4/);
    assert.deepEqual(r.unmatched, ['openrouter/inconnu/y']);
  });
});

describe('catalogue de tarifs — fichier de repli et fusion', () => {
  const fallback = fallbackJson as unknown as PricingCatalog;

  test('le fichier de repli livré est valide, daté, sourcé et couvre les 6 abonnements', () => {
    assert.equal(isPricingCatalog(fallback), true);
    assert.deepEqual(fallback.subscriptions.map((s) => s.id).sort(), SUBSCRIPTION_SPECS.map((s) => s.id).sort());
    for (const s of fallback.subscriptions) {
      assert.match(s.verifiedAt, /^\d{4}-\d{2}-\d{2}$/);
      assert.match(s.source.url, /^https:\/\//);
    }
    assert.match(fallback.fx.date, /^\d{4}-\d{2}-\d{2}$/);
  });

  test('isPricingCatalog refuse un fichier corrompu', () => {
    assert.equal(isPricingCatalog(null), false);
    assert.equal(isPricingCatalog({ schemaVersion: 2 }), false);
    assert.equal(isPricingCatalog({ ...fallback, subscriptions: [{ id: 'x', amount: 'vingt', currency: 'USD', verifiedAt: 'a' }] }), false);
  });

  test('fusion : la ligne la plus récemment vérifiée gagne, le cache l’emporte à égalité', () => {
    const old = { ...fallback, subscriptions: fallback.subscriptions.map((s) => ({ ...s, amount: 1, verifiedAt: '2020-01-01' })) } as PricingCatalog;
    assert.equal(mergeCatalogs(old, fallback).subscriptions[0].amount, fallback.subscriptions[0].amount);
    const fresh = { ...fallback, subscriptions: fallback.subscriptions.map((s) => ({ ...s, amount: 77, verifiedAt: '2099-01-01' })) } as PricingCatalog;
    assert.equal(mergeCatalogs(fresh, fallback).subscriptions[0].amount, 77);
    const tie = { ...fallback, subscriptions: fallback.subscriptions.map((s) => ({ ...s, amount: 33 })) } as PricingCatalog;
    assert.equal(mergeCatalogs(tie, fallback).subscriptions[0].amount, 33);
    assert.equal(mergeCatalogs(null, fallback), fallback);
  });
});
