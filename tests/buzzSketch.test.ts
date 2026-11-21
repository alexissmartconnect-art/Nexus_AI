import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUZZ_CASTS, BUZZ_LIEUX, BUZZ_SITUATIONS, BUZZ_SCRIPTS, drawPitch, buildSketch, buildShotPrompts, buildLtxMultiShotPrompt,
  bangerScore, autoFix, validateLtxPrompt, validateH3Prompt, validateShotPrompt, exportSketchMarkdown, exportSketchJson,
  getCast, getOutfit, getLieu, shotSecFor, LTX_MULTISHOT_MAX_WORDS, SCENE_SEC,
} from '../src/lib/buzzSketch';

// RNG déterministe pour des tests reproductibles.
const rng = (() => { let s = 42; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; })();

describe('Roue à buzz : tirage & scénario', () => {
  it('tire un pitch complet et respecte les roues verrouillées', () => {
    const p1 = drawPitch(null, {}, rng);
    assert.ok(p1.castId && p1.outfitId && p1.lieu && p1.situation && p1.twist && p1.style && p1.tone);
    const p2 = drawPitch(p1, { lieu: true, situation: true }, rng);
    assert.equal(p2.lieu.id, p1.lieu.id);
    assert.equal(p2.situation.id, p1.situation.id);
  });
  it('génère un scénario 3 plans (15 s) ou 6 plans (30 s), images clés chaînées', () => {
    const p = drawPitch(null, {}, rng);
    const s3 = buildSketch(p, 3, rng);
    assert.equal(s3.n, 3);
    assert.equal(s3.scenes.length, 3);
    assert.equal(s3.frames.length, 4); // image 0 + une par plan (la dernière d'un plan = la première du suivant)
    assert.ok(s3.hook_fr && s3.hashtags.includes('#hotduck'));
    const s6 = buildSketch(p, 6, rng);
    assert.equal(s6.n, 6);
    assert.equal(s6.scenes[5].beat, 'end');
    assert.equal(s3.scenes[0].beat, 'calm');
  });
  it('casting verrouillé : identité et tenue répétées dans chaque image clé', () => {
    const p = { ...drawPitch(null, {}, rng), castId: 'hotduck', outfitId: 'biker' };
    const s = buildSketch(p, 3, rng);
    const cast = getCast('hotduck'); const outfit = getOutfit(cast, 'biker');
    for (const f of s.frames) {
      assert.ok(f.prompt.includes('purple mohawk'));
      assert.ok(f.prompt.includes(outfit.look));
      assert.ok(f.prompt.startsWith('Vertical 9:16 still.'));
    }
  });
});

describe('Roue à buzz : prompts natifs par plan (calibreur vérifié)', () => {
  const p = { ...drawPitch(null, {}, rng), castId: 'hotduck', outfitId: 'biker' };
  const s = buildSketch(p, 3, rng);
  it('LTX-2.5 : un paragraphe par plan, identité + décor injectés, 9:16, plans de 6 s (min officiel)', () => {
    const shots = buildShotPrompts(s, p, { modelId: 'ltx-2.5', fromFrame: true, vo: 'punchline' });
    assert.equal(shots.length, 3);
    const sec = shotSecFor('ltx-2.5');
    assert.equal(sec, 6); // LTX-2.5 démarre à 6 s : impossible de faire des plans de 5 s
    for (const sh of shots) {
      assert.doesNotMatch(sh.prompt, /\n/);
      assert.ok(sh.input.idea.includes('purple mohawk'));
      assert.equal(sh.input.aspect, '9:16');
      assert.equal(sh.input.durationSec, sec);
      // Formalisme LTX (6 étapes) : échelle de plan, lumière, ambiance sonore toujours présents.
      assert.ok(sh.input.shotScale, 'shot scale');
      assert.ok(sh.input.lighting, 'lumière');
      assert.ok(sh.input.audioBed, 'ambiance sonore');
      assert.match(sh.prompt, /ambient sound/i, 'la phrase audio est TOUJOURS présente');
      assert.ok(validateLtxPrompt(sh.prompt).ok, validateLtxPrompt(sh.prompt).issues.join(' | '));
    }
    assert.equal(shots[0].startSec, 0);
    assert.equal(shots[2].startSec, 2 * sec);
  });
  it('LTX-2.5 : la réplique est entre guillemets, avec langue et delivery, et l’audio reste présent', () => {
    const shots = buildShotPrompts(s, p, { modelId: 'ltx-2.5', fromFrame: true, vo: 'all' });
    for (const sh of shots) {
      assert.match(sh.prompt, /voiceover speaking French/, 'langue précisée (syntaxe officielle LTX-2.5)');
      assert.match(sh.prompt, /saying: "/, 'réplique entre guillemets');
      assert.match(sh.prompt, /ambient sound/i, 'ambiance + dialogue coexistent');
      assert.ok(validateLtxPrompt(sh.prompt).ok, validateLtxPrompt(sh.prompt).issues.join(' | '));
    }
  });
  it('MiniMax H3 : six cases officielles par plan, réplique punchline en <d>[French]', () => {
    const shots = buildShotPrompts(s, p, { modelId: 'minimax-h3', fromFrame: true, vo: 'punchline' });
    for (const sh of shots) {
      assert.match(sh.prompt, /detailed_description:\n\[Shot 1\] /);
      assert.match(sh.prompt, /\n\noverall_soundscape:\n/);
      assert.match(sh.prompt, /\n\nnon_diegetic_music:\n/);
      assert.match(sh.prompt, /^For the target video, at 0\.00 seconds/); // I2VA
    }
    assert.match(shots[2].prompt, /<d>\[French\] /); // punchline sur le plan "end"
    assert.doesNotMatch(shots[0].prompt, /<d>/); // pas de réplique sur le setup
  });
});

describe('Roue à buzz : validateurs de formalisme', () => {
  it('LTX : refuse crochets, sauts de ligne, futur, tags de qualité ; accepte un paragraphe au présent', () => {
    const good = 'A medium shot inside a gym lit by cold LEDs. A black-feathered duck with a purple mohawk grips a kettlebell. He heaves it and his boots skid on the rubber floor. The camera holds a steady framing. Audio: room tone and a dull metallic clang.';
    assert.ok(validateLtxPrompt(good).ok, validateLtxPrompt(good).issues.join());
    assert.ok(!validateLtxPrompt('A shot [Push in] of a duck. He will lift it. Audio: room tone. More.').ok);
    assert.ok(!validateLtxPrompt('line one\nline two. Audio: x. Three. Four.').ok);
    assert.ok(!validateLtxPrompt('A 8k masterpiece shot of a duck. He lifts. Audio: x. Four.').ok);
  });
  it('H3 : vérifie ordre des champs, [Shot 1], balises <d> équilibrées, locuteur (S1), langue', () => {
    const good = 'integrated_multimodal_description: [Shot 1] Cinematic, a duck lifts a kettlebell. The subject (S1) says: <d>[French] Je gère.</d>\n\noverall_soundscape: Room tone and a metallic clang.\n\nnon_diegetic_music: N/A';
    assert.ok(validateH3Prompt(good).ok, validateH3Prompt(good).issues.join());
    assert.ok(!validateH3Prompt('integrated_multimodal_description: [Shot 1] A duck. <d>[French] Salut.</d>\n\noverall_soundscape: x.\n\nnon_diegetic_music: N/A').ok); // pas de (S1)
    assert.ok(!validateH3Prompt('[Shot 1] A duck.\n\noverall_soundscape: x.').ok); // champs manquants
    const ref = 'subject_definitions:\n<Subject 1> is a duck.\n\nsummary:\n[reference generation] A duck lifts.\n\nretention_analysis:\n<Subject 1>: fully_preserved.\n\ndetailed_description:\n[Shot 1] A duck lifts.\n\noverall_soundscape: Room tone.\n\nnon_diegetic_music: N/A';
    assert.ok(validateH3Prompt(ref, 'ref2va').ok, validateH3Prompt(ref, 'ref2va').issues.join());
  });
  it('validateShotPrompt route vers le bon validateur selon le modèle', () => {
    assert.equal(validateShotPrompt('veo-3.1', 'x'), null);
    assert.ok(validateShotPrompt('ltx-2.5', 'too short'));
    assert.ok(validateShotPrompt('minimax-h3', 'nope'));
  });
});

describe('Roue à buzz : lab (score, auto-fix) & export', () => {
  const p = { ...drawPitch(null, {}, rng), castId: 'hotduck', outfitId: 'biker' };
  const s = buildSketch(p, 3, rng);
  it('bangerScore renvoie un score borné, un libellé et des notes', () => {
    const b = bangerScore(s, p, 3);
    assert.ok(b.score >= 5 && b.score <= 99);
    assert.ok(b.label && ['hot', 'warm', 'cold'].includes(b.tone));
    assert.ok(Array.isArray(b.notes));
  });
  it('autoFix raccourcit un hook trop long et ne casse pas le scénario', () => {
    const long = { ...s, hook_fr: 'Un hook vraiment beaucoup trop long qui dépasse sept mots largement' };
    const r = autoFix(long, p);
    assert.ok(r.fixes > 0);
    assert.ok(r.sketch.hook_fr.trim().split(/\s+/).length <= 7);
    assert.equal(r.sketch.scenes.length, s.scenes.length);
  });
  it('export .md contient le casting verrouillé et un bloc de prompt par plan ; JSON valide', () => {
    const shots = buildShotPrompts(s, p, { modelId: 'ltx-2.5', fromFrame: true, vo: 'punchline' });
    const md = exportSketchMarkdown(s, p, shots);
    assert.match(md, /CASTING VERROUILLÉ : HOTDUCK/);
    assert.match(md, /## Plan 1/);
    assert.match(md, /```text/);
    assert.match(md, /HASHTAGS :/);
    assert.match(md, /6 s/, 'durée par plan adaptée au moteur (LTX = 6 s)');
    const json = JSON.parse(exportSketchJson(s, p, shots));
    assert.equal(json.prompts.length, 3);
    assert.equal(json.prompts[0].plan, 1);
  });
});

describe('Roue à buzz : cohérence situation ↔ lieu', () => {
  it('le lieu tiré est toujours compatible avec la situation (jamais de kettlebell en boulangerie)', () => {
    for (let i = 0; i < 60; i++) {
      const p = drawPitch(null, {}, rng);
      assert.ok(p.situation.lieuIds.includes(p.lieu.id), `${p.situation.id} ne se joue pas dans ${p.lieu.id}`);
    }
  });
  it('chaque lieu a au moins une situation qui s’y joue (roue lieu verrouillable)', () => {
    for (const lieu of BUZZ_LIEUX) {
      assert.ok(BUZZ_SITUATIONS.some((s) => s.lieuIds.includes(lieu.id)), `aucune situation pour ${lieu.id}`);
    }
  });
  it('lieu verrouillé ⇒ on tire une situation compatible avec ce lieu', () => {
    const first = drawPitch(null, {}, rng);
    const locked = { ...first, lieu: getLieu('bakery') };
    for (let i = 0; i < 20; i++) {
      const p = drawPitch(locked, { lieu: true }, rng);
      assert.equal(p.lieu.id, 'bakery');
      assert.ok(p.situation.lieuIds.includes('bakery'));
    }
  });
});

describe('Roue à buzz : dialogues & écriture comédie', () => {
  const p = { ...drawPitch(null, {}, rng), castId: 'hotduck', outfitId: 'biker' };
  it('chaque plan a une réplique non vide et un locuteur (l’histoire EST dialogue)', () => {
    const s6 = buildSketch(p, 6, rng);
    for (const sc of s6.scenes) {
      assert.ok(sc.dialogue_fr && sc.dialogue_fr.trim().length > 0, `plan ${sc.beat} muet`);
      assert.ok(sc.speaker && sc.speaker.length > 0);
    }
  });
  it('le button final est une catchphrase du personnage (signature comique)', () => {
    const cast = getCast('hotduck');
    for (let i = 0; i < 20; i++) {
      const s = buildSketch(p, 6, rng);
      const last = s.scenes[s.scenes.length - 1];
      const buttons = [...(BUZZ_SCRIPTS[p.situation.id]?.end ?? []), ...cast.catchphrases];
      assert.ok(buttons.includes(last.dialogue_fr), `button inattendu : ${last.dialogue_fr}`);
    }
  });
  it('en 3 plans, le twist tiré est joué dans le plan final (jamais ignoré)', () => {
    for (let i = 0; i < 20; i++) {
      const pp = drawPitch(null, {}, rng);
      const s3 = buildSketch(pp, 3, rng);
      const last = s3.scenes[s3.scenes.length - 1];
      assert.equal(last.beat, 'end');
      // Le plan final combine le twist + le regard deadpan caméra.
      assert.match(last.action, /deadpan|lens/i, 'button deadpan présent');
      assert.ok(last.action.length > 20, 'le twist est décrit dans l’action');
    }
  });
});

describe('Roue à buzz : LTX-2.5 multi-plans natif (un seul collage)', () => {
  const p = { ...drawPitch(null, {}, rng), castId: 'hotduck', outfitId: 'biker' };
  it('3 plans ⇒ un paragraphe unique, coupes nommées, sujet ré-identifié, continuité audio', () => {
    const s3 = buildSketch(p, 3, rng);
    const prompt = buildLtxMultiShotPrompt(s3, p, { vo: 'all' });
    assert.ok(prompt, 'prompt multi-plans généré');
    assert.doesNotMatch(prompt!, /\n/, 'un seul paragraphe');
    assert.match(prompt!, /hard cut transitions/i, 'coupes nommées en prose');
    assert.match(prompt!, /the same /i, 'sujet ré-identifié après la coupe');
    assert.match(prompt!, /continues across the cut/i, 'continuité audio');
    assert.match(prompt!, /saying: "/, 'dialogue entre guillemets');
    // Multi-plans : le guide officiel autorise un paragraphe plus long qu'un plan simple.
    assert.ok(validateLtxPrompt(prompt!, LTX_MULTISHOT_MAX_WORDS).ok, validateLtxPrompt(prompt!, LTX_MULTISHOT_MAX_WORDS).issues.join(' | '));
  });
  it('6 plans ⇒ null (LTX-2.5 plafonne à 4 plans par génération)', () => {
    const s6 = buildSketch(p, 6, rng);
    assert.equal(buildLtxMultiShotPrompt(s6, p), null);
  });
  it('répliques coupées (vo none) ⇒ pas de dialogue mais audio présent', () => {
    const s3 = buildSketch(p, 3, rng);
    const prompt = buildLtxMultiShotPrompt(s3, p, { vo: 'none' });
    assert.ok(prompt);
    assert.doesNotMatch(prompt!, /saying: "/);
    assert.match(prompt!, /ambient sound/i);
  });
});
