import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Freeze production auth policy before importing modules that capture env config.
process.env.NODE_ENV = 'production';
process.env.APP_API_KEY = 'test-app-key-0123456789abcdef';
process.env.FIREBASE_PROJECT_ID = 'nexus-test-project';
process.env.ACCOUNT_VAULT_SECRET = 'test-vault-secret-0123456789abcdef';
process.env.ACCOUNT_VAULT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-account-vault-'));
process.env.ALLOW_SERVER_KEY_FALLBACK = 'true';

const auth = await import('../server/middleware/auth');
const { registerAiRoutes, buildRouteDeps } = await import('../server/ai/routes');
const { registerMediaRoutes } = await import('../server/ai/media');
const { AiQuota, MemoryQuotaStore } = await import('../server/ai/quota');
const accountStore = await import('../server/account/store');

after(() => {
  accountStore.clearAccountMemoryStoreForTests();
  fs.rmSync(process.env.ACCOUNT_VAULT_DIR!, { recursive: true, force: true });
});

const adminClaims = {
  iss: 'https://securetoken.google.com/nexus-test-project',
  aud: 'nexus-test-project',
  sub: 'verified-admin-uid',
  exp: Math.floor(Date.now() / 1000) + 3600,
  iat: Math.floor(Date.now() / 1000),
  email: auth.ADMIN_EMAILS[0],
  email_verified: true,
};
const userClaims = {
  ...adminClaims,
  sub: 'verified-user-uid',
  email: 'ordinary-user@example.test',
};

function makeDeps(fetchImpl: typeof fetch) {
  return {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
    fetchImpl,
    timeoutMs: 5000,
    serverKeys: {
      openrouter: 'server-owned-openrouter-key',
      fal: 'server-owned-fal-key',
      cloudflare: 'server-owned-cloudflare-token',
    },
    cloudflareAccountId: 'server-cloudflare-account',
    env: { AI_ZDR_MODE: 'client', ALLOW_SERVER_KEY_FALLBACK: 'true' } as NodeJS.ProcessEnv,
  };
}

function makeApp(deps: ReturnType<typeof makeDeps>, withMedia = false) {
  const app = express();
  app.use(express.json());
  app.use(auth.createAdminAuthContextMiddleware({
    force: true,
    verify: async (token) => {
      if (token === 'valid.admin.token') return adminClaims;
      if (token === 'valid.user.token') return userClaims;
      return null;
    },
  }));
  registerAiRoutes(app, deps);
  if (withMedia) registerMediaRoutes(app, deps);
  return app;
}

async function withServer(app: express.Express, run: (baseUrl: string) => Promise<void>): Promise<void> {
  const server: Server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const port = (server.address() as AddressInfo).port;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function aiBody(extra: Record<string, unknown> = {}) {
  return {
    provider: 'openrouter',
    model: 'openrouter/auto',
    strategy: 'BALANCED',
    zeroRetention: false,
    messages: [{ role: 'user', content: 'Bonjour, réponds brièvement.' }],
    ...extra,
  };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Politique des clés API serveur en production', () => {
  it('charge le fichier .env avant les modules qui figent la politique d’authentification', () => {
    const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    const dotenvImport = serverSource.indexOf("import 'dotenv/config';");
    const authImport = serverSource.indexOf("from './server/middleware/auth'");
    assert.ok(dotenvImport >= 0 && authImport > dotenvImport);
  });

  it('laisse la gestion du coffre personnel et les clés fournies par l’utilisateur passer la gate APP_API_KEY', () => {
    const requests = [
      { body: { customApiKey: 'personal-media-key' }, headers: {} },
      { body: { apiKeys: { openrouter: 'personal-openrouter-key' } }, headers: {} },
      { body: { apiKeys: [{ provider: 'agnes', key: 'personal-agnes-key' }] }, headers: {} },
      { body: {}, headers: { 'x-gemini-api-key': 'personal-gemini-key' } },
    ];
    for (const req of requests) assert.equal(auth.hasUserProvidedApiKey(req as any), true);
    assert.equal(auth.hasUserProvidedApiKey({ body: {}, headers: {} } as any), false);

    // Le coffre garde sa propre authentification Firebase ; le reste passe par la barrière unique.
    assert.equal(auth.isPublicApiPath('/api/account/state'), true);
    const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    assert.ok(serverSource.includes('app.use(createApiAuthGate())'));
  });

  it('réserve les deux replis MiniMax média aux admins et à une activation explicite', () => {
    const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    const minimaxFallbacks = serverSource
      .split('\n')
      .filter((line) => line.includes('process.env.MINIMAX_API_KEY?.trim()'));

    assert.equal(minimaxFallbacks.length, 2);
    for (const fallback of minimaxFallbacks) {
      assert.match(fallback, /isServerAdminUser\(req\).*ALLOW_SERVER_KEY_FALLBACK/);
    }
  });

  it('désactive les clés serveur par défaut en production et exige une activation explicite', () => {
    const fetchImpl = (async () => jsonResponse(200, {})) as typeof fetch;
    const secureDefault = buildRouteDeps({
      NODE_ENV: 'production',
      OPENROUTER_API_KEY: 'server-key',
    } as NodeJS.ProcessEnv, fetchImpl, new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }));
    assert.deepEqual(secureDefault.serverKeys, {});

    const explicitlyEnabled = buildRouteDeps({
      NODE_ENV: 'production',
      ALLOW_SERVER_KEY_FALLBACK: 'true',
      OPENROUTER_API_KEY: 'server-key',
    } as NodeJS.ProcessEnv, fetchImpl, new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }));
    assert.equal(explicitlyEnabled.serverKeys.openrouter, 'server-key');
  });

  it('refuse les clés serveur pour un utilisateur ordinaire, même avec des en-têtes UID/email falsifiés', async () => {
    const calls: Array<{ url: string; authorization: string }> = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const headers = (init?.headers || {}) as Record<string, string>;
      calls.push({ url: String(input), authorization: headers.Authorization || '' });
      return jsonResponse(200, {
        model: 'openrouter/auto',
        choices: [{ message: { content: 'Réponse' } }],
        usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 },
      });
    };
    const app = makeApp(makeDeps(fetchImpl));

    await withServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/ai/run`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-id-token': 'valid.user.token',
          'x-user-email': auth.ADMIN_EMAILS[0],
          'x-user-uid': 'victim-account-uid',
        },
        body: JSON.stringify(aiBody()),
      });
      assert.notEqual(response.status, 200);
      assert.equal(calls.length, 0, 'aucun appel fournisseur ne doit utiliser la clé serveur');
    });
  });

  it('autorise la clé serveur seulement avec un token admin vérifié ou la clé d’application', async () => {
    for (const headers of [
      { 'x-id-token': 'valid.admin.token' },
      { 'x-app-key': process.env.APP_API_KEY! },
    ]) {
      const calls: Array<{ url: string; authorization: string }> = [];
      const fetchImpl: typeof fetch = async (input, init) => {
        const requestHeaders = (init?.headers || {}) as Record<string, string>;
        calls.push({ url: String(input), authorization: requestHeaders.Authorization || '' });
        return jsonResponse(200, {
          model: 'openrouter/auto',
          choices: [{ message: { content: 'Réponse autorisée' } }],
          usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 },
        });
      };
      const app = makeApp(makeDeps(fetchImpl));

      await withServer(app, async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/ai/run`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body: JSON.stringify(aiBody()),
        });
        assert.equal(response.status, 200, await response.text());
        assert.equal(calls.length, 1);
        assert.equal(calls[0].authorization, 'Bearer server-owned-openrouter-key');
      });
    }
  });

  it('garde les routes historiques et le runner vidéo hors des clés serveur pour les non-admins', async () => {
    let outboundCalls = 0;
    const fetchImpl: typeof fetch = async () => {
      outboundCalls++;
      return jsonResponse(200, {
        model: 'openrouter/auto',
        choices: [{ message: { content: 'Réponse' } }],
        usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 },
      });
    };
    const app = makeApp(makeDeps(fetchImpl), true);

    await withServer(app, async (baseUrl) => {
      const legacyResponse = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(aiBody()),
      });
      assert.notEqual(legacyResponse.status, 200);

      const streamResponse = await fetch(`${baseUrl}/api/stream/openrouter`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(aiBody()),
      });
      assert.match(await streamResponse.text(), /error/i);

      const proxyResponse = await fetch(`${baseUrl}/api/proxy/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          endpoint: 'https://openrouter.ai/api/v1/chat/completions',
          headers: {},
          body: { messages: [{ role: 'user', content: 'Bonjour' }] },
        }),
      });
      assert.notEqual(proxyResponse.status, 200);

      const videoResponse = await fetch(`${baseUrl}/api/ai/video`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: 'Vidéo de test non sensible.' }),
      });
      assert.equal(videoResponse.status, 503);
      assert.equal(outboundCalls, 0);
    });
  });

  it('ne sélectionne pas le coffre d’un autre compte à partir d’un JWT forgé', async () => {
    const victimUid = 'victim-account-uid';
    accountStore.clearAccountMemoryStoreForTests();
    accountStore.saveAccountState(victimUid, {
      replaceKeys: true,
      apiKeys: [{ id: 'k_openrouter', provider: 'openrouter', key: 'victim-secret-key' }],
    });

    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const forgedToken = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ sub: victimUid, user_id: victimUid })}.forged-signature`;
    const req = {
      headers: { 'x-id-token': forgedToken, 'x-user-uid': victimUid },
      body: { uid: victimUid },
      query: { uid: victimUid },
    } as any;

    assert.deepEqual(await accountStore.resolveRequestAccountKeys(req), {});
    accountStore.clearAccountMemoryStoreForTests();
  });

  it('conserve l’usage des clés fournies par l’utilisateur sans authentification privilégiée', async () => {
    let authorization = '';
    const fetchImpl: typeof fetch = async (_input, init) => {
      const headers = (init?.headers || {}) as Record<string, string>;
      authorization = headers.Authorization || '';
      return jsonResponse(200, {
        model: 'openrouter/auto',
        choices: [{ message: { content: 'Réponse personnelle' } }],
        usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 },
      });
    };
    const app = makeApp(makeDeps(fetchImpl));

    await withServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/ai/run`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(aiBody({ apiKeys: { openrouter: 'user-owned-key' } })),
      });
      assert.equal(response.status, 200);
      assert.equal(authorization, 'Bearer user-owned-key');
    });
  });
});
