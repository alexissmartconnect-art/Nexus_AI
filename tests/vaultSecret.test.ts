import { describe, test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Coffre de comptes : plus aucun secret codé en dur. Avant, sans
 * ACCOUNT_VAULT_SECRET ni APP_API_KEY, tout était chiffré avec la chaîne
 * publique 'nexus-local-account-vault-key-v1' (lisible dans le dépôt).
 */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-vault-secret-'));
process.env.ACCOUNT_VAULT_DIR = dir;
delete process.env.ACCOUNT_VAULT_SECRET;
delete process.env.APP_API_KEY;

const store = await import('../server/account/store.ts');
const { getVaultSecret, VaultSecretMissingError, VaultUnreadableError, saveAccountState, getAccountState, clearAccountMemoryStoreForTests } = store;
after(() => fs.rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  clearAccountMemoryStoreForTests();
  delete process.env.ACCOUNT_VAULT_SECRET;
  delete process.env.APP_API_KEY;
  process.env.NODE_ENV = 'test';
});

describe('secret du coffre', () => {
  test('production sans secret : erreur explicite (pas de valeur par défaut)', () => {
    process.env.NODE_ENV = 'production';
    assert.throws(() => getVaultSecret(), (e: Error) => e instanceof VaultSecretMissingError && /ACCOUNT_VAULT_SECRET/.test(e.message));
    assert.throws(() => saveAccountState('uid-prod', { apiKeys: [{ id: 'k', provider: 'openai', key: 'sk-secret-0123456789' } as never] }), VaultSecretMissingError);
    assert.throws(() => getAccountState('uid-prod'), VaultSecretMissingError); // jamais « coffre vide » sans secret : erreur explicite
    process.env.NODE_ENV = 'test';
    assert.equal(getAccountState('uid-prod').apiKeys.length, 0, 'rien n’a été mémorisé après un refus');
  });

  test('le secret n’est jamais la constante historique', () => {
    const secret = getVaultSecret();
    assert.notEqual(secret, 'nexus-local-account-vault-key-v1');
    assert.ok(secret.length >= 32);
    assert.equal(getVaultSecret(), secret, 'stable entre deux appels');
    assert.equal(fs.readFileSync(path.join(dir, '.vault-secret'), 'utf8').trim(), secret);
  });

  test('un fichier chiffré avec l’ancienne clé publique n’est plus lisible (erreur claire, pas « coffre vide »)', () => {
    process.env.ACCOUNT_VAULT_SECRET = 'secret-de-test-0123456789abcdef';
    saveAccountState('uid-a', { apiKeys: [{ id: 'k', provider: 'openai', key: 'sk-secret-0123456789' } as never] });
    clearAccountMemoryStoreForTests();
    assert.equal(getAccountState('uid-a').apiKeys.length, 1);
    process.env.ACCOUNT_VAULT_SECRET = 'nexus-local-account-vault-key-v1';
    clearAccountMemoryStoreForTests();
    assert.throws(() => getAccountState('uid-a'), VaultUnreadableError);
  });

  test('APP_API_KEY n’est jamais utilisée comme secret du coffre ; ACCOUNT_VAULT_SECRET est lu tel quel', () => {
    process.env.APP_API_KEY = 'app-key-de-test-0123456789';
    assert.notEqual(getVaultSecret(), 'app-key-de-test-0123456789');
    process.env.ACCOUNT_VAULT_SECRET = 'vault-secret-0123456789';
    assert.equal(getVaultSecret(), 'vault-secret-0123456789');
  });
});

describe('réponse HTTP du coffre', () => {
  test('secret manquant : 503 avec le vrai message ; autre erreur : 500 avec son message', () => {
    const out: { status?: number; body?: Record<string, unknown> } = {};
    const res = {
      status(code: number) { out.status = code; return this; },
      json(body: Record<string, unknown>) { out.body = body; return this; },
    };
    store.sendVaultError(res as never, new VaultSecretMissingError());
    assert.equal(out.status, 503);
    assert.equal(out.body?.ok, false);
    assert.equal(out.body?.code, 'VAULT_SECRET_MISSING');
    assert.match(String(out.body?.error), /ACCOUNT_VAULT_SECRET/);
    store.sendVaultError(res as never, new Error('disque plein'));
    assert.equal(out.status, 500);
    assert.match(String(out.body?.error), /disque plein/);
  });
});
