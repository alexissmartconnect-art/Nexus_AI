import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildLocalProSite } from '../src/components/webStudio/localProSite';
import { safeAnalyticsSnippet, safeBookingUrl } from '../src/components/webStudio/localProLotB';

const site = (f: any = {}, en?: any) => new Map(buildLocalProSite({}, f, en).map((x) => [x.path, x.content]));
const doc = (h: string) => new JSDOM(h).window.document;

describe('Service local pro : lot B (options)', () => {
  it('par défaut : aucune option ajoutée', () => {
    const s = site();
    const h = s.get('index.html')!;
    for (const m of ['fab-stack', 'booking-load', 'quote-form', 'actualites', 'hreflang', 'data-sw', 'data-filter']) assert.ok(!h.includes(m), m);
    for (const p of ['sw.js', 'rss.xml', 'en/index.html']) assert.ok(!s.has(p), p);
  });
  it('rendez-vous : bouton, iframe chargée au clic, repli formulaire ; URL non Cal/Calendly refusée', () => {
    const d = doc(site({ bookingUrl: 'https://cal.com/garage-dupont' }).get('index.html')!);
    const b = d.getElementById('booking-load')!;
    assert.equal(b.getAttribute('data-src'), 'https://cal.com/garage-dupont');
    assert.equal(d.querySelectorAll('iframe').length, 0);
    assert.ok(d.querySelector('#rendez-vous a[href="#contact"]'));
    assert.equal(safeBookingUrl('javascript:alert(1)'), null);
    assert.equal(safeBookingUrl('https://evil.example/cal.com'), null);
    assert.ok(!site({ bookingUrl: 'https://evil.example' }).get('index.html')!.includes('booking-load'));
  });
  it('WhatsApp + appel sur toutes les pages', () => {
    const s = site({ whatsapp: true });
    for (const p of ['index.html', 'cgu.html']) {
      const d = doc(s.get(p)!);
      assert.match(d.querySelector('.fab-wa')!.getAttribute('href')!, /^https:\/\/wa\.me\/33\d+$/);
      assert.match(d.querySelector('.fab-call')!.getAttribute('href')!, /^tel:\+33/);
    }
  });
  it('multilingue : /en/ en anglais, hreflang, sélecteur, sitemap ; sans traduction pas de /en/', () => {
    const s = site({ multilingual: true }, { heroSubtitle: 'Fast computer repair in Lyon.', tagline: 'Computer repair' });
    const en = doc(s.get('en/index.html')!);
    assert.equal(en.documentElement.lang, 'en');
    assert.ok(en.body.textContent!.includes('Fast computer repair in Lyon.'));
    assert.ok(en.body.textContent!.includes('Get a free quote'));
    assert.equal(en.querySelector('link[rel=stylesheet][href="../style.css"]') !== null, true);
    assert.equal(en.querySelector('link[rel=canonical]')!.getAttribute('href')!.endsWith('/en/'), true);
    const fr = doc(s.get('index.html')!);
    assert.ok(fr.querySelector('link[hreflang="en"]') && fr.querySelector('link[hreflang="x-default"]'));
    assert.equal(fr.querySelector('.lang-switch')!.getAttribute('href'), 'en/');
    assert.match(s.get('sitemap.xml')!, /\/en\/<\/loc>/);
    assert.ok(!site({ multilingual: true }).has('en/index.html'));
  });
  it('PWA : service worker + enregistrement', () => {
    const s = site({ pwa: true });
    assert.match(s.get('sw.js')!, /caches\.open/);
    assert.match(s.get('sw.js')!, /\.\/mentions-legales\.html/);
    assert.equal(doc(s.get('index.html')!).documentElement.getAttribute('data-sw'), 'sw.js');
    assert.match(s.get('script.js')!, /serviceWorker\.register/);
  });
  it('simulateur de devis : une case par service chiffré, total accessible', () => {
    const d = doc(site({ quote: true }).get('index.html')!);
    const boxes = d.querySelectorAll('#quote-form input[type=checkbox]');
    assert.equal(boxes.length, 4); // 2 services « sur devis » exclus
    for (const b of boxes) assert.ok(d.querySelector(`label[for="${b.id}"]`));
    assert.equal(d.getElementById('quote-total')!.getAttribute('aria-live'), 'polite');
  });
  it('blog : 3 articles, RSS, sitemap, schema BlogPosting, liens relatifs corrects', () => {
    const s = site({ blog: true });
    const posts = [...s.keys()].filter((k) => k.startsWith('blog/'));
    assert.equal(posts.length, 3);
    assert.equal((s.get('rss.xml')!.match(/<item>/g) || []).length, 3);
    for (const p of posts) assert.ok(s.get('sitemap.xml')!.includes(p));
    const a = doc(s.get(posts[0])!);
    assert.match(a.querySelector('script[type="application/ld+json"]')!.textContent!, /BlogPosting/);
    assert.ok(a.querySelector('link[href="../style.css"]') && a.querySelector('script[src="../script.js"]'));
    assert.equal(doc(s.get('index.html')!).querySelectorAll('#actualites .post-card').length, 3);
  });
  it('statistiques : insérées seulement si fournisseur sans cookies reconnu', () => {
    const ok = '<script defer src="https://cloud.umami.is/script.js" data-website-id="abc"></script>';
    assert.ok(site({ analyticsSnippet: ok }).get('index.html')!.includes('cloud.umami.is'));
    assert.equal(safeAnalyticsSnippet('<script src="https://www.googletagmanager.com/gtag/js"></script>'), null);
    assert.equal(safeAnalyticsSnippet('<img src=x onerror=alert(1)>'), null);
    assert.ok(!site({ analyticsSnippet: '<script>alert(1)</script>' }).get('index.html')!.includes('alert(1)'));
  });
  it('filtres de services : boutons aria-pressed et catégories', () => {
    for (const services of ['grid', 'list', 'bento']) {
      const d = doc(buildLocalProSite({ design: { services } } as any, { serviceFilters: true }).find((f) => f.path === 'index.html')!.content);
      assert.equal(d.querySelectorAll('[data-filter]').length, 3);
      assert.equal(d.querySelectorAll('#services [data-cat]').length, 6, services);
    }
  });
});
