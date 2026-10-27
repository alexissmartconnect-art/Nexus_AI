import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import { isDevMode, isProductionMode } from '../server/runtime/mode';
import { createSecurityHeadersMiddleware, isRequestOriginAllowed } from '../server/security/headers';
import { redactDeep, redactSecrets, scrubInternals, installLogRedaction } from '../server/security/redact';
import { globalErrorHandler } from '../server/runtime/errorHandling';
import { createStaticShieldMiddleware, isSensitiveStaticPath, isAdminOnlyRoute } from '../server/middleware/auth';
import { createApiRateLimiter } from '../server/middleware/rateLimit';

const SK = 'sk-or-v1-0123456789abcdef0123456789abcdef';

describe('mode d’exécution : production par défaut', () => {
  it('NODE_ENV absent ou inconnu = production ; seuls development et test = dev', () => {
    assert.equal(isProductionMode({} as NodeJS.ProcessEnv), true);
    assert.equal(isProductionMode({ NODE_ENV: 'staging' } as NodeJS.ProcessEnv), true);
    assert.equal(isProductionMode({ NODE_ENV: 'production' } as NodeJS.ProcessEnv), true);
    assert.equal(isDevMode({ NODE_ENV: 'development' } as NodeJS.ProcessEnv), true);
    assert.equal(isDevMode({ NODE_ENV: 'test' } as NodeJS.ProcessEnv), true);
    assert.equal(isProductionMode({ NODE_ENV: 'development' } as NodeJS.ProcessEnv), false);
  });
});

describe('masquage des secrets et des détails internes', () => {
  it('redactSecrets masque clés connues, Bearer, ?key=', () => {
    const out = redactSecrets(`échec ${SK} Bearer abcdefghijklmnop1234 https://x/y?key=AIzaSyAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA&a=1`, ['clé-perso-longue-1']);
    assert.ok(!out.includes(SK));
    assert.ok(!out.includes('abcdefghijklmnop1234'));
    assert.ok(!out.includes('AIzaSyAAAA'));
    assert.match(out, /&a=1/);
  });

  it('redactDeep traverse objets et tableaux et masque la clé propre de l’appelant', () => {
    const out = redactDeep({ error: { message: 'bad macle-secrete-de-A', list: ['x macle-secrete-de-A'] } }, ['macle-secrete-de-A']);
    assert.ok(!JSON.stringify(out).includes('macle-secrete-de-A'));
  });

  it('scrubInternals retire stack, lignes « at … » et chemins absolus', () => {
    const out = scrubInternals<Record<string, any>>({ error: 'boom\n    at fn (/home/app/server.ts:1:2)\nsuite /srv/app/.data/accounts/x.enc.json', stack: 'trace', nested: { traceback: 'x', C: 'C:\\Users\\a\\b.ts' } });
    const text = JSON.stringify(out);
    assert.ok(!text.includes('/home/app'));
    assert.ok(!text.includes('/srv/app'));
    assert.ok(!text.includes('C:\\\\Users'));
    assert.ok(!('stack' in out));
    assert.ok(!('traceback' in out.nested));
  });

  it('les journaux serveur ne contiennent jamais une clé', () => {
    const lines: string[] = [];
    const fake = { log: (...a: unknown[]) => lines.push(a.join(' ')), info: (...a: unknown[]) => lines.push(a.join(' ')), warn: (...a: unknown[]) => lines.push(a.join(' ')), error: (...a: unknown[]) => lines.push(a.join(' ')) };
    installLogRedaction(fake as never);
    fake.log(`clé ${SK}`);
    fake.error(new Error(`échec ${SK}`));
    fake.warn('x', { k: SK });
    assert.ok(lines.length === 3);
    assert.ok(lines.every((l) => !l.includes(SK)), lines.join('\n'));
  });
});

async function withApp(app: express.Express, fn: (url: string) => Promise<void>) {
  const server = await new Promise<import('node:http').Server>((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  try { await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); }
  finally { await new Promise<void>((r) => server.close(() => r())); }
}

describe('erreurs sans fuite en production', () => {
  it('une exception 5xx renvoie un message générique, sans stack ni chemin ni clé', async () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const origErr = console.error;
    console.error = () => {};
    try {
      const app = express();
      app.get('/api/boom', () => { throw new Error(`ECONNREFUSED /srv/app/db.sqlite ${SK}`); });
      app.use(globalErrorHandler);
      await withApp(app, async (url) => {
        const res = await fetch(`${url}/api/boom`);
        const text = await res.text();
        assert.equal(res.status, 500);
        assert.ok(!text.includes('/srv/app') && !text.includes(SK) && !text.includes(' at '), text);
      });
    } finally {
      console.error = origErr;
      process.env.NODE_ENV = prev;
    }
  });
});

describe('en-têtes et origines', () => {
  it('ALLOWED_FRAME_ANCESTORS étend frame-ancestors (et retire X-Frame-Options)', async () => {
    const app = express();
    app.use(createSecurityHeadersMiddleware({ NODE_ENV: 'production', ALLOWED_FRAME_ANCESTORS: 'https://ai.studio' } as never));
    app.get('/', (_req, res) => res.send('ok'));
    await withApp(app, async (url) => {
      const res = await fetch(url);
      assert.match(res.headers.get('content-security-policy') || '', /frame-ancestors 'self' https:\/\/ai\.studio/);
      assert.equal(res.headers.get('x-frame-options'), null);
      assert.equal(res.headers.get('cache-control'), null, 'les fichiers statiques gardent leur cache');
    });
  });

  it('HSTS seulement en production derrière HTTPS', async () => {
    const mk = (env: Record<string, string>) => {
      const app = express();
      app.use(createSecurityHeadersMiddleware(env as never));
      app.get('/', (_r, res) => res.send('ok'));
      return app;
    };
    await withApp(mk({ NODE_ENV: 'production' }), async (url) => {
      assert.match((await fetch(url, { headers: { 'x-forwarded-proto': 'https' } })).headers.get('strict-transport-security') || '', /max-age=/);
      assert.equal((await fetch(url)).headers.get('strict-transport-security'), null);
    });
    await withApp(mk({ NODE_ENV: 'development' }), async (url) => {
      assert.equal((await fetch(url, { headers: { 'x-forwarded-proto': 'https' } })).headers.get('strict-transport-security'), null);
    });
  });

  it('isRequestOriginAllowed (WebSocket /api/live)', () => {
    const prod = { NODE_ENV: 'production', ALLOWED_ORIGINS: 'https://app.example.com/' } as never;
    assert.equal(isRequestOriginAllowed(undefined, 'site.test', prod), true, 'client non navigateur');
    assert.equal(isRequestOriginAllowed('https://site.test', 'site.test', prod), true);
    assert.equal(isRequestOriginAllowed('https://app.example.com', 'site.test', prod), true);
    assert.equal(isRequestOriginAllowed('https://evil.example', 'site.test', prod), false);
    assert.equal(isRequestOriginAllowed('not a url', 'site.test', prod), false);
    assert.equal(isRequestOriginAllowed('http://localhost:5173', 'site.test', prod), false, 'localhost refusé en production');
    assert.equal(isRequestOriginAllowed('http://localhost:5173', 'site.test', { NODE_ENV: 'development' } as never), true);
  });
});

describe('fichiers non servis (.data, coffres, règles)', () => {
  const blocked = [
    '/.data/accounts/ab12.enc.json', '/.data/accounts/.vault-check', '/%2edata/accounts/x.enc.json', '/x/a.enc.json?x=1',
    '/cockpit_state.json', '/firestore.rules', '/server.ts', '/.env', '/.git/config', '/dist/assets/app.js.map', '/key.pem', '/package.json',
    '/%2e%2e/.env', '/.DATA/accounts/a.enc.json',
  ];
  for (const p of blocked) it(`bloqué : ${p}`, () => assert.equal(isSensitiveStaticPath(p), true));

  it('les ressources publiques passent ; le bouclier répond 404 sans corps', async () => {
    assert.equal(isSensitiveStaticPath('/assets/index-abc123.js'), false);
    assert.equal(isSensitiveStaticPath('/index.html'), false);
    const app = express();
    app.use(createStaticShieldMiddleware());
    app.use((_req, res) => res.send('servi'));
    await withApp(app, async (url) => {
      assert.equal((await fetch(`${url}/.data/accounts/a.enc.json`)).status, 404);
      assert.equal(await (await fetch(`${url}/index.html`)).text(), 'servi');
    });
  });

  it('server.ts ne sert pas le répertoire de travail et monte le bouclier avant le statique', () => {
    const src = fs.readFileSync('server.ts', 'utf8');
    assert.ok(!/express\.static\(process\.cwd\(\)/.test(src));
    const shield = src.indexOf('createStaticShieldMiddleware()');
    const stat = src.indexOf('express.static(');
    assert.ok(shield > -1 && stat > -1 && shield < stat, 'bouclier avant express.static');
  });
});

describe('limiteur : unités', () => {
  const mkReq = (path: string, ip = '1.1.1.1') => ({ path, ip, headers: {} }) as never;
  const mkRes = () => {
    const r = { code: 200, headers: {} as Record<string, string>, setHeader(k: string, v: string) { this.headers[k] = v; }, status(c: number) { this.code = c; return this; }, json() { return this; } };
    return r;
  };

  it('compteurs ip: et uid: séparés, fenêtre qui se réinitialise, pas de données utilisateur', () => {
    let t = 1000;
    const rl = createApiRateLimiter({ ipMax: 2, userMax: 2, windowMs: 1000, now: () => t });
    const hit = (ip: string) => { const res = mkRes(); let passed = false; rl(mkReq('/api/x', ip), res as never, () => { passed = true; }); return passed; };
    assert.deepEqual([hit('1.1.1.1'), hit('1.1.1.1'), hit('1.1.1.1')], [true, true, false]);
    assert.equal(hit('2.2.2.2'), true, 'autre IP indépendante');
    t += 1500;
    assert.equal(hit('1.1.1.1'), true, 'fenêtre réinitialisée');
    const mk = mkReq('/hors-api');
    let passed = false; rl(mk, mkRes() as never, () => { passed = true; });
    assert.ok(passed, 'hors /api non limité');
    rl._purge();
    assert.ok(rl._size() <= 3);
  });
});

describe('routes réservées à l’administrateur', () => {
  it('liste fermée, insensible à la casse', () => {
    for (const p of ['/api/python/run', '/API/Proton/send', '/api/agent/cockpit/state', '/api/health/system', '/api/health/providers', '/api/export/zip', '/api/download/hostinger-zip']) {
      assert.equal(isAdminOnlyRoute(p), true, p);
    }
    for (const p of ['/api/ai/run', '/api/account/state', '/api/health/privacy', '/api/health/provider', '/api/mcp/servers']) {
      assert.equal(isAdminOnlyRoute(p), false, p);
    }
  });
});

describe('analyse statique de server.ts : la clé serveur reste réservée à l’admin', () => {
  const lines = fs.readFileSync('server.ts', 'utf8').split('\n');
  const KEY_USE = /process\.env\.[A-Z_]*(?:API_KEY|_TOKEN|SECRET)\b/;

  it('toute lecture de clé serveur (hors Boolean/diagnostic) est précédée d’un contrôle administrateur', () => {
    const offenders: string[] = [];
    lines.forEach((line, i) => {
      if (!KEY_USE.test(line)) return;
      if (/Boolean\(|^\s*\/\//.test(line)) return;
      if (/process\.env\.(?:APP_API_KEY|WEBHOOK_SECRET|ACCOUNT_VAULT_SECRET)/.test(line)) return;
      const ctx = lines.slice(Math.max(0, i - 5), i + 4).join('\n');
      if (!/isServerAdminUser|isAdminClaims|\bisAdmin\b/.test(ctx)) offenders.push(`${i + 1}: ${line.trim()}`);
    });
    // Seul reste toléré : le choix du moteur d’image (présence, jamais la valeur)
    const unexpected = offenders.filter((o) => !/engine = \(process\.env\.AGNES_API_KEY \?/.test(o));
    assert.deepEqual(unexpected, []);
  });

  it('aucune clé n’est lue dans l’URL (journaux, historique, Referer)', () => {
    const q = lines.map((l, i) => [l, i + 1] as const).filter(([l]) => /req\.query\.[A-Za-z]*(?:apiKey|api_key|key|token)\b/i.test(l));
    assert.deepEqual(q, []);
  });
});

describe('firestore.rules : isolation par request.auth.uid', () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  it('profil et sous-collections réservés au propriétaire ; admin exige un e-mail vérifié', () => {
    assert.match(rules, /request\.auth\.uid == userId/);
    assert.match(rules, /email_verified == true/);
    assert.match(rules, /match \/apiKeys\/\{keyId\}\s*\{\s*allow read, write: if isOwner\(userId\);/);
    assert.match(rules, /match \/\{allChildren=\*\*\}\s*\{\s*allow read, write: if isOwner\(userId\);/);
  });
  it('/test en lecture seule ; création de profil sans élévation (role/credits/planName…)', () => {
    assert.match(rules, /match \/test\/\{docId\}\s*\{[^}]*allow write: if false;/);
    assert.match(rules, /allow create: if isAdmin\(\) \|\| \(isOwner\(userId\)/);
    assert.match(rules, /hasAny\(\['planName', 'validUntil', 'credits', 'isBlocked', 'role'\]\)/);
    assert.ok(!/allow (read, )?write: if isSignedIn\(\)/.test(rules), 'aucune écriture ouverte à tout compte connecté');
    assert.ok(!/match \/\{document=\*\*\}[^}]*allow[^;]*if true/.test(rules));
  });
});

describe('firestore.rules : cohérence des administrateurs avec le serveur', () => {
  it('chaque admin par défaut du serveur figure dans les règles (e-mail vérifié exigé)', async () => {
    const rules = fs.readFileSync('firestore.rules', 'utf8');
    const { ADMIN_EMAILS } = await import('../server/middleware/auth');
    const defaults = ['alexis.smartconnect@gmail.com', 'laptek2607@gmail.com'];
    for (const email of defaults) {
      assert.ok(ADMIN_EMAILS.includes(email), `${email} doit rester admin côté serveur`);
      assert.ok(rules.includes(`request.auth.token.email == '${email}'`), `${email} absent des règles`);
    }
    assert.match(rules, /request\.auth\.token\.admin == true/);
  });
  it('aucune règle ne donne l\'accès aux données privées à isAdmin()', () => {
    const rules = fs.readFileSync('firestore.rules', 'utf8');
    const priv = rules.slice(rules.indexOf('// Private User Sub-collections'));
    assert.ok(!priv.includes('isAdmin()'));
  });
});
