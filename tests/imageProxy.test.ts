import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  createImageProxyHandler, createImageProxySignHandler, signImageProxyUrl, verifyImageProxySignature,
  toSignedProxyUrl, deriveImageProxyKey, IMAGE_PROXY_PATH,
} from '../server/media/imageProxy';
import { isPrivateOrMetadataHost } from '../server/security/ssrf';

const KEY = deriveImageProxyKey(() => 'unit-test-secret-unit-test-secret-0123');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const IMG = 'https://cdn.example.com/a.png';

async function boot(safeFetch: (u: string) => Promise<Response>, extra: { maxBytes?: number; now?: () => number } = {}) {
  const calls: string[] = [];
  const app = express();
  app.use(express.json());
  app.get(IMAGE_PROXY_PATH, createImageProxyHandler({
    key: KEY, isPrivateHost: isPrivateOrMetadataHost, log: () => {}, ...extra,
    safeFetch: async (u) => { calls.push(u); return safeFetch(u); },
  }));
  app.post(`${IMAGE_PROXY_PATH}/sign`, createImageProxySignHandler(KEY));
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, calls, stop: () => new Promise<void>((r) => server.close(() => r())) };
}
const imgResponse = (type = 'image/png', body: Uint8Array = PNG) => async () => new Response(new Uint8Array(body), { status: 200, headers: { 'content-type': type } });

describe('signature des liens du proxy d\'images', () => {
  it('signe, vérifie, expire et refuse toute altération', () => {
    const now = 1_800_000_000_000;
    const signed = new URL(signImageProxyUrl(KEY, IMG, now, 60), 'http://x');
    const exp = signed.searchParams.get('exp'); const sig = signed.searchParams.get('sig');
    assert.equal(verifyImageProxySignature(KEY, IMG, exp, sig, now + 1000), true);
    assert.equal(verifyImageProxySignature(KEY, IMG, exp, sig, now + 61_000), false, 'expiré');
    assert.equal(verifyImageProxySignature(KEY, 'https://evil.example/x.png', exp, sig, now), false, 'autre URL');
    assert.equal(verifyImageProxySignature(KEY, IMG, String(Number(exp) + 99999), sig, now), false, 'expiration prolongée');
    assert.equal(verifyImageProxySignature(KEY, IMG, exp, `${sig}x`, now), false);
    assert.equal(verifyImageProxySignature(deriveImageProxyKey(() => 'another-secret-another-secret-another!'), IMG, exp, sig, now), false, 'autre clé');
    assert.equal(verifyImageProxySignature(KEY, IMG, undefined, undefined, now), false);
  });
  it('les data: ne sont pas proxifiées ; les autres sont signées', () => {
    assert.equal(toSignedProxyUrl(KEY, 'data:image/png;base64,AAA'), 'data:image/png;base64,AAA');
    assert.match(toSignedProxyUrl(KEY, IMG), /^\/api\/media\/image-proxy\?url=.*&exp=\d+&sig=[\w-]+$/);
  });
});

describe('GET /api/media/image-proxy', () => {
  it('sans signature, signature fausse ou expirée : 403 et AUCUNE requête sortante', async () => {
    const t = await boot(imgResponse());
    try {
      const q = (p: string) => fetch(`${t.base}${IMAGE_PROXY_PATH}?${p}`).then((r) => r.status);
      assert.equal(await q(`url=${encodeURIComponent(IMG)}`), 403);
      assert.equal(await q(`url=${encodeURIComponent(IMG)}&exp=9999999999&sig=abc`), 403);
      const expired = signImageProxyUrl(KEY, IMG, Date.now() - 3 * 86400_000, 60);
      assert.equal((await fetch(t.base + expired)).status, 403);
      assert.equal(await q('url='), 400);
      assert.equal(t.calls.length, 0);
    } finally { await t.stop(); }
  });

  it('lien signé valide : image servie avec en-têtes durcis, sans CORS ouvert', async () => {
    const t = await boot(imgResponse());
    try {
      const r = await fetch(t.base + signImageProxyUrl(KEY, IMG));
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('content-type'), 'image/png');
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(r.headers.get('access-control-allow-origin'), null);
      assert.match(r.headers.get('cache-control') || '', /^private/);
      assert.match(r.headers.get('content-security-policy') || '', /sandbox/);
      assert.deepEqual(Buffer.from(await r.arrayBuffer()), PNG);
      assert.deepEqual(t.calls, [IMG]);
    } finally { await t.stop(); }
  });

  it('SSRF : même signé, un hôte privé / métadonnées n\'est jamais contacté', async () => {
    const t = await boot(imgResponse());
    try {
      for (const u of ['http://127.0.0.1/a.png', 'http://169.254.169.254/latest/meta-data', 'http://localhost:8080/x.png', 'http://10.0.0.5/x.png', 'http://[::1]/x.png']) {
        assert.equal((await fetch(t.base + signImageProxyUrl(KEY, u))).status, 403, u);
      }
      assert.equal(t.calls.length, 0);
    } finally { await t.stop(); }
  });

  it('refuse les schémas non http(s) et les identifiants dans l\'URL', async () => {
    const t = await boot(imgResponse());
    try {
      for (const u of ['file:///etc/passwd', 'ftp://x/a.png', 'javascript:alert(1)', 'https://user:pw@cdn.example.com/a.png']) {
        assert.equal((await fetch(t.base + signImageProxyUrl(KEY, u))).status, 400, u);
      }
      assert.equal(t.calls.length, 0);
    } finally { await t.stop(); }
  });

  it('types : SVG, HTML et inconnus refusés (415)', async () => {
    for (const type of ['image/svg+xml', 'text/html', 'application/json', '']) {
      const t = await boot(imgResponse(type, Buffer.from('<svg onload=alert(1)>')));
      try { assert.equal((await fetch(t.base + signImageProxyUrl(KEY, IMG))).status, 415, type); } finally { await t.stop(); }
    }
  });

  it('taille : au-delà du plafond, 413 (déclarée ou en flux)', async () => {
    const big = Buffer.alloc(5000, 1);
    const t = await boot(imgResponse('image/png', big), { maxBytes: 1000 });
    try { assert.equal((await fetch(t.base + signImageProxyUrl(KEY, IMG))).status, 413); } finally { await t.stop(); }
    const stream = async () => new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(600)); c.enqueue(new Uint8Array(600)); c.close(); } }), { status: 200, headers: { 'content-type': 'image/png' } });
    const t2 = await boot(stream, { maxBytes: 1000 });
    try { assert.equal((await fetch(t2.base + signImageProxyUrl(KEY, IMG))).status, 413); } finally { await t2.stop(); }
  });

  it('erreur amont ou réseau : message générique, aucun détail interne', async () => {
    const t = await boot(async () => { throw new Error('connect ECONNREFUSED 10.1.2.3:443 /srv/app/secret.ts'); });
    try {
      const r = await fetch(t.base + signImageProxyUrl(KEY, IMG));
      assert.equal(r.status, 502);
      const text = await r.text();
      assert.ok(!/ECONNREFUSED|10\.1\.2\.3|\/srv/.test(text));
    } finally { await t.stop(); }
    const t2 = await boot(async () => new Response('nope', { status: 404, statusText: 'Not Found' }));
    try { assert.equal((await fetch(t2.base + signImageProxyUrl(KEY, IMG))).status, 502); } finally { await t2.stop(); }
  });
});

describe('POST /api/media/image-proxy/sign', () => {
  it('renvoie une URL de proxy signée utilisable ; refuse les URL invalides', async () => {
    const t = await boot(imgResponse());
    try {
      const post = (url: unknown) => fetch(`${t.base}${IMAGE_PROXY_PATH}/sign`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) });
      const ok = await post(IMG);
      assert.equal(ok.status, 200);
      const { proxyUrl } = (await ok.json()) as { proxyUrl: string };
      assert.equal((await fetch(t.base + proxyUrl)).status, 200);
      assert.equal((await post('file:///etc/passwd')).status, 400);
      assert.equal((await post(42)).status, 400);
      assert.equal((await post(`https://x.example/${'a'.repeat(3000)}`)).status, 400);
    } finally { await t.stop(); }
  });
});
