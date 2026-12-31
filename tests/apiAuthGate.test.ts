import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Barrière /api/* en production AVEC APP_API_KEY (scripts), modèle BYOK multi-comptes :
 *  - tout compte Google (Firebase ID token à signature vérifiée) passe, sauf routes admin-only (403) ;
 *  - une « clé API personnelle » seule n'ouvre RIEN (plus de contournement par chaîne plausible) ;
 *  - sans identité : 401 ; la casse du chemin ne contourne rien.
 */
process.env.NODE_ENV = 'production';
process.env.APP_API_KEY = 'app-key-de-test-0123456789';
process.env.FIREBASE_PROJECT_ID = 'nexus-test-project';
delete process.env.FIREBASE_CERTS_URL;

const { createApiAuthGate, createAdminAuthContextMiddleware, isPlausibleUserKey, ADMIN_EMAILS, isAdminOnlyRoute } = await import('../server/middleware/auth.ts');

const now = Math.floor(Date.now() / 1000);
const base0 = { iss: 'https://securetoken.google.com/nexus-test-project', aud: 'nexus-test-project', exp: now + 3600, iat: now, email_verified: true };
const CLAIMS: Record<string, Record<string, unknown>> = {
  'tok.user.A': { ...base0, sub: 'uid-A', email: 'a@example.test' },
  'tok.user.B': { ...base0, sub: 'uid-B', email: 'b@example.test' },
  'tok.admin.X': { ...base0, sub: 'uid-admin', email: ADMIN_EMAILS[0] },
  'tok.fake.admin': { ...base0, sub: 'uid-fake', email: ADMIN_EMAILS[0], email_verified: false },
};

const app = express();
app.use(express.json());
// `verify` injecté = jeton à signature « vérifiée » ; tout le reste est refusé comme une signature invalide.
app.use(createAdminAuthContextMiddleware({ force: true, verify: async (t) => (CLAIMS[t] as never) ?? null }));
app.use(createApiAuthGate());
app.all('/*splat', (_req, res) => res.json({ ok: true }));
const server: Server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => server.close());

const call = (path: string, init: { method?: string; headers?: Record<string, string>; body?: unknown } = {}) =>
  fetch(base + path, {
    method: init.method ?? 'POST',
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    body: init.method === 'GET' ? undefined : JSON.stringify(init.body ?? {}),
  });
const asUser = (t = 'tok.user.A') => ({ 'x-id-token': t });

const REAL_LOOKING = 'sk-or-v1-0123456789abcdef0123456789abcdef';
const USER_ROUTES = ['/api/ai/run', '/api/chat', '/api/stream/openrouter', '/api/proxy/chat', '/api/gemini/chat', '/api/media/generate-image', '/api/videos/generate', '/api/models/live-catalog', '/api/mcp/call', '/api/browser-operator/fetch-page', '/api/browser/sessions', '/api/web-clone/inspect', '/api/credits/status', '/api/health/provider', '/api/health/privacy'];
const ADMIN_ROUTES = ['/api/python/render-video', '/api/proton/send', '/api/agent/cockpit/sync', '/api/export/hostinger-zip', '/api/download/hostinger-zip', '/api/health/system', '/api/health/providers'];

describe('isPlausibleUserKey (filtre de forme, pas un facteur d’autorisation)', () => {
  test('refuse les marqueurs et chaînes trop courtes ou à espaces', () => {
    for (const bad of ['', ' ', 'x', 'undefined', 'null', 'xxxxxxxxxx', 'your_api_key', 'abc def ghi jkl', 'short', 12345678, null, {}]) {
      assert.equal(isPlausibleUserKey(bad), false, String(bad));
    }
  });
  test('accepte une clé de forme réaliste', () => {
    assert.equal(isPlausibleUserKey(REAL_LOOKING), true);
    assert.equal(isPlausibleUserKey('AIzaSyA-0123456789abcdefghijklmnopqrstu'), true);
  });
});

describe('barrière /api/* (production, BYOK multi-comptes)', () => {
  test('sans identifiants : 401 AUTH_REQUIRED avec un message explicite', async () => {
    const res = await call('/api/ai/run');
    assert.equal(res.status, 401);
    const body = (await res.json()) as { ok: boolean; error: string; code: string };
    assert.equal(body.ok, false);
    assert.equal(body.code, 'AUTH_REQUIRED');
    assert.match(body.error, /Authentification requise/);
  });

  test('une clé personnelle seule (même réaliste) n’ouvre aucune route : 401 — plus de contournement BYOK sans identité', async () => {
    for (const apiKey of ['x', 'undefined', 'a b c d e f g h', REAL_LOOKING]) {
      assert.equal((await call('/api/ai/run', { body: { apiKey } })).status, 401, apiKey);
      assert.equal((await call('/api/stream/openai', { headers: { 'x-api-key': apiKey } })).status, 401, apiKey);
      assert.equal((await call('/api/chat', { headers: { authorization: `Bearer ${apiKey}` } })).status, 401, apiKey);
    }
    assert.equal((await call('/api/ai/run', { body: { apiKeys: { openrouter: REAL_LOOKING } } })).status, 401);
  });

  test('tout compte Google vérifié passe sur les routes utilisateur (A comme B), y compris avec sa clé en en-tête', async () => {
    for (const token of ['tok.user.A', 'tok.user.B']) {
      for (const path of USER_ROUTES) assert.equal((await call(path, { headers: asUser(token) })).status, 200, `${token} ${path}`);
    }
    // La clé du fournisseur voyage dans Authorization : le jeton Firebase reste dans x-id-token.
    assert.equal((await call('/api/ai/run', { headers: { ...asUser(), authorization: `Bearer ${REAL_LOOKING}` } })).status, 200);
  });

  test('routes admin-only : 403 ADMIN_ONLY pour un compte ordinaire, quelle que soit la casse', async () => {
    for (const path of [...ADMIN_ROUTES, '/API/proton/send', '/Api/Python/render-video', '/api/HEALTH/System']) {
      const res = await call(path, { headers: asUser() });
      assert.equal(res.status, 403, path);
      assert.equal(((await res.json()) as { code: string }).code, 'ADMIN_ONLY', path);
      assert.equal(isAdminOnlyRoute(path), true, path);
    }
  });

  test('administrateur vérifié et clé d’application : accès complet ; e-mail admin NON vérifié : refusé', async () => {
    for (const path of ADMIN_ROUTES) {
      assert.equal((await call(path, { headers: asUser('tok.admin.X') })).status, 200, path);
      assert.equal((await call(path, { headers: { 'x-app-key': 'app-key-de-test-0123456789' } })).status, 200, path);
    }
    assert.equal((await call('/api/proton/send', { headers: { authorization: 'Bearer app-key-de-test-0123456789' } })).status, 200);
    assert.equal((await call('/api/proton/send', { headers: { 'x-app-key': 'mauvaise-cle-0123456789' } })).status, 401);
    assert.equal((await call('/api/proton/send', { headers: asUser('tok.fake.admin') })).status, 403, 'e-mail admin non vérifié = compte ordinaire');
  });

  test('jeton à signature invalide / inconnu : traité comme anonyme (401), jamais comme un compte', async () => {
    assert.equal((await call('/api/ai/run', { headers: asUser('forg.ed.token') })).status, 401);
    assert.equal((await call('/api/ai/run', { headers: { ...asUser('forg.ed.token'), 'x-user-uid': 'uid-A', 'x-user-email': ADMIN_EMAILS[0] } })).status, 401);
  });

  test('la casse du chemin ne contourne pas la barrière', async () => {
    assert.equal((await call('/API/proton/send')).status, 401);
    assert.equal((await call('/Api/browser-operator/fetch-page', { body: { apiKey: REAL_LOOKING } })).status, 401);
  });

  test('routes publiques par conception', async () => {
    assert.equal((await call('/api/health', { method: 'GET' })).status, 200);
    assert.equal((await call('/api/media/image-proxy', { method: 'GET' })).status, 200);
    assert.equal((await call('/api/media/image-proxy/sign', { body: { url: 'https://example.com/a.png' } })).status, 401, 'la signature des liens exige une identité');
    assert.equal((await call('/api/webhook/x')).status, 200);
    assert.equal((await call('/api/agent/cockpit/webhook')).status, 200, 'webhook à secret propre');
    assert.equal((await call('/API/HEALTH', { method: 'GET' })).status, 200);
  });

  test('hors /api/ : non concerné', async () => {
    assert.equal((await call('/index.html', { method: 'GET' })).status, 200);
  });
});
