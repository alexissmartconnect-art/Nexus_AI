import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Production SANS APP_API_KEY (cas normal d'un SaaS BYOK : APP_API_KEY ne sert qu'aux scripts).
 * Avant : barrière désactivée, tout /api/* public. Maintenant : fermé sans identité ; un compte Google
 * vérifié passe ; les routes admin-only restent réservées à l'administrateur.
 */
process.env.NODE_ENV = 'production';
delete process.env.APP_API_KEY;
process.env.FIREBASE_PROJECT_ID = 'nexus-test-project';
delete process.env.FIREBASE_CERTS_URL;

const { createApiAuthGate, createAdminAuthContextMiddleware, hasValidAppKey, ADMIN_EMAILS } = await import('../server/middleware/auth.ts');

const now = Math.floor(Date.now() / 1000);
const base0 = { iss: 'https://securetoken.google.com/nexus-test-project', aud: 'nexus-test-project', exp: now + 3600, iat: now, email_verified: true };
const CLAIMS: Record<string, Record<string, unknown>> = {
  'tok.user.A': { ...base0, sub: 'uid-A', email: 'a@example.test' },
  'tok.admin.X': { ...base0, sub: 'uid-admin', email: ADMIN_EMAILS[0] },
};

const app = express();
app.use(express.json());
app.use(createAdminAuthContextMiddleware({ force: true, verify: async (t) => (CLAIMS[t] as never) ?? null }));
app.use(createApiAuthGate());
app.all('/*splat', (_req, res) => res.json({ ok: true }));
const server: Server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => server.close());

const post = (path: string, headers: Record<string, string> = {}, body: unknown = {}) =>
  fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

describe('barrière /api/* (production, APP_API_KEY absente)', () => {
  test('/api/* n’est jamais public : 401 sans identité, y compris avec une clé personnelle', async () => {
    for (const path of ['/api/proton/send', '/api/browser-operator/fetch-page', '/api/ai/run', '/api/mcp/call']) {
      const res = await post(path);
      assert.equal(res.status, 401, path);
      assert.doesNotMatch(((await res.json()) as { error: string }).error, /APP_API_KEY/, 'APP_API_KEY est optionnelle : le message ne la réclame plus');
    }
    assert.equal((await post('/api/ai/run', {}, { apiKey: 'sk-or-v1-0123456789abcdef0123456789abcdef' })).status, 401);
  });

  test('un x-app-key quelconque ne donne rien quand aucune clé n’est configurée', async () => {
    assert.equal(hasValidAppKey({ headers: { 'x-app-key': '' } } as never), false);
    assert.equal((await post('/api/proton/send', { 'x-app-key': 'n-importe-quoi-0123456789' })).status, 401);
    assert.equal((await post('/api/proton/send', { authorization: 'Bearer ' })).status, 401);
  });

  test('compte Google vérifié : routes utilisateur ouvertes (sans APP_API_KEY), routes admin 403 ; admin : tout', async () => {
    assert.equal((await post('/api/ai/run', { 'x-id-token': 'tok.user.A' })).status, 200);
    assert.equal((await post('/api/mcp/call', { 'x-id-token': 'tok.user.A' })).status, 200);
    assert.equal((await post('/api/proton/send', { 'x-id-token': 'tok.user.A' })).status, 403);
    assert.equal((await post('/api/proton/send', { 'x-id-token': 'tok.admin.X' })).status, 200);
  });

  test('routes publiques par conception toujours ouvertes', async () => {
    assert.equal((await fetch(base + '/api/health')).status, 200);
  });
});
