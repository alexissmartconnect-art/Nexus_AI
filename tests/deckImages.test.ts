import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { parseOutline } from '../src/lib/deck/schema';
import { layoutDeck } from '../src/lib/deck/layouts';
import { buildPptx } from '../src/lib/deck/pptx';
import { buildPdf } from '../src/lib/deck/pdf';
import { attachImages, buildDeckFromOutline, ensureImagePrompts, generateOutline, regenerateImage, type DeckLlm } from '../src/lib/deck/generate';
import { composeImagePrompt, defaultSlideCount, detectLanguage, layoutWantsImage, sanitizeImagePrompt, slidesNeedingImages, splitUserInput, THEME_ART } from '../src/lib/deck/imagePrompts';
import { THEME_LIST } from '../src/lib/deck/themes';
import type { Deck, DeckSlide } from '../src/lib/deck/types';
import { fixtureDeck, makePngDataUrl } from './fixtures/deckFixture';

const OUTLINE = {
  title: 'Deck test',
  visualStyle: 'Warm editorial photography, soft daylight, terracotta tones',
  slides: [
    { title: 'Couverture', layout: 'cover', keyMessage: 'Ouvrir', imagePrompt: 'a calm office' },
    { title: 'Sommaire', layout: 'agenda', keyMessage: 'Plan' },
    { title: 'Contexte', layout: 'bullets', keyMessage: 'Contexte' },
    { title: 'Partie 1', layout: 'section', keyMessage: 'Début' },
    { title: 'Une expérience', layout: 'image_split', keyMessage: 'UX' },
    { title: 'Conclusion', layout: 'closing', keyMessage: 'Agir' },
  ],
};

const slide = (layout: string, extra: object = {}): DeckSlide => ({ layout, title: `T ${layout}`, notes: 'n', bullets: ['a', 'b'], image: { prompt: `subject ${layout}`, status: 'pending' }, ...extra }) as any;

describe('images : prompts sur chaque slide visuelle', () => {
  it('niveaux : couverture seule / slides clés / toutes', () => {
    assert.equal(layoutWantsImage('cover', 'cover'), true);
    assert.equal(layoutWantsImage('image_split', 'cover'), false);
    for (const l of ['cover', 'image_split', 'section', 'closing'] as const) assert.equal(layoutWantsImage(l, 'key'), true, l);
    assert.equal(layoutWantsImage('bullets', 'key'), false);
    assert.equal(layoutWantsImage('bullets', 'all'), true);
    assert.equal(layoutWantsImage('cover', 'none'), false);
    assert.equal(layoutWantsImage('chart', 'all'), false);
  });

  it('ensureImagePrompts : un prompt pour toutes les slides visuelles, aucun pour les autres', () => {
    const { outline } = parseOutline(OUTLINE);
    assert.equal(outline.visualStyle, OUTLINE.visualStyle);
    const o = ensureImagePrompts(outline, 'key');
    for (const s of o.slides) {
      if (['cover', 'section', 'image_split', 'closing'].includes(s.layout)) assert.ok(s.imagePrompt && s.imagePrompt.length > 5, s.layout);
      else assert.equal(s.imagePrompt, undefined, s.layout);
    }
    const coverOnly = ensureImagePrompts(outline, 'cover');
    assert.equal(coverOnly.slides.filter((s) => s.imagePrompt).length, 1);
    assert.equal(ensureImagePrompts(outline, 'none').slides.filter((s) => s.imagePrompt).length, 0);
  });

  it('le plan puis les slides gardent le prompt, même quand le modèle l\'oublie', async () => {
    const llm: DeckLlm = async ({ user }) => {
      if (user.includes('NOMBRE DE SLIDES')) return JSON.stringify(OUTLINE);
      const layout = user.match(/LAYOUT À UTILISER : (\w+)/)![1];
      return JSON.stringify({ layout, title: user.match(/titre prévu : « (.+?) »/)![1], bullets: ['a', 'b', 'c'], notes: 'n' });
    };
    const opts = { models: ['m1'], llm } as any;
    const input = { topic: 'x', slideCount: 6, tone: 'professionnel' as const, language: 'fr', withImages: true };
    const { outline } = await generateOutline(input, opts);
    const { deck } = await buildDeckFromOutline(outline, { ...input, theme: 'paper', imageLevel: 'key', imageRun: { minIntervalMs: 0 } }, { ...opts, imageFn: async () => ({ data: makePngDataUrl(16, 16), provider: 'Agnes', free: true }) });
    assert.equal(deck.visualStyle, OUTLINE.visualStyle);
    const withImg = deck.slides.filter((s) => s.image?.status === 'ok').map((s) => s.layout).sort();
    assert.deepEqual(withImg, ['closing', 'cover', 'image_split', 'section']);
    assert.ok(deck.slides.every((s) => !s.image || s.image.prompt.length > 10));
  });

  it('prompt composé : cohérent avec le thème, sans texte ni logo', () => {
    for (const t of THEME_LIST) {
      const p = composeImagePrompt('A lighthouse at dawn', { theme: t.id, visualStyle: 'Warm editorial photography' });
      assert.ok(p.includes('A lighthouse at dawn'));
      assert.ok(p.includes('Warm editorial photography'));
      assert.ok(p.includes(THEME_ART[t.id]), t.id);
      assert.match(p, /no text/i);
      assert.match(p, /no logos/i);
    }
    assert.notEqual(THEME_ART.obsidian, THEME_ART.paper);
    assert.doesNotMatch(sanitizeImagePrompt('A city with the text "ACME" on a sign, at night'), /ACME|text/i);
    assert.doesNotMatch(sanitizeImagePrompt('Office scene, showing the logo of Google'), /logo/i);
  });
});

describe('images : génération parallèle, quotas, repli', () => {
  it('concurrence limitée et cadence respectée', async () => {
    let active = 0, peak = 0;
    const starts: number[] = [];
    const slides = ['cover', 'section', 'image_split', 'closing'].map((l) => slide(l));
    const out = await attachImages(slides, async () => {
      starts.push(Date.now()); active++; peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 120));
      active--;
      return { data: makePngDataUrl(8, 8), provider: 'Agnes', free: true };
    }, { concurrency: 2, minIntervalMs: 40 });
    assert.ok(out.every((s) => s.image!.status === 'ok'));
    assert.ok(peak >= 2 && peak <= 2, `pic ${peak}`);
    for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] >= 35, 'cadence');
  });

  it('priorité : couverture d\'abord ; au-delà du plafond, slides ignorées (jamais d\'image factice)', async () => {
    const order: string[] = [];
    const slides = [slide('closing'), slide('section'), slide('image_split'), slide('cover')];
    const out = await attachImages(slides, async ({ prompt }) => { order.push(prompt); return { data: makePngDataUrl(8, 8), provider: 'x', free: true }; }, { max: 2, concurrency: 1, minIntervalMs: 0 });
    assert.match(order[0], /subject cover/);
    assert.equal(out.filter((s) => s.image!.status === 'ok').length, 2);
    assert.equal(out.filter((s) => s.image!.status === 'skipped').length, 2);
    assert.ok(out.filter((s) => s.image!.status !== 'ok').every((s) => !s.image!.data));
  });

  it('le prompt envoyé contient le style du thème et du deck', async () => {
    const seen: string[] = [];
    await attachImages([slide('cover')], async ({ prompt }) => { seen.push(prompt); return { data: makePngDataUrl(8, 8), provider: 'x', free: true }; }, { theme: 'paper', visualStyle: 'Ink wash', minIntervalMs: 0 });
    assert.ok(seen[0].includes('Ink wash') && seen[0].includes(THEME_ART.paper));
  });

  it('un 429 est retenté une fois puis la slide reste sans image, sans bloquer le reste', async () => {
    let calls = 0;
    const out = await attachImages([slide('cover'), slide('image_split')], async () => { calls++; throw new Error('429 quota atteint'); }, { concurrency: 1, minIntervalMs: 0, retryDelayMs: 0 });
    assert.equal(calls, 2, 'un essai + un seul nouvel essai');
    assert.equal(out[0].image!.status, 'failed');
    assert.equal(out[1].image!.status, 'skipped');
    const rendered = layoutDeck({ ...fixtureDeck('obsidian', false), slides: out } as Deck);
    assert.ok(rendered.every((r) => r.primitives.every((p) => p.kind !== 'image')));
  });

  it('échec ponctuel : les autres slides continuent', async () => {
    let n = 0;
    const out = await attachImages([slide('cover'), slide('section'), slide('closing')], async () => { n++; if (n === 1) throw new Error('timeout réseau'); return { data: makePngDataUrl(8, 8), provider: 'x', free: true }; }, { concurrency: 1, minIntervalMs: 0 });
    assert.deepEqual(out.map((s) => s.image!.status), ['failed', 'ok', 'ok']);
  });

  it('regenerateImage : nouveau prompt, ancienne image conservée en cas d\'échec', async () => {
    const deck = fixtureDeck('obsidian', true);
    deck.visualStyle = 'Neon city';
    const idx = deck.slides.findIndex((s) => s.layout === 'image_split');
    const sent: string[] = [];
    const ok = await regenerateImage(deck, idx, async ({ prompt }) => { sent.push(prompt); return { data: makePngDataUrl(8, 8), provider: 'Agnes', free: true }; }, { prompt: 'A glass bridge at night' });
    assert.equal(ok.status, 'ok');
    assert.equal(ok.prompt, 'A glass bridge at night');
    assert.ok(sent[0].includes('Neon city') && sent[0].includes('glass bridge'));
    const ko = await regenerateImage(deck, idx, async () => { throw new Error('indisponible'); });
    assert.equal(ko.status, 'ok');
    assert.equal(ko.data, deck.slides[idx].image!.data);
    assert.match(ko.reason!, /conservée/);
  });
});

describe('images : intégration PPTX / PDF', () => {
  const mk = (theme: any): Deck => {
    const d = fixtureDeck(theme, false);
    let k = 0;
    const img = (w: number, h: number) => ({ prompt: 'p', status: 'ok' as const, data: makePngDataUrl(w, h, [40 * ++k, 90, 200]), provider: 'Agnes', free: true });
    d.slides = [slide('cover', { image: img(384, 512) }), slide('section', { image: img(384, 512) }), slide('image_split', { image: img(384, 512) }), slide('closing', { image: img(384, 512) }), slide('bullets', { image: img(256, 256) })];
    return d;
  };
  it('section et closing intègrent l\'image, recadrée et dans la page, avec légende du service', () => {
    for (const t of THEME_LIST) {
      const rendered = layoutDeck(mk(t.id));
      rendered.forEach((r, i) => {
        const imgs = r.primitives.filter((p) => p.kind === 'image') as any[];
        assert.equal(imgs.length, 1, `${t.id} slide ${i}`);
        const im = imgs[0];
        assert.ok(im.x >= -0.001 && im.y >= -0.001 && im.x + im.w <= 13.334 && im.y + im.h <= 7.501, `${t.id} ${i} dans la page`);
        assert.ok(im.ratio > 0);
        assert.ok(r.primitives.some((p: any) => p.kind === 'text' && /Image IA · Agnes/.test(JSON.stringify(p.paras))), 'légende');
      });
    }
  });
  it('PPTX et PDF contiennent les 5 images', async () => {
    const deck = mk('aurora' as any);
    const zip = await JSZip.loadAsync(await buildPptx(deck));
    const media = Object.keys(zip.files).filter((n) => n.startsWith('ppt/media/') && !zip.files[n].dir);
    assert.ok(media.length >= 5);
    const pdf = Buffer.from(buildPdf(deck)).toString('latin1');
    assert.ok((pdf.match(/\/Subtype\s*\/Image/g) || []).length >= 5);
  });
});

describe('studio : saisie unique et automatique', () => {
  it('splitUserInput : idée courte → sujet ; document collé → texte source', () => {
    assert.deepEqual(splitUserInput('Lancer une boulangerie bio à Lyon'), { topic: 'Lancer une boulangerie bio à Lyon' });
    const doc = Array.from({ length: 12 }, (_, i) => `Ligne ${i} du document avec du contenu utile.`).join('\n');
    const r = splitUserInput(doc);
    assert.ok(r.sourceText && r.sourceText.includes('Ligne 11'));
    assert.match(r.topic, /document/i);
  });
  it('detectLanguage et nombre de slides par défaut', () => {
    assert.equal(detectLanguage('Le marché des vélos électriques est en croissance dans les villes'), 'fr');
    assert.equal(detectLanguage('The market for electric bikes is growing in the cities and the demand'), 'en');
    assert.equal(detectLanguage('El mercado de las bicicletas eléctricas está creciendo en las ciudades'), 'es');
    assert.equal(defaultSlideCount(), 10);
    assert.equal(defaultSlideCount('x'.repeat(7000)), 12);
  });
  it('slidesNeedingImages suit le niveau', () => {
    const slides = ['cover', 'bullets', 'image_split', 'closing'].map((l) => slide(l));
    assert.equal(slidesNeedingImages(slides, 'cover').length, 1);
    assert.equal(slidesNeedingImages(slides, 'key').length, 3);
    assert.equal(slidesNeedingImages(slides, 'all').length, 4);
  });
});

describe('studio : interface facile', () => {
  const ui = readFileSync('src/components/deck/DeckStudio.tsx', 'utf8');
  it('un champ + un bouton, options repliées, étapes Plan → Contenu → Images → Export', () => {
    assert.match(ui, /Générer ma présentation/);
    assert.equal((ui.match(/<textarea id="deck-text"/g) || []).length, 1);
    assert.match(ui, /<details[^>]*>[\s\S]*Personnaliser/);
    assert.ok(!/<details[^>]*\bopen\b/.test(ui), 'repliée par défaut');
    for (const l of ['Plan', 'Contenu', 'Images', 'Export']) assert.match(ui, new RegExp(`label: '${l}'`));
  });
  it('images IA : option activée par défaut, niveaux, régénération et prompt modifiable, badge Gratuit', () => {
    assert.match(ui, /useState\(true\);\s*\n\s*const \[imageLevel/);
    assert.match(ui, /Illustrer avec des images IA/);
    assert.match(ui, /IMAGE_LEVELS/);
    assert.match(ui, /Régénérer l'image/);
    assert.match(ui, /Modifier le prompt d'image/);
    assert.match(ui, />Gratuit</);
  });
});
