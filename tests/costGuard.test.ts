/**
 * Garde-fou « coût avant appel » : estimation, plafonds, confirmation à usage unique, gratuit jamais bloqué,
 * isolation par utilisateur. AUCUN réseau, AUCUN appel payant : tout est calculé / simulé en mémoire.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CostGuard, CostGuardError, type AuditEvent } from '../server/cost/costGuard';
import { MemoryQuotaStore } from '../server/ai/quota';
import { estimateCost, tariffs, tariffsFromOpenRouterVideoModels, orSkuUsdPerSecond, formatEur, TariffRegistry, BUILTIN_VIDEO_TARIFFS } from '../src/lib/mediaTariffs';

const PAID_5S = { modelId: 'agnes:agnes-video-2.5', seconds: 5, resolution: '720p' } as const; // 5 × 0,025 $ × 0,92 = 0,115 €
const FREE = { modelId: 'agnes:agnes-video-2.5-flash', seconds: 5, resolution: '720p' } as const;

function guard(extra: { env?: Record<string, string>; now?: () => number; audit?: (e: AuditEvent) => void } = {}) {
  return new CostGuard({ store: new MemoryQuotaStore(), env: { NEXUS_TEST: '1', ...(extra.env || {}) } as NodeJS.ProcessEnv, now: extra.now, audit: extra.audit ?? (() => undefined) });
}
async function code(p: Promise<unknown>): Promise<string> {
  try { await p; return 'OK'; } catch (e) { return e instanceof CostGuardError ? e.code : `AUTRE:${String(e)}`; }
}

describe('estimation (tarifs par modèle)', () => {
  it('payant : durée × tarif/s × 0,92, arrondi au-dessus', () => {
    const t = tariffs.get('agnes:agnes-video-2.5')!;
    const e = estimateCost(t, { seconds: 5, resolution: '720p' });
    assert.equal(e.eur, 0.115);
    assert.equal(estimateCost(t, { seconds: 5, resolution: '1080p' }).eur, 0.184); // 5 × 0,04 × 0,92
    assert.equal(estimateCost(t, { seconds: 10, resolution: '2k' }).eur, 0.506); // 10 × 0,055 × 0,92
  });
  it('gratuit : 0 € facturé, tarif public conservé à titre indicatif', () => {
    const t = tariffs.get('agnes:agnes-video-2.5-flash')!;
    assert.equal(t.free, true);
    const e = estimateCost(t, { seconds: 5, resolution: '720p' });
    assert.equal(e.eur, 0);
    assert.ok(e.listEur > 0);
  });
  it('modèle inconnu, durée ou résolution hors limites : erreur explicite, jamais un prix inventé', () => {
    assert.equal(tariffs.get('agnes:nexiste-pas'), undefined);
    const t = tariffs.get('agnes:agnes-video-2.5-flash')!;
    assert.throws(() => estimateCost(t, { seconds: 99, resolution: '720p' }));
    assert.throws(() => estimateCost(t, { seconds: 5, resolution: '480p' }));
  });
  it('lecture simple et remplaçable de la table (futur flux de tarifs dynamiques)', () => {
    const reg = new TariffRegistry([{ ...BUILTIN_VIDEO_TARIFFS[0], id: 'x:y', free: false, unit: 'second', usd: { default: 1 } }]);
    assert.ok(reg.get('x:y'));
    assert.equal(reg.get('agnes:agnes-video-2.5'), undefined);
  });
  it('OpenRouter : tarif par seconde lu dans pricing_skus, avec/sans audio', () => {
    const skus = { duration_seconds_without_audio_720p: '0.1', duration_seconds_with_audio_720p: '0.15', duration_seconds_1080p: '0.2' };
    assert.equal(orSkuUsdPerSecond(skus, '720p', false), 0.1);
    assert.equal(orSkuUsdPerSecond(skus, '720p', true), 0.15);
    assert.equal(orSkuUsdPerSecond(skus, '1080p', false), 0.2);
    assert.equal(orSkuUsdPerSecond({ cents_per_second_output_720p: '12' }, '720p', false), 0.12);
    assert.equal(orSkuUsdPerSecond({}, '720p', false), undefined);
    const list = tariffsFromOpenRouterVideoModels([{ id: 'acme/vid', name: 'Acme Vid', supported_resolutions: ['720p'], supported_durations: [8, 4], pricing_skus: skus, generate_audio: true }]);
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'openrouter:acme/vid');
    assert.deepEqual(list[0].durations, [4, 8]);
    assert.equal(list[0].free, false);
  });
  it('format monétaire : « ≈ » seulement si approximatif', () => {
    assert.match(formatEur(0.45, true), /≈/);
    assert.doesNotMatch(formatEur(0.45), /≈/);
    assert.match(formatEur(0.45), /0,45/);
  });
});

describe('plafonds (0 = payant désactivé par défaut)', () => {
  it('par défaut le payant est refusé (PAID_DISABLED) et rien n’est réservé', async () => {
    const g = guard();
    assert.equal(await code(g.authorize('uid:a', PAID_5S)), 'PAID_DISABLED');
    assert.equal(await g.spentToday('uid:a'), 0);
    const q = await g.quote('uid:a', PAID_5S);
    assert.equal(q.allowed, false);
    assert.equal(q.blocked?.code, 'PAID_DISABLED');
  });
  it('le gratuit n’est JAMAIS bloqué, même avec des plafonds à 0 et sans jeton', async () => {
    const g = guard();
    const a = await g.authorize('uid:a', FREE);
    assert.equal(a.free, true);
    assert.equal(a.reservedEur, 0);
    assert.equal(await g.spentToday('uid:a'), 0);
  });
  it('plafond par génération et plafond par jour', async () => {
    const g = guard();
    await g.setCaps('uid:a', { perGenerationEur: 0.1, perDayEur: 1 });
    assert.equal(await code(g.authorize('uid:a', PAID_5S)), 'OVER_PER_GENERATION'); // 0,115 > 0,10
    await g.setCaps('uid:a', { perGenerationEur: 0.2, perDayEur: 0.2 });
    const c1 = await g.confirm('uid:a', PAID_5S);
    await g.authorize('uid:a', PAID_5S, c1.token!);
    assert.equal(await code(g.confirm('uid:a', PAID_5S)), 'OVER_PER_DAY', 'plus de jeton quand le plafond du jour ne laisse pas passer');
    assert.equal(await code(g.authorize('uid:a', PAID_5S)), 'OVER_PER_DAY');
  });
  it('plafonds bornés par le maximum dur serveur et valeurs invalides refusées', async () => {
    const g = guard({ env: { MEDIA_PAID_HARD_MAX_PER_GENERATION_EUR: '2', MEDIA_PAID_HARD_MAX_PER_DAY_EUR: '3' } });
    const caps = await g.setCaps('uid:a', { perGenerationEur: 999, perDayEur: 999 });
    assert.deepEqual(caps, { perGenerationEur: 2, perDayEur: 3 });
    assert.equal(await code(g.setCaps('uid:a', { perDayEur: -1 })), 'BAD_OPTION');
    assert.equal(await code(g.setCaps('uid:a', { perDayEur: Number.NaN })), 'BAD_OPTION');
  });
  it('plafonds par défaut réglables par variables d’environnement', async () => {
    const g = guard({ env: { MEDIA_PAID_CAP_PER_GENERATION_EUR: '0.5', MEDIA_PAID_CAP_PER_DAY_EUR: '1' } });
    assert.deepEqual(await g.getCaps('uid:new'), { perGenerationEur: 0.5, perDayEur: 1 });
  });
});

describe('confirmation à usage unique', () => {
  it('payant sans jeton : 402 CONFIRMATION_REQUIRED avec devis lisible en français', async () => {
    const g = guard();
    await g.setCaps('uid:a', { perGenerationEur: 1, perDayEur: 5 });
    try {
      await g.authorize('uid:a', PAID_5S);
      assert.fail('doit refuser');
    } catch (e) {
      assert.ok(e instanceof CostGuardError);
      assert.equal(e.code, 'CONFIRMATION_REQUIRED');
      assert.equal(e.status, 402);
      assert.match(e.quote!.message, /payante/);
      assert.match(e.quote!.message, /0,12 €/);
      assert.match(e.quote!.message, /Gratuit disponible/);
      assert.match(e.quote!.message, /Continuer \?/);
      assert.equal(e.quote!.alternative?.modelId, 'agnes:agnes-video-2.5-flash');
    }
    assert.equal(await g.spentToday('uid:a'), 0);
  });
  it('jeton valide : une seule utilisation, la seconde est refusée', async () => {
    const g = guard();
    await g.setCaps('uid:a', { perGenerationEur: 1, perDayEur: 5 });
    const { token } = await g.confirm('uid:a', PAID_5S);
    assert.ok(token && token.length >= 24);
    const a = await g.authorize('uid:a', PAID_5S, token!);
    assert.equal(a.free, false);
    assert.equal(a.reservedEur, 0.115);
    assert.equal(await g.spentToday('uid:a'), 0.115);
    assert.equal(await code(g.authorize('uid:a', PAID_5S, token!)), 'CONFIRMATION_INVALID');
    assert.equal(await g.spentToday('uid:a'), 0.115, 'pas de double réservation');
  });
  it('jeton lié à l’estimation exacte : autre durée / autre modèle = refusé', async () => {
    const g = guard();
    await g.setCaps('uid:a', { perGenerationEur: 5, perDayEur: 50 });
    const { token } = await g.confirm('uid:a', PAID_5S);
    assert.equal(await code(g.authorize('uid:a', { ...PAID_5S, seconds: 12 }, token!)), 'CONFIRMATION_INVALID');
    const t2 = (await g.confirm('uid:a', PAID_5S)).token!;
    assert.equal(await code(g.authorize('uid:a', { modelId: 'fal:fal-ai/kling-video/v2.1/master/text-to-video', seconds: 5 }, t2)), 'CONFIRMATION_INVALID');
  });
  it('jeton expiré après 5 minutes', async () => {
    let now = 1_000_000;
    const g = guard({ now: () => now });
    await g.setCaps('uid:a', { perGenerationEur: 1, perDayEur: 5 });
    const { token } = await g.confirm('uid:a', PAID_5S);
    now += 5 * 60_000 + 1;
    assert.equal(await code(g.authorize('uid:a', PAID_5S, token!)), 'CONFIRMATION_INVALID');
  });
  it('jeton fabriqué ou vide : refusé', async () => {
    const g = guard();
    await g.setCaps('uid:a', { perGenerationEur: 1, perDayEur: 5 });
    assert.equal(await code(g.authorize('uid:a', PAID_5S, 'faux-jeton')), 'CONFIRMATION_INVALID');
    assert.equal(await code(g.authorize('uid:a', PAID_5S, '')), 'CONFIRMATION_REQUIRED');
  });
  it('modèle inconnu : 400 UNKNOWN_MODEL (jamais de tarif inventé)', async () => {
    const g = guard();
    assert.equal(await code(g.authorize('uid:a', { modelId: 'agnes:inconnu', seconds: 5 })), 'UNKNOWN_MODEL');
  });
});

describe('isolation par utilisateur', () => {
  it('jeton, plafonds et dépense d’un utilisateur sont invisibles et inutilisables par un autre', async () => {
    const g = guard();
    await g.setCaps('uid:a', { perGenerationEur: 1, perDayEur: 5 });
    await g.setCaps('uid:b', { perGenerationEur: 1, perDayEur: 5 });
    const { token } = await g.confirm('uid:a', PAID_5S);
    assert.equal(await code(g.authorize('uid:b', PAID_5S, token!)), 'CONFIRMATION_INVALID');
    await g.authorize('uid:a', PAID_5S, token!); // le jeton de A n'a pas été brûlé par la tentative de B
    assert.equal(await g.spentToday('uid:a'), 0.115);
    assert.equal(await g.spentToday('uid:b'), 0);
    assert.deepEqual(await g.getCaps('uid:c'), { perGenerationEur: 0, perDayEur: 0 });
  });
  it('le journal récent ne contient que les événements de l’utilisateur', async () => {
    const g = guard();
    await g.setCaps('uid:a', { perGenerationEur: 1, perDayEur: 5 });
    await g.authorize('uid:a', FREE);
    await g.authorize('uid:b', FREE);
    assert.equal(g.recent('uid:a').length >= 1, true);
    assert.ok(g.recent('uid:a').every((e) => e.u === g.subjectHash('uid:a')));
  });
});

describe('réservation, règlement et libération', () => {
  it('release rend le montant réservé (échec fournisseur = rien facturé), idempotent', async () => {
    const g = guard();
    await g.setCaps('uid:a', { perGenerationEur: 1, perDayEur: 5 });
    const a = await g.authorize('uid:a', PAID_5S, (await g.confirm('uid:a', PAID_5S)).token!);
    assert.equal(await g.spentToday('uid:a'), 0.115);
    await g.release('uid:a', a);
    await g.release('uid:a', a);
    assert.equal(await g.spentToday('uid:a'), 0);
  });
  it('settle ajuste au coût réel et ne s’applique qu’une fois', async () => {
    const g = guard();
    await g.setCaps('uid:a', { perGenerationEur: 1, perDayEur: 5 });
    const a = await g.authorize('uid:a', PAID_5S, (await g.confirm('uid:a', PAID_5S)).token!);
    await g.settle('uid:a', a, 0.1);
    await g.settle('uid:a', a, 0.9);
    assert.equal(await g.spentToday('uid:a'), 0.1);
  });
  it('deux demandes simultanées ne dépassent jamais le plafond du jour', async () => {
    const g = guard();
    await g.setCaps('uid:a', { perGenerationEur: 1, perDayEur: 0.2 });
    const t1 = (await g.confirm('uid:a', PAID_5S)).token!;
    const t2 = (await g.confirm('uid:a', PAID_5S)).token!;
    const res = await Promise.all([code(g.authorize('uid:a', PAID_5S, t1)), code(g.authorize('uid:a', PAID_5S, t2))]);
    assert.deepEqual(res.slice().sort(), ['OK', 'OVER_PER_DAY']);
    assert.ok((await g.spentToday('uid:a')) <= 0.2);
  });
  it('prix qui augmente entre la confirmation et le lancement : 409 PRICE_CHANGED', async () => {
    const reg = new TariffRegistry(BUILTIN_VIDEO_TARIFFS);
    const g = new CostGuard({ store: new MemoryQuotaStore(), tariffs: reg, env: { NEXUS_TEST: '1' } as NodeJS.ProcessEnv, audit: () => undefined });
    await g.setCaps('uid:a', { perGenerationEur: 5, perDayEur: 50 });
    const { token } = await g.confirm('uid:a', PAID_5S);
    const t = reg.get('agnes:agnes-video-2.5')!;
    reg.upsert([{ ...t, usd: { ...t.usd, '720p': 0.5 } }]);
    const c = await code(g.authorize('uid:a', PAID_5S, token!));
    assert.ok(c === 'PRICE_CHANGED' || c === 'CONFIRMATION_INVALID', `obtenu ${c}`);
    assert.equal(await g.spentToday('uid:a'), 0);
  });
});

describe('audit', () => {
  it('hache l’utilisateur et ne contient aucun secret ni jeton', async () => {
    const events: AuditEvent[] = [];
    const g = guard({ audit: (e) => events.push(e) });
    await g.setCaps('uid:alice@example.com', { perGenerationEur: 1, perDayEur: 5 });
    const { token } = await g.confirm('uid:alice@example.com', PAID_5S);
    await g.authorize('uid:alice@example.com', PAID_5S, token!);
    const dump = JSON.stringify(events);
    assert.ok(events.length >= 3);
    assert.doesNotMatch(dump, /alice/);
    assert.doesNotMatch(dump, new RegExp(token!));
    assert.match(events[0].u, /^[0-9a-f]{16}$/);
  });
});
