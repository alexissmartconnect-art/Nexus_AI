/**
 * SSRF : IP épinglée (anti-DNS-rebinding), regex des hôtes numériques, en-têtes retirés en redirection inter-origines.
 * Réseau : uniquement loopback (voir tests/setup/noExternalNetwork.cjs).
 */
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { defaultPinnedFetch, isEvasiveNumericHost, isPrivateOrMetadataHost, isSafeUrl, safeFetchWithTimeout } from '../server/security/ssrf';

describe('hôtes numériques évasifs vs noms légitimes', () => {
  it('www.07.fr et consorts ne sont plus bloqués à tort', () => {
    for (const h of ['www.07.fr', '07.fr', 'a.007.example.com', '3d.0xdev.io', 'site-007.com', 'ardeche.07.example.org']) {
      assert.equal(isPrivateOrMetadataHost(h), false, h);
      assert.equal(isSafeUrl(`https://${h}/`), true, h);
    }
  });
  it('les IP octales, hexadécimales, décimales et abrégées restent bloquées', () => {
    for (const h of ['0177.0.0.1', '0x7f.0.0.1', '0x7f000001', '2130706433', '127.1', '0177.1', '017700000001', '0300.0250.0.1', '127.0.1']) {
      assert.equal(isPrivateOrMetadataHost(h), true, h);
      assert.equal(isSafeUrl(`http://${h}/`), false, h);
    }
    assert.equal(isEvasiveNumericHost('exemple.com'), false);
    assert.equal(isEvasiveNumericHost('0177.0.0.1'), true);
  });
});

describe('épinglage de l’IP résolue (anti-rebinding)', () => {
  it('une seule résolution DNS par saut ; la connexion utilise l’adresse validée', async () => {
    let lookups = 0;
    const pins: string[] = [];
    // Un attaquant renvoie une IP publique au 1er appel puis une IP interne au 2e (rebinding).
    const lookup = async () => (++lookups === 1 ? ['93.184.216.34'] : ['127.0.0.1']);
    const res = await safeFetchWithTimeout('https://rebind.example.test/', {}, 5000, 4, {
      lookup,
      pinnedFetch: async (_u, _i, pin) => { pins.push(pin.address); return new Response('ok'); },
    });
    assert.equal(await res.text(), 'ok');
    assert.equal(lookups, 1, 'pas de seconde résolution (TOCTOU)');
    assert.deepEqual(pins, ['93.184.216.34']);
  });

  it('refuse si UNE des adresses résolues est interne', async () => {
    await assert.rejects(
      safeFetchWithTimeout('https://mixte.test/', {}, 5000, 4, { lookup: async () => ['93.184.216.34', '10.0.0.5'], pinnedFetch: async () => new Response('x') }),
      /SSRF/,
    );
  });

  it('chaque redirection est résolue et épinglée séparément, et refusée si elle mène en interne', async () => {
    const seen: string[] = [];
    const pinnedFetch = async (url: string, _i: RequestInit, pin: { address: string }) => {
      seen.push(`${new URL(url).hostname}->${pin.address}`);
      return new Response(null, { status: 302, headers: { location: 'https://suite.test/' } });
    };
    await assert.rejects(
      safeFetchWithTimeout('https://debut.test/', {}, 5000, 4, { lookup: async (h) => (h === 'debut.test' ? ['93.184.216.34'] : ['192.168.0.9']), pinnedFetch }),
      /SSRF/,
    );
    assert.deepEqual(seen, ['debut.test->93.184.216.34']);
  });

  it('defaultPinnedFetch se connecte réellement à l’IP épinglée, avec le Host d’origine', async () => {
    let hostHeader = '';
    // Le serveur n'écoute QUE sur 127.0.0.2 : « localhost » résout vers 127.0.0.1/::1, donc seule l'IP épinglée aboutit.
    const server = http.createServer((req, res) => { hostHeader = String(req.headers.host); res.end('pinned'); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.2', r));
    after(() => server.close());
    const port = (server.address() as AddressInfo).port;
    const res = await defaultPinnedFetch(`http://localhost:${port}/`, {}, { address: '127.0.0.2', family: 4 });
    assert.equal(await res.text(), 'pinned');
    assert.equal(hostHeader, `localhost:${port}`);
    await assert.rejects(defaultPinnedFetch(`http://localhost:${port}/`, {}, { address: '127.0.0.1', family: 4 }), 'sans épinglage sur 127.0.0.2, la connexion échoue');
  });

  it('en redirection inter-origines, Authorization / Cookie / clés perso ne suivent pas', async () => {
    const headersSeen: Array<Record<string, string>> = [];
    let n = 0;
    const fetchImpl = (async (_u: string, init: RequestInit) => {
      const h: Record<string, string> = {};
      new Headers(init.headers).forEach((v, k) => { h[k] = v; });
      headersSeen.push(h);
      return n++ === 0 ? new Response(null, { status: 302, headers: { location: 'https://autre.test/' } }) : new Response('fin');
    }) as unknown as typeof fetch;
    await safeFetchWithTimeout('https://source.test/', { headers: { Authorization: 'Bearer secret', Cookie: 'a=b', 'x-openrouter-key': 'sk-x', 'User-Agent': 'ua' } }, 5000, 4, { lookup: async () => ['93.184.216.34'], fetchImpl });
    assert.equal(headersSeen[0].authorization, 'Bearer secret');
    assert.equal(headersSeen[1].authorization, undefined);
    assert.equal(headersSeen[1].cookie, undefined);
    assert.equal(headersSeen[1]['x-openrouter-key'], undefined);
    assert.equal(headersSeen[1]['user-agent'], 'ua');
  });
});
