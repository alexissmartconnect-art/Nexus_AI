import { test, describe } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { getUserStorageKey, getUserApiKeyStorageKey, shouldClearGuestSessionOnUnauth } from '../src/lib/userStorageKeys.js';
import { sanitizeForFirestore } from '../src/lib/firebase.js';

describe('Cloud Sessions & User Isolation Test Suite', () => {
  test('User storage keys are strictly isolated and partition-proof', () => {
    const userA = 'uid_user_alpha_123';
    const userB = 'uid_user_beta_456';

    const keyUserA = getUserStorageKey(userA, 'conversations');
    const keyUserB = getUserStorageKey(userB, 'conversations');
    const keyUnauth = getUserStorageKey(null, 'conversations');

    assert.strictEqual(keyUserA, 'cockpit_usr_uid_user_alpha_123_conversations');
    assert.strictEqual(keyUserB, 'cockpit_usr_uid_user_beta_456_conversations');
    assert.strictEqual(keyUnauth, 'cockpit_session_unauth_conversations');

    // Crucial: Must be totally disjoint keys
    assert.notStrictEqual(keyUserA, keyUserB);
    assert.notStrictEqual(keyUserA, keyUnauth);
    assert.notStrictEqual(keyUserB, keyUnauth);
  });

  test('User API key vaults are strictly isolated per UID', () => {
    const userA = 'uid_user_alpha_123';
    const userB = 'uid_user_beta_456';

    const vaultA = getUserApiKeyStorageKey(userA);
    const vaultB = getUserApiKeyStorageKey(userB);
    const vaultUnauth = getUserApiKeyStorageKey(null);

    assert.strictEqual(vaultA, 'cockpit_api_keys_usr_uid_user_alpha_123');
    assert.strictEqual(vaultB, 'cockpit_api_keys_usr_uid_user_beta_456');
    assert.strictEqual(vaultUnauth, 'cockpit_api_keys_unauth');

    assert.notStrictEqual(vaultA, vaultB);
    assert.notStrictEqual(vaultA, vaultUnauth);
  });

  test('sanitizeForFirestore eliminates undefined fields that would reject Cloud writes', () => {
    const rawData = {
      id: 'conv_123',
      title: 'Session Test Cloud',
      validValue: 'ok',
      badUndefined: undefined,
      nested: {
        clean: 123,
        dirtyUndefined: undefined,
      },
      arrayWithUndefined: ['item1', undefined, 'item2'],
    };

    const sanitized = sanitizeForFirestore(rawData);

    assert.strictEqual(sanitized.id, 'conv_123');
    assert.strictEqual(sanitized.title, 'Session Test Cloud');
    assert.strictEqual(sanitized.validValue, 'ok');
    // Undefined properties are omitted from objects for Firestore compatibility
    assert.strictEqual('badUndefined' in sanitized, false);
    assert.strictEqual('dirtyUndefined' in sanitized.nested, false);
    // Undefined array items are replaced by null
    assert.strictEqual(sanitized.arrayWithUndefined[1], null);
  });

  test('Firebase configuration contains all required parameters for Cloud Firestore', () => {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    assert.ok(fs.existsSync(configPath), 'firebase-applet-config.json must exist');

    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.ok(config.projectId && config.projectId.length > 0, 'projectId must be defined');
    assert.ok(config.apiKey && config.apiKey.length > 0, 'apiKey must be defined');
    assert.ok(config.authDomain && config.authDomain.length > 0, 'authDomain must be defined');
    assert.ok(config.appId && config.appId.length > 0, 'appId must be defined');
  });

  test('Firestore security rules strictly isolate conversations and API keys to owner only', () => {
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    assert.ok(fs.existsSync(rulesPath), 'firestore.rules must exist');

    const rules = fs.readFileSync(rulesPath, 'utf8');

    // Verify sub-collections require isOwner(userId)
    assert.ok(
      rules.includes('match /conversations/{convId} {\n        allow read, write: if isOwner(userId);'),
      'Conversations sub-collection must strictly require isOwner(userId)'
    );

    assert.ok(
      rules.includes('match /apiKeys/{keyId} {\n        allow read, write: if isOwner(userId);'),
      'apiKeys sub-collection must strictly require isOwner(userId)'
    );

    // Verify admin CANNOT bypass subcollection privacy
    const lines = rules.split('\n');
    let insideSubcollections = false;
    for (const line of lines) {
      if (line.includes('match /apiKeys/{keyId}') || line.includes('match /conversations/{convId}')) {
        insideSubcollections = true;
      }
      if (insideSubcollections && line.includes('isAdmin()')) {
        assert.fail('Admins must NOT have access to read or write private user apiKeys or conversations sub-collections!');
      }
      if (line.includes('match /{allChildren=**}')) {
        insideSubcollections = false;
      }
    }
  });
});

  test('shouldClearGuestSessionOnUnauth ne vide pas le coffre invité au premier chargement', () => {
    assert.strictEqual(shouldClearGuestSessionOnUnauth(false), false);
    assert.strictEqual(shouldClearGuestSessionOnUnauth(true), true);
  });
