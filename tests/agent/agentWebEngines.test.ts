import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { decodeBingLink, engineOrder, extractPageDate, parseBing, parseBingNewsRss, parseGoogleNewsRss } from '../../server/agent/tools/web';

describe('recherche web : moteurs gratuits de secours et dates', () => {
  it('actualité : les moteurs d’actualités passent en premier ; sinon DuckDuckGo d’abord ; Wikipédia toujours en dernier recours', () => {
    assert.deepEqual(engineOrder(true).slice(0, 2), ['bingnews', 'brave']);
    assert.equal(engineOrder(false)[0], 'ddg');
    for (const f of [true, false]) {
      const o = engineOrder(f);
      assert.equal(o.at(-1), 'wikipedia');
      assert.ok(o.length >= 5, 'plusieurs moteurs gratuits, aucune clé payante');
      assert.ok(o.includes('bing') && o.includes('gnews'));
    }
  });

  it('Bing : décode le lien de redirection et extrait titre/extrait', () => {
    const real = 'https://www.example.org/a?x=1';
    const b64 = Buffer.from(real).toString('base64url');
    assert.equal(decodeBingLink(`https://www.bing.com/ck/a?!&&p=1&u=a1${b64}&ntb=1`), real);
    const html = `<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?u=a1${b64}">Titre <b>A</b></a></h2><div class="b_caption"><p>Un extrait</p></div></li>`;
    const r = parseBing(html);
    assert.equal(r[0].url, real);
    assert.match(r[0].title, /Titre A/);
  });

  it('Bing Actualités : URL réelle, date ISO, média', () => {
    const xml = `<rss><channel><item><title>Le cours monte</title><link>http://www.bing.com/news/apiclick.aspx?url=https%3a%2f%2fwww.lemonde.fr%2Fa&amp;c=1</link><description>Résumé</description><pubDate>Mon, 26 Oct 2026 08:30:00 GMT</pubDate><News:Source>Le Monde</News:Source></item></channel></rss>`;
    const r = parseBingNewsRss(xml);
    assert.equal(r.length, 1);
    assert.match(r[0].url, /^https:\/\/www\.lemonde\.fr\/a/);
    assert.match(r[0].date!, /^2026-10-26/);
    assert.equal(r[0].site, 'Le Monde');
  });

  it('Google Actualités : date et média fiables, mais lien non lisible (marqué, jamais ajouté aux URL autorisées)', () => {
    const xml = `<rss><channel><item><title>Titre - Le Figaro</title><link>https://news.google.com/rss/articles/CBMi123</link><pubDate>Tue, 27 Oct 2026 06:00:00 GMT</pubDate><source url="https://www.lefigaro.fr">Le Figaro</source></item></channel></rss>`;
    const r = parseGoogleNewsRss(xml);
    assert.equal(r[0].readable, false);
    assert.match(r[0].date!, /^2026-10-27/);
    assert.equal(r[0].site, 'Le Figaro');
  });

  it('date de publication d’une page : balises meta, JSON-LD, <time> ; sinon indéterminée', () => {
    assert.match(extractPageDate('<meta property="article:published_time" content="2026-10-25T09:00:00+01:00">')!, /^2026-10-25/);
    assert.match(extractPageDate('<script type="application/ld+json">{"datePublished":"2026-10-20T10:00:00Z"}</script>')!, /^2026-10-20/);
    assert.match(extractPageDate('<time datetime="2026-10-19">19 oct.</time>')!, /^2026-10-19/);
    assert.equal(extractPageDate('<html><body>rien</body></html>'), undefined);
  });
});
