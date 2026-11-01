import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildLocalProSite } from '../src/components/webStudio/localProSite';
import { CDN, EFFECT_INFO, safeModelUrl, safeSplineUrl } from '../src/components/webStudio/localProLotC';

const site = (effects: any = {}) => new Map(buildLocalProSite({}, { effects }).map((x) => [x.path, x.content]));
const doc = (h: string) => new JSDOM(h).window.document;
const ALL = { gsap: true, lenis: true, lottie: true, three: true, parallax: true, horizontal: true, cursor: true, textReveal: true, aurora: true, grain: true, splineUrl: 'https://my.spline.design/abc', riveUrl: 'https://cdn.example.com/a.riv', modelUrl: 'https://cdn.example.com/p.glb', panoramaUrl: 'https://cdn.example.com/p.jpg' };

describe('Service local pro : lot C (effets avancés)', () => {
  it('par défaut : aucun effet, aucun script ni CDN', () => {
    const s = site();
    assert.ok(!s.has('effects.js') && !s.has('fx/anim.json'));
    assert.ok(![...s.keys()].some((k) => k.startsWith('astro/')));
    const h = s.get('index.html')!;
    for (const m of ['effects.js', 'fx-', 'jsdelivr']) assert.ok(!h.includes(m), m);
    assert.ok(!s.get('style.css')!.includes('Lot C'));
  });
  it('chaque option ne charge que sa bibliothèque', () => {
    const map: [string, any, keyof typeof CDN][] = [['gsap', { gsap: true }, 'gsap'], ['lenis', { lenis: true }, 'lenis'], ['lottie', { lottie: true }, 'lottie'], ['three', { three: true }, 'three'], ['rive', { riveUrl: ALL.riveUrl }, 'rive'], ['model', { modelUrl: ALL.modelUrl }, 'mv'], ['pano', { panoramaUrl: ALL.panoramaUrl }, 'pano']];
    for (const [name, e, lib] of map) {
      const js = site(e).get('effects.js')!;
      assert.ok(js.includes(CDN[lib].src) && js.includes(CDN[lib].sri), name);
      for (const other of ['three', 'mv', 'gsap', 'rive'] as const) if (other !== lib) assert.ok(!js.includes(CDN[other].src), `${name} ≠ ${other}`);
      assert.match(js, /IntersectionObserver|addEventListener\('click'/);
      assert.match(js, /prefers-reduced-motion: reduce/);
    }
  });
  it('replis statiques présents (hero intact, SVG Lottie, boutons Spline/360°, texte 3D)', () => {
    const s = site(ALL);
    const d = doc(s.get('index.html')!);
    assert.ok(d.querySelector('.hero h1') && d.querySelector('.hero canvas.fx-three'));
    assert.ok(d.querySelector('.fx-lottie svg.fx-fallback'));
    assert.equal(d.querySelectorAll('iframe').length, 0, 'Spline seulement au clic');
    assert.ok(d.querySelector('button[data-fx="spline"]') && d.querySelector('button[data-fx="pano"]'));
    assert.ok(d.querySelector('.fx-model .fx-fallback'));
    assert.equal(d.querySelectorAll('model-viewer').length, 0);
    assert.ok(d.querySelector('.fx-hs-track li'));
    assert.ok(d.querySelector('script[src="effects.js"]'));
    assert.ok(JSON.parse(s.get('fx/anim.json')!).layers.length > 0);
    assert.match(s.get('effects.js')!, /cv\.remove\(\)/, 'repli si pas de WebGL');
  });
  it('CSS seul : parallaxe/titres/aurore/grain sans script, gardés par reduced-motion', () => {
    const s = site({ parallax: true, textReveal: true, aurora: true, grain: true });
    assert.ok(!s.has('effects.js'));
    const css = s.get('style.css')!;
    assert.match(css, /prefers-reduced-motion:no-preference\)\{@supports \(animation-timeline:scroll\(\)\)/);
    assert.match(css, /fx-grain::after/);
    assert.ok(doc(s.get('index.html')!).body.className.includes('fx-grain'));
  });
  it('URL refusées : pas de bloc', () => {
    assert.equal(safeSplineUrl('https://evil.example/x'), null);
    assert.equal(safeModelUrl('javascript:alert(1)//a.glb'), null);
    const s = site({ splineUrl: 'http://my.spline.design/a', modelUrl: 'https://x.example/a.exe' });
    assert.ok(!s.has('effects.js') && !s.get('index.html')!.includes('immersion'));
  });
  it('avertissement de poids pour chaque effet', () => {
    for (const [k, v] of Object.entries(EFFECT_INFO)) assert.ok(v.weight.length > 3, k);
    assert.match(EFFECT_INFO.three.weight, /ralentir/);
  });
  it('export Astro : layout + pages + public', () => {
    const s = site({ astroExport: true, gsap: true });
    for (const f of ['astro/package.json', 'astro/astro.config.mjs', 'astro/src/layouts/Base.astro', 'astro/src/pages/index.astro', 'astro/src/pages/cgu.astro', 'astro/public/style.css', 'astro/public/effects.js']) assert.ok(s.has(f), f);
    const page = s.get('astro/src/pages/index.astro')!;
    assert.match(page, /<Base /);
    assert.ok(page.includes('href="/cgu/"') || page.includes('href="/mentions-legales/"'));
  });
});
