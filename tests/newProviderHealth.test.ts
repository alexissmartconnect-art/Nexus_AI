import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkNewProviderHealth } from '../server/ai/newProviderHealth';
import { normalizeVaultProviderId } from '../src/lib/vaultProvider';
import { readFileSync } from 'node:fs';

const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const fakeKey = 'secret-cle-de-test-12345';
const account = '0123456789abcdef0123456789abcdef';
describe('diagnostic des nouveaux fournisseurs', () => {
  it('conserve le bon fournisseur dans le coffre, même avec une clé inattendue', () => {
    for (const [input, expected] of [['IFM K2 Horizon','ifm'], ['Z.ai (GLM)','zai'], ['zhipu','zai'], ['Cloudflare Workers AI','cloudflare'], ['huggingface','huggingface'], ['OpenRouter GLM','openrouter']] as const) {
      assert.equal(normalizeVaultProviderId(input, 'sk-or-example'), expected);
    }
    assert.equal(normalizeVaultProviderId('inconnu'), 'other');
  });
  it('signale la clé absente, puis ne consomme pas de quota en automatique pour IFM et Z.ai', async () => {
    let calls = 0; const fetchImpl: typeof fetch = async () => { calls++; return json(200, {}); };
    for (const provider of ['ifm','zai'] as const) {
      assert.equal((await checkNewProviderHealth({ provider, fetchImpl })).status, 'no_key');
      const r = await checkNewProviderHealth({ provider, apiKey: fakeKey, fetchImpl });
      assert.equal(r.status, 'unreachable'); assert.match(r.error!, /quota/);
    }
    assert.equal(calls, 0);
  });
  it('teste IFM et Z.ai par une requête explicite avec le bon modèle et la bonne région', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchImpl: typeof fetch = async (url, init) => { calls.push({ url: String(url), init }); return json(200, { choices: [{ message: { content: 'ok' } }] }); };
    const ifm = await checkNewProviderHealth({ provider: 'ifm', apiKey: fakeKey, runInference: true, fetchImpl });
    const zai = await checkNewProviderHealth({ provider: 'zai', apiKey: fakeKey, region: 'china', runInference: true, fetchImpl });
    assert.equal(ifm.status, 'valid'); assert.equal(zai.status, 'valid');
    assert.equal(calls[0].url, 'https://api.ifm.ai/v1/chat/completions');
    assert.equal(calls[1].url, 'https://open.bigmodel.cn/api/paas/v4/chat/completions');
    assert.equal(JSON.parse(String(calls[0].init?.body)).model, 'IFM/K2-Horizon-375B-A23B');
    assert.equal(JSON.parse(String(calls[1].init?.body)).model, 'glm-4.7-flash');
    assert.equal((calls[0].init?.headers as Record<string,string>).Authorization, `Bearer ${fakeKey}`);
    assert.ok(!JSON.stringify([ifm,zai]).includes(fakeKey));
  });
  it('Cloudflare exige Account ID et vérifie la permission de lecture sans prétendre tester la génération', async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (url) => { calls.push(String(url)); return json(200, { success: true, result: [] }); };
    const missing = await checkNewProviderHealth({ provider: 'cloudflare', apiKey: fakeKey, fetchImpl });
    assert.equal(missing.status, 'unreachable'); assert.match(missing.error!, /Account ID/); assert.equal(calls.length, 0);
    const found = await checkNewProviderHealth({ provider: 'cloudflare', apiKey: fakeKey, cloudflareAccountId: account, fetchImpl });
    assert.equal(found.status, 'valid'); assert.match(found.message!, /permission Write ne sont pas vérifiés/);
    assert.equal(calls[0], `https://api.cloudflare.com/client/v4/accounts/${account}/ai/models/search?per_page=1`);
  });
  it('distingue rejet, quota, permissions, corps d’erreur et panne sans exposer la clé', async () => {
    for (const [code, expected] of [[401, 'invalid'], [403, 'unreachable'], [402, 'unreachable'], [429, 'unreachable'], [500, 'unreachable']] as const) {
      const r = await checkNewProviderHealth({ provider: 'zai', apiKey: fakeKey, runInference: true, fetchImpl: async () => json(code, { error: fakeKey }) });
      assert.equal(r.status, expected, `HTTP ${code}`); assert.ok(!JSON.stringify(r).includes(fakeKey));
    }
    const error = await checkNewProviderHealth({ provider: 'zai', apiKey: fakeKey, runInference: true, fetchImpl: async () => json(200, { error: { message: fakeKey } }) });
    assert.equal(error.status, 'unreachable'); assert.ok(!JSON.stringify(error).includes(fakeKey));
    const timeout = await checkNewProviderHealth({ provider: 'ifm', apiKey: fakeKey, runInference: true, fetchImpl: async () => { throw Error(fakeKey); } });
    assert.equal(timeout.status, 'unreachable'); assert.ok(!JSON.stringify(timeout).includes(fakeKey));
  });
  it('refuse les régions inconnues et identifiants malformés, sans envoyer de clé ailleurs', async () => {
    let calls = 0; const fetchImpl: typeof fetch = async () => { calls++; return json(200, {}); };
    assert.equal((await checkNewProviderHealth({ provider: 'zai', apiKey: fakeKey, runInference: true, region: 'https://evil.example', fetchImpl })).status, 'unreachable');
    assert.equal((await checkNewProviderHealth({ provider: 'cloudflare', apiKey: fakeKey, cloudflareAccountId: '../evil', fetchImpl })).status, 'unreachable');
    assert.equal(calls, 0);
  });
  it('la route principale transmet les régions du compte à l’orchestrateur', () => {
    const src = readFileSync('server/ai/routes.ts', 'utf8');
    const block = src.slice(src.indexOf('export async function handleRun'), src.indexOf('/** Déduit le fournisseur'));
    assert.match(block, /sanitizeProviderRegions\(accountCtx.settings.providerRegions\)/);
    assert.match(block, /accountCtx.settings.cloudflareApiToken/);
  });
});
