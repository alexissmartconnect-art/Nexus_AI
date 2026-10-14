import { describe, test } from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Tests de non-régression de la chaîne d'authentification administrateur.
 *
 * Menace d'origine (corrigée) : le serveur se contentait de DÉCODER le payload
 * d'un Firebase ID Token (base64) et comparait `iss`/`aud`/`exp`/`email` sans
 * JAMAIS vérifier la signature. Un jeton `{ alg: "none" }` maison suffisait
 * donc pour obtenir les droits admin, et donc l'usage des clés API serveur.
 *
 * NODE_ENV est posé sur `production` AVANT l'import du module : le module fige
 * son mode au chargement, et c'est justement le comportement de prod qui doit
 * être sévère (en dev, l'accès local reste ouvert volontairement).
 */
process.env.NODE_ENV = 'production';
delete process.env.FIREBASE_CERTS_URL;
process.env.APP_API_KEY = 'app-key-de-test-0123456789';
process.env.FIREBASE_PROJECT_ID = 'project-441137dc-d838-4c7b-88c';

const auth = await import('../server/middleware/auth.ts');
const {
  ADMIN_EMAILS,
  createAdminAuthContextMiddleware,
  hasValidAppKey,
  idTokenCandidateOf,
  isAdminClaims,
  isSensitiveStaticPath,
  isServerAdminUser,
  markAdminVerified,
  verifyFirebaseIdToken,
} = auth;

/* -------------------------------------------------------------------------- */
/*  Fabrication de jetons                                                       */
/* -------------------------------------------------------------------------- */

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const KID = 'test-key-1';
/** En prod le lot provient de Google (certificats x509) ; `createPublicKey`
 *  accepte aussi une clé publique PEM, ce qui permet de tester le VRAI chemin. */
const TEST_CERTS = { [KID]: publicKey };

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

function makeToken(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  signer?: (data: string) => string,
): string {
  const h = b64(header);
  const p = b64(payload);
  const signature = signer
    ? signer(`${h}.${p}`)
    : Buffer.from(crypto.createHmac('sha256', 'app-key-de-test-0123456789').update(`${h}.${p}`).digest()).toString('base64url');
  return `${h}.${p}.${signature}`;
}

function rs256(data: string): string {
  const sig = crypto.sign('RSA-SHA256', Buffer.from(data), privateKey);
  return sig.toString('base64url');
}

const nowSec = () => Math.floor(Date.now() / 1000);

function validClaims(overrides: Record<string, unknown> = {}) {
  return {
    iss: 'https://securetoken.google.com/project-441137dc-d838-4c7b-88c',
    aud: 'project-441137dc-d838-4c7b-88c',
    sub: 'uid-admin-0001',
    iat: nowSec(),
    exp: nowSec() + 3600,
    auth_time: nowSec(),
    email: ADMIN_EMAILS[0],
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
    ...overrides,
  };
}

const verifyOptions = { certs: TEST_CERTS } as const;

/* -------------------------------------------------------------------------- */
/*  1. Forgérie : le payload seul ne suffit plus                                */
/* -------------------------------------------------------------------------- */

describe('Auth admin — la signature doit être vérifiée', () => {
  test('1. JWT forgé `alg:none` avec un e-mail admin : refusé', async () => {
    const forged = makeToken({ alg: 'none', typ: 'JWT' }, validClaims(), () => '');
    assert.strictEqual(await verifyFirebaseIdToken(forged, verifyOptions), null);

    const req = { headers: { authorization: `Bearer ${forged}` }, path: '/api/credits/status', query: {}, body: {} } as any;
    assert.strictEqual(isServerAdminUser(req), false, 'un jeton non signé ne doit jamais donner admin');
  });

  test('2. Confusion d\'algorithme (HS256 signé avec la clé publique) : refusé', async () => {
    const hs = makeToken({ alg: 'HS256', typ: 'JWT', kid: KID }, validClaims(), (data) =>
      Buffer.from(crypto.createHmac('sha256', publicKey).update(data).digest()).toString('base64url'),
    );
    assert.strictEqual(await verifyFirebaseIdToken(hs, verifyOptions), null);
  });

  test('3. Signature RS256 invalide mais claims parfaits : refusé', async () => {
    const { privateKey: otherPrivate } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    const bad = makeToken({ alg: 'RS256', kid: KID }, validClaims(), (data) =>
      crypto.sign('RSA-SHA256', Buffer.from(data), otherPrivate).toString('base64url'),
    );
    assert.strictEqual(await verifyFirebaseIdToken(bad, verifyOptions), null);
  });

  test('4. `kid` inconnu / absent, token tronqué, garbage : refusés', async () => {
    const unknownKid = makeToken({ alg: 'RS256', kid: 'autre-cle' }, validClaims(), rs256);
    assert.strictEqual(await verifyFirebaseIdToken(unknownKid, verifyOptions), null);
    const noKid = makeToken({ alg: 'RS256' }, validClaims(), rs256);
    assert.strictEqual(await verifyFirebaseIdToken(noKid, verifyOptions), null);
    assert.strictEqual(await verifyFirebaseIdToken('pas.un.token', verifyOptions), null);
    assert.strictEqual(await verifyFirebaseIdToken('', verifyOptions), null);
  });

  test('5. Claims expirés / audience ou émetteur erronés / compte anonyme : refusés', async () => {
    const expired = makeToken({ alg: 'RS256', kid: KID }, validClaims({ exp: nowSec() - 10 }), rs256);
    assert.strictEqual(await verifyFirebaseIdToken(expired, verifyOptions), null);

    const wrongAud = makeToken({ alg: 'RS256', kid: KID }, validClaims({ aud: 'autre-projet' }), rs256);
    assert.strictEqual(await verifyFirebaseIdToken(wrongAud, verifyOptions), null);

    const wrongIss = makeToken({ alg: 'RS256', kid: KID }, validClaims({ iss: 'https://evil.example/x' }), rs256);
    assert.strictEqual(await verifyFirebaseIdToken(wrongIss, verifyOptions), null);

    const anonymous = makeToken(
      { alg: 'RS256', kid: KID },
      validClaims({ firebase: { sign_in_provider: 'anonymous' } }),
      rs256,
    );
    assert.strictEqual(await verifyFirebaseIdToken(anonymous, verifyOptions), null);
  });

  test('6. Vrai jeton RS256 d\'un admin : accepté, et les droits viennent de la vérification', async () => {
    const good = makeToken({ alg: 'RS256', kid: KID }, validClaims(), rs256);
    const claims = await verifyFirebaseIdToken(good, verifyOptions);
    assert.ok(claims, 'le token correctement signé doit être accepté');
    assert.strictEqual(isAdminClaims(claims), true);

    // Avant vérification : pas admin. Après marquage par le middleware : admin.
    const req: any = { headers: { authorization: `Bearer ${good}` }, path: '/api/credits/status', query: {}, body: {} };
    assert.strictEqual(isServerAdminUser(req), false);
    markAdminVerified(req, claims!);
    assert.strictEqual(isServerAdminUser(req), true);
  });

  test('7. Jeton validement signé mais e-mail hors liste blanche : non admin', async () => {
    const outsider = makeToken(
      { alg: 'RS256', kid: KID },
      validClaims({ email: 'quelqu.un.autre@example.com' }),
      rs256,
    );
    const claims = await verifyFirebaseIdToken(outsider, verifyOptions);
    assert.ok(claims, 'le token est valide…');
    assert.strictEqual(isAdminClaims(claims), false, '…mais n\'est pas un admin');
  });

  test('8. Les en-têtes/body e-mail ne sont plus un sésame (régression x-user-email)', () => {
    const req: any = {
      headers: { 'x-user-email': ADMIN_EMAILS[0], 'x-app-key': 'mauvaise-cle' },
      path: '/api/credits/status',
      query: { userEmail: ADMIN_EMAILS[1] },
      body: { email: ADMIN_EMAILS[0] },
    };
    assert.strictEqual(isServerAdminUser(req), false);
  });

  test('9. La clé d\'application reste le chemin de service (temps constant)', () => {
    const ok: any = { headers: { 'x-app-key': 'app-key-de-test-0123456789' }, path: '/api/x', query: {}, body: {} };
    const ko: any = { headers: { 'x-app-key': 'app-key-de-test-0123456780' }, path: '/api/x', query: {}, body: {} };
    assert.strictEqual(hasValidAppKey(ok), true);
    assert.strictEqual(hasValidAppKey(ko), false);
    assert.strictEqual(isServerAdminUser(ok), true);
    assert.strictEqual(isServerAdminUser(ko), false);
  });

  test('10. Le middleware décide vraiment : forgé refusé, signé accepté, next() toujours appelé', async () => {
    const verify = (token: string) => verifyFirebaseIdToken(token, verifyOptions);
    const middleware = createAdminAuthContextMiddleware({ verify, force: true });
    const run = async (token: string) => {
      const req: any = { headers: { authorization: `Bearer ${token}` }, path: '/api/credits/status', query: {}, body: {} };
      let called = false;
      await new Promise<void>((resolve) => middleware(req, {} as any, () => { called = true; resolve(); }));
      return { req, called, admin: isServerAdminUser(req) };
    };

    const good = makeToken({ alg: 'RS256', kid: KID }, validClaims(), rs256);
    const forged = makeToken({ alg: 'none' }, validClaims(), () => '');
    const outsider = makeToken({ alg: 'RS256', kid: KID }, validClaims({ email: 'inconnu@example.com' }), rs256);

    const a = await run(good);
    assert.strictEqual(a.called, true);
    assert.strictEqual(a.admin, true, 'un jeton d\'admin vérifié doit ouvrir l\'accès');

    const b = await run(forged);
    assert.strictEqual(b.called, true, 'next() est appelé même en cas de refus (pas de 500)');
    assert.strictEqual(b.admin, false);

    const c = await run(outsider);
    assert.strictEqual(c.admin, false, 'token valide mais hors liste blanche');

    const d = await run('Bearer invalide');
    assert.strictEqual(d.admin, false, 'bearer malformé ignoré sans erreur');
  });

  test('17. Le jeton arrive par `x-id-token` (le navigateur garde Authorization pour la clé fournisseur)', async () => {
    const middleware = createAdminAuthContextMiddleware({ verify: (token: string) => verifyFirebaseIdToken(token, verifyOptions), force: true });
    const good = makeToken({ alg: 'RS256', kid: KID }, validClaims(), rs256);
    const req: any = { headers: { 'x-id-token': good, 'x-user-email': 'nimporte@qui.com' }, path: '/api/credits/status', query: {}, body: {} };
    assert.strictEqual(idTokenCandidateOf(req), good, 'x-id-token est la source prioritaire');
    await new Promise<void>((resolve) => middleware(req, {} as any, () => resolve()));
    assert.strictEqual(isServerAdminUser(req), true, 'jeton vérifié -> admin, même si un e-mail frauduleux accompagne');
  });

  test('18. Une clé API fournisseur dans Authorization ne vaut pas jeton', () => {
    const providerKey: any = { headers: { authorization: 'Bearer sk-or-v1-abcdef0123456789' }, path: '/api/proxy/chat', query: {}, body: {} };
    assert.strictEqual(idTokenCandidateOf(providerKey), '', 'forme non-JWT ignorée');
    assert.strictEqual(isServerAdminUser(providerKey), false);

    const garbage: any = { headers: { authorization: 'Bearer aaa.bbb.ccc' }, path: '/api/proxy/chat', query: {}, body: {} };
    assert.strictEqual(idTokenCandidateOf(garbage), 'aaa.bbb.ccc', 'forme JWT: candidate mais sera refusée à la vérification');
    assert.strictEqual(isServerAdminUser(garbage), false);
  });
});

/* -------------------------------------------------------------------------- */
/*  2. Exposition du code serveur (source maps / bundle Node)                   */
/* -------------------------------------------------------------------------- */

describe('Racine statique — le serveur ne doit jamais fuiter son code', () => {
  test('11. Chemins sensibles bloqués', () => {
    for (const url of [
      '/server.cjs',
      '/server.cjs.map',
      '/assets/index-abc.js.map',
      '/.env',
      '/.git/config',
      '/package.json',
      '/tsconfig.json',
      '/server.js',
      '/app.log',
      '/db.sql',
      '/%2e%2e/server.cjs.map',
    ]) {
      assert.strictEqual(isSensitiveStaticPath(url), true, `${url} doit être bloqué`);
    }
  });

  test('12. Le client légitime passe', () => {
    for (const url of [
      '/',
      '/index.html',
      '/assets/index-abc12345.js',
      '/assets/index-abc12345.css',
      '/manifest.webmanifest',
      '/pwa-512x512.png',
      '/workbox-835c8c05.js',
      '/api/health',
      '/laptek-icon.svg',
    ]) {
      assert.strictEqual(isSensitiveStaticPath(url), false, `${url} doit rester accessible`);
    }
  });

  test('13. Le bundle serveur est construit HORS de la racine servie', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
    assert.match(pkg.scripts['build:server'], /--outfile=build\/server\.cjs/, 'build:server doit écrire dans build/');
    assert.doesNotMatch(pkg.scripts['build:server'], /--outfile=dist\/server\.cjs/);
    assert.match(pkg.scripts.start, /node build\/server\.cjs/, 'npm start doit lancer build/server.cjs');
    assert.match(pkg.scripts.build, /build:server/, 'npm run build doit produire le serveur via build:server');
    assert.ok(fs.existsSync('scripts/prune-server-artifacts.cjs'), 'le garde-fou de purge doit exister');
  });

  test('14. Aucune source map serveur n\'est déployée par le packeur', () => {
    const pack = fs.readFileSync('pack-hostinger.cjs', 'utf8');
    assert.doesNotMatch(pack, /copyFileSync\([^)]*server\.cjs\.map/, 'le .map serveur ne doit jamais être copié');
    assert.match(pack, /excludeExts[^;]*\.map/, 'les .map doivent être exclus de l\'archive');
  });

  test('15. .htaccess Apache interdit .map, .cjs et les fichiers dot', () => {
    const ht = fs.readFileSync('public/.htaccess', 'utf8');
    assert.match(ht, /\\\.map/, 'le bloc FilesMatch doit mentionner .map');
    assert.match(ht, /cjs/, 'le bloc FilesMatch doit mentionner .cjs');
  });

  test('16. server.ts ne redéfinit plus sa propre logique admin (source de vérité unique)', () => {
    const server = fs.readFileSync('server.ts', 'utf8');
    assert.doesNotMatch(server, /Firebase ID Token payload inspection/, 'la lecture non vérifiée du payload a disparu');
    assert.doesNotMatch(server, /const ADMIN_EMAILS: string\[\] = \[/, 'plus de liste admin dupliquée dans server.ts');
    assert.match(server, /from '\.\/server\/middleware\/auth'/, 'server.ts doit importer la décision depuis le module');
    assert.match(server, /createAdminAuthContextMiddleware\(\)/, 'le middleware de vérification doit être monté');
    assert.match(server, /createStaticShieldMiddleware\(\)/, 'le bouclier statique doit être monté');
  });
});
