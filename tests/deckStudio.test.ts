import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { extractJson } from '../src/lib/deck/json';
import { degradedSlide, enforceNarrative, normalizeSlide, parseOutline, NO_SOURCE_LABEL } from '../src/lib/deck/schema';
import { THEME_LIST } from '../src/lib/deck/themes';
import { LAYOUT_IDS } from '../src/lib/deck/types';
import { clip, fitSize, textHeightIn } from '../src/lib/deck/text';
import { layoutDeck } from '../src/lib/deck/layouts';
import { buildPptx } from '../src/lib/deck/pptx';
import { buildPdf } from '../src/lib/deck/pdf';
import { appendSources, attachImages, buildDeckFromOutline, callJsonWithRecovery, fillAgenda, generateOutline, regenerateSlide, type DeckLlm } from '../src/lib/deck/generate';
import { fixtureDeck } from './fixtures/deckFixture';

const OUTLINE = {
  title: 'Deck test',
  subtitle: 'sous-titre',
  slides: [
    { title: 'Couverture', layout: 'cover', keyMessage: 'Ouvrir', imagePrompt: 'a calm office' },
    { title: 'Sommaire', layout: 'agenda', keyMessage: 'Plan' },
    { title: 'Le contexte change vite', layout: 'bullets', keyMessage: 'Contexte' },
    { title: 'Les chiffres clés', layout: 'stats', keyMessage: 'Chiffres' },
    { title: 'Conclusion', layout: 'closing', keyMessage: 'Agir' },
  ],
};
const SLIDE_JSON = (layout: string, title: string) =>
  layout === 'stats'
    ? JSON.stringify({ layout, title, stats: [{ value: '42 %', label: 'adoption', detail: 'x' }, { value: '3', label: 'étapes' }], notes: 'n' })
    : JSON.stringify({ layout, title, subtitle: 'sub', bullets: ['a', 'b', 'c'], notes: 'notes orateur' });

/** LLM simulé : répond selon le prompt (plan ou slide). */
function mockLlm(opts: { failModels?: string[]; badFirst?: boolean } = {}) {
  const calls: { model: string; user: string }[] = [];
  let bad = opts.badFirst ?? false;
  const llm: DeckLlm = async ({ model, user }) => {
    calls.push({ model, user });
    if (opts.failModels?.includes(model)) throw new Error('429 quota');
    if (user.includes('NOMBRE DE SLIDES')) return '```json\n' + JSON.stringify(OUTLINE) + '\n```';
    if (bad) {
      bad = false;
      return '{"layout":"bullets","title":"x",'; // JSON tronqué sans contenu exploitable
    }
    const layout = user.match(/LAYOUT À UTILISER : (\w+)/)![1];
    const title = user.match(/titre prévu : « (.+?) »/)![1];
    return SLIDE_JSON(layout, title);
  };
  return { llm, calls };
}

describe('deck : extraction et réparation de JSON', () => {
  it('lit un JSON entouré de texte et de balises markdown', () => {
    assert.deepEqual(extractJson('Voici :\n```json\n{"a":1}\n```\nBonne chance').value, { a: 1 });
  });
  it('répare virgules finales, guillemets typographiques et troncature', () => {
    assert.deepEqual(extractJson('{"a":[1,2,],}').value, { a: [1, 2] });
    const r = extractJson('{"slides":[{"title":"A"},{"title":"B"');
    assert.equal(r.truncated, true);
    assert.equal((r.value as any).slides.length, 2);
  });
  it('lève une erreur lisible sans JSON', () => {
    assert.throws(() => extractJson('désolé, je ne peux pas'), /JSON/i);
  });
});

describe('deck : plan et slides validés par schéma', () => {
  it('parseOutline accepte les alias de layout et rejette un plan trop court', () => {
    const { outline } = parseOutline({ title: 'Titre', slides: [{ title: 'Un', layout: 'title' }, { title: 'Deux', layout: 'two-column' }, { title: 'Trois', layout: 'inconnu' }] });
    assert.equal(outline.slides[1].layout, 'two_column');
    assert.equal(outline.slides[2].layout, 'bullets');
    assert.throws(() => parseOutline({ title: 'Titre', slides: [{ title: 'Un' }] }), /Plan invalide/);
  });
  it('enforceNarrative : couverture/clôture, pas de layouts identiques consécutifs', () => {
    const o = enforceNarrative(
      { title: 'T', slides: ['bullets', 'bullets', 'bullets', 'cover', 'bullets'].map((layout, i) => ({ title: `S${i}`, layout: layout as any, keyMessage: 'k' })) },
      5,
    );
    assert.equal(o.slides[0].layout, 'cover');
    assert.equal(o.slides.at(-1)!.layout, 'closing');
    for (let i = 1; i < o.slides.length; i++) assert.notEqual(o.slides[i].layout, o.slides[i - 1].layout);
    assert.equal(o.slides.filter((s) => s.layout === 'cover').length, 1);
  });
  it('normalizeSlide : un chiffre sans source est marqué « Estimation à vérifier »', () => {
    const r = normalizeSlide({ layout: 'stats', title: 'Chiffres', stats: [{ value: '12 %', label: 'x' }, { value: '5', label: 'y' }], notes: 'n' }, 'stats');
    assert.ok(r.slide, r.errors.join());
    assert.equal(r.slide!.source, NO_SOURCE_LABEL);
  });
  it('normalizeSlide : un graphique incohérent est refusé avec un message exploitable', () => {
    const r = normalizeSlide({ layout: 'chart', title: 'G', chart: { kind: 'bar', labels: ['a', 'b'], series: [{ name: 's', values: [1] }] }, notes: 'n' }, 'chart');
    assert.equal(r.slide, undefined);
    assert.ok(r.errors.length > 0);
  });
  it('degradedSlide n\'invente aucun chiffre : seulement le message clé', () => {
    const d = degradedSlide({ title: 'Titre', layout: 'stats', keyMessage: 'Message clé' }, 'quota');
    assert.equal(d.degraded, true);
    assert.equal(d.stats, undefined);
    assert.equal(d.chart, undefined);
    assert.deepEqual(d.bullets, ['Message clé']);
  });
});

describe('deck : génération en 2 étapes avec récupération automatique', () => {
  const opts = (llm: DeckLlm, models = ['m1', 'm2']) => ({ llm, models, attemptsPerModel: 2 });

  it('retente avec le message d\'erreur de validation', async () => {
    const { llm, calls } = mockLlm({ badFirst: true });
    const r = await callJsonWithRecovery({ llm, models: ['m1'], system: 's', user: 'LAYOUT À UTILISER : bullets\ntitre prévu : « T »', validate: (raw) => { const n = normalizeSlide(raw, 'bullets'); if (!n.slide) throw new Error(n.errors.join(';')); return n.slide; } });
    assert.equal(r.attempts, 2);
    assert.match(calls[1].user, /RÉPONSE PRÉCÉDENTE ÉTAIT INVALIDE/);
  });

  it('bascule sur le modèle suivant quand le premier échoue (quota)', async () => {
    const { llm, calls } = mockLlm({ failModels: ['m1'] });
    const { outline, model } = await generateOutline({ topic: 'x', slideCount: 5, tone: 'professionnel', language: 'fr', withImages: true }, opts(llm));
    assert.equal(model, 'm2');
    assert.equal(calls[0].model, 'm1');
    assert.equal(outline.slides.length, 5);
  });

  it('pipeline complet : plan → slides → agenda automatique, sans image si aucun service', async () => {
    const { llm } = mockLlm();
    const { outline } = await generateOutline({ topic: 'x', slideCount: 5, tone: 'professionnel', language: 'fr', withImages: true }, opts(llm));
    const res = await buildDeckFromOutline(outline, { topic: 'x', slideCount: 5, tone: 'professionnel', language: 'fr', theme: 'obsidian', withImages: true }, opts(llm));
    assert.equal(res.degradedCount, 0);
    assert.equal(res.deck.slides.length >= 5, true);
    const agenda = res.deck.slides.find((s) => s.layout === 'agenda')!;
    assert.ok(agenda.bullets && agenda.bullets.length > 0);
    assert.ok(res.deck.slides.every((s) => s.notes.length > 0));
    const cover = res.deck.slides[0];
    assert.equal(cover.image?.status, 'skipped');
    assert.equal(cover.image?.data, undefined, 'jamais de fausse image');
  });

  it('si tous les modèles échouent : slides simplifiées, aucune donnée inventée', async () => {
    const { llm: good } = mockLlm();
    const { outline } = await generateOutline({ topic: 'x', slideCount: 5, tone: 'professionnel', language: 'fr', withImages: false }, opts(good));
    const dead: DeckLlm = async () => { throw new Error('hors ligne'); };
    const res = await buildDeckFromOutline(outline, { topic: 'x', slideCount: 5, tone: 'professionnel', language: 'fr', theme: 'quartz', withImages: false }, opts(dead));
    assert.equal(res.degradedCount, outline.slides.length);
    assert.ok(res.deck.slides.every((s) => !s.stats && !s.chart && !s.table));
  });

  it('images : la chaîne gratuite est utilisée, un échec ne produit aucune image factice', async () => {
    const mk = () => [{ layout: 'cover', title: 'C', notes: 'n', image: { prompt: 'p', status: 'pending' } }, { layout: 'image_split', title: 'I', notes: 'n', bullets: ['a'], image: { prompt: 'q', status: 'pending' } }] as any;
    const ok = await attachImages(mk(), async ({ width, height }) => ({ data: 'data:image/png;base64,AAAA', provider: 'Agnes (test)', free: true, ...{ width, height } }), { minIntervalMs: 0 });
    assert.equal(ok[0].image.status, 'ok');
    assert.equal(ok[0].image.free, true);
    const ko = await attachImages(mk(), async () => { throw new Error('quota épuisé (429)'); }, { concurrency: 1, minIntervalMs: 0, retryDelayMs: 0 });
    assert.equal(ko[0].image.status, 'failed');
    assert.equal(ko[0].image.data, undefined);
    assert.equal(ko[1].image.status, 'skipped', 'après un quota épuisé on arrête d\'insister');
  });

  it('régénère une seule slide sans toucher aux autres', async () => {
    const { llm } = mockLlm();
    const { outline } = await generateOutline({ topic: 'x', slideCount: 5, tone: 'professionnel', language: 'fr', withImages: false }, opts(llm));
    const { deck } = await buildDeckFromOutline(outline, { topic: 'x', slideCount: 5, tone: 'professionnel', language: 'fr', theme: 'paper', withImages: false }, opts(llm));
    const next = await regenerateSlide(deck, 2, 'plus court', { tone: 'professionnel' }, opts(llm));
    assert.equal(next.layout, deck.slides[2].layout);
    assert.ok(next.notes);
  });

  it('agenda et sources sont construits à partir de données réelles uniquement', () => {
    const slides: any[] = [
      { layout: 'agenda', title: 'A', notes: 'n' },
      { layout: 'bullets', title: 'Un vrai titre', notes: 'n' },
      { layout: 'stats', title: 'S', notes: 'n', source: 'Source : INSEE 2024' },
      { layout: 'chart', title: 'G', notes: 'n', source: 'INSEE 2024.' },
      { layout: 'table', title: 'T', notes: 'n', source: NO_SOURCE_LABEL },
      { layout: 'closing', title: 'Fin', notes: 'n' },
    ];
    assert.deepEqual(fillAgenda(slides)[0].bullets, ['Un vrai titre', 'S', 'G', 'T']);
    const withSources = appendSources(slides, 'fr');
    const src = withSources.at(-1)!;
    assert.equal(src.layout, 'sources');
    assert.equal(src.bullets!.filter((b) => /INSEE/.test(b)).length, 1, 'doublons fusionnés');
    assert.ok(src.bullets!.some((b) => /estimations/i.test(b)));
  });
});

describe('deck : thèmes, mises en page, ajustement du texte', () => {
  it('au moins 6 thèmes et 8 mises en page', () => {
    assert.ok(THEME_LIST.length >= 6);
    assert.ok(LAYOUT_IDS.length >= 8);
    for (const t of THEME_LIST) {
      assert.match(t.bg, /^[0-9A-F]{6}$/);
      assert.ok(t.chart.length >= 5);
    }
  });
  it('chaque mise en page produit des primitives et reste dans la page', () => {
    for (const theme of THEME_LIST) {
      const deck = fixtureDeck(theme.id, true);
      const used = new Set(deck.slides.map((s) => s.layout));
      for (const l of LAYOUT_IDS) assert.ok(used.has(l), `fixture sans ${l}`);
      for (const r of layoutDeck(deck)) {
        assert.ok(r.primitives.length > 0);
        for (const p of r.primitives) {
          if (p.kind === 'text' || p.kind === 'rect') assert.ok(p.x >= -0.01 && p.x + p.w <= 13.35, `${theme.id} : ${p.kind} hors page`);
        }
      }
    }
  });
  it('fitSize réduit la police pour qu\'un long texte tienne, clip coupe proprement', () => {
    const long = 'Un titre extrêmement long qui doit absolument rester lisible dans la boîte sans déborder de la diapositive '.repeat(2);
    const s = fitSize(long, 8, 1.4, 40, 14, 'Calibri', true);
    assert.ok(s < 40 && s >= 14);
    assert.ok(textHeightIn(long, 8, s, 'Calibri', true) <= 1.4 + 0.01 || s === 14);
    assert.ok(clip(long, 50).length <= 50);
    assert.equal(clip('Une première phrase complète. Puis une seconde beaucoup trop longue pour tenir.', 50), 'Une première phrase complète.');
  });
});

describe('deck : exports PPTX et PDF', () => {
  it('PPTX valide : notes, graphiques natifs éditables, images, une slide par diapo', async () => {
    const deck = fixtureDeck('obsidian', true);
    const buf = await buildPptx(deck);
    const zip = await JSZip.loadAsync(buf);
    const names = Object.keys(zip.files);
    assert.equal(names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length, deck.slides.length);
    assert.equal(names.filter((n) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n)).length, deck.slides.length, 'notes d\'orateur sur chaque slide');
    assert.ok(names.filter((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n)).length >= 4, 'graphiques natifs');
    assert.ok(names.some((n) => n.startsWith('ppt/media/') && !zip.files[n].dir), 'images intégrées');
    const notes = await zip.file('ppt/notesSlides/notesSlide1.xml')!.async('string');
    assert.ok(notes.length > 200);
  });
  it('PPTX sans image : aucune image factice n\'est ajoutée', async () => {
    const zip = await JSZip.loadAsync(await buildPptx(fixtureDeck('paper', false)));
    assert.equal(Object.keys(zip.files).filter((n) => n.startsWith('ppt/media/') && !zip.files[n].dir).length, 0);
  });
  it('PDF vectoriel valide, une page par slide, pour les 8 thèmes', () => {
    for (const t of THEME_LIST) {
      const deck = fixtureDeck(t.id, true);
      const pdf = buildPdf(deck);
      assert.equal(Buffer.from(pdf.slice(0, 5)).toString(), '%PDF-');
      const pages = (Buffer.from(pdf).toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
      assert.equal(pages, deck.slides.length, t.id);
    }
  });
});

describe('deck : pas de contenu fabriqué ni de marque tierce', () => {
  const files = ['generate', 'prompts', 'schema', 'layouts', 'pptx', 'pdf'].map((f) => readFileSync(`src/lib/deck/${f}.ts`, 'utf8'));
  it('aucun filigrane « GENSPARK » ni faux chiffres dans le nouveau moteur', () => {
    for (const src of files) {
      assert.doesNotMatch(src, /GENSPARK AI DECK/i);
      assert.doesNotMatch(src, /\b8\.4x\b/);
    }
  });
  it('les prompts interdisent d\'inventer chiffres, citations et sources', () => {
    const prompts = readFileSync('src/lib/deck/prompts.ts', 'utf8');
    assert.match(prompts, /N'invente JAMAIS/);
    assert.match(prompts, /Estimation à vérifier/);
  });
  it('l\'interface est branchée : onglet Présentation = DeckStudio, badge Gratuit, 8 thèmes', () => {
    const view = readFileSync('src/components/DocumentStudioView.tsx', 'utf8');
    assert.match(view, /<DeckStudio /);
    assert.doesNotMatch(view, /<SparkPresentationStudio/);
    const ui = readFileSync('src/components/deck/DeckStudio.tsx', 'utf8');
    assert.match(ui, /Gratuit/);
    assert.match(ui, /THEME_LIST\.map/);
  });
});
