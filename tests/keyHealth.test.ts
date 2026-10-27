import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretKeyHealth } from '../src/lib/keyHealthClient.ts';
import { checkDeepSeekBalance, looksMaskedSecret, withHealthStatus } from '../server/ai/keyHealth.ts';
import { encryptVault, decryptVault } from '../src/lib/googleDriveSync.ts';
import { normalizeAndMergeApiKeys, isPlaceholderSecret } from '../src/lib/accountState.ts';
import { mergeStoredApiKeys } from '../server/account/store.ts';

const jsonResp = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

describe('diagnostic de clé : « rejetée » seulement si le fournisseur refuse', () => {
  test('503 sans corps JSON (proxy / serveur indisponible) = non testée, pas « clé invalide »', () => {
    const v = interpretKeyHealth({ httpStatus: 503, data: null });
    assert.equal(v.state, 'not_tested');
    assert.equal(v.ok, false);
    assert.equal(v.latency, undefined, 'aucune latence inventée');
    assert.match(v.message, /non testée/);
    assert.match(v.message, /503/);
  });

  test('réseau coupé = non testée', () => {
    assert.equal(interpretKeyHealth({ networkError: 'Failed to fetch' }).state, 'not_tested');
  });

  test('401 de la barrière API (session) / 429 / 404 sans status = non testée', () => {
    assert.equal(interpretKeyHealth({ httpStatus: 401, data: { ok: false, code: 'AUTH_REQUIRED', error: 'Authentification requise.' } }).state, 'not_tested');
    assert.equal(interpretKeyHealth({ httpStatus: 429, data: { ok: false, code: 'RATE_LIMITED', error: 'Trop de requêtes.' } }).state, 'not_tested');
    assert.equal(interpretKeyHealth({ httpStatus: 404, data: { ok: false, code: 'API_NOT_FOUND', error: 'Route introuvable' } }).state, 'not_tested');
  });

  test('refus du fournisseur (status invalid) = rejetée, avec le message et la latence réels', () => {
    const v = interpretKeyHealth({ httpStatus: 200, data: { ok: false, status: 'invalid', error: 'Incorrect API key', latency: 212 } });
    assert.equal(v.state, 'rejected');
    assert.equal(v.latency, 212);
    assert.equal(v.message, 'Incorrect API key');
  });

  test('ancien serveur : 200 + ok:false + latence = rejetée', () => {
    assert.equal(interpretKeyHealth({ httpStatus: 200, data: { ok: false, error: 'Clé invalide', latency: 90 } }).state, 'rejected');
  });

  test('DeepSeek : clé valide mais solde insuffisant ≠ clé non prise en compte, avec suggestion OpenRouter', () => {
    const v = interpretKeyHealth({ httpStatus: 200, data: { ok: false, status: 'no_balance', suggestOpenRouter: true, error: 'Clé DeepSeek valide, mais solde insuffisant… OpenRouter' } });
    assert.equal(v.state, 'no_balance');
    assert.equal(v.suggestOpenRouter, true);
    assert.match(v.message, /valide/);
  });

  test('masque d’affichage et absence de clé ont leur propre état', () => {
    assert.equal(interpretKeyHealth({ httpStatus: 400, data: { ok: false, status: 'masked_key', error: 'masque' } }).state, 'masked');
    assert.equal(interpretKeyHealth({ httpStatus: 400, data: { ok: false, status: 'no_key', error: 'Aucune clé' } }).state, 'no_key');
  });

  test('valide', () => {
    const v = interpretKeyHealth({ httpStatus: 200, data: { ok: true, status: 'valid', latency: 120, message: 'ok' } });
    assert.deepEqual([v.state, v.ok, v.latency], ['valid', true, 120]);
  });
});

describe('route de test de clé : statuts explicites', () => {
  test('withHealthStatus', () => {
    const st = (code: number, body: Record<string, unknown>) => (withHealthStatus(code, body) as any).status;
    assert.equal(st(200, { ok: true }), 'valid');
    assert.equal(st(504, { ok: false, error: 'Délai', latency: 8000 }), 'unreachable');
    assert.equal(st(500, { ok: false, error: 'x' }), 'server_error');
    assert.equal(st(400, { ok: false, error: 'Aucune clé' }), 'no_key');
    assert.equal(st(200, { ok: false, error: 'Incorrect API key', latency: 10 }), 'invalid');
    assert.equal(st(200, { ok: false, error: 'Insufficient Balance', latency: 10 }), 'no_balance');
    assert.equal(st(200, { ok: false, status: 'masked_key' }), 'masked_key', 'un statut déjà présent est conservé');
  });

  test('looksMaskedSecret', () => {
    assert.equal(looksMaskedSecret('sk-c••••••••••••4735'), true);
    assert.equal(looksMaskedSecret('****1234'), true);
    assert.equal(looksMaskedSecret('…a1b2'), true);
    assert.equal(looksMaskedSecret('sk-dummy-0123456789abcdef'), false);
    assert.equal(looksMaskedSecret(''), false);
  });
});

describe('DeepSeek : /user/balance (lecture seule, gratuit)', () => {
  const base = 'https://api.deepseek.test';
  test('is_available:false = solde insuffisant', async () => {
    const f = async (url: string) => { assert.equal(url, `${base}/user/balance`); return jsonResp(200, { is_available: false, balance_infos: [{ currency: 'CNY', total_balance: '0.00' }] }); };
    assert.equal((await checkDeepSeekBalance(base, 'sk-dummy', f)).status, 'no_balance');
  });
  test('402 = solde insuffisant', async () => {
    assert.equal((await checkDeepSeekBalance(base, 'sk-dummy', async () => jsonResp(402, {}))).status, 'no_balance');
  });
  test('solde positif = ok', async () => {
    const r = await checkDeepSeekBalance(base, 'sk-dummy', async () => jsonResp(200, { is_available: true, balance_infos: [{ currency: 'USD', total_balance: '4.20' }] }));
    assert.equal(r.status, 'ok');
  });
  test('réponse inattendue / erreur réseau = inconnu (jamais « solde nul » sans preuve)', async () => {
    assert.equal((await checkDeepSeekBalance(base, 'sk-dummy', async () => jsonResp(500, {}))).status, 'unknown');
    assert.equal((await checkDeepSeekBalance(base, 'sk-dummy', async () => { throw new Error('boom'); })).status, 'unknown');
    assert.equal((await checkDeepSeekBalance(base, 'sk-dummy', async () => jsonResp(200, { hello: 1 }))).status, 'unknown');
  });
});

describe('sauvegarde .enc : aller-retour et clés masquées', () => {
  const keys = [
    { id: 'k_deepseek', provider: 'deepseek', service: 'DeepSeek', key: 'sk-dummy-deepseek-0001', createdAt: '2026-10-26' },
    { id: 'k_openrouter', provider: 'openrouter', service: 'OpenRouter', key: 'sk-or-v1-dummy0000000000000001', createdAt: '2026-10-26' },
  ] as any[];

  test('chiffrement/déchiffrement : clés identiques, indépendant d’ACCOUNT_VAULT_SECRET (mot de passe utilisateur)', async () => {
    delete process.env.ACCOUNT_VAULT_SECRET;
    const enc = await encryptVault(keys, 'mot-de-passe-test');
    const back = await decryptVault(enc, 'mot-de-passe-test');
    assert.deepEqual(back.map((k) => [k.provider, k.key]), keys.map((k) => [k.provider, k.key]));
    await assert.rejects(() => decryptVault(enc, 'autre'), /Mot de passe incorrect/);
  });

  test('une valeur masquée est un « placeholder » : elle n’écrase jamais une vraie clé (client)', () => {
    assert.equal(isPlaceholderSecret('sk-d••••••••••••0001'), true);
    const merged = normalizeAndMergeApiKeys([], keys, [{ id: 'k_deepseek', provider: 'deepseek', service: 'DeepSeek', key: 'sk-d••••••••••••0001', createdAt: 'x' } as any]);
    assert.equal(merged.find((k) => k.provider === 'deepseek')!.key, 'sk-dummy-deepseek-0001');
  });

  test('une valeur masquée n’écrase jamais une vraie clé (coffre serveur)', () => {
    const merged = mergeStoredApiKeys(keys, [{ id: 'k_deepseek', provider: 'deepseek', key: 'sk-d••••••••••••0001' } as any], false);
    assert.equal(merged.find((k) => k.provider === 'deepseek')!.key, 'sk-dummy-deepseek-0001');
  });
});
