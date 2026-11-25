import { describe, test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Coffre par compte (BYOK) : isolation A/B, secret, permissions, migration.
 * Mode PRODUCTION pour toute la suite : c'est là que l'hébergement mutualisé est exposé.
 */
const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-vault-iso-')), 'accounts');
process.env.NODE_ENV = 'production';
process.env.ACCOUNT_VAULT_DIR = dir;
const SECRET = 'secret-de-coffre-de-test-0123456789abcdef';
process.env.ACCOUNT_VAULT_SECRET = SECRET;
delete process.env.APP_API_KEY;

const store = await import('../server/account/store.ts');
const { saveAccountState, getAccountState, deleteAccountState, getAccountApiKeysMap, clearAccountMemoryStoreForTests, VaultUnreadableError } = store;

after(() => fs.rmSync(path.dirname(dir), { recursive: true, force: true }));
beforeEach(() => {
  clearAccountMemoryStoreForTests();
  fs.rmSync(dir, { recursive: true, force: true });
  process.env.ACCOUNT_VAULT_SECRET = SECRET;
  process.env.NODE_ENV = 'production';
});

const KEY_A = 'sk-or-v1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const KEY_B = 'sk-or-v1-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const keyItem = (id: string, provider: string, key: string) => ({ id, provider, key }) as never;
const files = () => fs.readdirSync(dir).filter((f) => f.endsWith('.enc.json'));

describe('isolation A/B du coffre', () => {
  test('chaque compte ne lit que ses clés, y compris après rechargement depuis le disque', () => {
    saveAccountState('uid-A', { apiKeys: [keyItem('k', 'openrouter', KEY_A)], settings: { zeroRetentionEnabled: true } });
    saveAccountState('uid-B', { apiKeys: [keyItem('k', 'openrouter', KEY_B)] });
    for (const reload of [false, true]) {
      if (reload) clearAccountMemoryStoreForTests();
      assert.equal(getAccountApiKeysMap('uid-A').openrouter, KEY_A);
      assert.equal(getAccountApiKeysMap('uid-B').openrouter, KEY_B);
      assert.equal(getAccountState('uid-B').settings.zeroRetentionEnabled, undefined, 'les réglages de A n’apparaissent pas chez B');
      assert.equal(getAccountApiKeysMap('uid-C').openrouter, undefined, 'un compte inconnu n’hérite de rien');
    }
  });

  test('muter l’objet renvoyé ne modifie pas le coffre (pas d’alias mémoire entre appels)', () => {
    saveAccountState('uid-A', { apiKeys: [keyItem('k', 'openrouter', KEY_A)] });
    const first = getAccountState('uid-A');
    first.apiKeys[0].key = 'sk-falsifie-0123456789';
    first.apiKeys.push(keyItem('x', 'openai', 'sk-injecte-0123456789'));
    const second = getAccountState('uid-A');
    assert.equal(second.apiKeys.length, 1);
    assert.equal(second.apiKeys[0].key, KEY_A);
  });

  test('le fichier d’un compte ne se déchiffre pas sous l’uid d’un autre (copie de fichier)', () => {
    saveAccountState('uid-A', { apiKeys: [keyItem('k', 'openrouter', KEY_A)] });
    saveAccountState('uid-B', { apiKeys: [keyItem('k', 'openrouter', KEY_B)] });
    const nameOf = (uid: string) => `${crypto.createHmac('sha256', SECRET).update(`nexus-vault-file:${uid}`).digest('hex')}.enc.json`;
    const nameA = nameOf('uid-A');
    const nameB = nameOf('uid-B');
    fs.copyFileSync(path.join(dir, nameA), path.join(dir, nameB));
    clearAccountMemoryStoreForTests();
    let leaked: string | undefined;
    try { leaked = getAccountApiKeysMap('uid-B').openrouter; } catch { /* attendu */ }
    assert.notEqual(leaked, KEY_A, 'B ne doit jamais récupérer les clés de A');
    assert.throws(() => getAccountState('uid-B'), VaultUnreadableError);
  });

  test('aucune clé en clair dans les fichiers du coffre', () => {
    saveAccountState('uid-A', { apiKeys: [keyItem('k', 'openrouter', KEY_A)] });
    for (const f of files()) {
      const raw = fs.readFileSync(path.join(dir, f), 'utf8');
      assert.ok(!raw.includes(KEY_A) && !raw.includes('uid-A') && !raw.includes('openrouter'));
    }
  });
});

describe('nom de fichier, traversée de chemin, permissions', () => {
  test('nom = HMAC(secret, uid) : non prédictible depuis l’uid seul, stable avec le même secret', () => {
    saveAccountState('uid-A', { apiKeys: [keyItem('k', 'openrouter', KEY_A)] });
    const [name] = files();
    assert.match(name, /^[0-9a-f]{64}\.enc\.json$/);
    const sha = crypto.createHash('sha256').update('uid-A').digest('hex');
    assert.notEqual(name, `${sha}.enc.json`, 'l’ancien nom sha256(uid) est devinable : abandonné');
    const hmac = crypto.createHmac('sha256', SECRET).update('nexus-vault-file:uid-A').digest('hex');
    assert.equal(name, `${hmac}.enc.json`);
  });

  test('uid hostile (../, séparateurs, nul) : refusé ou confiné, jamais d’écriture hors du dossier du coffre', () => {
    const outside = path.join(path.dirname(dir), 'evil');
    fs.mkdirSync(outside, { recursive: true });
    for (const uid of ['../evil/x', '..\\..\\evil', 'a/../../evil', '/etc/passwd', 'x\u0000y', '']) {
      try { saveAccountState(uid, { apiKeys: [keyItem('k', 'openai', 'sk-test-0123456789abcdef')] }); } catch { /* refus accepté */ }
    }
    assert.deepEqual(fs.readdirSync(outside), [], 'rien n’a été écrit hors du coffre');
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) assert.match(f, /^([0-9a-f]{64}\.enc\.json|\.vault-check|\.vault-secret)$/);
  });

  test('permissions restrictives : dossier 0700, fichiers 0600 (hors Windows)', { skip: process.platform === 'win32' }, () => {
    saveAccountState('uid-A', { apiKeys: [keyItem('k', 'openrouter', KEY_A)] });
    assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
    for (const f of files()) assert.equal(fs.statSync(path.join(dir, f)).mode & 0o777, 0o600);
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), [], 'pas de fichier temporaire résiduel');
  });

  test('suppression : supprime le coffre du compte et laisse celui des autres', () => {
    saveAccountState('uid-A', { apiKeys: [keyItem('k', 'openrouter', KEY_A)] });
    saveAccountState('uid-B', { apiKeys: [keyItem('k', 'openrouter', KEY_B)] });
    assert.equal(deleteAccountState('uid-A'), true);
    clearAccountMemoryStoreForTests();
    assert.equal(getAccountApiKeysMap('uid-A').openrouter, undefined);
    assert.equal(getAccountApiKeysMap('uid-B').openrouter, KEY_B);
  });
});

describe('secret du coffre', () => {
  test('secret changé : erreur claire (VaultUnreadableError), rien n’est écrasé, l’ancien secret récupère tout', () => {
    saveAccountState('uid-A', { apiKeys: [keyItem('k', 'openrouter', KEY_A)] });
    const before = files().map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]);
    process.env.ACCOUNT_VAULT_SECRET = 'un-tout-autre-secret-0123456789abcdef';
    clearAccountMemoryStoreForTests();
    assert.throws(() => getAccountState('uid-A'), (e: Error) => e instanceof VaultUnreadableError && /ACCOUNT_VAULT_SECRET a changé/.test(e.message));
    // Écrire avec le mauvais secret ne doit pas non plus détruire l'ancien coffre.
    try { saveAccountState('uid-A', { apiKeys: [keyItem('n', 'openai', 'sk-nouveau-0123456789')] }); } catch { /* refus attendu ou nouveau fichier distinct */ }
    for (const [f, content] of before) assert.equal(fs.readFileSync(path.join(dir, f), 'utf8'), content, 'ancien fichier intact');
    process.env.ACCOUNT_VAULT_SECRET = SECRET;
    clearAccountMemoryStoreForTests();
    assert.equal(getAccountApiKeysMap('uid-A').openrouter, KEY_A);
  });

  test('fichier falsifié (tag GCM invalide) : illisible, jamais « vide »', () => {
    saveAccountState('uid-A', { apiKeys: [keyItem('k', 'openrouter', KEY_A)] });
    const file = path.join(dir, files()[0]);
    const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
    payload.ciphertext = Buffer.from('falsifie' + payload.ciphertext).toString('base64');
    fs.writeFileSync(file, JSON.stringify(payload));
    clearAccountMemoryStoreForTests();
    assert.throws(() => getAccountState('uid-A'), VaultUnreadableError);
  });

  test('production : secret absent ou trop court → auto-réparé (APP_API_KEY ne le remplace jamais)', () => {
    delete process.env.ACCOUNT_VAULT_SECRET;
    process.env.APP_API_KEY = 'app-key-de-test-0123456789-0123456789';
    const secret = store.getVaultSecret();
    assert.notEqual(secret, 'app-key-de-test-0123456789-0123456789', 'APP_API_KEY ne remplace jamais le secret du coffre');
    assert.ok(secret.length >= 24, 'secret long auto-généré (plus d’erreur « secret manquant »)');
    assert.equal(fs.readFileSync(path.join(dir, '.vault-secret'), 'utf8').trim(), secret, 'persisté à côté du coffre');
    process.env.ACCOUNT_VAULT_SECRET = 'trop-court-123';
    clearAccountMemoryStoreForTests();
    assert.equal(store.getVaultSecret(), secret, 'le secret court est ignoré : le secret persisté est relu');
    delete process.env.APP_API_KEY;
  });

  test('NODE_ENV absent = production : secret auto-généré et persisté (plus d’erreur 503)', () => {
    delete process.env.NODE_ENV;
    delete process.env.ACCOUNT_VAULT_SECRET;
    const secret = store.getVaultSecret();
    assert.ok(secret.length >= 24);
    assert.ok(fs.existsSync(path.join(dir, '.vault-secret')), 'secret persisté');
    process.env.NODE_ENV = 'production';
  });
});

describe('migration depuis le format v1 (scrypt, sha256(uid))', () => {
  test('lit un ancien fichier, le réécrit en v2 sous un nom HMAC, supprime l’ancien', () => {
    const uid = 'uid-legacy';
    const record = { uid, updatedAt: '2025-01-01T00:00:00.000Z', apiKeys: [{ id: 'k', provider: 'openrouter', key: KEY_A }], settings: {} };
    const key = crypto.scryptSync(SECRET, `nexus-account-vault:${uid}`, 32);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(record), 'utf8'), cipher.final()]);
    fs.mkdirSync(dir, { recursive: true });
    const legacy = path.join(dir, `${crypto.createHash('sha256').update(uid).digest('hex')}.enc.json`);
    fs.writeFileSync(legacy, JSON.stringify({ iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') }));
    assert.equal(getAccountApiKeysMap(uid).openrouter, KEY_A);
    assert.ok(!fs.existsSync(legacy), 'ancien fichier supprimé');
    clearAccountMemoryStoreForTests();
    assert.equal(getAccountApiKeysMap(uid).openrouter, KEY_A, 'relisible depuis le fichier v2');
  });
});
