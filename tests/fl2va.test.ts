import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FL2VA_FORMAT_RULES,
  FL2VA_GOLDEN_PROMPT,
  FL2VA_GOLDEN_SPEC,
  composeFl2vaPrompt,
  extractVerbatimQuotes,
  missingVerbatimQuotes,
  normalizeFl2vaText,
  parseFl2vaSpec,
  validateFl2vaPrompt,
  type Fl2vaSpec,
} from '../src/lib/promptStructures';
import { fallbackFl2vaSpec, generateFl2vaPrompt } from '../src/lib/fl2vaGenerate';
import { buildVideoPrompt } from '../src/lib/videoPromptBuilder';
import { MEDIA_VIDEO_CARDS } from '../src/data/mediaPromptCards';

const golden = readFileSync(new URL('./fixtures/fl2va-golden.txt', import.meta.url), 'utf8').trim();
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

describe('FL2VA : exemple Kwark (golden)', () => {
  it('la spec dorée se compose octet pour octet en l\'exemple de référence', () => {
    assert.equal(composeFl2vaPrompt(FL2VA_GOLDEN_SPEC), golden);
    assert.equal(FL2VA_GOLDEN_PROMPT, golden);
  });
  it('le golden passe le validateur strict', () => {
    const c = validateFl2vaPrompt(golden);
    assert.deepEqual(c.errors, []);
    assert.equal(c.ok, true);
  });
  it('le golden a bien 8 blocs dans l\'ordre, séparés par une ligne vide, et les titres sont seuls', () => {
    const blocks = golden.split(/\n\n/);
    assert.match(blocks[0], /^#!PROMPT!: subject_definitions: <Kwark> is the person or character in <Picture 1>, preserving their identity and recognizable appearance\./);
    assert.match(blocks[0], /Do not redesign the character\./);
    assert.match(blocks[1], /^For the target video, at 0\.00 seconds into the target video, <Picture 1> \(from \[Shot 1\]\) is fully referenced\.$/);
    assert.equal(blocks[2], '[Shot 1]');
    assert.match(golden, / His beak movements must precisely match every French syllable\.\n/);
    assert.ok(blocks.includes('overall_soundscape'));
    assert.ok(blocks.includes('non_diegetic_music'));
    assert.ok(blocks.indexOf('overall_soundscape') < blocks.indexOf('non_diegetic_music'));
    assert.match(golden, /One continuous scene, one clear gag, no scene change, no additional dialogue\./);
  });
  it('les balises <d> portent la langue entre crochets et le texte exact', () => {
    const lines = golden.split('\n').filter((l) => l.includes('<d>'));
    assert.ok(lines.length >= 2);
    for (const l of lines) assert.match(l, /^<d>\[French\] [^<>]+<\/d>$/);
    assert.ok(extractVerbatimQuotes(golden).includes('HOTROCK'));
  });
  it('les règles de la carte contiennent le golden et le formalisme', () => {
    assert.ok(FL2VA_FORMAT_RULES.includes(golden));
    assert.match(FL2VA_FORMAT_RULES, /overall_soundscape/);
    assert.match(FL2VA_FORMAT_RULES, /non_diegetic_music/);
  });
});

describe('FL2VA : validateFl2vaPrompt rejette les écarts de structure', () => {
  const bad = (mut: (s: string) => string) => validateFl2vaPrompt(mut(golden));
  it('en-tête, référence, plan', () => {
    assert.equal(bad((s) => s.replace('#!PROMPT!: ', '')).ok, false);
    assert.equal(bad((s) => s.replace('(from [Shot 1]) is fully referenced.', 'is referenced.')).ok, false);
    assert.equal(bad((s) => s.replace('\n\n[Shot 1]\n\n', '\n\n')).ok, false);
  });
  it('balises de dialogue', () => {
    assert.equal(bad((s) => s.replace('<d>[French] AH', '<d>AH')).ok, false);
    assert.equal(bad((s) => s.replace('</d>', '')).ok, false);
    assert.equal(bad((s) => s.replace('<d>[French]', '<d>[Français]')).ok, false);
    assert.ok(bad((s) => s.replace('<d>[French] AH', '<d>AH')).errors.some((e) => /<d>/.test(e)));
  });
  it('formule de fin et titres de son / musique', () => {
    assert.equal(bad((s) => s.replace(' One continuous scene, one clear gag, no scene change, no additional dialogue.', '')).ok, false);
    assert.equal(bad((s) => s.replace('overall_soundscape\n\n', 'overall_soundscape: ')).ok, false);
    assert.equal(bad((s) => s.replace('non_diegetic_music\n\n', '')).ok, false);
    const swapped = bad((s) => { const [a, b] = s.split('overall_soundscape'); const [snd, mus] = b.split('non_diegetic_music'); return `${a}non_diegetic_music${mus}overall_soundscape${snd}`; });
    assert.equal(swapped.ok, false);
  });
  it('texte vide, Markdown, trop long', () => {
    assert.equal(validateFl2vaPrompt('').ok, false);
    assert.equal(validateFl2vaPrompt(`\`\`\`\n${golden}\n\`\`\``).ok, false);
    assert.equal(validateFl2vaPrompt(`${golden}\n\n${'x'.repeat(7000)}`).ok, false);
  });
  it('un prompt libre est rejeté', () => {
    const c = validateFl2vaPrompt('Un canard furieux sur un yacht');
    assert.equal(c.ok, false);
    assert.ok(c.errors.length > 0);
  });
});

describe('FL2VA : normalizeFl2vaText répare ce qui est mécaniquement réparable', () => {
  it('texte mis en bloc de code + titre collé + <d> sans langue + formule absente → golden', () => {
    const mangled = `Voici le prompt :\n\`\`\`\n${golden
      .replace('overall_soundscape\n\n', 'overall_soundscape: ')
      .replace('<d>[French] AH', '<d>AH')
      .replace(' One continuous scene, one clear gag, no scene change, no additional dialogue.', '')}\n\`\`\``;
    const r = normalizeFl2vaText(mangled);
    assert.equal(r.check.ok, true, r.check.errors.join(' | '));
    assert.equal(r.text, golden);
    assert.ok(r.repairs.length >= 3);
  });
  it('ne « répare » pas un texte qui n\'a pas la structure', () => {
    assert.equal(normalizeFl2vaText('Un canard sur un yacht').check.ok, false);
  });
  it('un texte déjà conforme est inchangé', () => {
    const r = normalizeFl2vaText(golden);
    assert.equal(r.text, golden);
    assert.deepEqual(r.repairs, []);
  });
});

describe('FL2VA : citations exactes (dialogues, titres) conservées', () => {
  it('missingVerbatimQuotes détecte une réplique modifiée', () => {
    const req = 'Kwark dit "Mon dîner est brûlé !" et le yacht s\'appelle "HOTROCK"';
    assert.deepEqual(extractVerbatimQuotes(req), ['Mon dîner est brûlé !', 'HOTROCK']);
    assert.deepEqual(missingVerbatimQuotes(req, '<d>[French] Mon dîner est brûlé !</d> … HOTROCK'), []);
    assert.deepEqual(missingVerbatimQuotes(req, '<d>[French] Mon dîner est cramé !</d> … HOTROCK'), ['Mon dîner est brûlé !']);
  });
});

describe('FL2VA : composeFl2vaPrompt (cas variés)', () => {
  const base = clone(FL2VA_GOLDEN_SPEC);
  it('sans image de référence : subject_definitions conservé, pas de <Picture 1>', () => {
    const spec = clone(base);
    spec.subjects[0].hasReference = false;
    const t = composeFl2vaPrompt(spec);
    assert.match(t, /^#!PROMPT!: subject_definitions: <Kwark> is a character of the target video/);
    assert.doesNotMatch(t, /<Picture 1>/);
    assert.equal(validateFl2vaPrompt(t, { hasReference: false }).ok, true, validateFl2vaPrompt(t).errors.join(' | '));
  });
  it('sans dialogue : ni phrase de voix ni <d>', () => {
    const spec = clone(base);
    spec.shots[0].voices = [];
    spec.shots[0].beats = spec.shots[0].beats.filter((b) => 'action' in b);
    const t = composeFl2vaPrompt(spec);
    assert.doesNotMatch(t, /<d>/);
    assert.doesNotMatch(t, /speaks directly/);
    assert.equal(validateFl2vaPrompt(t, { dialogue: false }).ok, true, validateFl2vaPrompt(t, { dialogue: false }).errors.join(' | '));
  });
  it('plusieurs plans : [Shot 1], [Shot 2], coupe franche, fin du dernier plan', () => {
    const spec: Fl2vaSpec = clone(base);
    spec.shots.push({ ...clone(base.shots[0]), voices: [], beats: [{ action: 'Kwark sinks slowly into the water, bubbles rising around him.' }], ending: 'The camera pulls back to a wide shot of the sea.' });
    const t = composeFl2vaPrompt(spec);
    assert.match(t, /\n\n\[Shot 1\]\n\n/);
    assert.match(t, /\n\n\[Shot 2\]\n\n/);
    assert.match(t, /The scene then cuts cleanly to the next shot\./);
    assert.match(t, /End of the final shot, no additional dialogue\./);
    const c = validateFl2vaPrompt(t);
    assert.equal(c.ok, true, c.errors.join(' | '));
  });
});

describe('FL2VA : parseFl2vaSpec', () => {
  it('rejette une spec incomplète avec un message lisible (renvoyé au modèle)', () => {
    assert.throws(() => parseFl2vaSpec({}), /subjects|shots/);
    assert.throws(() => parseFl2vaSpec({ subjects: [{ name: 'A', appearance: 'court' }], shots: [] }), /appearance|shots/);
  });
  it('nettoie les <d> parasites, la langue forcée et complète la voix', () => {
    const spec = clone(FL2VA_GOLDEN_SPEC);
    (spec.shots[0].beats[0] as { dialogue: string }).dialogue = '<d>[French] "BONJOUR"</d>';
    const r = parseFl2vaSpec(spec, { hasReference: true, language: 'français' });
    const first = r.spec.shots[0].beats.find((b) => 'dialogue' in b) as { dialogue: string; language: string };
    assert.equal(first.dialogue, 'BONJOUR');
    assert.equal(first.language, 'French');
  });
});

// ---- Génération : LLM injecté, aucun réseau ----
const goodSpecJson = () => JSON.stringify(FL2VA_GOLDEN_SPEC);
const request = 'Kwark le canard est furieux sur son yacht "HOTROCK". Il crie "AH ! ÇA COMMENCE BIEN, BORDEL !"';

describe('FL2VA : generateFl2vaPrompt (retry, repli de modèle, repli procédural)', () => {
  it('prompt court → format exact, un seul appel quand la spec est valide', async () => {
    const calls: string[] = [];
    const r = await generateFl2vaPrompt(request, { llm: async ({ model }) => { calls.push(model); return `\`\`\`json\n${goodSpecJson()}\n\`\`\``; }, models: ['m1', 'm2'], hasReference: true });
    assert.deepEqual(calls, ['m1']);
    assert.equal(r.source, 'llm');
    assert.equal(r.degraded, false);
    assert.equal(r.check.ok, true, r.check.errors.join(' | '));
    assert.equal(r.text, golden);
  });
  it('sortie invalide → nouvelle tentative avec l\'erreur dans le prompt', async () => {
    const users: string[] = [];
    const r = await generateFl2vaPrompt(request, {
      llm: async ({ user }) => { users.push(user); return users.length === 1 ? 'désolé, voici une idée de scène' : goodSpecJson(); },
      models: ['m1'], hasReference: true,
    });
    assert.equal(users.length, 2);
    assert.match(users[1], /RÉPONSE PRÉCÉDENTE ÉTAIT INVALIDE/);
    assert.equal(r.source, 'llm');
    assert.equal(r.check.ok, true);
  });
  it('modèle en erreur → modèle suivant', async () => {
    const r = await generateFl2vaPrompt(request, {
      llm: async ({ model }) => { if (model === 'down') throw new Error('429 quota'); return goodSpecJson(); },
      models: ['down', 'ok'], hasReference: true,
    });
    assert.equal(r.model, 'ok');
    assert.equal(r.check.ok, true);
    assert.ok(r.log.some((l) => /down/.test(l)));
  });
  it('réplique de l\'utilisateur modifiée par le modèle → rejetée puis corrigée', async () => {
    const altered = clone(FL2VA_GOLDEN_SPEC);
    for (const b of altered.shots[0].beats) if ('dialogue' in b && /^AH/.test(b.dialogue)) b.dialogue = 'OH NON, ÇA COMMENCE MAL !';
    let n = 0;
    const r = await generateFl2vaPrompt(request, { llm: async () => (n++ === 0 ? JSON.stringify(altered) : goodSpecJson()), models: ['m'], hasReference: true });
    assert.equal(n, 2);
    assert.ok(missingVerbatimQuotes(request, r.text).length === 0);
    assert.match(r.text, /<d>\[French\] AH ! ÇA COMMENCE BIEN, BORDEL !<\/d>/);
  });
  it('le modèle répond directement au bon format (avec fences) : normalisé, pas de repli', async () => {
    const r = await generateFl2vaPrompt(request, { llm: async () => `Voici :\n\`\`\`\n${golden}\n\`\`\``, models: ['m'], hasReference: true });
    assert.equal(r.check.ok, true);
    assert.equal(r.degraded, false);
    assert.equal(r.text, golden);
  });
  it('tous les modèles échouent → repli procédural valide, signalé « dégradé », citations conservées', async () => {
    const r = await generateFl2vaPrompt(request, { llm: async () => { throw new Error('réseau'); }, models: ['a', 'b'], hasReference: false });
    assert.equal(r.source, 'fallback');
    assert.equal(r.degraded, true);
    assert.equal(r.check.ok, true, r.check.errors.join(' | '));
    assert.match(r.text, /^#!PROMPT!: subject_definitions:/);
    assert.match(r.text, /<d>\[French\] AH ! ÇA COMMENCE BIEN, BORDEL !<\/d>/);
    assert.equal(missingVerbatimQuotes(request, r.text).length, 0);
  });
  it('un prompt déjà conforme ne déclenche aucun appel de modèle', async () => {
    let called = 0;
    const r = await generateFl2vaPrompt(golden, { llm: async () => { called++; return ''; }, models: ['m'], hasReference: true });
    assert.equal(called, 0);
    assert.equal(r.source, 'already-compliant');
    assert.equal(r.text, golden);
  });
  it('un prompt presque conforme est réparé sans modèle', async () => {
    let called = 0;
    const r = await generateFl2vaPrompt(golden.replace('<d>[French] AH', '<d>AH'), { llm: async () => { called++; return ''; }, models: ['m'], hasReference: true });
    assert.equal(called, 0);
    assert.equal(r.source, 'normalized');
    assert.equal(r.text, golden);
  });
  it('demande vide : erreur claire', async () => {
    await assert.rejects(() => generateFl2vaPrompt('  ', { llm: async () => '', models: ['m'] }), /Décris/);
  });
  it('le repli sans image ni dialogue reste valide', () => {
    const text = composeFl2vaPrompt(fallbackFl2vaSpec('un chat qui danse sous la pluie', { dialogue: false }));
    assert.equal(validateFl2vaPrompt(text, { dialogue: false }).ok, true);
    assert.doesNotMatch(text, /<d>/);
  });
});

describe('FL2VA : intégration constructeur et bibliothèque', () => {
  it('buildVideoPrompt(minimax_h3) produit le format #!PROMPT! valide, avec réplique exacte', () => {
    const r = buildVideoPrompt('minimax_h3', {
      framing: 'Medium shot on a 35mm lens, set on the deck of a yacht at golden hour',
      subjectAction: 'A furious duck slams a flaming pan on the table',
      lighting: 'Warm orange sunset light with deep soft shadows',
      motion: 'Feathers ruffle and steam rises from the pan',
      camera: '',
      h3Camera: { type: 'Push In', amplitude: 'small', speed: 'slow' },
      audio: 'Waves, seagulls and the sizzle of the pan',
      character: { name: 'Kwark', appearance: 'A small white duck with an orange beak, a blue captain cap and a golden chain around his neck', speaks: 'beak', gender: 'male' },
      dialogue: { text: 'Mon dîner est brûlé !', language: 'français', voice: 'deep, raspy and sarcastic male voice' },
      hasReference: true,
      durationSec: 8,
      aspectRatio: '16:9',
    });
    assert.equal(r.check.ok, true, `${r.check.errors.join(' | ')}\n${r.text}`);
    assert.match(r.text, /^#!PROMPT!: subject_definitions: <Kwark> is the person or character in <Picture 1>/);
    assert.match(r.text, /<d>\[French\] Mon dîner est brûlé !<\/d>/);
    assert.match(r.settings, /FL2VA/);
  });
  it('buildVideoPrompt(minimax_h3) sans dialogue ni image est valide aussi', () => {
    const r = buildVideoPrompt('minimax_h3', {
      framing: 'Wide shot of a snowy mountain', subjectAction: 'A lone hiker crosses a ridge', lighting: 'Cold blue morning light', motion: 'Snow blows off the ridge',
      camera: '', h3Camera: { type: 'Tracking Shot', amplitude: 'medium', speed: 'normal' }, audio: 'Wind and crunching snow', durationSec: 5, aspectRatio: '16:9',
    });
    assert.equal(r.check.ok, true, r.check.errors.join(' | '));
    assert.doesNotMatch(r.text, /<d>/);
  });
  it('la carte MiniMax Hailuo H3 impose le formalisme FL2VA et l\'exemple Kwark', () => {
    const c = MEDIA_VIDEO_CARDS.find((x) => x.id === 'p_video_unified')!;
    assert.match(c.model || '', /H3/);
    assert.match(c.model || '', /FL2VA/);
    assert.match(c.text, /#!PROMPT!: subject_definitions:/);
    assert.match(c.text, /overall_soundscape/);
    assert.match(c.text, /non_diegetic_music/);
    assert.ok(c.text.includes(golden), 'l\'exemple Kwark complet doit figurer dans la carte');
    assert.match(c.text, /Video-01.*ancien/);
  });
});
