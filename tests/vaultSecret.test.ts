import { describe, test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Coffre de comptes : plus aucun secret codé en dur. Avant, sans
 * ACCOUNT_VAULT_SECRET ni APP_API_KEY, tout était chiffré avec la chaîne
 * publique 'nexus-local-account-vault-key-v1' (lisible dans le dépôt).
 * Nouveau comportement : un secret manquant ou trop court est auto-réparé
 * (secret long aléatoire généré et persisté à côté du coffre, .vault-secret),
 * et un coffre EXISTANT n'accepte que les secrets capables de le déchiffrer
 * (échec fermé, rien d'écrasé).
 */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-vault-secret-'));
process.env.ACCOUNT_VAULT_DIR = dir;
delete process.env.ACCOUNT_VAULT_SECRET;
delete process.env.APP_API_KEY;

const store = await import('../server/account/store.ts');
const { getVaultSecret, VaultUnreadableError, saveAccountState, getAccountState, clearAccountMemoryStoreForTests } = store;
after(() => fs.rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  clearAccountMemoryStoreForTests();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  delete process.env.ACCOUNT_VAULT_SECRET;
  delete process.env.APP_API_KEY;
  process.env.NODE_ENV = 'test';
});

describe('secret du coffre', () => {
  test('coffre neuf sans secret : auto-réparation (plus d’erreur « secret manquant »)', () => {
    process.env.NODE_ENV = 'production';
    const secret = getVaultSecret();
    assert.ok(secret.length >= 24, 'secret long (≥ 24 caractères)');
    assert.notEqual(secret, 'nexus-local-account-vault-key-v1', 'jamais la constante historique');
    saveAccountState('uid-prod', { apiKeys: [{ id: 'k', provider: 'openai', key: 'sk-secret-0123456789' } as never] });
    clearAccountMemoryStoreForTests(); // force la relecture depuis disque
    assert.equal(getAccountState('uid-prod').apiKeys.length, 1, 'le coffre est utilisable sans secret configuré');
    assert.equal(fs.readFileSync(path.join(dir, '.vault-secret'), 'utf8').trim(), secret, 'secret persisté à côté du coffre');
    process.env.NODE_ENV = 'test';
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

  test('APP_API_KEY n’est jamais utilisée comme secret du coffre ; ACCOUNT_VAULT_SECRET est lu tel quel (≥ 24 car.)', () => {
    process.env.APP_API_KEY = 'app-key-de-test-0123456789';
    assert.notEqual(getVaultSecret(), 'app-key-de-test-0123456789');
    process.env.ACCOUNT_VAULT_SECRET = 'vault-secret-01234567890123456789';
    assert.equal(getVaultSecret(), 'vault-secret-01234567890123456789');
  });

  test('coffre existant + secret court dans l’env : le secret hôte persisté gagne (auto-réparation)', () => {
    process.env.NODE_ENV = 'production';
    const host = getVaultSecret(); // coffre neuf : secret hôte généré et persisté
    saveAccountState('uid-short', { apiKeys: [{ id: 'k', provider: 'openai', key: 'sk-secret-0123456789' } as never] });
    assert.equal(getAccountState('uid-short').apiKeys.length, 1);
    process.env.ACCOUNT_VAULT_SECRET = '*KD@mgA@7KhQGfCgs^F2'; // type du mot de passe court de l’hôte (20 caractères)
    clearAccountMemoryStoreForTests();
    assert.notEqual(getVaultSecret(), '*KD@mgA@7KhQGfCgs^F2', 'le secret court ne peut pas ouvrir un coffre existant');
    assert.equal(getVaultSecret(), host, 'le secret hôte (capable de déchiffrer le coffre) est utilisé');
    clearAccountMemoryStoreForTests();
    assert.equal(getAccountState('uid-short').apiKeys.length, 1, 'relecture depuis disque avec le secret hôte');
    process.env.NODE_ENV = 'test';
  });

  test('coffre existant + secret changé (≥ 24 car.) sans secret hôte : erreur claire, rien d’écrasé', () => {
    process.env.ACCOUNT_VAULT_SECRET = 'secret-A-0123456789abcdef';
    saveAccountState('uid-b', { apiKeys: [{ id: 'k', provider: 'openai', key: 'sk-secret-0123456789' } as never] });
    clearAccountMemoryStoreForTests();
    assert.equal(getAccountState('uid-b').apiKeys.length, 1);
    fs.rmSync(path.join(dir, '.vault-secret'), { force: true }); // ici le secret venait de l’env : aucun secret hôte
    process.env.ACCOUNT_VAULT_SECRET = 'secret-B-complet-9876543210';
    clearAccountMemoryStoreForTests();
    assert.throws(() => getVaultSecret(), VaultUnreadableError);
    assert.throws(() => getAccountState('uid-b'), VaultUnreadableError, 'jamais « coffre vide » : erreur claire');
    const files = fs.readdirSync(dir).sort();
    assert.ok(files.includes('.vault-check'), 'le témoin du coffre est intact');
    assert.ok(files.some((f) => f.endsWith('.enc.json')), 'la donnée du compte est intacte');
  });
});

describe('réponse HTTP du coffre', () => {
  test('erreur de coffre : 503 avec le vrai message ; autre erreur : 500 avec son message', () => {
    const out: { status?: number; body?: Record<string, unknown> } = {};
    const res = {
      status(code: number) { out.status = code; return this; },
      json(body: Record<string, unknown>) { out.body = body; return this; },
    };
    store.sendVaultError(res as never, new store.VaultUnreadableError());
    assert.equal(out.status, 503);
    assert.equal(out.body?.ok, false);
    assert.equal(out.body?.code, 'VAULT_UNREADABLE');
    assert.match(String(out.body?.error), /déchiffré/);
    store.sendVaultError(res as never, new Error('disque plein'));
    assert.equal(out.status, 500);
    assert.match(String(out.body?.error), /disque plein/);
  });
});
