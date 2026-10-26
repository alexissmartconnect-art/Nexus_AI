import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  providerHasRegions,
  listProviderRegions,
  defaultProviderRegion,
  normalizeProviderRegion,
  resolveProviderApiBase,
  providerKeyUrl,
  regionLabel,
  regionNeedsWorkspaceId,
  classifyAuthFailure,
  regionMismatchMessage,
  quotaExhaustedMessage,
  isValidWorkspaceId,
} from '../src/lib/providerUrls';
import { sanitizeProviderRegions } from '../server/ai/routes';
import { detectKeyRegion, explainAuthError, resetRegionDiagnosisCache } from '../server/ai/regionDiagnosis';
import { AiProviderError } from '../server/ai/types';
import { minimaxBase, minimaxRegionOf } from '../server/ai/vendors';

function fakeFetch(map: Record<string, number>, calls: string[] = []): typeof fetch {
  return (async (url: any, init?: any) => {
    const u = String(url);
    calls.push(`${u}|${init?.headers?.Authorization ? 'auth' : 'noauth'}`);
    const status = map[u] ?? 599;
    return new Response(status === 200 ? '{"data":[]}' : '{"error":"x"}', { status });
  }) as typeof fetch;
}

describe('sélecteur de région (menu API)', () => {
  it('seuls Qwen et MiniMax proposent des régions ; les fournisseurs mono-hôte non', () => {
    assert.equal(providerHasRegions('qwen'), true);
    assert.equal(providerHasRegions('minimax'), true);
    for (const p of ['deepseek', 'agnes', 'openai', 'groq', 'gemini', 'krea', 'cloudflare']) assert.equal(providerHasRegions(p), false, p);
  });

  it('Qwen : International par défaut (Europe exige un Workspace ID), Chine disponible', () => {
    assert.equal(defaultProviderRegion('qwen'), 'international');
    assert.deepEqual(listProviderRegions('qwen').map((r) => r.id).sort(), ['china', 'europe', 'international']);
    assert.equal(regionNeedsWorkspaceId('qwen', 'europe'), true);
    assert.equal(regionNeedsWorkspaceId('qwen', 'international'), false);
  });

  it('normalise les régions invalides vers la valeur par défaut (undefined sans région)', () => {
    assert.equal(normalizeProviderRegion('qwen', 'china'), 'china');
    assert.equal(normalizeProviderRegion('qwen', 'mars'), defaultProviderRegion('qwen'));
    assert.equal(normalizeProviderRegion('openai', 'china'), undefined);
  });

  it('résout la base d\'API de la bonne région (hôtes officiels)', () => {
    assert.equal(resolveProviderApiBase('qwen', 'international'), 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1');
    assert.equal(resolveProviderApiBase('qwen', 'china'), 'https://dashscope.aliyuncs.com/compatible-mode/v1');
    assert.equal(resolveProviderApiBase('qwen', 'europe'), null, 'Europe sans Workspace ID est refusée');
    const eu = resolveProviderApiBase('qwen', 'europe', 'ws-abc123');
    assert.ok(eu && eu.startsWith('https://ws-abc123.eu-central-1.maas.aliyuncs.com'), String(eu));
    assert.equal(minimaxBase('international'), 'https://api.minimax.io');
    assert.equal(minimaxBase('china'), 'https://api.minimaxi.com');
    assert.equal(minimaxBase('???'), 'https://api.minimax.io');
  });

  it('rejette un Workspace ID pouvant détourner l\'hôte', () => {
    for (const bad of ['evil.com/x', 'a b', '../x', 'ws@evil', '']) assert.equal(isValidWorkspaceId(bad), false, bad);
    assert.equal(resolveProviderApiBase('qwen', 'europe', 'x.evil.com'), null);
  });

  it('le lien « Obtenir clé » suit la région choisie', () => {
    assert.match(providerKeyUrl('qwen', 'international'), /modelstudio\.console\.alibabacloud\.com\/ap-southeast-1/);
    assert.match(providerKeyUrl('qwen', 'europe'), /modelstudio\.console\.alibabacloud\.com\/eu-central-1/);
    assert.match(providerKeyUrl('qwen', 'china'), /bailian\.console\.aliyun\.com/);
    assert.match(providerKeyUrl('minimax', 'international'), /platform\.minimax\.io/);
    assert.match(providerKeyUrl('minimax', 'china'), /platform\.minimax\.cn/);
    assert.equal(providerKeyUrl('cloudflare'), 'https://dash.cloudflare.com/profile/api-tokens');
  });

  it('région MiniMax lue des réglages du coffre', () => {
    assert.equal(minimaxRegionOf({ providerRegions: { minimax: { region: 'china' } } }), 'china');
    assert.equal(minimaxRegionOf({ providerRegions: { minimax: { region: 'x' } } }), 'international');
    assert.equal(minimaxRegionOf(undefined), 'international');
  });

  it('sanitizeProviderRegions ne garde que des régions/Workspace ID valides', () => {
    const out = sanitizeProviderRegions({
      qwen: { region: 'europe', workspaceId: 'WS-ABC' },
      minimax: { region: 'china', workspaceId: 'ignored?' },
      openai: { region: 'china' },
      deepseek: 'x',
      evil: null,
    });
    assert.deepEqual(out.qwen, { region: 'europe', workspaceId: 'ws-abc' });
    assert.equal(out.minimax.region, 'china');
    assert.equal(out.openai, undefined);
    assert.deepEqual(sanitizeProviderRegions('nope'), {});
  });
});

describe('messages d\'erreur de région', () => {
  beforeEach(() => resetRegionDiagnosisCache());

  it('401 / invalid_api_key = région probable ; quota gratuit épuisé = jamais la région', () => {
    assert.equal(classifyAuthFailure(401, 'Incorrect API key provided'), 'region_or_invalid_key');
    assert.equal(classifyAuthFailure(403, 'invalid_api_key'), 'region_or_invalid_key');
    assert.equal(classifyAuthFailure(403, 'AllocationQuota.FreeTierOnly: the free tier of the model has been exhausted'), 'free_quota_exhausted');
    assert.equal(classifyAuthFailure(403, 'access denied'), 'other');
    assert.equal(classifyAuthFailure(429, 'rate limit'), 'other');
  });

  it('message français « Cette clé semble être pour la région X ; … crée une clé ici : <lien> »', () => {
    const m = regionMismatchMessage('qwen', 'china', 'international');
    assert.match(m, /^Cette clé semble être pour la région /);
    assert.ok(m.includes(regionLabel('qwen', 'international')));
    assert.match(m, /choisis la bonne région ou crée une clé ici : https:\/\/bailian\.console\.aliyun\.com/);
    assert.match(regionMismatchMessage('qwen', 'international', null), /les clés sont propres à chaque région/);
    assert.match(quotaExhaustedMessage('qwen', 'international'), /pas un problème de région/);
  });

  it('detectKeyRegion sonde seulement les AUTRES régions du MÊME fournisseur, clé envoyée au bon hôte', async () => {
    const calls: string[] = [];
    const f = fakeFetch({ 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models': 200 }, calls);
    const found = await detectKeyRegion({ provider: 'qwen', apiKey: 'sk-test', current: 'china', fetchImpl: f });
    assert.equal(found, 'international');
    for (const c of calls) assert.match(c, /^https:\/\/dashscope(-intl)?\.aliyuncs\.com\//);
    assert.ok(!calls.some((c) => c.includes('dashscope.aliyuncs.com') && !c.includes('intl')), 'ne sonde pas la région courante');
  });

  it('explainAuthError : 401 + clé valide ailleurs → message de région ; 403 quota → inchangé ; fournisseur sans région → inchangé', async () => {
    const f = fakeFetch({ 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models': 200 });
    const e401 = new AiProviderError('qwen', 'auth', 'Incorrect API key provided', { status: 401 });
    const out = await explainAuthError(e401, { provider: 'qwen', apiKey: 'sk-test', region: 'china', fetchImpl: f });
    assert.match(out.message, /Cette clé semble être pour la région .*International|Singapour/);

    const quota = new AiProviderError('qwen', 'auth', 'AllocationQuota.FreeTierOnly', { status: 403 });
    assert.equal(await explainAuthError(quota, { provider: 'qwen', apiKey: 'sk-test', region: 'international', fetchImpl: f }), quota);

    const plain = new AiProviderError('openai', 'auth', 'bad key', { status: 401 });
    assert.equal(await explainAuthError(plain, { provider: 'openai', apiKey: 'sk-test', fetchImpl: f }), plain);
  });

  it('401 sur toutes les régions → message générique avec lien de la région courante', async () => {
    const f = fakeFetch({});
    const e = new AiProviderError('qwen', 'auth', 'invalid_api_key', { status: 401 });
    const out = await explainAuthError(e, { provider: 'qwen', apiKey: 'sk-nope', region: 'international', fetchImpl: f });
    assert.match(out.message, /propres à chaque région/);
    assert.match(out.message, /modelstudio\.console\.alibabacloud\.com\/ap-southeast-1/);
  });

  it('le message n\'expose jamais la clé', async () => {
    const f = fakeFetch({});
    const e = new AiProviderError('qwen', 'auth', 'invalid_api_key', { status: 401 });
    const out = await explainAuthError(e, { provider: 'qwen', apiKey: 'sk-SECRET-123', region: 'international', fetchImpl: f });
    assert.ok(!out.message.includes('SECRET'));
  });
});
