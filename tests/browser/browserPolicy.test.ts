/** Navigateur interne : politique d'adresses, SSRF et interception réseau (aucun réseau réel). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createHostPolicy,
  decideRequest,
  interpretAddress,
  interpretStrictUrl,
  preflightRequest,
  resolveSearchEngine,
  searchUrl,
} from '../../server/browser/policy';

describe('navigateur interne : barre d’adresse', () => {
  it('accepte une adresse complète, un domaine nu et un domaine avec chemin', () => {
    const full = interpretAddress('https://exemple.fr/article?id=2#top');
    assert.equal(full.ok, true);
    assert.equal(full.ok && full.kind, 'url');
    assert.equal(full.ok && full.url, 'https://exemple.fr/article?id=2');

    const bare = interpretAddress('exemple.fr');
    assert.equal(bare.ok && bare.url, 'https://exemple.fr/');

    const withPath = interpretAddress('www.exemple.fr/a/b');
    assert.equal(withPath.ok && withPath.url, 'https://www.exemple.fr/a/b');
  });

  it('transforme un texte libre en recherche exécutée dans Chromium', () => {
    const out = interpretAddress('météo Lyon demain');
    assert.equal(out.ok, true);
    if (!out.ok || out.kind !== 'search') throw new Error('recherche attendue');
    assert.equal(out.query, 'météo Lyon demain');
    assert.equal(out.url, searchUrl('météo Lyon demain', 'duckduckgo'));
    assert.match(out.url, /^https:\/\/duckduckgo\.com\/\?/);
    assert.ok(out.url.includes(encodeURIComponent('météo Lyon demain')));
  });

  it('refuse les protocoles locaux et les identifiants dans l’adresse', () => {
    for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'chrome://settings', 'ftp://exemple.fr']) {
      const out = interpretAddress(bad);
      assert.equal(out.ok, false, bad);
      assert.equal(out.ok === false && out.status, 400, bad);
    }
    const creds = interpretAddress('https://user:pass@exemple.fr/');
    assert.equal(creds.ok, false);
  });

  it('refuse les hôtes internes, les métadonnées cloud et les notations IP évasives', () => {
    for (const bad of [
      'http://127.0.0.1:3000/',
      'http://localhost:8080/admin',
      'http://169.254.169.254/latest/meta-data',
      'http://[::1]/',
      'http://10.0.0.5/',
      'http://192.168.1.1/',
      'http://0177.0.0.1/',
      'http://2130706433/',
      'http://metadata.google.internal/',
    ]) {
      const out = interpretAddress(bad);
      assert.equal(out.ok, false, bad);
      assert.equal(out.ok === false && out.status, 403, bad);
    }
  });

  it('les outils de l’agent n’acceptent pas de recherche implicite', () => {
    assert.equal(interpretStrictUrl('météo Lyon').ok, false);
    assert.equal(interpretStrictUrl('exemple.fr').ok, true);
  });

  it('résout le moteur de recherche configuré sans accepter n’importe quelle valeur', () => {
    assert.equal(resolveSearchEngine('bing'), 'bing');
    assert.equal(resolveSearchEngine('pas-un-moteur'), 'duckduckgo');
    assert.equal(resolveSearchEngine(undefined), 'duckduckgo');
  });
});

describe('navigateur interne : interception réseau', () => {
  it('laisse passer les données embarquées et les sites publics', () => {
    assert.deepEqual(preflightRequest('data:image/png;base64,AAA'), { allow: true });
    assert.deepEqual(preflightRequest('blob:https://exemple.fr/x'), { allow: true });
    assert.deepEqual(preflightRequest('about:blank'), { allow: true });
    const pub = preflightRequest('https://exemple.fr/style.css');
    assert.equal(pub.allow, true);
    assert.equal(pub.allow && pub.checkHost, 'exemple.fr');
  });

  it('bloque fichiers, protocoles internes et hôtes privés littéraux', () => {
    for (const bad of ['file:///etc/hosts', 'chrome://version', 'ftp://exemple.fr/x', 'http://127.0.0.1/', 'http://169.254.169.254/', 'http://10.1.2.3/x']) {
      const out = preflightRequest(bad);
      assert.equal(out.allow, false, bad);
    }
  });

  it('un domaine qui résout vers une adresse privée est refusé (anti-rebinding)', async () => {
    const calls: string[] = [];
    const policy = createHostPolicy({
      lookup: async (host) => {
        calls.push(host);
        return host === 'rebind.test' ? ['10.0.0.7'] : ['93.184.216.34'];
      },
      now: () => 1_000,
    });
    assert.equal(await policy.isPublic('rebind.test'), false);
    assert.equal(await policy.isPublic('exemple.fr'), true);
    assert.deepEqual(await decideRequest('https://rebind.test/x', policy), { allow: false, reason: 'hôte non public (rebind.test)' });
    assert.deepEqual(await decideRequest('https://exemple.fr/x', policy), { allow: true });
  });

  it('met la résolution DNS en cache pour ne pas ralentir chaque requête', async () => {
    let hits = 0;
    const policy = createHostPolicy({
      lookup: async () => { hits += 1; return ['93.184.216.34']; },
      now: () => 5_000,
    });
    await Promise.all([policy.isPublic('exemple.fr'), policy.isPublic('exemple.fr'), policy.isPublic('exemple.fr')]);
    await policy.isPublic('exemple.fr');
    assert.equal(hits, 1);
    assert.equal(await policy.verify('exemple.fr'), true);
    assert.equal(hits, 2, 'verify court-circuite le cache');
    assert.ok(policy.size() >= 1);
  });

  it('une résolution en échec est refusée (fail-closed)', async () => {
    const policy = createHostPolicy({ lookup: async () => { throw new Error('ENOTFOUND'); } });
    assert.equal(await policy.isPublic('inexistant.test'), false);
    assert.equal((await decideRequest('https://inexistant.test/', policy)).allow, false);
  });
});
