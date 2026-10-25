/**
 * Protection SSRF (analyse vidéo, fetch serveur). Aucun réseau : fetch et DNS sont injectés.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertHostResolvesPublic, isPrivateOrMetadataHost, isSafeUrl, safeFetchWithTimeout } from '../server/security/ssrf';
import { hostMatchesDomain, isTikTokUrl, isYouTubeVideoUrl, parsePublicHttpUrl } from '../server/security/videoUrl';

const publicLookup = async () => ['93.184.216.34'];

describe('détection des hôtes internes', () => {
  it('bloque loopback, privé, métadonnées cloud et notations évasives', () => {
    for (const h of ['127.0.0.1', '10.0.0.5', '172.16.3.4', '192.168.1.1', '169.254.169.254', 'localhost', 'metadata.google.internal', '2130706433', '0x7f000001', '0177.0.0.1', '::1', 'fd00::1', 'fe80::1']) {
      assert.equal(isPrivateOrMetadataHost(h), true, h);
    }
  });

  it('bloque les IPv6 « mappées IPv4 » y compris en forme hexadécimale normalisée par new URL()', () => {
    assert.equal(new URL('http://[::ffff:127.0.0.1]/').hostname, '[::ffff:7f00:1]');
    for (const u of ['http://[::ffff:127.0.0.1]/', 'http://[::ffff:169.254.169.254]/', 'http://[::ffff:10.1.2.3]/', 'http://[::ffff:c0a8:101]/', 'http://[64:ff9b::7f00:1]/']) {
      assert.equal(isSafeUrl(u), false, u);
    }
    assert.equal(isSafeUrl('http://[::ffff:8.8.8.8]/'), true);
  });

  it('accepte une URL publique ordinaire', () => {
    assert.equal(isSafeUrl('https://www.tiktok.com/@a/video/1'), true);
    assert.equal(isSafeUrl('ftp://example.com/x'), false);
    assert.equal(isSafeUrl('https://user:pass@example.com/'), false);
  });
});

describe('hôtes ancrés (analyse vidéo)', () => {
  it('une URL interne contenant « tiktok.com » ailleurs que dans l’hôte n’est PAS une URL TikTok', () => {
    for (const u of [
      'http://169.254.169.254/latest/meta-data/?x=tiktok.com/t/abc',
      'http://127.0.0.1:8080/tiktok.com/@a/video/1',
      'https://evil.example/tiktok.com/t/1',
      'https://tiktok.com.evil.example/t/1',
      'https://nottiktok.com/t/1',
      'http://localhost/#tiktok.com/t/1',
    ]) {
      assert.equal(isTikTokUrl(u), false, u);
    }
  });

  it('les vraies URL TikTok / YouTube passent', () => {
    for (const u of ['https://www.tiktok.com/@a/video/123', 'https://vm.tiktok.com/ZM123/', 'https://tiktok.com/t/abc']) assert.equal(isTikTokUrl(u), true, u);
    for (const u of ['https://www.youtube.com/watch?v=abcdefghijk', 'https://youtu.be/abcdefghijk', 'https://m.youtube.com/shorts/abcdefghijk']) assert.equal(isYouTubeVideoUrl(u), true, u);
  });

  it('YouTube : l’hôte doit être youtube.com / youtu.be, pas un chemin ou une query', () => {
    for (const u of ['http://10.0.0.1/youtube.com/watch?v=x', 'https://evil.example/?u=youtu.be/abc', 'https://youtube.com.evil.example/watch?v=1']) {
      assert.equal(isYouTubeVideoUrl(u), false, u);
    }
  });

  it('hostMatchesDomain et parsePublicHttpUrl', () => {
    assert.equal(hostMatchesDomain('a.b.tiktok.com', 'tiktok.com'), true);
    assert.equal(hostMatchesDomain('eviltiktok.com', 'tiktok.com'), false);
    assert.equal(parsePublicHttpUrl('file:///etc/passwd'), null);
    assert.equal(parsePublicHttpUrl('http://10.0.0.1/'), null);
    assert.equal(parsePublicHttpUrl(42), null);
  });
});

describe('safeFetchWithTimeout', () => {
  it('refuse une URL interne sans jamais appeler fetch', async () => {
    let called = 0;
    const fetchImpl = (async () => { called++; return new Response('x'); }) as unknown as typeof fetch;
    await assert.rejects(safeFetchWithTimeout('http://169.254.169.254/latest/meta-data/', {}, 1000, 4, { fetchImpl, lookup: publicLookup }), /SSRF/);
    assert.equal(called, 0);
  });

  it('bloque une redirection vers une IP interne (revalidation à chaque saut)', async () => {
    const urls: string[] = [];
    const fetchImpl = (async (u: any) => {
      urls.push(String(u));
      return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } });
    }) as unknown as typeof fetch;
    await assert.rejects(safeFetchWithTimeout('https://vm.tiktok.com/abc', {}, 1000, 4, { fetchImpl, lookup: publicLookup }), /SSRF/);
    assert.deepEqual(urls, ['https://vm.tiktok.com/abc'], 'le second saut ne doit jamais être appelé');
  });

  it('bloque un nom de domaine qui résout vers une adresse interne (rebinding DNS)', async () => {
    let called = 0;
    const fetchImpl = (async () => { called++; return new Response('x'); }) as unknown as typeof fetch;
    await assert.rejects(safeFetchWithTimeout('https://rebind.example/x', {}, 1000, 4, { fetchImpl, lookup: async () => ['127.0.0.1'] }), /résout vers une adresse non publique/);
    await assert.rejects(assertHostResolvesPublic('mixte.example', async () => ['93.184.216.34', '10.0.0.1']), /SSRF/);
    assert.equal(called, 0);
  });

  it('échec DNS : refus explicite (fail-closed), pas de fetch', async () => {
    let called = 0;
    const fetchImpl = (async () => { called++; return new Response('x'); }) as unknown as typeof fetch;
    await assert.rejects(
      safeFetchWithTimeout('https://nxdomain.example/', {}, 1000, 4, { fetchImpl, lookup: async () => { throw Object.assign(new Error('x'), { code: 'ENOTFOUND' }); } }),
      /Résolution DNS impossible.*ENOTFOUND/
    );
    assert.equal(called, 0);
  });

  it('limite le nombre de redirections', async () => {
    const fetchImpl = (async () => new Response(null, { status: 302, headers: { location: 'https://www.tiktok.com/loop' } })) as unknown as typeof fetch;
    await assert.rejects(safeFetchWithTimeout('https://www.tiktok.com/start', {}, 1000, 3, { fetchImpl, lookup: publicLookup }), /Trop de redirections/);
  });

  it('suit une redirection publique et renvoie la réponse finale', async () => {
    let n = 0;
    const fetchImpl = (async () => (n++ === 0 ? new Response(null, { status: 301, headers: { location: 'https://www.tiktok.com/@a/video/1' } }) : new Response('ok', { status: 200 }))) as unknown as typeof fetch;
    const res = await safeFetchWithTimeout('https://vm.tiktok.com/abc', {}, 1000, 4, { fetchImpl, lookup: publicLookup });
    assert.equal(res.status, 200);
  });

  it('timeout : la requête est avortée', async () => {
    const fetchImpl = ((_u: any, init: any) => new Promise((_res, rej) => {
      init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    })) as unknown as typeof fetch;
    await assert.rejects(safeFetchWithTimeout('https://www.tiktok.com/x', {}, 30, 4, { fetchImpl, lookup: publicLookup }), (e: any) => e.name === 'AbortError');
  });
});
