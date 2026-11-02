import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildLocalProSite, pickPhotos, DEFAULT_LOCAL_PLAN } from '../src/components/webStudio/localProSite';

const site = (plan: any) => new Map(buildLocalProSite(plan).map((f) => [f.path, f.content]));

describe('Service local pro : lot A (images, galerie, carte, anti-spam)', () => {
  for (const hero of ['split', 'centered', 'editorial', 'banner']) {
    it(`hero ${hero} : photo prioritaire + images de services paresseuses`, () => {
      const doc = new JSDOM(site({ design: { hero } }).get('index.html')!).window.document;
      const heroImg = doc.querySelector('.hero-photo img, .hero-visual img')!;
      assert.ok(heroImg, 'image hero');
      assert.equal(heroImg.getAttribute('fetchpriority'), 'high');
      assert.equal(heroImg.getAttribute('loading'), 'eager');
      for (const img of doc.querySelectorAll('img')) {
        for (const a of ['width', 'height', 'alt', 'srcset', 'sizes', 'decoding']) assert.ok(img.hasAttribute(a) || img.classList.contains('lb-img'), `${a} manquant`);
        if (img !== heroImg && !img.classList.contains('lb-img')) assert.equal(img.getAttribute('loading'), 'lazy');
      }
    });
  }
  it('photos choisies selon le métier, en webp, sans doublon, repli neutre', () => {
    assert.match(pickPhotos({ ...DEFAULT_LOCAL_PLAN, activity: 'Fleuriste', businessName: 'Fleurs' }, 1)[0].src, /images\.unsplash\.com.*fm=webp/);
    const id = (s: string) => s.match(/photo-([\w-]+)\?/)![1];
    const trades = ['Fleuriste', 'Garage automobile', 'Avocat', 'Plombier', 'Électricien', 'Maçon', 'Coiffeur', 'Boulangerie', 'Restaurant', 'Kinésithérapeute', 'Agence immobilière', 'Photographe', 'Dépannage informatique'];
    const firsts = new Set<string>();
    for (const activity of trades) {
      const ph = pickPhotos({ activity, tagline: '', businessName: 'X', schemaType: 'LocalBusiness' }, 8);
      assert.equal(new Set(ph.map((x) => id(x.src))).size, 8, `doublon pour ${activity}`);
      firsts.add(id(ph[0].src));
    }
    assert.equal(firsts.size, trades.length, 'chaque métier a sa propre photo principale');
    const fb = pickPhotos({ activity: 'Zzz', tagline: 'zzz', businessName: 'Zorg', schemaType: 'LocalBusiness' }, 9);
    assert.match(fb[0].src, /images\.unsplash\.com/);
    assert.match(fb[8].src, /picsum\.photos\/seed\/zorg-8/);
  });
  it('aucune photo répétée dans une page', () => {
    for (const activity of ['Garage automobile', 'Fleuriste', 'Avocat']) {
      const html = site({ activity }).get('index.html')!;
      const srcs = [...html.matchAll(/<img[^>]* src="([^"]+)"/g)].map((m) => m[1]).filter((s) => /unsplash|picsum/.test(s));
      assert.equal(new Set(srcs).size, srcs.length, activity);
    }
  });
  it('galerie de 6 photos + visionneuse <dialog> accessible', () => {
    const doc = new JSDOM(site({}).get('index.html')!).window.document;
    assert.equal(doc.querySelectorAll('#galerie .gallery-item').length, 6);
    const dlg = doc.querySelector('dialog#lightbox')!;
    assert.ok(dlg.getAttribute('aria-label'));
    for (const c of ['.lb-close', '.lb-prev', '.lb-next']) assert.ok(dlg.querySelector(c)!.getAttribute('aria-label'));
    const js = site({}).get('script.js')!;
    assert.match(js, /showModal/); assert.match(js, /ArrowLeft/); assert.match(js, /ArrowRight/);
  });
  it('CSS : animation-timeline view() sous @supports, reduced-motion, carrousel scroll-snap', () => {
    const css = site({}).get('style.css')!;
    assert.match(css, /@supports \(animation-timeline: view\(\)\)\{@media \(prefers-reduced-motion:no-preference\)/);
    assert.match(css, /scroll-snap-type:x mandatory/);
    assert.match(site({}).get('script.js')!, /IntersectionObserver/);
  });
  it('carte OSM chargée seulement au clic (aucun iframe initial)', () => {
    const doc = new JSDOM(site({}).get('index.html')!).window.document;
    assert.ok(doc.getElementById('map-load'));
    assert.equal(doc.querySelectorAll('iframe').length, 0);
  });
  it('anti-spam : champ piège + horodatage côté formulaire et PHP', () => {
    const s = site({});
    const doc = new JSDOM(s.get('index.html')!).window.document;
    assert.ok(doc.querySelector('input[name=website]') && doc.querySelector('input[name=ts][type=hidden]'));
    assert.match(s.get('contact.php')!, /time\(\) - \$ts < 3/);
    assert.ok(doc.getElementById('theme-toggle'));
  });
});
