import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnvText, candidateKeys, candidateKeysFrom, normalizeSecretValue, SMOKE_KEY_VARIABLES } from '../scripts/lib/secretsEnv.mjs';
import { probeKey } from '../scripts/lib/keyProbes.mjs';
import { checkGeminiGeneration } from '../server/ai/geminiKeyCheck';
import { checkFalKey } from '../server/ai/falKeyCheck';
import { checkNewProviderHealth } from '../server/ai/newProviderHealth';
import { resetRegionDiagnosisCache } from '../server/ai/regionDiagnosis';
import { withHealthStatus } from '../server/ai/keyHealth';
import { classifyHttpFailure, extractErrorMessage, maskEchoedKey } from '../server/ai/adapters/common';
import { cooldownPlan } from '../server/ai/freeTier';
import { AiProviderError } from '../server/ai/types';
import { classifyProviderBillingError } from '../src/lib/providerBillingErrors';
import { normalizeVaultProviderId } from '../src/lib/vaultProvider';
import { interpretKeyHealth } from '../src/lib/keyHealthClient';
import { resolveProviderApiBase, listProviderRegions } from '../src/lib/providerUrls';
import { redactSecrets } from '../server/security/redact';

const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

describe('fichier de secrets du test réel', () => {
  it('nettoie BOM, CRLF, export, guillemets, Bearer, commentaire et caractères invisibles', () => {
    const text = '\uFEFFIFM_API_KEY=abc123\r\nexport ZAI_API_KEY="id.secret"\r\nOPENROUTER_API_KEY=Bearer sk-or-v1-xyz  # ancienne\r\nGEMINI_API_KEY_PAID=\u200BAQ.test\u00A0\r\n# COMMENT=1\r\n';
    const env = parseEnvText(text);
    assert.equal(env.IFM_API_KEY, 'abc123');
    assert.equal(env.ZAI_API_KEY, 'id.secret');
    assert.equal(env.OPENROUTER_API_KEY, 'sk-or-v1-xyz');
    assert.equal(env.GEMINI_API_KEY_PAID, 'AQ.test');
    assert.equal(env.COMMENT, undefined);
  });
  it('garde un « # » collé à la clé', () => {
    assert.equal(normalizeSecretValue('ab#cd'), 'ab#cd');
  });
  it('essaie les variantes dans l’ordre, sans tester deux fois la même valeur', () => {
    const c = candidateKeys({ OPENROUTER_API_KEY_NEW: 'a', OPENROUTER_API_KEY: 'a', X: 'b' }, ['OPENROUTER_API_KEY_NEW', 'OPENROUTER_API_KEY']);
    assert.deepEqual(c.map((x: any) => x.name), ['OPENROUTER_API_KEY_NEW']);
    assert.deepEqual(candidateKeys({ OPENROUTER_API_KEY: 'b' }, SMOKE_KEY_VARIABLES.openrouter).map((x: any) => x.name), ['OPENROUTER_API_KEY']);
  });
  it('essaie les secrets injectés avant le fichier, sans doublon', () => {
    const c = candidateKeysFrom([{ label: 'secret injecté', values: { GEMINI_API_KEY: 'neuf' } }, { label: 'fichier', values: { GEMINI_API_KEY_PAID: 'vieux', GEMINI_API_KEY: 'neuf' } }], SMOKE_KEY_VARIABLES.gemini);
    assert.deepEqual(c.map((x: any) => `${x.source}:${x.name}`), ['secret injecté:GEMINI_API_KEY', 'fichier:GEMINI_API_KEY_PAID']);
  });
  it('lit la clé Gemini payante en premier', () => {
    assert.equal(SMOKE_KEY_VARIABLES.gemini[0], 'GEMINI_API_KEY_PAID');
  });
});

describe('vérification minimale des clés chez le fournisseur', () => {
  it('Z.ai : trouve la clé sur le GLM Coding Plan quand International la refuse', async () => {
    const seen: string[] = [];
    const f = async (url: string) => {
      seen.push(url);
      if (url.startsWith('https://api.z.ai/api/coding/')) return json(200, { choices: [{ message: { content: 'OK' } }] });
      return json(401, { error: { code: '1000', message: 'auth' } });
    };
    const v: any = await probeKey('zai', 'k', { fetchImpl: f as any });
    assert.equal(v.state, 'ok');
    assert.equal(v.region, 'coding');
    assert.equal(seen.length, 2);
  });
  it('Z.ai : refusée partout = clé refusée (pas un problème de région)', async () => {
    const f = async () => json(401, { error: { code: '1000' } });
    const v: any = await probeKey('zai', 'k', { fetchImpl: f as any });
    assert.equal(v.state, 'rejected');
    assert.equal(v.tried.length, 3);
  });
  it('OpenRouter « User not found » = clé refusée', async () => {
    const v = await probeKey('openrouter', 'k', { fetchImpl: (async () => json(401, { error: { message: 'User not found.', code: 401 } })) as any });
    assert.equal(v.state, 'rejected');
  });
});

describe('clé Gemini payante', () => {
  it('plafond de dépenses atteint : clé payante valide mais bloquée, lien ai.studio/spend', async () => {
    const f = async () => json(429, { error: { code: 429, message: 'Your project has exceeded its monthly spending cap. Please go to AI Studio at https://ai.studio/spend', status: 'RESOURCE_EXHAUSTED' } });
    const g = await checkGeminiGeneration('k', f);
    assert.equal(g.state, 'spend_cap');
    assert.equal(g.tier, 'paid');
    assert.match(g.message, /ai\.studio\/spend/);
  });
  it('quota FreeTier : dit que c’est le palier gratuit', async () => {
    const f = async () => json(429, { error: { code: 429, message: 'Quota exceeded', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } });
    const g = await checkGeminiGeneration('k', f);
    assert.equal(g.state, 'quota');
    assert.equal(g.tier, 'free');
  });
  it('génération OK : ne devine pas le palier', async () => {
    const g = await checkGeminiGeneration('k', async () => json(200, { candidates: [] }));
    assert.equal(g.state, 'ok');
    assert.equal(g.tier, undefined);
  });
  it('l’orchestrateur classe le plafond comme crédit, et met toute la clé en pause', () => {
    const err = classifyHttpFailure({ provider: 'gemini' }, 429, 'Your project has exceeded its monthly spending cap.', {});
    assert.equal(err.kind, 'credit');
    assert.match(err.message, /plafond de dépenses/);
    assert.equal(cooldownPlan(err)?.scope, 'account');
    const normal = new AiProviderError('gemini', 'credit', 'gemini : crédit épuisé (HTTP 429).', { status: 429 });
    assert.equal(cooldownPlan(normal)?.scope, 'model');
  });
  it('message client : plafond ≠ crédits prépayés', () => {
    const c = classifyProviderBillingError(new Error('{"error":{"code":429,"message":"Your project has exceeded its monthly spending cap."}}'), 'gemini');
    assert.equal(c.code, 'GEMINI_SPEND_CAP');
    assert.equal(c.actionUrl, 'https://ai.studio/spend');
  });
});

describe('page Clés : statuts justes', () => {
  it('le mot « solde » dans NOTRE message ne donne plus « solde insuffisant »', () => {
    const b: any = withHealthStatus(200, { ok: false, error: 'Clé rejetée. Astuce : passerelle serveur active (27 $ de solde).' });
    assert.equal(b.status, 'invalid');
    const n: any = withHealthStatus(200, { ok: false, error: 'HTTP 402 Payment Required' });
    assert.equal(n.status, 'no_balance');
  });
  it('config_missing = non testée, jamais refusée', () => {
    assert.equal(interpretKeyHealth({ httpStatus: 200, data: { ok: false, status: 'config_missing', error: 'Account ID manquant' } }).state, 'not_tested');
  });
  it('fal.ai a son propre test (plus jamais testé comme OpenRouter)', async () => {
    assert.equal(normalizeVaultProviderId('fal.ai (Images & Vidéo)'), 'fal');
    const bad = await checkFalKey({ key: 'abcdefgh-1234:secretsecret', fetchImpl: async () => json(401, { detail: 'no' }) });
    assert.equal(bad.body.status, 'invalid');
    const fmt = await checkFalKey({ key: 'pas-de-deux-points', fetchImpl: async () => json(200, {}) });
    assert.equal(fmt.body.status, 'config_missing');
    const ok = await checkFalKey({ key: 'abcdefgh-1234:secretsecret', fetchImpl: async (u: string) => (u.includes('/billing') ? json(403, {}) : json(200, { models: [] })) });
    assert.equal(ok.body.status, 'valid');
  });
});

describe('Z.ai : région GLM Coding Plan', () => {
  it('existe dans le registre et pointe sur l’endpoint coding', () => {
    assert.ok(listProviderRegions('zai').some((r) => r.id === 'coding'));
    assert.equal(resolveProviderApiBase('zai', 'coding'), 'https://api.z.ai/api/coding/paas/v4');
  });
  it('le diagnostic accepte la région coding et dit où la clé marche après un 401', async () => {
    resetRegionDiagnosisCache();
    const f = async (url: string) => {
      if (url === 'https://api.z.ai/api/coding/paas/v4/models') return json(200, { data: [] });
      return json(401, { error: { code: '1000' } });
    };
    const r = await checkNewProviderHealth({ provider: 'zai', apiKey: 'k', region: 'international', runInference: true, fetchImpl: f as any });
    assert.equal(r.status, 'unreachable');
    assert.match(r.error || '', /GLM Coding Plan/);
    const coding = await checkNewProviderHealth({ provider: 'zai', apiKey: 'k', region: 'coding', runInference: true, fetchImpl: (async () => json(200, { choices: [{ message: { content: 'OK' } }] })) as any });
    assert.equal(coding.ok, true);
  });
  it('solde 1113 sur l’endpoint standard : propose le Coding Plan', async () => {
    const r = await checkNewProviderHealth({ provider: 'zai', apiKey: 'k', region: 'international', runInference: true, fetchImpl: (async () => json(429, { error: { code: '1113', message: 'Insufficient balance' } })) as any });
    assert.match(r.error || '', /Coding Plan/);
  });
});

describe('aucun morceau de clé recopié par un fournisseur', () => {
  it('masque « Incorrect API key provided: … »', () => {
    const raw = JSON.stringify({ error: { message: 'Incorrect API key provided: IFM-v1_x********abcd. You can find your API key at https://ifm.ai.' } });
    const m = extractErrorMessage(raw);
    assert.ok(!m.includes('abcd'));
    assert.match(maskEchoedKey('Incorrect API key provided: sk-12****ab'), /\[clé masquée\]/);
    assert.ok(!redactSecrets('Incorrect API key provided: sk-12****ab').includes('ab'));
  });
});
