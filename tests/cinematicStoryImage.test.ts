import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CINEMATIC_FREE_VISION_MODELS,
  generateCinematicPrompt,
  splitCinematicStory,
  validateCinematicPrompt,
  validateCinematicStory,
  type CinematicLlm,
} from '../src/lib/cinematicVideoPrompt';
import { DEFAULT_PROMPTS } from '../src/data/defaultData';
import { MEDIA_MUSIC_CARDS } from '../src/data/mediaPromptCards';
import { dedupePrompts, withDefaultPrompts } from '../src/lib/workspaceSync';
import type { PromptItem } from '../src/types';

const shot = (n: number, extra = '') => `integrated_multimodal_description: [Shot ${n}] Plan de 5 s, travelling avant sur Nox, petit robot jardinier cuivré, dans une ville grise et pluvieuse.${extra} La parole se synchronise aux lèvres et le plan se termine proprement.
overall_soundscape: Pluie fine, moteurs lointains, cliquetis du robot.
non_diegetic_music: Piano doux qui se maintient puis s'éteint à la fin.`;
const STORY = [shot(1), shot(2, ' Nox murmure (S1) <d>[Français] Une fleur…</d>'), shot(3)].join('\n\n');
const IMG = 'data:image/jpeg;base64,/9j/AAAA';

describe('Idée → histoire complète (multi-plans)', () => {
  it('une histoire de 3 plans valide et se découpe en 3 blocs conformes', () => {
    assert.deepEqual(validateCinematicStory(STORY), { ok: true, errors: [] });
    const blocks = splitCinematicStory(STORY);
    assert.equal(blocks.length, 3);
    blocks.forEach((b, i) => assert.ok(validateCinematicPrompt(b, i + 1).ok, b));
  });
  it('refuse numérotation cassée, plan unique, section manquante et dialogue mal formé', () => {
    assert.ok(!validateCinematicStory([shot(1), shot(3)].join('\n\n')).ok);
    assert.ok(!validateCinematicStory(shot(1)).ok);
    assert.ok(!validateCinematicStory(STORY.replace(/overall_soundscape:.*\n/, '')).ok);
    assert.ok(!validateCinematicStory(STORY.replace('(S1) <d>[Français] Une fleur…</d>', '<d>Une fleur</d>')).ok);
    assert.ok(!validateCinematicStory(`Voici l'histoire :\n${STORY}`).ok);
  });
  it('le plan unique reste strict : un [Shot 2] est refusé', () => {
    assert.ok(!validateCinematicPrompt(shot(1) + ' [Shot 2]').ok);
  });
  it('génère en mode histoire avec cohérence demandée et une seule relance gratuite', async () => {
    const calls: Parameters<CinematicLlm>[0][] = [];
    const llm: CinematicLlm = async (a) => { calls.push(a); return calls.length === 1 ? shot(1) : STORY; };
    const r = await generateCinematicPrompt('un robot jardinier trouve la dernière fleur', { llm, models: ['free-a'], mode: 'story' });
    assert.ok(r.check.ok);
    assert.equal(r.retried, true);
    assert.equal(calls.length, 2);
    assert.match(calls[0].system, /mêmes personnages/);
    assert.match(calls[0].system, /\[Shot N\]/);
    assert.match(calls[0].user, /Idée de la vidéo/);
  });
});

describe('Image de référence', () => {
  it("l'image est jointe à chaque appel et Gemini gratuit passe en premier", async () => {
    const calls: Parameters<CinematicLlm>[0][] = [];
    const llm: CinematicLlm = async (a) => { calls.push(a); if (calls.length === 1) throw new Error('quota'); return shot(1); };
    const r = await generateCinematicPrompt('la même femme marche sur la plage', { llm, models: ['agnes/x', 'auto'], image: IMG });
    assert.ok(r.check.ok);
    assert.deepEqual(calls.map((c) => c.model), [CINEMATIC_FREE_VISION_MODELS[0], CINEMATIC_FREE_VISION_MODELS[1]]);
    for (const c of calls) assert.deepEqual(c.images, [IMG]);
    assert.match(calls[0].user, /image de référence/i);
  });
  it("sans image : pas d'images envoyées et ordre des modèles inchangé", async () => {
    const calls: Parameters<CinematicLlm>[0][] = [];
    await generateCinematicPrompt('plan', { llm: async (a) => { calls.push(a); return shot(1); }, models: ['agnes/x'] });
    assert.equal(calls[0].model, 'agnes/x');
    assert.equal(calls[0].images, undefined);
  });
});

describe('Dédoublonnage des prompts', () => {
  const p = (id: string, text: string, extra: Partial<PromptItem> = {}): PromptItem => ({ id, cat: 'video', title: id, text, ...extra } as PromptItem);
  it('aucun doublon (id, titre ou texte) dans les prompts par défaut', () => {
    const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    for (const key of [(x: PromptItem) => x.id, (x: PromptItem) => norm(x.title), (x: PromptItem) => norm(x.text)]) {
      assert.equal(new Set(DEFAULT_PROMPTS.map(key)).size, DEFAULT_PROMPTS.length);
    }
    assert.equal(dedupePrompts(DEFAULT_PROMPTS).length, DEFAULT_PROMPTS.length);
  });
  it('la carte musique unique (Suno/Udio) est présente', () => {
    for (const c of MEDIA_MUSIC_CARDS) assert.ok(DEFAULT_PROMPTS.some((d) => d.id === c.id), c.id);
    assert.ok(DEFAULT_PROMPTS.some((d) => d.id === 'p_music_unified'));
  });
  it('copies identiques retirées (accents/espaces/ponctuation), prompts différents gardés', () => {
    const def = [p('d1', 'Écris un plan cinéma.')];
    const custom = [
      { ...p('c1', 'ecris un plan   CINEMA'), isCustom: true, updatedAt: 1 },
      { ...p('c2', 'Mon prompt à moi'), isCustom: true, updatedAt: 2 },
      { ...p('c3', 'Mon prompt à moi !'), isCustom: true, updatedAt: 3 },
      { ...p('d1', 'autre texte'), isCustom: true, updatedAt: 4 },
      { ...p('c4', 'Un autre prompt'), isCustom: true, updatedAt: 5 },
    ];
    assert.deepEqual(withDefaultPrompts(def, custom as never).map((x) => x.id), ['d1', 'c3', 'c4']); // copie la plus récente gardée
  });
});
