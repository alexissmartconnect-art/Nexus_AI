import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CINEMATIC_SINGLE_SHOT_INSTRUCTION,
  buildCinematicSystemInstruction,
  cleanCinematicText,
  generateCinematicPrompt,
  validateCinematicPrompt,
} from '../src/lib/cinematicVideoPrompt';
import { MEDIA_VIDEO_CARDS } from '../src/data/mediaPromptCards';

const GOOD = `integrated_multimodal_description: [Shot 1] Plan moyen de 6 s, travelling lent vers une pêcheuse sur un quai à l'aube. Elle lève les yeux vers la mer et dit (S1) <d>[Français] La mer reviendra.</d> La parole se synchronise aux lèvres et le plan se termine proprement.
overall_soundscape: Vagues douces, cris de mouettes, frottement du filet, voix calme.
non_diegetic_music: Violoncelle seul, mélancolique, qui monte doucement puis s'éteint à la fin.`;

describe('Prompt vidéo cinématographique (plan unique)', () => {
  it('instruction intégrée telle quelle, dans le système et la carte de bibliothèque', () => {
    assert.match(CINEMATIC_SINGLE_SHOT_INSTRUCTION, /^Tu dois générer un prompt multimédia cinématographique/);
    assert.ok(CINEMATIC_SINGLE_SHOT_INSTRUCTION.includes('(S1) <d>[Langue] Texte du dialogue.</d>'));
    assert.ok(CINEMATIC_SINGLE_SHOT_INSTRUCTION.endsWith('- Rester dans le format exact ci-dessus, sans ajouter d’autres sections.'));
    assert.ok(buildCinematicSystemInstruction().startsWith(CINEMATIC_SINGLE_SHOT_INSTRUCTION));
    const card = MEDIA_VIDEO_CARDS.find((c) => c.id === 'p_video_cinematic_single_shot')!;
    assert.ok(card.text.includes(CINEMATIC_SINGLE_SHOT_INSTRUCTION));
  });
  it('branché dans le générateur vidéo', () => {
    const src = readFileSync(new URL('../src/components/videoStudio/VideoPromptGeneratorWidget.tsx', import.meta.url), 'utf8');
    assert.match(src, /generateCinematicPrompt\(/);
    assert.match(src, /Personnaliser/);
  });
  it('validateur : accepte le bon format, avec ou sans dialogue', () => {
    assert.deepEqual(validateCinematicPrompt(GOOD), { ok: true, errors: [] });
    assert.ok(validateCinematicPrompt(GOOD.replace(/ et dit \(S1\) <d>.*?<\/d>/, '.')).ok);
  });
  it('validateur : refuse sections manquantes, désordre, sections en plus, [Shot 1] absent, plusieurs plans, mauvais dialogue', () => {
    const lines = GOOD.split('\n');
    assert.ok(!validateCinematicPrompt(lines.slice(0, 2).join('\n')).ok);
    assert.ok(!validateCinematicPrompt([lines[1], lines[0], lines[2]].join('\n')).ok);
    assert.ok(!validateCinematicPrompt(`${GOOD}\ncamera_notes: x`).ok);
    assert.ok(!validateCinematicPrompt(GOOD.replace('[Shot 1] ', '')).ok);
    assert.ok(!validateCinematicPrompt(GOOD.replace('proprement.', 'proprement. [Shot 2] Contrechamp.')).ok);
    assert.ok(!validateCinematicPrompt(GOOD.replace('(S1) <d>[Français] ', '<d>')).ok);
    assert.ok(!validateCinematicPrompt(`Voici ton prompt :\n${GOOD}`).ok);
  });
  it('nettoie les clôtures markdown', () => {
    assert.ok(validateCinematicPrompt(cleanCinematicText('```\n' + GOOD.replace('integrated_multimodal_description:', '**integrated_multimodal_description:**') + '\n```')).ok);
  });
  it('une seule relance si le format est faux, sur le même modèle', async () => {
    const calls: string[] = [];
    const llm = async ({ model }: { model: string }) => { calls.push(model); return calls.length === 1 ? 'mauvais' : GOOD; };
    const r = await generateCinematicPrompt('pêcheuse', { llm, models: ['free-a', 'paid-b'] });
    assert.deepEqual(calls, ['free-a', 'free-a']);
    assert.ok(r.check.ok && r.retried);
  });
  it('jamais plus d’une relance ni de bascule vers un autre modèle après réponse', async () => {
    const calls: string[] = [];
    const r = await generateCinematicPrompt('x', { llm: async ({ model }) => { calls.push(model); return 'mauvais'; }, models: ['free-a', 'paid-b'] });
    assert.equal(calls.length, 2);
    assert.ok(!r.check.ok);
  });
  it('modèle suivant seulement si l’appel échoue', async () => {
    const calls: string[] = [];
    const r = await generateCinematicPrompt('x', { llm: async ({ model }) => { calls.push(model); if (model === 'a') throw new Error('quota'); return GOOD; }, models: ['a', 'b'] });
    assert.deepEqual(calls, ['a', 'b']);
    assert.equal(r.model, 'b');
  });
});
