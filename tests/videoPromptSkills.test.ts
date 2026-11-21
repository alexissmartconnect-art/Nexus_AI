import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_AI_SKILLS } from '../src/data/defaultSkills';
import {
  appendVideoPromptSkillsToSystemPrompt,
  buildVideoPromptSkillsBlock,
  composeH3MiniPrompt,
  composeLtx25Prompt,
  H3_CHAT_SKILL,
  H3_MINI_SKILL_ID,
  LTX25_CHAT_SKILL,
  LTX25_SKILL_ID,
  matchVideoPromptSkills,
  validateH3MiniPrompt,
  validateLtx25Prompt,
  VIDEO_PROMPT_SKILLS_MARKER,
} from '../src/lib/videoPromptSkills';
import { buildSingleSkillText } from '../src/lib/skillsStorage';
import { buildModelPrompt } from '../src/lib/videoPromptFormats';

describe('Skills chat LTX-2.5 / MiniMax H3', () => {
  it('sont dans le catalogue par défaut, inactives, et s’ouvrent en texte complet', () => {
    const ids = DEFAULT_AI_SKILLS.map((s) => s.id);
    assert.ok(ids.includes(LTX25_SKILL_ID));
    assert.ok(ids.includes(H3_MINI_SKILL_ID));
    for (const s of DEFAULT_AI_SKILLS) assert.equal(s.isActive, false);
    const ltx = buildSingleSkillText(LTX25_CHAT_SKILL);
    assert.match(ltx, /Gemma 4 12B/);
    assert.match(ltx, /NE PAS redécrire l’image de départ/i);
    assert.match(ltx, /A calm French male voiceover speaking French/);
    const h3 = buildSingleSkillText(H3_CHAT_SKILL);
    assert.match(h3, /Prompt Enhancer/i);
    assert.match(h3, /2,5 mots par seconde/);
    assert.match(h3, /\[0s-3s\]/);
  });

  it('se déclenche pour une demande de prompt LTX, H3 ou Wan2GP, pas pour le SEO', () => {
    const ltx = matchVideoPromptSkills('Écris-moi un prompt LTX I2V avec voix off');
    assert.deepEqual(ltx.skills.map((s) => s.id), [LTX25_SKILL_ID]);
    assert.ok(ltx.engines.includes('ltx'));

    const h3 = matchVideoPromptSkills('Fais un prompt MiniMax H3 T2VA de 10 secondes');
    assert.deepEqual(h3.skills.map((s) => s.id), [H3_MINI_SKILL_ID]);

    const h3mini = matchVideoPromptSkills('prompt h3 mini pour pinokio');
    assert.ok(h3mini.skills.some((s) => s.id === H3_MINI_SKILL_ID));

    const wan = matchVideoPromptSkills('Comment écrire un prompt Wan2GP ?');
    assert.deepEqual(wan.skills.map((s) => s.id).sort(), [LTX25_SKILL_ID, H3_MINI_SKILL_ID].sort());

    const seo = matchVideoPromptSkills('Vérifie la hiérarchie H1-H3 et les balises title pour le SEO');
    assert.equal(seo.skills.length, 0);

    const unrelated = matchVideoPromptSkills('Résume cette réunion en actions MoSCoW');
    assert.equal(unrelated.skills.length, 0);
  });

  it('injecte la skill dans le prompt système uniquement quand elle est déclenchée, sans doublon', () => {
    const off = appendVideoPromptSkillsToSystemPrompt('Base', 'bonjour');
    assert.equal(off, 'Base');
    const on = appendVideoPromptSkillsToSystemPrompt('Base', 'prompt LTX-2.5 image to video');
    assert.ok(on.startsWith('Base'));
    assert.ok(on.includes(VIDEO_PROMPT_SKILLS_MARKER));
    assert.ok(on.includes('### LTX-2.5 & Wan2GP (Pinokio)'));
    assert.ok(!on.includes('### MiniMax H3 (H3 Mini) & Wan2GP (Pinokio)'));
    assert.equal(appendVideoPromptSkillsToSystemPrompt(on, 'prompt LTX'), on);
    const block = buildVideoPromptSkillsBlock('prompt H3 et LTX');
    assert.ok(block.includes('LTX-2.5'));
    assert.ok(block.includes('MiniMax H3'));
  });

  it('compose un I2V LTX qui ne redécrit pas l’apparence, et un T2V à 6 couches', () => {
    const appearance = ['41-year-old British mathematician', 'neatly parted dark hair', 'slender runner'];
    const i2v = composeLtx25Prompt({
      mode: 'i2v',
      shot: 'Medium full shot on a 35mm lens',
      scene: 'A dark futuristic laboratory bathed in volumetric cyan light',
      character: appearance.join(', '),
      action: 'the translucent holographic figure comes to life, golden neural pathways pulsing softly inside his torso',
      camera: 'Slow dolly-in on a 35mm lens',
      effects: 'Floating dust particles drift slowly through the cyan and amber light beams',
      audio: 'A deep sci-fi ambient hum blends with soft electronic chimes',
      voiceover: 'Dossier déclassifié : Alan Turing. Cryptanalyste en chef à Bletchley Park.',
    });
    assert.doesNotMatch(i2v, /\n/);
    assert.match(i2v, /^Slow dolly-in on a 35mm lens/);
    assert.match(i2v, /A calm French male voiceover speaking French, saying: "Dossier déclassifié : Alan Turing\. Cryptanalyste en chef à Bletchley Park\."/);
    assert.doesNotMatch(i2v, /Medium full shot/);
    assert.doesNotMatch(i2v, /dark futuristic laboratory/);
    for (const phrase of appearance) assert.doesNotMatch(i2v, new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    const check = validateLtx25Prompt(i2v, { mode: 'i2v', forbiddenAppearance: appearance });
    assert.equal(check.ok, true, check.errors.join(' | '));

    const t2v = composeLtx25Prompt({
      mode: 't2v',
      shot: 'Medium full shot on a 35mm lens',
      scene: 'inside a dark futuristic laboratory bathed in volumetric cyan and warm amber spotlights with floating dust particles',
      character: 'A 41-year-old British mathematician with neatly parted dark hair and an upright, slender runner\'s posture stands on a circular dark pedestal',
      action: 'Semi-transparent glass HUD panels glide smoothly around him',
      camera: 'the camera executes a slow dolly-in toward his torso',
      audio: 'A deep sci-fi ambient hum blends with crisp electronic chimes',
      voiceover: 'Dossier déclassifié : Alan Turing. Cryptanalyste en chef à Bletchley Park.',
    });
    assert.match(t2v, /Medium full shot on a 35mm lens/);
    assert.match(t2v, /41-year-old British mathematician/);
    assert.equal(validateLtx25Prompt(t2v, { mode: 't2v' }).ok, true);
  });

  it('compose un T2VA H3 avec timecodes, Soundscape, Music et voix off (S1) <d>[Fr]', () => {
    const t2va = composeH3MiniPrompt({
      mode: 't2va',
      durationSec: 10,
      coreIdea: 'Cinematic 9:16 vertical sci-fi briefing inside a dark futuristic laboratory lit by volumetric cyan and warm amber spotlights with floating dust particles. One continuous take without cuts.',
      segments: [
        { startSec: 0, endSec: 3, visual: 'Medium full shot on a 35mm lens. A 41-year-old British mathematician with neatly parted dark hair stands upright on a circular dark pedestal as a translucent glass-and-gold holographic figure, revealing glowing golden neural pathways and an illuminated cyan brain.', voiceover: 'Dossier déclassifié : Alan Turing.' },
        { startSec: 3, endSec: 7, camera: 'Push in with small amplitude at slow speed toward his chest.', visual: 'Semi-transparent glass HUD panels with clean geometric waveforms and green checkmarks glide smoothly around his silhouette while golden synaptic sparks pulse inside his torso.', voiceover: 'Cryptanalyste en chef à Bletchley Park.' },
        { startSec: 7, endSec: 10, camera: 'Slow pull out back to medium framing as luminous cyan and amber energy ribbons spiral around him.', visual: '', voiceover: 'Pionnier de l’informatique moderne.', noOnScreenText: true },
      ],
      soundscape: 'Deep futuristic laboratory server hum, crisp holographic interface chimes, and subtle digital telemetry clicks',
      music: 'Minimalist, tense dark-ambient synthesizer drone with soft pulsing sub-bass',
    });
    assert.match(t2va, /^Core Idea:/);
    assert.doesNotMatch(t2va, /^References:/m);
    assert.match(t2va, /\[0s-3s\].*Voiceover \(S1\) with no visible speaker <d>\[Fr\] Dossier déclassifié : Alan Turing\.<\/d>/s);
    assert.match(t2va, /\[3s-7s\] Push in with small amplitude at slow speed/);
    assert.match(t2va, /\[7s-10s\].*No subtitles, on-screen text, or watermarks/);
    assert.match(t2va, /Overall Soundscape: Deep futuristic laboratory server hum/);
    assert.match(t2va, /Non-Diegetic Music: Minimalist, tense dark-ambient/);
    const check = validateH3MiniPrompt(t2va, { mode: 't2va' });
    assert.equal(check.ok, true, check.errors.join(' | '));
  });

  it('compose un I2VA H3 avec @image1 fully_preserved, sans redécrire l’apparence, et refuse un débit vocal trop élevé', () => {
    const appearance = ['41-year-old British mathematician', 'neatly parted dark hair'];
    const i2va = composeH3MiniPrompt({
      mode: 'i2va',
      durationSec: 10,
      imageRef: '@image1',
      imageRetention: 'fully_preserved',
      segments: [
        { startSec: 0, endSec: 3, camera: 'Starting seamlessly from @image1, push in with small amplitude at slow speed.', visual: 'The translucent holographic figure comes to life as golden neural pathways pulse softly inside his torso and floating dust particles drift through the cyan and amber beams.', voiceover: 'Dossier déclassifié : Alan Turing.' },
        { startSec: 3, endSec: 7, camera: 'Arc shot moving slowly to the right around his glowing head.', visual: 'Electric-blue synaptic sparks fire inside the skull and semi-transparent glass panels align beside him with green checkmarks lighting up.', voiceover: 'Cryptanalyste en chef à Bletchley Park.' },
        { startSec: 7, endSec: 10, camera: 'Pull out smoothly as cyan and warm gold energy ribbons spiral upward around the pedestal.', noOnScreenText: true, voiceover: 'Pionnier de l’informatique moderne.' },
      ],
      soundscape: 'Deep ambient room hum, soft electronic data chirps, and crisp glass HUD activation chimes',
      music: 'N/A',
    });
    assert.match(i2va, /^References: @image1 is the first keyframe and character reference \(fully_preserved likeness\)\./);
    assert.match(i2va, /\[0s-3s\] Starting seamlessly from @image1, push in with small amplitude at slow speed/);
    assert.match(i2va, /Non-Diegetic Music: N\/A/);
    for (const phrase of appearance) assert.doesNotMatch(i2va, new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    const check = validateH3MiniPrompt(i2va, { mode: 'i2va' });
    assert.equal(check.ok, true, check.errors.join(' | '));

    const tooFast = composeH3MiniPrompt({
      mode: 't2va',
      coreIdea: 'A short test.',
      segments: [{ startSec: 0, endSec: 3, visual: 'A static shot of the subject.', voiceover: 'Un deux trois quatre cinq six sept huit neuf dix.' }],
      soundscape: 'Room tone',
      music: 'N/A',
    });
    const fast = validateH3MiniPrompt(tooFast, { mode: 't2va' });
    assert.equal(fast.ok, false);
    assert.ok(fast.errors.some((e) => /2,5 mots\/s/.test(e)));
  });
});

describe('Calibreur LTX / H3 Mini après mise à jour des guides', () => {
  const base = { idea: 'A lone surfer paddles out at dawn as a huge wave rises behind him', camera: 'push_in' as const, style: 'golden hour, 35mm film', aspect: '16:9' as const, durationSec: 8 };

  it('LTX-2.5 I2V commence par la caméra et ne ré-établit pas le plan / le style', () => {
    const t2v = buildModelPrompt('ltx-2.5', base);
    assert.doesNotMatch(t2v.prompt, /\n/);
    assert.match(t2v.prompt, /The camera performs a smooth push in/);
    const i2v = buildModelPrompt('ltx-2.5', { ...base, hasImage: true });
    assert.doesNotMatch(i2v.prompt, /\n/);
    assert.match(i2v.prompt, /^Smooth push in toward the subject as the subject comes to life/i);
    assert.doesNotMatch(i2v.prompt, /A golden hour, 35mm film shot/);
    assert.doesNotMatch(i2v.prompt, /The scene is lit by/);
  });

  it('MiniMax H3 Mini Wan2GP : timecodes, Soundscape, I2VA @image1 sans redécrire l’idée comme apparence', () => {
    const t2va = buildModelPrompt('minimax-h3-wan2gp', { ...base, dialogue: 'La mer revient.' });
    assert.match(t2va.prompt, /Core Idea:/);
    assert.match(t2va.prompt, /\[0s-\d+s\]/);
    assert.match(t2va.prompt, /Overall Soundscape:/);
    assert.match(t2va.prompt, /Non-Diegetic Music: N\/A/);
    assert.match(t2va.prompt, /Voiceover \(S1\) with no visible speaker <d>\[Fr\] La mer revient\.<\/d>/);
    const i2va = buildModelPrompt('minimax-h3-wan2gp', { ...base, hasImage: true });
    assert.match(i2va.prompt, /^References: @image1/);
    assert.match(i2va.prompt, /fully_preserved/);
    assert.doesNotMatch(i2va.prompt, /^Core Idea:/m);
    const check = validateH3MiniPrompt(i2va.prompt, { mode: 'i2va' });
    assert.equal(check.ok, true, check.errors.join(' | '));
  });
});
