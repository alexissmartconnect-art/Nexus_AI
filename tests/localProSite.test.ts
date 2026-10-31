import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { buildLocalProSite, isLocalBusinessRequest, normalizeLocalPlan, parsePlanJson, DEFAULT_LOCAL_PLAN } from '../src/components/webStudio/localProSite';
import { generateSiteFromPrompt } from '../src/components/webStudio/webStudioSimpleGenerator';
import { TEMPLATE_PRESETS } from '../src/components/webStudio/webTemplatesData';

const byPath = (files: { path: string; content: string }[]) => new Map(files.map((f) => [f.path, f.content]));

describe('Service local pro : constructeur déterministe', () => {
  const files = byPath(buildLocalProSite({}));
  it('produit un site multi-pages complet', () => {
    for (const p of ['index.html', 'mentions-legales.html', 'cgu.html', 'confidentialite.html', 'style.css', 'script.js', 'contact.php', 'robots.txt', 'sitemap.xml', 'favicon.svg']) assert.ok(files.has(p), p);
  });
  it('accueil : sections clés, un seul h1, SEO, JSON-LD LocalBusiness + FAQPage valide', () => {
    const doc = new JSDOM(files.get('index.html')!).window.document;
    for (const id of ['services', 'methode', 'tarifs', 'avis', 'faq', 'contact']) assert.ok(doc.getElementById(id), id);
    assert.equal(doc.querySelectorAll('h1').length, 1);
    assert.ok(doc.querySelector('meta[name=description]')?.getAttribute('content'));
    assert.ok(doc.querySelector('link[rel=canonical]') && doc.querySelector('meta[property="og:title"]'));
    assert.equal(doc.documentElement.lang, 'fr');
    const ld = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!);
    const types = ld['@graph'].map((n: any) => [n['@type']].flat()).flat();
    assert.ok(types.includes('LocalBusiness') && types.includes('FAQPage'));
    assert.equal(doc.querySelector('form')!.getAttribute('action'), 'contact.php');
  });
  it('tous les liens internes pointent vers des fichiers ou ancres existants', () => {
    for (const page of ['index.html', 'cgu.html']) {
      const doc = new JSDOM(files.get(page)!).window.document;
      for (const a of doc.querySelectorAll('a[href]')) {
        const href = a.getAttribute('href')!;
        if (/^(https?:|mailto:|tel:)/.test(href)) continue;
        const [file, hash] = href.split('#');
        const target = file || page;
        assert.ok(files.has(target), `${page} → ${href}`);
        if (hash && hash !== 'top' && hash !== 'main') assert.ok(new JSDOM(files.get(target)!).window.document.getElementById(hash), `${page} → ${href}`);
      }
    }
  });
  it('script.js est du JavaScript valide et le thème clair existe', () => {
    assert.doesNotThrow(() => new vm.Script(files.get('script.js')!));
    assert.match(files.get('style.css')!, /\[data-theme="light"\]/);
    assert.match(files.get('style.css')!, /prefers-reduced-motion/);
  });
  it('échappe le contenu venu du modèle (pas d’injection HTML / JSON-LD)', () => {
    const f = byPath(buildLocalProSite({ businessName: '<script>alert(1)</script>', faq: [{ q: '</script><b>x', a: 'y' }] as any, services: DEFAULT_LOCAL_PLAN.services }));
    const html = f.get('index.html')!;
    assert.ok(!html.includes('<script>alert(1)'));
    assert.ok(!/<\/script><b>x/.test(html));
  });
  it('normalise un plan incomplet ou farfelu', () => {
    const p = normalizeLocalPlan({ businessName: 'X', accent: 'red', services: 'nope', siteUrl: 'javascript:1' });
    assert.equal(p.accent, DEFAULT_LOCAL_PLAN.accent);
    assert.equal(p.services.length, DEFAULT_LOCAL_PLAN.services.length);
    assert.equal(p.siteUrl, DEFAULT_LOCAL_PLAN.siteUrl);
  });
  it('le modèle intégré « Service local pro » existe', () => {
    assert.ok(TEMPLATE_PRESETS.some((t) => t.id === 'local_service_pro' && t.defaultFiles.length >= 10));
  });
});

describe('Service local pro : pipeline IA plan → construction', () => {
  it('détecte une entreprise locale', () => {
    assert.ok(isLocalBusinessRequest('site pour un dépanneur informatique à Lyon'));
    assert.ok(!isLocalBusinessRequest('landing page pour une startup SaaS'));
  });
  it('lit un JSON entouré de markdown', () => {
    assert.equal(parsePlanJson('voici\n```json\n{"businessName":"A","services":[]}\n```').businessName, 'A');
  });
  it('génère le site multi-pages depuis le plan du modèle', async () => {
    const plan = { ...DEFAULT_LOCAL_PLAN, businessName: 'Plomberie Durand', city: 'Nantes' };
    const site = await generateSiteFromPrompt({ prompt: 'site pour un plombier à Nantes', chat: async () => ({ text: JSON.stringify(plan), model: 'm', provider: 'gemini' }) });
    const f = byPath(site.files);
    assert.equal(site.name, 'Plomberie Durand');
    assert.ok(f.has('mentions-legales.html') && f.get('index.html')!.includes('Nantes'));
  });
  it('repli sur la génération directe si le plan est illisible', async () => {
    let calls = 0;
    const site = await generateSiteFromPrompt({
      prompt: 'site pour un plombier à Nantes',
      chat: async ({ system }) => {
        calls++;
        if (system.includes('directeur artistique')) return { text: 'pas de json', model: 'm', provider: 'p' };
        return { text: '=== FILE: index.html ===\n<h1>ok</h1>\n=== END FILE ===', model: 'm', provider: 'p' };
      },
    });
    assert.ok(calls >= 2);
    assert.ok(site.files.some((x) => x.path === 'index.html'));
  });
});

import { DESIGN_OPTIONS, designSignature, resolveDesign } from '../src/components/webStudio/localProSite';

describe('Service local pro : identité visuelle unique', () => {
  const sig = (plan: any) => designSignature(normalizeLocalPlan(plan).design as any);
  it('deux entreprises différentes obtiennent des designs différents (CSS et classes)', () => {
    const a = byPath(buildLocalProSite({ businessName: 'Plomberie Durand', activity: 'plombier', city: 'Nantes' }));
    const b = byPath(buildLocalProSite({ businessName: 'Fleurs de Lise', activity: 'fleuriste', city: 'Lille' }));
    assert.notEqual(a.get('style.css'), b.get('style.css'));
    assert.notEqual(a.get('index.html')!.match(/<body class="[^"]+"/)![0], b.get('index.html')!.match(/<body class="[^"]+"/)![0]);
  });
  it('les designs sont variés sur un échantillon de métiers', () => {
    const trades = ['plombier', 'avocat', 'fleuriste', 'garage', 'coiffeur', 'dentiste', 'serrurier', 'boulanger', 'coach', 'photographe'];
    const sigs = new Set(trades.map((t) => sig({ businessName: `Maison ${t}`, activity: t, city: 'Lyon' })));
    assert.equal(sigs.size, trades.length);
    for (const axis of ['hero', 'fonts', 'palette'] as const) {
      const vals = new Set(trades.map((t) => (normalizeLocalPlan({ businessName: `Maison ${t}`, activity: t }).design as any)[axis]));
      assert.ok(vals.size >= 2, axis);
    }
  });
  it('déterministe : même plan → mêmes fichiers (aperçu = export)', () => {
    const plan = { businessName: 'Garage Martin', activity: 'garage', city: 'Tours' };
    assert.deepEqual(buildLocalProSite(plan).map((f) => f.content), buildLocalProSite(plan).map((f) => f.content));
  });
  it('respecte le choix du modèle et ignore les valeurs invalides', () => {
    const d = resolveDesign({ hero: 'banner', fonts: 'outfit-caveat', shape: 'hack', palette: 42 }, 'x');
    assert.equal(d.hero, 'banner'); assert.equal(d.fonts, 'outfit-caveat');
    assert.ok((DESIGN_OPTIONS.shape as readonly string[]).includes(d.shape));
  });
  it('chaque variante de mise en page reste complète, accessible et sans lien cassé', () => {
    for (const hero of DESIGN_OPTIONS.hero) for (const services of DESIGN_OPTIONS.services) for (const order of DESIGN_OPTIONS.order) {
      const f = byPath(buildLocalProSite({ design: { hero, services, order } }));
      const doc = new JSDOM(f.get('index.html')!).window.document;
      assert.equal(doc.querySelectorAll('h1').length, 1, `${hero}/${services}/${order}`);
      for (const id of ['services', 'methode', 'tarifs', 'avis', 'faq', 'contact']) assert.ok(doc.getElementById(id), `${id} ${hero}/${services}/${order}`);
      assert.equal(doc.querySelectorAll('section.alt').length, 3);
      for (const a of doc.querySelectorAll('a[href^="#"]')) { const h = a.getAttribute('href')!.slice(1); if (h !== 'top' && h !== 'main') assert.ok(doc.getElementById(h), h); }
      assert.ok(doc.querySelector('link[rel=manifest]'));
    }
  });
  it('ajoute site.webmanifest et llms.txt valides', () => {
    const f = byPath(buildLocalProSite({}));
    assert.equal(JSON.parse(f.get('site.webmanifest')!).lang, 'fr');
    assert.match(f.get('llms.txt')!, /^# .+\n\n> /);
  });
});
