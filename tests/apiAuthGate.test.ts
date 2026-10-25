import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Barrière /api/* en production AVEC APP_API_KEY.
 * Avant : n'importe quelle chaîne non vide (`apiKey: "x"`) ouvrait TOUT /api/*
 * (navigation, exports, Proton, Python…), et `/API/...` (majuscules) contournait
 * la barrière car Express route sans tenir compte de la casse.
 */
process.env.NODE_ENV = 'production';
process.env.APP_API_KEY = 'app-key-de-test-0123456789';
delete process.env.FIREBASE_CERTS_URL;

const { createApiAuthGate, isPlausibleUserKey } = await import('../server/middleware/auth.ts');

const app = express();
app.use(express.json());
app.use(createApiAuthGate());
app.all('*', (_req, res) => res.json({ ok: true }));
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

const REAL_LOOKING = 'sk-or-v1-0123456789abcdef0123456789abcdef';

describe('isPlausibleUserKey', () => {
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

describe('barrière /api/* (production, APP_API_KEY définie)', () => {
  test('sans identifiants : 401 avec un message explicite', async () => {
    const res = await call('/api/ai/run');
    assert.equal(res.status, 401);
    const body = (await res.json()) as { ok: boolean; error: string };
    assert.equal(body.ok, false);
    assert.match(body.error, /Authentification requise/);
  });

  test('clé personnelle bidon ("x", "undefined") : 401 — le contournement est fermé', async () => {
    for (const apiKey of ['x', 'undefined', 'a b c d e f g h']) {
      assert.equal((await call('/api/ai/run', { body: { apiKey } })).status, 401, apiKey);
      assert.equal((await call('/api/stream/openai', { headers: { 'x-api-key': apiKey } })).status, 401, apiKey);
    }
    assert.equal((await call('/api/ai/run', { body: { apiKeys: { openrouter: 'x' } } })).status, 401);
  });

  test('clé personnelle plausible : acceptée uniquement sur les routes BYOK', async () => {
    assert.equal((await call('/api/ai/run', { body: { apiKey: REAL_LOOKING } })).status, 200);
    assert.equal((await call('/api/stream/openai', { headers: { 'x-api-key': REAL_LOOKING } })).status, 200);
    assert.equal((await call('/api/ai/run', { body: { apiKeys: { openrouter: REAL_LOOKING } } })).status, 200);
    for (const path of ['/api/browser/fetch-page', '/api/web-clone/inspect', '/api/proton/send', '/api/python/render-video', '/api/mcp/call', '/api/agent/cockpit/sync', '/api/export/hostinger-zip', '/api/health/system']) {
      const res = await call(path, { body: { apiKey: REAL_LOOKING } });
      assert.equal(res.status, 401, path);
      assert.match(((await res.json()) as { error: string }).error, /n.accepte pas de simple clé personnelle/, path);
    }
  });

  test('la casse du chemin ne contourne pas la barrière', async () => {
    assert.equal((await call('/API/proton/send')).status, 401);
    assert.equal((await call('/Api/browser/search', { body: { apiKey: REAL_LOOKING } })).status, 401);
  });

  test('clé d’application valide (x-app-key ou Bearer) : accès complet ; clé fausse : 401', async () => {
    assert.equal((await call('/api/proton/send', { headers: { 'x-app-key': 'app-key-de-test-0123456789' } })).status, 200);
    assert.equal((await call('/api/proton/send', { headers: { authorization: 'Bearer app-key-de-test-0123456789' } })).status, 200);
    assert.equal((await call('/api/proton/send', { headers: { 'x-app-key': 'mauvaise-cle-0123456789' } })).status, 401);
  });

  test('routes publiques par conception', async () => {
    assert.equal((await call('/api/health', { method: 'GET' })).status, 200);
    assert.equal((await call('/api/media/image-proxy', { method: 'GET' })).status, 200);
    assert.equal((await call('/api/webhook/x')).status, 200);
    assert.equal((await call('/API/HEALTH', { method: 'GET' })).status, 200);
  });

  test('hors /api/ : non concerné', async () => {
    assert.equal((await call('/index.html', { method: 'GET' })).status, 200);
  });
});
