import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** GET/PUT /api/account/state : aucune clé API en clair dans les réponses, et jamais d'écrasement par un masque. */
process.env.NODE_ENV = 'production';
delete process.env.APP_API_KEY;
process.env.FIREBASE_PROJECT_ID = 'nexus-test-project';
process.env.ACCOUNT_VAULT_SECRET = 'secret-masquage-de-test-0123456789abcdef';
process.env.ACCOUNT_VAULT_DIR = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-mask-')), 'accounts');
delete process.env.FIREBASE_CERTS_URL;

const auth = await import('../server/middleware/auth');
const store = await import('../server/account/store');

after(() => {
  store.clearAccountMemoryStoreForTests();
  fs.rmSync(path.dirname(process.env.ACCOUNT_VAULT_DIR!), { recursive: true, force: true });
});

const now = Math.floor(Date.now() / 1000);
const base0 = { iss: 'https://securetoken.google.com/nexus-test-project', aud: 'nexus-test-project', exp: now + 3600, iat: now, email_verified: true };
const CLAIMS: Record<string, Record<string, unknown>> = {
  'tok.user.old': { ...base0, sub: 'uid-M', email: 'm@example.test', auth_time: now - 7200 },
  'tok.user.fresh': { ...base0, sub: 'uid-M', email: 'm@example.test', auth_time: now - 20 },
  'tok.user.noauth': { ...base0, sub: 'uid-M', email: 'm@example.test' },
};
const H = (t: string) => ({ 'x-id-token': t, 'content-type': 'application/json' });
const KEY = 'sk-or-v1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const DEEPSEEK = 'sk-deepseek-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const CF = 'cf-token-cccccccccccccccccccccccccccc';

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use(auth.createAdminAuthContextMiddleware({ force: true, verify: async (t) => (CLAIMS[t] as never) ?? null }));
  app.use(auth.createApiAuthGate());
  store.registerAccountRoutes(app);
  return app;
}

async function withServer(run: (url: string) => Promise<void>) {
  const server: Server = await new Promise((resolve) => {
    const s = makeApp().listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const put = (url: string, body: unknown, tok = 'tok.user.old') => fetch(`${url}/api/account/state`, { method: 'PUT', headers: H(tok), body: JSON.stringify(body) });
const get = (url: string, tok = 'tok.user.old', q = '') => fetch(`${url}/api/account/state${q}`, { headers: H(tok) });

beforeEach(() => {
  store.clearAccountMemoryStoreForTests();
  fs.rmSync(process.env.ACCOUNT_VAULT_DIR!, { recursive: true, force: true });
});

describe('masquage des clés dans /api/account/state', () => {
  it('ni GET ni PUT ne renvoient une clé en clair (corps entier), mais indiquent sa présence', async () => {
    await withServer(async (url) => {
      const saved = await put(url, {
        replaceKeys: true,
        apiKeys: [{ id: 'k_openrouter', provider: 'openrouter', key: KEY }, { id: 'k_deepseek', provider: 'deepseek', key: DEEPSEEK }],
        settings: { cloudflareApiToken: CF, falApiKey: '', dailyBudgetEur: 7 },
      });
      const putText = await saved.text();
      for (const secret of [KEY, DEEPSEEK, CF]) assert.ok(!putText.includes(secret), 'PUT sans secret');

      for (const q of ['', '?reveal=1']) {
        const res = await get(url, 'tok.user.old', q);
        const text = await res.text();
        for (const secret of [KEY, DEEPSEEK, CF]) assert.ok(!text.includes(secret), `GET${q} sans secret`);
        const body = JSON.parse(text);
        assert.equal(body.masked, true);
        const or = body.apiKeys.find((k: any) => k.provider === 'openrouter');
        assert.equal(or.key, '');
        assert.equal(or.hasKey, true);
        assert.equal(or.keyHint, `…${KEY.slice(-4)}`);
        assert.equal(body.settings.cloudflareApiToken, undefined);
        assert.equal(body.settings.secretHints.cloudflareApiToken, `…${CF.slice(-4)}`);
        assert.equal(body.settings.dailyBudgetEur, 7, 'les réglages non secrets restent visibles');
        assert.equal(body.state.apiKeys[0].key, '', 'même l\'objet `state` est masqué');
      }
      assert.equal(res_cacheControl(await get(url)), 'no-store');
      // Le serveur, lui, garde et utilise la vraie clé.
      assert.equal(store.getAccountApiKeysMap('uid-M').openrouter, KEY);
    });
  });

  it('lecture en clair (reveal) réservée à une connexion de moins de 5 min', async () => {
    await withServer(async (url) => {
      await put(url, { apiKeys: [{ id: 'k_openrouter', provider: 'openrouter', key: KEY }] });
      const fresh = (await (await get(url, 'tok.user.fresh', '?reveal=1')).json()) as any;
      assert.equal(fresh.masked, false);
      assert.equal(fresh.apiKeys[0].key, KEY);
      const freshNoFlag = (await (await get(url, 'tok.user.fresh')).json()) as any;
      assert.equal(freshNoFlag.apiKeys[0].key, '', 'sans reveal=1 : masqué même en connexion récente');
      for (const tok of ['tok.user.old', 'tok.user.noauth']) {
        const stale = (await (await get(url, tok, '?reveal=1')).json()) as any;
        assert.equal(stale.apiKeys[0].key, '', `${tok} : jeton ancien/sans auth_time = masqué`);
      }
    });
  });

  it('reveal refusé (connexion ancienne) : signalé par revealDenied, jamais une liste vide silencieuse ; accepté si récent', async () => {
    await withServer(async (url) => {
      await put(url, { apiKeys: [{ id: 'k_openrouter', provider: 'openrouter', key: KEY }] });
      const stale = (await (await get(url, 'tok.user.old', '?reveal=1')).json()) as any;
      assert.equal(stale.revealDenied, 'reauth_required');
      assert.equal(stale.revealMaxAgeSec, 300);
      assert.equal(stale.masked, true);
      assert.equal(stale.apiKeys[0].key, '');
      assert.equal(stale.apiKeys[0].hasKey, true);
      assert.equal(stale.apiKeys[0].keyHint, '…aaaa');
      assert.equal(JSON.stringify(stale).includes(KEY), false);
      const noFlag = (await (await get(url, 'tok.user.old')).json()) as any;
      assert.equal(noFlag.revealDenied, undefined, 'sans reveal=1 : pas de signal de refus');
      const fresh = (await (await get(url, 'tok.user.fresh', '?reveal=1')).json()) as any;
      assert.equal(fresh.revealDenied, undefined);
      assert.equal(fresh.apiKeys[0].key, KEY);
    });
  });

  it('renvoyer la version masquée (mode remplacement ou fusion) ne détruit jamais la clé enregistrée', async () => {
    await withServer(async (url) => {
      await put(url, { replaceKeys: true, apiKeys: [{ id: 'k_openrouter', provider: 'openrouter', key: KEY }, { id: 'k_deepseek', provider: 'deepseek', key: DEEPSEEK }] });
      const masked = ((await (await get(url)).json()) as any).apiKeys;

      await put(url, { replaceKeys: true, apiKeys: masked });
      assert.equal(store.getAccountApiKeysMap('uid-M').openrouter, KEY);
      assert.equal(store.getAccountApiKeysMap('uid-M').deepseek, DEEPSEEK);

      await put(url, { apiKeys: masked });
      assert.equal(store.getAccountApiKeysMap('uid-M').openrouter, KEY);

      // Un masque d'affichage tapé/collé n'est jamais une clé.
      for (const fake of ['…aaaa', '••••••••', '************aaaa']) {
        await put(url, { replaceKeys: true, apiKeys: [{ id: 'k_openrouter', provider: 'openrouter', key: fake, hasKey: true }] });
        assert.equal(store.getAccountApiKeysMap('uid-M').openrouter, KEY, `masque ${fake} ignoré`);
      }
      assert.equal(JSON.stringify(store.getAccountState('uid-M')).includes('hasKey'), false, 'les métadonnées de masque ne sont jamais enregistrées');
    });
  });

  it('un effacement explicite (sans indicateur hasKey) fonctionne toujours ; une nouvelle clé remplace l\'ancienne', async () => {
    await withServer(async (url) => {
      await put(url, { replaceKeys: true, apiKeys: [{ id: 'k_openrouter', provider: 'openrouter', key: KEY }, { id: 'k_deepseek', provider: 'deepseek', key: DEEPSEEK }] });
      await put(url, { replaceKeys: true, apiKeys: [{ id: 'k_openrouter', provider: 'openrouter', key: '' }, { id: 'k_deepseek', provider: 'deepseek', key: 'sk-nouvelle-clef-deepseek-1234567890' }] });
      assert.equal(store.getAccountApiKeysMap('uid-M').openrouter, undefined);
      assert.equal(store.getAccountApiKeysMap('uid-M').deepseek, 'sk-nouvelle-clef-deepseek-1234567890');
    });
  });

  it('secrets de réglages : vide/masque conserve, clearSecretSettings efface, secretHints jamais enregistré', async () => {
    await withServer(async (url) => {
      await put(url, { settings: { cloudflareApiToken: CF, falApiKey: 'fal-key-dddddddddddddddddddddd' } });
      await put(url, { settings: { cloudflareApiToken: '', falApiKey: '••••', secretHints: { falApiKey: '…dddd' } } });
      const s = store.getAccountState('uid-M').settings as Record<string, unknown>;
      assert.equal(s.cloudflareApiToken, CF);
      assert.equal(s.falApiKey, 'fal-key-dddddddddddddddddddddd');
      assert.equal(s.secretHints, undefined);

      await put(url, { settings: { cloudflareApiToken: '' }, clearSecretSettings: ['cloudflareApiToken', 'nimportequoi'] });
      const s2 = store.getAccountState('uid-M').settings as Record<string, unknown>;
      assert.equal(s2.cloudflareApiToken, '');
      assert.equal(s2.falApiKey, 'fal-key-dddddddddddddddddddddd');
    });
  });
});

function res_cacheControl(r: Response): string | null {
  return r.headers.get('cache-control');
}

describe('helpers de masquage', () => {
  it('secretHint : 4 derniers caractères seulement pour une clé longue', () => {
    assert.equal(store.secretHint('abcdefghijklmnopqrstuvwxyz'), '…wxyz');
    assert.equal(store.secretHint('short'), '••••');
  });
  it('hasRecentSignIn', () => {
    const n = 1_800_000_000_000;
    assert.equal(auth.hasRecentSignIn({ auth_time: n / 1000 - 100 } as never, 300, n), true);
    assert.equal(auth.hasRecentSignIn({ auth_time: n / 1000 - 301 } as never, 300, n), false);
    assert.equal(auth.hasRecentSignIn({ auth_time: n / 1000 + 3600 } as never, 300, n), false, 'auth_time dans le futur refusé');
    assert.equal(auth.hasRecentSignIn({} as never, 300, n), false);
    assert.equal(auth.hasRecentSignIn(null, 300, n), false);
  });
});

describe('client : clés masquées par le serveur', () => {
  it('une clé masquée n\'écrase jamais la clé locale ; vider explicitement retire hasKey (sinon le serveur la garderait)', async () => {
    const acc = await import('../src/lib/accountState');
    const masked = { id: 'k_openrouter', provider: 'openrouter', service: 'OpenRouter', key: '', hasKey: true, keyHint: '…aaaa', masked: true, date: 'x' } as never;
    const local = { id: 'k_openrouter', provider: 'openrouter', service: 'OpenRouter', key: KEY, date: 'x' } as never;
    const merged = acc.normalizeAndMergeApiKeys([], [local], [masked]);
    const or = merged.find((k) => k.provider === 'openrouter')!;
    assert.equal(or.key, KEY);
    assert.equal(or.hasKey, undefined, 'clé réelle présente : plus de métadonnées de masque');

    // Appareil sans clé locale : l'indicateur est conservé et sera renvoyé tel quel au serveur (clé conservée côté serveur).
    const onlyMasked = acc.normalizeAndMergeApiKeys([], [masked]).find((k) => k.provider === 'openrouter')!;
    assert.equal(onlyMasked.key, '');
    assert.equal(onlyMasked.hasKey, true);

    // Effacement explicite via le formulaire : l'enregistrement édité porte encore hasKey, il doit être retiré.
    const cleared = acc.upsertApiKeyRecord([masked], { ...(masked as object), key: '' } as never).find((k) => k.provider === 'openrouter')!;
    assert.equal(cleared.key, '');
    assert.equal(cleared.hasKey, undefined);
  });
});

describe('client : récupération des clés du coffre serveur (appareil neuf / cache vidé)', () => {
  const serverOnly = (provider: string, hint: string) => ({ id: `k_${provider}`, provider, service: provider, key: '', hasKey: true, keyHint: hint, masked: true, date: 'x' }) as never;
  const jsonRes = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

  it('clé serveur seule : affichée « ••••1234 », reconnue comme serveur-seul, jamais comme vide', async () => {
    const acc = await import('../src/lib/accountState');
    const rec = serverOnly('openrouter', '…aaaa');
    assert.equal(acc.isServerOnlyKey(rec), true);
    assert.equal(acc.hasStoredKey(rec), true);
    assert.equal(acc.storedKeyHint(rec), '••••aaaa');
    assert.equal(acc.countServerOnlyKeys([rec, { id: 'x', provider: 'deepseek', key: DEEPSEEK, date: 'x' } as never]), 1);
    assert.equal(acc.isServerOnlyKey({ id: 'x', provider: 'deepseek', key: DEEPSEEK } as never), false);
    assert.equal(acc.hasStoredKey({ id: 'y', provider: 'deepseek', key: '' } as never), false);
    assert.equal(acc.storedKeyHint({ id: 'x', provider: 'deepseek', key: DEEPSEEK } as never), '••••bbbb');
  });

  it('reveal : refus (reauth_required), succès, et erreur réseau/serveur = unavailable, sans aucune écriture', async () => {
    const acc = await import('../src/lib/accountState');
    const calls: Array<{ url: string; method?: string }> = [];
    const spy = (inner: typeof fetch) => (async (u: string, init?: RequestInit) => { calls.push({ url: String(u), method: init?.method }); return inner(u, init); }) as unknown as typeof fetch;

    const denied = await acc.revealAccountKeysFromServer('uid-M', spy(jsonRes({ ok: true, masked: true, revealDenied: 'reauth_required', apiKeys: [serverOnly('openrouter', '…aaaa')] })));
    assert.deepEqual(denied, { status: 'reauth_required' });

    const okRes = await acc.revealAccountKeysFromServer('uid-M', spy(jsonRes({ ok: true, masked: false, apiKeys: [{ id: 'k_openrouter', provider: 'openrouter', key: KEY, date: 'x' }] })));
    assert.equal(okRes.status, 'revealed');
    assert.equal((okRes as any).apiKeys[0].key, KEY);

    assert.deepEqual(await acc.revealAccountKeysFromServer('uid-M', spy(jsonRes({}, false))), { status: 'unavailable' });
    assert.deepEqual(await acc.revealAccountKeysFromServer('uid-M', (async () => { throw new Error('réseau'); }) as never), { status: 'unavailable' });
    assert.deepEqual(await acc.revealAccountKeysFromServer('', spy(jsonRes({}))), { status: 'unavailable' });

    assert.ok(calls.length >= 2);
    assert.ok(calls.every((c) => c.url === '/api/account/state?reveal=1' && c.method === 'GET'), 'lecture seule : jamais de PUT/POST');
  });

  it('mergeRevealedKeys : la clé révélée remplace le masque ; un masque ne remplace jamais une vraie clé ; clés locales conservées', async () => {
    const acc = await import('../src/lib/accountState');
    const local = [
      serverOnly('openrouter', '…aaaa'),
      { id: 'k_deepseek', provider: 'deepseek', service: 'DeepSeek', key: DEEPSEEK, date: 'x' },
      { id: 'k_other', provider: 'other', service: 'Perso', key: CF, date: 'x' },
    ] as never[];
    const revealed = [{ id: 'k_openrouter', provider: 'openrouter', service: 'OpenRouter', key: KEY, date: 'x' }] as never[];
    const merged = acc.mergeRevealedKeys(local, revealed);
    const by = (p: string) => merged.find((k) => k.provider === p)!;
    assert.equal(by('openrouter').key, KEY);
    assert.equal(by('openrouter').hasKey, undefined);
    assert.equal(by('deepseek').key, DEEPSEEK);
    assert.equal(by('other').key, CF);

    // Inverse : on a déjà la vraie clé, le serveur ne renvoie qu'un masque -> la vraie clé reste.
    const back = acc.mergeRevealedKeys(
      [{ id: 'k_openrouter', provider: 'openrouter', service: 'OpenRouter', key: KEY, date: 'x' }] as never[],
      [serverOnly('openrouter', '…aaaa')]
    );
    assert.equal(back.find((k) => k.provider === 'openrouter')!.key, KEY);
  });
});
