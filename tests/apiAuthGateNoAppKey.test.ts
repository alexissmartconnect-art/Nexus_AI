import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Production SANS APP_API_KEY. Avant : la barrière était entièrement désactivée
 * (`if (APP_API_KEY) { ... }`) et tout /api/* était public. Maintenant : refus 401
 * clair, sauf administrateur Firebase vérifié ou clé personnelle sur route BYOK.
 */
process.env.NODE_ENV = 'production';
delete process.env.APP_API_KEY;
delete process.env.FIREBASE_CERTS_URL;

const { createApiAuthGate, hasValidAppKey } = await import('../server/middleware/auth.ts');

const app = express();
app.use(express.json());
app.use(createApiAuthGate());
app.all('*', (_req, res) => res.json({ ok: true }));
const server: Server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => server.close());

const post = (path: string, headers: Record<string, string> = {}, body: unknown = {}) =>
  fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

describe('barrière /api/* (production, APP_API_KEY absente)', () => {
  test('/api/* n’est jamais public : 401 explicite qui nomme APP_API_KEY', async () => {
    for (const path of ['/api/proton/send', '/api/browser/search', '/api/ai/run', '/api/mcp/call']) {
      const res = await post(path);
      assert.equal(res.status, 401, path);
      assert.match(((await res.json()) as { error: string }).error, /APP_API_KEY/, path);
    }
  });

  test('un x-app-key quelconque ne donne rien quand aucune clé n’est configurée', async () => {
    assert.equal(hasValidAppKey({ headers: { 'x-app-key': '' } } as never), false);
    assert.equal((await post('/api/proton/send', { 'x-app-key': 'n-importe-quoi-0123456789' })).status, 401);
    assert.equal((await post('/api/proton/send', { authorization: 'Bearer ' })).status, 401);
  });

  test('BYOK avec clé plausible reste possible ; clé bidon refusée', async () => {
    assert.equal((await post('/api/ai/run', {}, { apiKey: 'sk-or-v1-0123456789abcdef0123456789abcdef' })).status, 200);
    assert.equal((await post('/api/ai/run', {}, { apiKey: 'x' })).status, 401);
  });

  test('routes publiques par conception toujours ouvertes', async () => {
    assert.equal((await fetch(base + '/api/health')).status, 200);
  });
});
