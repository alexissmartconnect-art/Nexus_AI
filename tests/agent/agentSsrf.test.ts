import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractUrls, normalizeUrl, htmlToText, parseBrave, parseDuckDuckGo, parseWikipedia, readUrlTool, webSearchTool } from '../../server/agent/tools/web';
import type { ToolContext } from '../../server/agent/types';

const html = (body: string, headers: Record<string, string> = {}) => new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...headers } });

function ctxFor(goalOrUrls: string, fetchImpl: typeof fetch, lookup: (h: string) => Promise<string[]> = async () => ['93.184.216.34'], extra: string[] = []): ToolContext {
  return {
    uid: 'uid-A', signal: new AbortController().signal, fetchImpl, lookup, keys: {}, llm: (async () => { throw new Error('non utilisé'); }) as never,
    env: {} as NodeJS.ProcessEnv, memory: { allowedUrls: new Set([...extractUrls(goalOrUrls), ...extra].map(normalizeUrl)) }, options: { paidFallback: false, allowPublicImages: false },
    confirm: async () => false, now: Date.now,
  } as ToolContext;
}

const LONG = '<html><head><title>Titre</title></head><body><p>' + 'Contenu utile de la page. '.repeat(10) + '</p></body></html>';

/** Suite 6 — read_url : SSRF et garde-fous réseau (aucun réseau réel : fetch et DNS injectés). */
describe('mini-agent : read_url (SSRF)', () => {
  it('refuse loopback, réseau privé et métadonnées cloud, sans émettre la moindre requête', async () => {
    let fetched = 0;
    const fetchImpl = (async () => { fetched++; return html(LONG); }) as unknown as typeof fetch;
    for (const url of ['http://127.0.0.1:8080/admin', 'http://localhost/x', 'http://169.254.169.254/latest/meta-data/', 'http://10.0.0.5/', 'http://[::1]/', 'http://2130706433/']) {
      const r = await readUrlTool.run!(ctxFor(`lis ${url}`, fetchImpl, undefined, [url]), { url });
      assert.equal(r.ok, false, url);
      assert.match(r.summary, /refus|protection/i, url);
    }
    assert.equal(fetched, 0);
  });

  it('refuse un nom de domaine qui se résout vers une IP privée (DNS rebinding)', async () => {
    let fetched = 0;
    const fetchImpl = (async () => { fetched++; return html(LONG); }) as unknown as typeof fetch;
    const url = 'https://innocent.example.com/page';
    const r = await readUrlTool.run!(ctxFor(url, fetchImpl, async () => ['10.1.2.3']), { url });
    assert.equal(r.ok, false);
    assert.equal(fetched, 0);
  });

  it('refuse une redirection vers une adresse interne', async () => {
    const calls: string[] = [];
    const fetchImpl = (async (u: any) => {
      calls.push(String(u));
      return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } });
    }) as unknown as typeof fetch;
    const url = 'https://example.com/redir';
    const r = await readUrlTool.run!(ctxFor(url, fetchImpl), { url });
    assert.equal(r.ok, false);
    assert.deepEqual(calls, [url], 'la cible interne n’est jamais contactée');
  });

  it('n’ouvre que les adresses de la demande ou des résultats de recherche', async () => {
    let fetched = 0;
    const fetchImpl = (async () => { fetched++; return html(LONG); }) as unknown as typeof fetch;
    const r = await readUrlTool.run!(ctxFor('cherche des infos', fetchImpl), { url: 'https://exemple-inconnu.org/page' });
    assert.equal(r.ok, false);
    assert.match(r.summary, /non autoris/i);
    assert.equal(fetched, 0);
    const ok = await readUrlTool.run!(ctxFor('lis https://exemple-ok.org/page', fetchImpl), { url: 'https://exemple-ok.org/page' });
    assert.equal(ok.ok, true);
    assert.equal(fetched, 1);
  });

  it('refuse les schémas non http(s) et les types non textuels', async () => {
    const png = (async () => new Response('x'.repeat(100), { status: 200, headers: { 'content-type': 'image/png' } })) as unknown as typeof fetch;
    assert.equal((await readUrlTool.run!(ctxFor('file:///etc/passwd', png), { url: 'file:///etc/passwd' })).ok, false);
    assert.equal((await readUrlTool.run!(ctxFor('ftp://example.com/a', png), { url: 'ftp://example.com/a' })).ok, false);
    const url = 'https://example.com/image';
    const r = await readUrlTool.run!(ctxFor(url, png), { url });
    assert.equal(r.ok, false);
    assert.match(r.summary, /type/i);
  });

  it('plafonne la taille lue et le texte renvoyé', async () => {
    const big = '<html><body>' + '<p>' + 'mot '.repeat(2_000_000) + '</p></body></html>';
    const url = 'https://example.com/enorme';
    const r = await readUrlTool.run!(ctxFor(url, (async () => html(big)) as unknown as typeof fetch), { url });
    assert.equal(r.ok, true);
    assert.ok(r.data.length < 6200, `texte renvoyé borné (${r.data.length})`);
  });

  it('les résultats de recherche ajoutent leurs adresses à la liste autorisée ; repli sur Brave si DuckDuckGo est bloqué', async () => {
    const ddgBlocked = new Response('captcha', { status: 202 });
    const brave = `<html><body><div class="snippet  svelte-abc" data-pos="1" data-type="web"><a href="https://exemple.org/article" class="svelte-abc l1"><div class="title">Un bon article</div></a><div class="content">Un extrait utile</div></div></body></html>`;
    const fetchImpl = (async (u: any) => (String(u).includes('duckduckgo') ? ddgBlocked : html(brave))) as unknown as typeof fetch;
    const ctx = ctxFor('cherche', fetchImpl);
    const r = await webSearchTool.run!(ctx, { query: 'test' });
    assert.equal(r.ok, true, r.data);
    assert.match(r.data, /exemple\.org\/article/);
    assert.ok(ctx.memory.allowedUrls.has('https://exemple.org/article'));
  });

  it('parseurs : résultats DuckDuckGo décodés, texte HTML nettoyé des scripts', () => {
    const ddg = `<div class="result"><h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent('https://exemple.org/a?x=1')}&rut=z">Titre &amp; co</a></h2><a class="result__snippet" href="x">Extrait</a></div>`;
    const res = parseDuckDuckGo(ddg);
    assert.equal(res[0]?.url, 'https://exemple.org/a?x=1');
    assert.equal(res[0]?.title, 'Titre & co');
    assert.equal(parseBrave('<html></html>').length, 0);
    assert.doesNotMatch(htmlToText('<body><script>alert(1)</script><style>x{}</style><p>Bonjour</p></body>').text, /alert|x\{\}/);
  });
});

describe('mini-agent : secours Wikipédia', () => {
  it('construit des adresses https sûres à partir des titres', () => {
    const r = parseWikipedia({ query: { search: [{ title: 'Model Context Protocol', snippet: 'un <span>protocole</span> &amp; plus' }, { nope: 1 }] } }, 'fr.wikipedia.org');
    assert.equal(r.length, 1);
    assert.equal(r[0].url, 'https://fr.wikipedia.org/wiki/Model_Context_Protocol');
    assert.equal(r[0].snippet, 'un protocole & plus');
    assert.deepEqual(parseWikipedia(null, 'x'), []);
  });
});
