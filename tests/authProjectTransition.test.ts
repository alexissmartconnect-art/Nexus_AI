import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

// Reproduit l'hébergeur : variable restée sur l'ANCIEN projet après la bascule AI LAPTEK.
process.env.FIREBASE_PROJECT_ID = 'gen-lang-client-0700027566';
const { verifyFirebaseIdToken } = await import('../server/middleware/auth.ts');
const { copyUidScopedStorage, migrateLocalDataToNewUid } = await import('../src/lib/uidMigration.ts');

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const certs = { k1: publicKey };
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
function token(aud: string, iss = `https://securetoken.google.com/${aud}`) {
  const h = b64({ alg: 'RS256', kid: 'k1' });
  const p = b64({ aud, iss, sub: 'uid-1234567', iat: now(), exp: now() + 3600, email: 'a@b.c', firebase: { sign_in_provider: 'google.com' } });
  return `${h}.${p}.${crypto.sign('RSA-SHA256', Buffer.from(`${h}.${p}`), privateKey).toString('base64url')}`;
}

describe('transition de projet Firebase', () => {
  test('jeton du NOUVEAU projet accepté même si FIREBASE_PROJECT_ID pointe encore l’ancien', async () => {
    assert.ok(await verifyFirebaseIdToken(token('project-441137dc-d838-4c7b-88c'), { certs }));
  });
  test('jeton de l’ancien projet toujours accepté (sessions ouvertes avant la bascule)', async () => {
    assert.ok(await verifyFirebaseIdToken(token('gen-lang-client-0700027566'), { certs }));
  });
  test('projet inconnu ou émetteur incohérent : refusé', async () => {
    assert.equal(await verifyFirebaseIdToken(token('autre-projet'), { certs }), null);
    assert.equal(await verifyFirebaseIdToken(token('project-441137dc-d838-4c7b-88c', 'https://securetoken.google.com/gen-lang-client-0700027566'), { certs }), null);
  });
  test('projectId explicite reste strict', async () => {
    assert.equal(await verifyFirebaseIdToken(token('gen-lang-client-0700027566'), { certs, projectId: 'project-441137dc-d838-4c7b-88c' }), null);
  });
});

function mem(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  };
}

describe('reprise des données locales après changement d’uid', () => {
  const OLD = 'oldUidAAAAAAAAAAAAAAAAAAAAAA';
  const NEW = 'newUidBBBBBBBBBBBBBBBBBBBBBB';
  test('copie sans écraser ni supprimer', () => {
    const s = mem({ [`cockpit_api_keys_usr_${OLD}`]: '[{"k":1}]', [`nexus.calibreurFormat:${OLD}`]: 'wan-3.0', [`notes_${NEW}`]: 'neuf', [`notes_${OLD}`]: 'vieux', autre: 'x' });
    assert.equal(copyUidScopedStorage(s, OLD, NEW), 2);
    assert.equal(s.getItem(`cockpit_api_keys_usr_${NEW}`), '[{"k":1}]');
    assert.equal(s.getItem(`notes_${NEW}`), 'neuf');
    assert.equal(s.getItem(`cockpit_api_keys_usr_${OLD}`), '[{"k":1}]');
  });
  test('uniquement pour le même e-mail (session de l’ancien projet), idempotent', async () => {
    const s = mem({ [`cockpit_api_keys_usr_${OLD}`]: 'K' });
    assert.deepEqual(await migrateLocalDataToNewUid(s, { uid: NEW, email: 'Alex@x.fr' }, [{ uid: OLD, email: 'autre@x.fr' }]), []);
    assert.equal(s.getItem(`cockpit_api_keys_usr_${NEW}`), null);
    assert.deepEqual(await migrateLocalDataToNewUid(s, { uid: NEW, email: 'Alex@x.fr' }, [{ uid: OLD, email: 'alex@x.fr' }]), [OLD]);
    assert.equal(s.getItem(`cockpit_api_keys_usr_${NEW}`), 'K');
    assert.deepEqual(await migrateLocalDataToNewUid(s, { uid: NEW, email: 'alex@x.fr' }, [{ uid: OLD, email: 'alex@x.fr' }]), []);
  });
  test('sans e-mail : rien', async () => {
    const s = mem({ [`k_${OLD}`]: 'v' });
    assert.deepEqual(await migrateLocalDataToNewUid(s, { uid: NEW, email: null }, [{ uid: OLD, email: '' }]), []);
  });
});
