/**
 * Lecteur de page (/api/browser-operator/fetch-page) et source de l'inspecteur de site :
 * plafond de taille, erreurs génériques sans fuite, SSRF, routes mortes supprimées. Aucun réseau externe.
 */
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import { createPageReaderHandler, fetchStylesheets, loadInspectUrl, stripBlocks, summarizeHtml } from '../server/routes/pageReader';
import { MAX_PAGE_BYTES, readBodyCapped, toPublicFetchError } from '../server/security/pageFetch';

const publicLookup = async () => ['93.184.216.34'];
const html = (body: string, status = 200) => async () =>
  new Response(body, { status, headers: { 'content-type': 'text/html', 'set-cookie': 'sid=secret' } });

async function serve(deps: Parameters<typeof createPageReaderHandler>[0]) {
  const app = express();
  app.use(express.json());
  app.post('/api/browser-operator/fetch-page', createPageReaderHandler(deps));
  const server = await new Promise<import('node:http').Server>((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  after(() => server.close());
  return (body: unknown) => fetch(`${base}/api/browser-operator/fetch-page`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

describe('Lecteur de page : lecture et plafond de taille', () => {
  it('renvoie titre, texte et liens, sans script ni style', async () => {
    const call = await serve({ lookup: publicLookup, fetchImpl: html('<html><head><title>Bonjour</title></head><body><script>var secret=1</script><style>p{}</style><p>Texte utile</p><a href="/x">Lien</a></body></html>') as never });
    const res = await call({ url: 'exemple.test' });
    assert.equal(res.status, 200);
    const j = await res.json() as any;
    assert.equal(j.title, 'Bonjour');
    assert.match(j.contentSnippet, /Texte utile/);
    assert.doesNotMatch(j.contentSnippet, /secret|p\{\}/);
    assert.deepEqual(j.links, [{ text: 'Lien', href: 'https://exemple.test/x' }]);
    assert.equal(j.truncated, false);
  });

  it('lit au plus 1,5 Mo d’un corps énorme et le signale', async () => {
    let pulled = 0;
    const big = async () => new Response(new ReadableStream({
      pull(controller) {
        pulled += 1_000_000;
        controller.enqueue(new TextEncoder().encode('a'.repeat(1_000_000)));
        if (pulled >= 50_000_000) controller.close();
      },
    }), { status: 200 });
    const call = await serve({ lookup: publicLookup, fetchImpl: big as never });
    const j = await (await call({ url: 'https://gros.test/' })).json() as any;
    assert.equal(j.truncated, true);
    assert.ok(j.contentSnippet.length <= 12000, 'extrait plafonné');
    assert.ok(pulled <= 4_000_000, `flux arrêté tôt (lu ${pulled} octets)`);
  });

  it('readBodyCapped coupe exactement au plafond', async () => {
    const r = await readBodyCapped(new Response('x'.repeat(5000)), 1000);
    assert.equal(r.bytes, 1000);
    assert.equal(r.truncated, true);
    assert.equal(MAX_PAGE_BYTES, 1_500_000);
    const ok = await readBodyCapped(new Response('abc'), 1000);
    assert.deepEqual([ok.text, ok.truncated], ['abc', false]);
  });

  it('les feuilles de style sont plafonnées à 300 Ko', async () => {
    const [css] = await fetchStylesheets(['https://cdn.test/a.css'], { lookup: publicLookup, fetchImpl: (async () => new Response('b'.repeat(2_000_000))) as never });
    assert.equal(css.length, 300_000);
  });

  it('stripBlocks et summarizeHtml restent linéaires sur des balises non fermées', () => {
    const evil = '<script>'.repeat(200_000) + '<a href="x">'.repeat(200_000);
    const t0 = Date.now();
    stripBlocks(evil, 'script');
    summarizeHtml(`<body>${evil}</body>`, 'https://a.test/', 'a.test');
    assert.ok(Date.now() - t0 < 3000, 'pas de retour arrière catastrophique');
  });
});

describe('Lecteur de page : aucune fuite d’erreur interne', () => {
  const SECRET = 'connect ECONNREFUSED 10.1.2.3:5432 sk-or-v1-0123456789abcdef0123456789abcdef /home/app/server.ts';

  it('une erreur réseau renvoie un message français générique (502) sans détail', async () => {
    const call = await serve({ lookup: publicLookup, fetchImpl: (async () => { throw new Error(SECRET); }) as never });
    const res = await call({ url: 'https://panne.test/' });
    const body = await res.text();
    assert.equal(res.status, 502);
    assert.match(body, /Impossible de lire cette page/);
    assert.doesNotMatch(body, /ECONNREFUSED|10\.1\.2\.3|sk-or|server\.ts/);
  });

  it('le détail va dans les journaux serveur, secrets masqués', async () => {
    const logs: string[] = [];
    const orig = console.error;
    console.error = (...a: unknown[]) => { logs.push(a.join(' ')); };
    try {
      const pub = toPublicFetchError(new Error(SECRET), 'Test', 'https://panne.test/chemin?token=abc');
      assert.equal(pub.status, 502);
    } finally { console.error = orig; }
    const line = logs.join('\n');
    assert.match(line, /ECONNREFUSED/);
    assert.doesNotMatch(line, /sk-or-v1-0123456789abcdef0123456789abcdef/);
    assert.doesNotMatch(line, /token=abc/);
  });

  it('classe SSRF, délai, DNS et redirections avec des messages génériques', () => {
    const quiet = console.error; console.error = () => {};
    try {
      assert.equal(toPublicFetchError(new Error('Accès refusé vers une URL non sécurisée ou interne (SSRF): http://10.0.0.1'), 't').status, 403);
      const abort = new Error('This operation was aborted'); abort.name = 'AbortError';
      assert.equal(toPublicFetchError(abort, 't').status, 504);
      assert.equal(toPublicFetchError(new Error('Résolution DNS impossible pour x (ENOTFOUND)'), 't').status, 502);
      assert.match(toPublicFetchError(new Error('Trop de redirections HTTP'), 't').message, /redirections/);
      for (const m of [403, 504].map((s) => toPublicFetchError(new Error(s === 403 ? 'SSRF 10.0.0.1' : 'timeout'), 't').message)) {
        assert.doesNotMatch(m, /10\.0\.0\.1/);
      }
    } finally { console.error = quiet; }
  });

  it('loadInspectUrl (inspecteur) : message générique, pas d’err.message', async () => {
    const quiet = console.error; console.error = () => {};
    try {
      const r = await loadInspectUrl('https://panne.test/', { lookup: publicLookup, fetchImpl: (async () => { throw new Error(SECRET); }) as never });
      assert.equal(r.ok, false);
      assert.doesNotMatch(JSON.stringify(r), /ECONNREFUSED|10\.1\.2\.3|sk-or|server\.ts/);
      assert.match((r as { error: string }).error, /Impossible de contacter le site cible/);
    } finally { console.error = quiet; }
  });

  it('les cookies de la page distante ne sont pas relayés par l’inspecteur', async () => {
    const r = await loadInspectUrl('https://ok.test/', { lookup: publicLookup, fetchImpl: html('<title>x</title>') as never });
    assert.equal(r.ok, true);
    assert.equal((r as { headers: Record<string, string> }).headers['set-cookie'], undefined);
  });
});

describe('Lecteur de page : SSRF conservée', () => {
  it('refuse hôtes internes, métadonnées, protocoles non http(s) et DNS pointant en interne', async () => {
    let calls = 0;
    const call = await serve({ lookup: async (h) => (h === 'rebind.test' ? ['10.0.0.8'] : ['93.184.216.34']), fetchImpl: (async () => { calls++; return new Response('x'); }) as never });
    for (const url of ['http://127.0.0.1/', 'http://169.254.169.254/latest/meta-data', 'http://localhost:3000', 'http://0177.0.0.1/', 'http://[::1]/']) {
      assert.equal((await call({ url })).status, 403, url);
    }
    assert.equal((await call({ url: 'ftp://exemple.test/' })).status, 400);
    const quiet = console.error; console.error = () => {};
    try { assert.equal((await call({ url: 'https://rebind.test/' })).status, 403); } finally { console.error = quiet; }
    assert.equal(calls, 0, 'aucune requête sortante');
  });
});

describe('routes mortes supprimées', () => {
  const server = fs.readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  it('/api/browser/fetch-page et /api/browser/search n’existent plus', () => {
    assert.doesNotMatch(server, /['"`]\/api\/browser\/(fetch-page|search)['"`]/);
  });
  it('le Lecteur de page et l’inspecteur n’exposent plus err.message', () => {
    assert.match(server, /createPageReaderHandler\(\)/);
    const inspect = server.slice(server.indexOf("app.post('/api/web-clone/inspect'"), server.indexOf("app.post('/api/browser-operator/fetch-page'"));
    assert.doesNotMatch(inspect, /json\(\{[^}]*(fetchErr|error\??)\??\.message/);
    assert.doesNotMatch(inspect, /res\.status\(500\)\.json\(\{ error: message \}\)/);
  });
  it('plus de fausses promesses dans l’interface', () => {
    const view = fs.readFileSync(new URL('../src/components/ManusBrowserOperatorView.tsx', import.meta.url), 'utf8');
    assert.doesNotMatch(view, /IP locale authentique|IP authentique|navigateur fonctionne déjà|sessions? actives?/i);
    assert.match(view, /Lecteur de page/);
  });
});
