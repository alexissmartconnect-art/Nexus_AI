import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLocalProSite, normalizeLocalPlan } from '../src/components/webStudio/localProSite';

// Régression « aperçu noir » : un site restaurant généré s'affichait vide (sections .reveal restées
// à opacity:0 sur fond sombre) quand le script d'apparition ne tournait pas ou que l'observateur
// ne se déclenchait pas dans l'iframe d'aperçu.
const files = buildLocalProSite(
  normalizeLocalPlan({ businessName: 'Trattoria Bella', activity: 'Restaurant italien', city: 'Lyon', siteType: 'restaurant' }),
  {} as never,
);
const file = (p: string) => files.find((f) => f.path === p)?.content ?? '';

test('le contenu .reveal n’est jamais masqué sans JavaScript', () => {
  const css = file('style.css') + [...file('index.html').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
  const hiding = [...css.matchAll(/([^{}]*)\{[^{}]*opacity:\s*0[;}]/g)].map((m) => m[1].trim()).filter((sel) => /\.reveal\b/.test(sel) && !/@|from|to/.test(sel));
  assert.ok(hiding.length > 0, 'règle de masquage attendue');
  for (const sel of hiding) for (const part of sel.split(',')) assert.match(part.trim(), /^\.js\s+\.reveal/, `masquage hors .js : ${part}`);
});

test('le script révèle tout, même si l’observateur ne se déclenche jamais', () => {
  const js = file('script.js');
  const classes = new Set<string>();
  const items = [0, 1, 2].map(() => { const c = new Set<string>(); return { classList: { add: (x: string) => c.add(x), contains: (x: string) => c.has(x) }, c }; });
  const timers: (() => void)[] = [];
  const stubEl = () => ({ addEventListener() {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, getAttribute: () => null, querySelector: () => null, querySelectorAll: () => [], dataset: {}, style: {} });
  const document = {
    documentElement: { classList: { add: (x: string) => classes.add(x), remove() {}, toggle() {}, contains: (x: string) => classes.has(x) }, setAttribute() {}, getAttribute: () => null, dataset: {} },
    addEventListener() {},
    querySelectorAll: (s: string) => (s === '.reveal' ? items : []),
    querySelector: () => null,
    getElementById: () => null,
    createElement: stubEl,
  };
  class IO { observe() {} unobserve() {} } // ne se déclenche jamais
  const window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), scrollY: 0, CSS: { supports: () => false }, IntersectionObserver: IO, localStorage: { getItem: () => null, setItem() {} } };
  try {
    new Function('window', 'document', 'IntersectionObserver', 'setTimeout', 'localStorage', 'CSS', 'Image', js)(
      window, document, IO, (fn: () => void) => { timers.push(fn); return 0; }, window.localStorage, window.CSS, class { set src(_v: string) {} },
    );
  } catch { /* parties du script hors sujet (formulaire, galerie) : seules les apparitions comptent ici */ }
  assert.ok(classes.has('js'), 'la classe js active le masquage uniquement quand le script tourne');
  assert.ok(items.every((i) => !i.c.has('in')), 'pas encore révélé avant le délai');
  timers.forEach((t) => t());
  assert.ok(items.every((i) => i.c.has('in')), 'tout est révélé après le délai de secours');
});
