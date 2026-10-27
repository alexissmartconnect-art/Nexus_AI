import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Comptes HERMÉTIQUES (hébergement mutualisé) : chaîne complète de middlewares de server.ts
 * (en-têtes, CORS, rédaction, contexte d'auth, rate limit par uid, barrière) + routes IA/coffre,
 * en production. Chaque test oppose un compte A à un compte B.
 */
process.env.NODE_ENV = 'production';
delete process.env.APP_API_KEY;
process.env.FIREBASE_PROJECT_ID = 'nexus-test-project';
process.env.ACCOUNT_VAULT_SECRET = 'secret-hermetique-de-test-0123456789abcdef';
process.env.ACCOUNT_VAULT_DIR = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-hermetic-')), 'accounts');
delete process.env.FIREBASE_CERTS_URL;

const auth = await import('../server/middleware/auth');
const { createApiRateLimiter } = await import('../server/middleware/rateLimit');
const { createSecurityHeadersMiddleware, createCorsMiddleware } = await import('../server/security/headers');
const { createErrorResponseRedactor } = await import('../server/security/redact');
const { registerAiRoutes } = await import('../server/ai/routes');
const { AiQuota, MemoryQuotaStore } = await import('../server/ai/quota');
const accountStore = await import('../server/account/store');

after(() => {
  accountStore.clearAccountMemoryStoreForTests();
  fs.rmSync(path.dirname(process.env.ACCOUNT_VAULT_DIR!), { recursive: true, force: true });
});

const now = Math.floor(Date.now() / 1000);
const base0 = { iss: 'https://securetoken.google.com/nexus-test-project', aud: 'nexus-test-project', exp: now + 3600, iat: now, email_verified: true };
const CLAIMS: Record<string, Record<string, unknown>> = {
  'tok.user.A': { ...base0, sub: 'uid-A', email: 'a@example.test' },
  'tok.user.B': { ...base0, sub: 'uid-B', email: 'b@example.test' },
  'tok.admin.X': { ...base0, sub: 'uid-admin', email: auth.ADMIN_EMAILS[0] },
};
const A = { 'x-id-token': 'tok.user.A' };
const B = { 'x-id-token': 'tok.user.B' };
const KEY_A = 'sk-or-v1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const KEY_B = 'sk-or-v1-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const SERVER_KEY = 'server-owned-openrouter-key';

type Seen = { url: string; authorization: string };
let seen: Seen[] = [];
let providerReply: () => Response = () => okReply();
const okReply = () =>
  new Response(JSON.stringify({ model: 'openrouter/auto', choices: [{ message: { content: 'Réponse' } }], usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 } }), { status: 200, headers: { 'content-type': 'application/json' } });

const fetchImpl: typeof fetch = async (input, init) => {
  const headers = (init?.headers || {}) as Record<string, string>;
  seen.push({ url: String(input), authorization: headers.Authorization || '' });
  return providerReply();
};

function makeApp(userMax = 1000) {
  const app = express();
  app.use(express.json());
  app.use(createSecurityHeadersMiddleware(process.env));
  app.use(createCorsMiddleware(process.env));
  app.use(createErrorResponseRedactor(process.env));
  app.use(auth.createAdminAuthContextMiddleware({ force: true, verify: async (t) => (CLAIMS[t] as never) ?? null }));
  app.use(createApiRateLimiter({ ipMax: 1000, userMax }));
  app.use(auth.createApiAuthGate());
  registerAiRoutes(app, {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 50 }),
    fetchImpl,
    timeoutMs: 5000,
    // Clé serveur présente ET activée : elle ne doit JAMAIS servir à un compte ordinaire.
    serverKeys: { openrouter: SERVER_KEY },
    cloudflareAccountId: 'server-cloudflare-account',
    env: { AI_ZDR_MODE: 'client', ALLOW_SERVER_KEY_FALLBACK: 'true' } as NodeJS.ProcessEnv,
  } as never);
  return app;
}

async function withServer(app: express.Express, run: (url: string) => Promise<void>) {
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const json = (url: string, headers: Record<string, string>, body: unknown = {}, method = 'POST') =>
  fetch(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body) });

const aiBody = (extra: Record<string, unknown> = {}) => ({
  provider: 'openrouter',
  model: 'openrouter/auto',
  strategy: 'BALANCED',
  zeroRetention: false,
  messages: [{ role: 'user', content: 'Bonjour.' }],
  ...extra,
});

beforeEach(() => {
  accountStore.clearAccountMemoryStoreForTests();
  fs.rmSync(process.env.ACCOUNT_VAULT_DIR!, { recursive: true, force: true });
  seen = [];
  providerReply = okReply;
});

describe('coffre : A/B et IDOR via HTTP', () => {
  it('A enregistre ses clés ; B ne voit rien ; l’uid vient du token vérifié, jamais du body/query/en-têtes', async () => {
    await withServer(makeApp(), async (url) => {
      const save = await json(`${url}/api/account/state`, A, { apiKeys: [{ id: 'k', provider: 'openrouter', key: KEY_A }] }, 'PUT');
      assert.equal(save.status, 200);

      const own = (await (await json(`${url}/api/account/state`, A, {}, 'GET')).json()) as { uid: string; apiKeys: Array<{ key: string }> };
      assert.equal(own.uid, 'uid-A');
      // La clé n'est jamais renvoyée en clair : masquée + indicateur de présence.
      assert.equal(own.apiKeys[0].key, '');
      assert.equal((own.apiKeys[0] as { hasKey?: boolean }).hasKey, true);
      assert.equal(accountStore.getAccountApiKeysMap('uid-A').openrouter, KEY_A, 'le coffre garde la vraie clé');

      // B tente toutes les voies d'usurpation d'uid.
      const attempts: Array<[string, Record<string, string>]> = [
        ['/api/account/state', B],
        ['/api/account/state?uid=uid-A&userId=uid-A', B],
        ['/api/account/state', { ...B, 'x-account-uid': 'uid-A', 'x-user-uid': 'uid-A' }],
      ];
      for (const [p, headers] of attempts) {
        const res = await json(`${url}${p}`, headers, {}, 'GET');
        const body = (await res.json()) as { uid: string; apiKeys: unknown[] };
        assert.equal(body.uid, 'uid-B', p);
        assert.equal(body.apiKeys.length, 0, p);
      }
      // PUT avec body.uid d'A : écrit dans le coffre de B, pas celui d'A.
      await json(`${url}/api/account/state`, B, { uid: 'uid-A', apiKeys: [{ id: 'k', provider: 'openrouter', key: KEY_B }] }, 'PUT');
      assert.equal(accountStore.getAccountApiKeysMap('uid-A').openrouter, KEY_A, 'le coffre de A est intact');
      assert.equal(accountStore.getAccountApiKeysMap('uid-B').openrouter, KEY_B);
      // B ne peut pas effacer le coffre de A.
      await json(`${url}/api/account/state?uid=uid-A`, B, {}, 'DELETE');
      assert.equal(accountStore.getAccountApiKeysMap('uid-A').openrouter, KEY_A);
    });
  });

  it('JWT forgé (non signé) avec sub=uid-A : 401, aucun accès au coffre de A', async () => {
    const forged = `${Buffer.from('{"alg":"none","kid":"k"}').toString('base64url')}.${Buffer.from(JSON.stringify({ ...base0, sub: 'uid-A' })).toString('base64url')}.sig`;
    await withServer(makeApp(), async (url) => {
      accountStore.saveAccountState('uid-A', { apiKeys: [{ id: 'k', provider: 'openrouter', key: KEY_A } as never] });
      for (const headers of [{ 'x-id-token': forged }, { authorization: `Bearer ${forged}` }]) {
        const res = await json(`${url}/api/account/state`, headers, {}, 'GET');
        assert.equal(res.status, 401);
        assert.ok(!(await res.text()).includes(KEY_A));
      }
    });
  });
});

describe('clés des utilisateurs : jamais mélangées, jamais la clé serveur', () => {
  const routes: Array<[string, (url: string, h: Record<string, string>) => Promise<Response>]> = [
    ['/api/ai/run', (url, h) => json(`${url}/api/ai/run`, h, aiBody())],
    ['/api/chat', (url, h) => json(`${url}/api/chat`, h, aiBody())],
    ['/api/stream/openrouter', (url, h) => json(`${url}/api/stream/openrouter`, { ...h, accept: 'text/event-stream' }, aiBody())],
    ['/api/proxy/chat', (url, h) => json(`${url}/api/proxy/chat`, h, { endpoint: 'https://openrouter.ai/api/v1/chat/completions', headers: {}, body: { messages: [{ role: 'user', content: 'Bonjour' }] } })],
  ];

  for (const [name, call] of routes) {
    it(`${name} : le coffre de A sert A seul ; B sans clé n’obtient ni la clé d’A ni la clé serveur`, async () => {
      accountStore.saveAccountState('uid-A', { apiKeys: [{ id: 'k', provider: 'openrouter', key: KEY_A } as never] });
      await withServer(makeApp(), async (url) => {
        const resA = await call(url, A);
        assert.equal(resA.status, 200, await resA.clone().text());
        assert.deepEqual(seen.map((s) => s.authorization), [`Bearer ${KEY_A}`], 'A : sa propre clé du coffre, rien d’autre');

        seen = [];
        const resB = await call(url, B);
        await resB.text();
        assert.ok(seen.every((s) => s.authorization !== `Bearer ${KEY_A}` && s.authorization !== `Bearer ${SERVER_KEY}`), 'B : ni la clé d’A ni la clé serveur');
        assert.equal(seen.length, 0, 'aucun appel fournisseur pour B sans clé');
      });
    });
  }

  it('B avec sa propre clé (en-tête fournisseur) : c’est sa clé qui part, jamais celle d’A', async () => {
    accountStore.saveAccountState('uid-A', { apiKeys: [{ id: 'k', provider: 'openrouter', key: KEY_A } as never] });
    await withServer(makeApp(), async (url) => {
      const res = await json(`${url}/api/ai/run`, { ...B }, aiBody({ apiKey: KEY_B }));
      assert.equal(res.status, 200, await res.clone().text());
      assert.deepEqual(seen.map((s) => s.authorization), [`Bearer ${KEY_B}`]);
    });
  });

  it('l’administrateur seul peut utiliser la clé serveur', async () => {
    await withServer(makeApp(), async (url) => {
      assert.equal((await json(`${url}/api/ai/run`, { 'x-id-token': 'tok.admin.X' }, aiBody())).status, 200);
      assert.deepEqual(seen.map((s) => s.authorization), [`Bearer ${SERVER_KEY}`]);
    });
  });

  it('diagnostic /api/health/privacy : présence des clés serveur masquée aux comptes ordinaires', async () => {
    await withServer(makeApp(), async (url) => {
      const user = (await (await json(`${url}/api/health/privacy`, A, {}, 'GET')).json()) as { keysConfigured: Record<string, boolean>; cloudflareAccountConfigured: boolean };
      assert.ok(Object.values(user.keysConfigured).every((v) => v === false));
      assert.equal(user.cloudflareAccountConfigured, false);
      const admin = (await (await json(`${url}/api/health/privacy`, { 'x-id-token': 'tok.admin.X' }, {}, 'GET')).json()) as { keysConfigured: Record<string, boolean> };
      assert.equal(admin.keysConfigured.openrouter, true);
    });
  });
});

describe('quota et limite par compte', () => {
  it('A épuise sa limite par uid (429) sans toucher celle de B, même IP ; la casse du chemin ne contourne pas', async () => {
    await withServer(makeApp(3), async (url) => {
      const statuses: number[] = [];
      for (let i = 0; i < 5; i++) statuses.push((await json(`${url}${i % 2 ? '/API/health/privacy' : '/api/health/privacy'}`, A, {}, 'GET')).status);
      assert.deepEqual(statuses, [200, 200, 200, 429, 429]);
      const limited = await json(`${url}/api/health/privacy`, A, {}, 'GET');
      assert.equal(((await limited.json()) as { code: string }).code, 'RATE_LIMITED');
      assert.ok(limited.headers.get('retry-after'));
      assert.equal((await json(`${url}/api/health/privacy`, B, {}, 'GET')).status, 200, 'B n’est pas pénalisé par A');
    });
  });

  it('un x-user-uid forgé ne permet pas d’échapper au compteur de son vrai compte ni de consommer celui d’un autre', async () => {
    await withServer(makeApp(2), async (url) => {
      for (let i = 0; i < 2; i++) await json(`${url}/api/health/privacy`, { ...A, 'x-user-uid': 'uid-B' }, {}, 'GET');
      assert.equal((await json(`${url}/api/health/privacy`, { ...A, 'x-user-uid': 'uid-B' }, {}, 'GET')).status, 429);
      assert.equal((await json(`${url}/api/health/privacy`, B, {}, 'GET')).status, 200);
    });
  });
});

describe('fuites : erreurs, en-têtes, CORS', () => {
  it('la clé de l’utilisateur citée par le fournisseur n’est jamais renvoyée au navigateur', async () => {
    providerReply = () =>
      new Response(JSON.stringify({ error: { message: `Incorrect API key provided: ${KEY_B}. Bearer ${KEY_B} /home/app/server.ts:12` } }), { status: 401, headers: { 'content-type': 'application/json' } });
    await withServer(makeApp(), async (url) => {
      const res = await json(`${url}/api/ai/run`, B, aiBody({ apiKey: KEY_B }));
      const text = await res.text();
      assert.ok(res.status >= 400);
      assert.ok(!text.includes(KEY_B), text);
      assert.ok(!text.includes('/home/app/server.ts'), 'aucun chemin serveur en production');
    });
  });

  it('en-têtes de sécurité présents ; réponses /api jamais mises en cache ; x-powered-by absent', async () => {
    const app = makeApp();
    app.disable('x-powered-by');
    await withServer(app, async (url) => {
      const res = await json(`${url}/api/health/privacy`, A, {}, 'GET');
      const h = res.headers;
      assert.equal(h.get('x-content-type-options'), 'nosniff');
      assert.equal(h.get('x-frame-options'), 'SAMEORIGIN');
      assert.match(h.get('content-security-policy') || '', /frame-ancestors 'self'/);
      assert.equal(h.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.match(h.get('permissions-policy') || '', /geolocation=\(\)/);
      assert.equal(h.get('cache-control'), 'no-store');
      assert.equal(h.get('x-powered-by'), null);
      assert.equal(h.get('access-control-allow-origin'), null, 'pas de CORS ouvert');
    });
  });

  it('CORS fermé : une origine étrangère est refusée (403), même avec un token valide et quelle que soit la casse du chemin', async () => {
    await withServer(makeApp(), async (url) => {
      for (const p of ['/api/account/state', '/API/ai/run']) {
        const res = await json(`${url}${p}`, { ...A, origin: 'https://evil.example' }, {}, 'GET');
        assert.equal(res.status, 403, p);
        assert.equal(((await res.json()) as { code: string }).code, 'CORS_FORBIDDEN');
        assert.equal(res.headers.get('access-control-allow-origin'), null);
      }
      const pre = await fetch(`${url}/api/ai/run`, { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } });
      assert.equal(pre.status, 403);
      assert.equal((await json(`${url}/api/health/privacy`, { ...A, origin: url }, {}, 'GET')).status, 200, 'même origine : OK');
    });
  });
});
