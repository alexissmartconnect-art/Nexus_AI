import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LTX_LIMITS,
  H3_CAMERA_TYPES,
  buildLtxStoryboardSystemInstruction,
  buildLtxSystemInstruction,
  buildSunoStyleFromAnalysis,
  composeH3Prompt,
  composeLtxParagraph,
  flattenBracketPrompt,
  h3CameraSentence,
  isValidLtxFrameCount,
  ltxFrameCount,
  ltxSnapSize,
  parseSunoPack,
  sanitizeLtxClipPrompt,
  validateH3Prompt,
  validateKlingPrompt,
  validateKreaPrompt,
  validateLtxPrompt,
  validateSunoPack,
  validateUdioPrompt,
} from '../src/lib/promptStructures';
import { buildVideoPrompt, ltxSettingsLine, type VideoEngine, type VideoPromptInput } from '../src/lib/videoPromptBuilder';
import { MEDIA_MUSIC_CARDS, MEDIA_PROMPT_CARDS, MEDIA_VIDEO_CARDS } from '../src/data/mediaPromptCards';
import { DEFAULT_PROMPTS } from '../src/data/defaultData';
import { LTX_THEMES, generateLtxPromptsForChunks } from '../src/lib/audioProcessing';

const GOOD_LTX =
  'Medium tracking shot in a live-action cinematic look, set on a rain-soaked rooftop at night. Cyan neon light haloes the rain and reflects on the wet concrete. A young courier in a yellow jacket sprints toward the edge and leaps across a narrow gap. Her breath comes fast and her jaw is clenched. The camera tracks backward at a steady pace, keeping her centered. The sound of heavy rain, her footsteps and a distant siren fills the air.';

describe('LTX-2 : fonctions de format', () => {
  it('ltxFrameCount renvoie toujours 8n+1 (24 fps)', () => {
    for (const s of [1, 2.5, 5, 6, 7.3, 10, 20]) {
      const f = ltxFrameCount(s);
      assert.ok(isValidLtxFrameCount(f), `${s}s -> ${f}`);
      assert.ok(Math.abs(f / 24 - s) < 0.25, `${s}s -> ${f} images s'écarte trop`);
    }
    assert.equal(ltxFrameCount(10), 241);
    assert.equal(ltxFrameCount(5), 121);
  });

  it('ltxSnapSize renvoie un multiple de 32', () => {
    for (const px of [720, 1080, 700, 33, 1, 1280]) assert.equal(ltxSnapSize(px) % 32, 0);
    assert.equal(ltxSnapSize(720), 704);
  });

  it('un bon paragraphe passe, les formats interdits échouent', () => {
    const ok = validateLtxPrompt(GOOD_LTX);
    assert.equal(ok.ok, true, ok.errors.join(' | '));
    assert.equal(validateLtxPrompt('').ok, false);
    assert.equal(validateLtxPrompt(GOOD_LTX.replace('. ', '.\n\n')).ok, false, 'sauts de ligne interdits');
    assert.equal(validateLtxPrompt('[Camera Movement: dolly] [Subject & Physical Action: a man walks]').ok, false, 'balises interdites');
    assert.equal(validateLtxPrompt(GOOD_LTX + ' --ar 16:9').ok, false, 'flags interdits');
    assert.equal(validateLtxPrompt(Array(260).fill('word').join(' ') + '.').ok, false, '> 200 mots');
  });

  it('flattenBracketPrompt répare les anciennes balises en prose valide', () => {
    const old =
      '[Camera Movement: smooth forward dolly] [Subject & Physical Action: a courier sprints across a rooftop and jumps a gap] [Environment & Atmosphere: heavy rain and drifting steam at night] [Lighting & Lens Optics: cyan neon light on wet concrete]';
    const flat = flattenBracketPrompt(old);
    assert.ok(!/[\[\]]/.test(flat));
    assert.ok(/^Smooth forward dolly\./.test(flat));
    const s = sanitizeLtxClipPrompt(old);
    assert.equal(s.repaired, !!s.prompt);
  });

  it('sanitizeLtxClipPrompt : valide inchangé, invalide → vide', () => {
    assert.deepEqual(sanitizeLtxClipPrompt(GOOD_LTX), { prompt: GOOD_LTX, repaired: false });
    assert.deepEqual(sanitizeLtxClipPrompt(undefined), { prompt: '', repaired: false });
    assert.equal(sanitizeLtxClipPrompt('cinematic 4k').prompt, '');
  });

  it('composeLtxParagraph produit un paragraphe valide', () => {
    const p = composeLtxParagraph({
      shot: 'wide establishing shot', look: 'a live-action cinematic look', setting: 'a quiet harbor at dawn',
      lighting: 'soft golden sunrise light', subject: 'a fisherman in a worn blue sweater', action: 'he coils a rope and steps onto the boat',
      camera: 'the camera glides slowly to the right', audio: 'gentle waves, gulls and the creak of wood',
    });
    const c = validateLtxPrompt(p);
    assert.equal(c.ok, true, c.errors.join(' | '));
  });

  it('les instructions système LTX contiennent les règles clés', () => {
    for (const t of [buildLtxSystemInstruction(), buildLtxStoryboardSystemInstruction(20)]) {
      assert.match(t, /UN SEUL paragraphe/);
      assert.match(t, /8n\+1/);
      assert.match(t, /multiples de 32/);
      assert.doesNotMatch(t, /50 à 75 mots|\[Camera Movement:/);
    }
  });

  it('generateLtxPromptsForChunks : chaque prompt est un paragraphe LTX valide, pour tous les thèmes', () => {
    for (const theme of Object.keys(LTX_THEMES) as Array<keyof typeof LTX_THEMES>) {
      const prompts = generateLtxPromptsForChunks(6, theme, 'a lighthouse keeper in a storm');
      assert.equal(prompts.length, 6);
      for (const p of prompts) {
        const c = validateLtxPrompt(p.prompt);
        assert.equal(c.ok, true, `${theme}: ${c.errors.join(' | ')} :: ${p.prompt}`);
      }
    }
  });
});

describe('MiniMax H3 (Hailuo 3.0)', () => {
  const dialogue = { speaker: 'S1', voice: 'a warm low female voice', language: 'English', line: 'We made it.' };
  it('composeH3Prompt passe validateH3Prompt', () => {
    const p = composeH3Prompt({
      style: 'Cinematic live-action',
      opening: 'a medium close-up of a climber on a snowy ridge at dawn',
      action: 'She plants her ice axe, pulls herself up and exhales a cloud of breath.',
      camera: h3CameraSentence('Push In', 'small', 'slow'),
      dialogue,
      soundscape: 'Wind whistles over the ridge and snow crunches under her boots.',
      music: 'N/A',
    });
    const c = validateH3Prompt(p, { durationSec: 8 });
    assert.equal(c.ok, true, c.errors.join(' | ') + '\n' + p);
    assert.match(p, /\[Shot 1\]/);
    assert.match(p, /<d>\[English\] We made it\.<\/d>/);
  });

  it('refuse un format non officiel', () => {
    assert.equal(validateH3Prompt('A man walks in the rain --ar 16:9').ok, false);
    assert.equal(validateH3Prompt('').ok, false);
  });

  it('les phrases de caméra utilisent les types officiels', () => {
    for (const t of H3_CAMERA_TYPES) assert.match(h3CameraSentence(t), /^The camera /);
  });
});

describe('Suno v6', () => {
  const pack = {
    title: 'Neon Rain',
    style: 'synthwave, dreamy male vocals, analog synths, gated drums, 110 BPM',
    excludeStyles: 'acoustic guitar, spoken word',
    lyrics: '[Intro]\n\n[Verse 1]\nCity lights are fading slow\nWe drive where the night winds blow\n\n[Chorus]\nNeon rain, neon rain\nWash away the pain\n\n[Outro]',
  };
  it('un pack correct est valide', () => {
    const c = validateSunoPack(pack);
    assert.equal(c.ok, true, c.errors.join(' | '));
  });
  it('détecte style trop long, tags collés au texte, titre trop long', () => {
    assert.equal(validateSunoPack({ ...pack, style: 'a'.repeat(1001) }).ok, false);
    assert.equal(validateSunoPack({ ...pack, title: 't'.repeat(81) }).ok, false);
    assert.equal(validateSunoPack({ ...pack, lyrics: '[Verse 1] City lights are fading slow' }).ok, false);
    assert.equal(validateSunoPack({ ...pack, style: '' }).ok, false);
  });
  it('parseSunoPack lit le format Title / Style / Exclude / Lyrics', () => {
    const md = `### Title\n\`\`\`text\nNeon Rain\n\`\`\`\n### Style of Music\n\`\`\`text\n${pack.style}\n\`\`\`\n### Exclude Styles\n\`\`\`text\n${pack.excludeStyles}\n\`\`\`\n### Lyrics\n\`\`\`text\n${pack.lyrics}\n\`\`\`\n`;
    const parsed = parseSunoPack(md);
    assert.ok(parsed);
    assert.equal(parsed!.title, 'Neon Rain');
    assert.equal(validateSunoPack(parsed!).ok, true);
    assert.equal(parseSunoPack('pas de pack'), null);
  });
  it('buildSunoStyleFromAnalysis reste court, contient le BPM et aucune promesse studio', () => {
    for (const e of ['low', 'moderate', 'high', 'explosive'] as const) {
      const s = buildSunoStyleFromAnalysis(120, e);
      assert.ok(s.length <= 300, s);
      assert.match(s, /120 BPM/);
      assert.doesNotMatch(s, /48 ?kHz|Neve|SSL|Grammy|anti-robot/i);
    }
  });
});

describe('Kling / Krea / Udio', () => {
  it('Kling : prose descriptive valide, flags et dépassement de durée refusés', () => {
    const ok = validateKlingPrompt('A chef plates a dish in a warm kitchen. He wipes the rim with a cloth. The camera pushes in slowly. Audio: sizzling pan and soft jazz. No subtitles.', { durationSec: 8 });
    assert.equal(ok.ok, true, ok.errors.join(' | '));
    assert.equal(validateKlingPrompt('a man runs --camera pan --quality high', { durationSec: 5 }).ok, false);
    assert.equal(validateKlingPrompt('x'.repeat(8001), { durationSec: 5 }).ok, false);
  });
  it('Krea : pas de flags ni de paramètres inventés', () => {
    assert.equal(validateKreaPrompt('A lighthouse on a cliff at dusk, waves crashing, warm light in the lantern room, 35mm photo look.').ok, true);
    assert.equal(validateKreaPrompt('lighthouse --ar 16:9 --quality high').ok, false);
    assert.equal(validateKreaPrompt('lighthouse (cliff:1.4), Motion Strength 8').ok, false);
  });
  it('Udio : tags séparés par des virgules, une ligne, sans crochets', () => {
    assert.equal(validateUdioPrompt('late-night lo-fi hip hop, mellow piano, dusty drums, warm female vocals', '').ok, true);
    assert.equal(validateUdioPrompt('[Verse]\nlo-fi', '').ok, false);
  });
});

describe('Générateur vidéo (widget) : sorties valides pour chaque moteur', () => {
  const input: VideoPromptInput = {
    framing: 'Low-angle wide shot on a 35mm lens with shallow depth of field, set on Tokyo rooftops at night',
    subjectAction: 'A cyberpunk runner sprints across rain-slicked rooftops and leaps over a glowing neon billboard',
    lighting: 'Cyan and magenta neon light haloes the rain, with wet reflections on the asphalt',
    motion: 'His jacket flutters in the wind and water droplets fly off his sleeves with every stride',
    camera: 'The camera tracks forward from a low angle, keeping pace with the runner',
    h3Camera: { type: 'Tracking Shot', amplitude: 'medium', speed: 'fast' },
    audio: 'Heavy breathing, rain splashing on concrete and a distant siren',
    durationSec: 5,
    aspectRatio: '16:9',
  };
  for (const engine of ['ltx2', 'minimax_h3', 'krea', 'kling'] as VideoEngine[]) {
    it(`${engine}`, () => {
      const r = buildVideoPrompt(engine, input);
      assert.equal(r.check.ok, true, `${r.check.errors.join(' | ')}\n${r.text}`);
      assert.doesNotMatch(r.text, /--[a-z]+|4K|8K|masterpiece|Video-01|Alexa/);
      assert.ok(r.settings.length > 0);
      if (engine === 'ltx2') assert.ok(!r.text.includes('\n'));
    });
  }
  it('réglages LTX : multiples de 32 et 8n+1', () => {
    assert.equal(ltxSettingsLine('16:9', 5), '1280×704 (multiples de 32) · 121 images à 24 fps (8n+1 ≈ 5.0 s)');
    assert.ok(LTX_LIMITS.sizeStep === 32);
  });
});

describe('Bibliothèque de prompts : les 8 cartes média', () => {
  const ids = ['p8_ltx2_cinematic', 'p9_minimax_h3'];
  it('5 cartes vidéo + 3 cartes musique, ids uniques, intégrées aux prompts par défaut', () => {
    assert.equal(MEDIA_VIDEO_CARDS.length, 6);
    assert.equal(MEDIA_MUSIC_CARDS.length, 3);
    const all = new Set(MEDIA_PROMPT_CARDS.map((c) => c.id));
    assert.equal(all.size, 9);
    for (const c of MEDIA_PROMPT_CARDS) {
      const inDefaults = DEFAULT_PROMPTS.filter((p) => p.id === c.id);
      assert.equal(inDefaults.length, 1, `${c.id} doit apparaître une seule fois`);
      assert.equal(inDefaults[0].text, c.text);
    }
    void ids;
  });

  it('aucune affirmation fausse ou obsolète dans les 8 cartes', () => {
    const forbidden: Array<[RegExp, string]> = [
      [/Neve|SSL|Grammy/, 'matériel de studio fictif'],
      [/100% ?ORGANIQUE|anti-robot/i, 'promesse fausse'],
      [/150 caract/i, 'limite inventée'],
      [/\[Camera Movement|\[Subject & /, 'ancienne structure à crochets'],
      [/Gemini 3\.7|Claude 3\.7/, 'modèle inexistant'],
      [/Upscale Sharpness/, 'paramètre Krea non documenté'],
      [/--motion-score|--quality|--camera/, 'flags inventés'],
      [/50-80 mots|50 à 75 mots/, 'ancienne longueur'],
    ];
    for (const c of MEDIA_PROMPT_CARDS) {
      for (const [re, why] of forbidden) assert.doesNotMatch(c.text, re, `${c.id}: ${why}`);
      assert.doesNotMatch(c.text.replace(/^.*Ne cite aucun paramètre.*$/m, ''), /Motion Strength/, `${c.id}: paramètre Krea non documenté`);
      assert.doesNotMatch(c.model || '', /Gemini 3\.7|Claude 3\.7|Video-01/, `${c.id} modèle`);
    }
    for (const c of MEDIA_MUSIC_CARDS) assert.doesNotMatch(c.text, /48 ?kHz/i, `${c.id}: 48 kHz n'a rien à faire dans Suno/Udio`);
    for (const c of MEDIA_VIDEO_CARDS.filter((x) => x.id !== 'p9_minimax_h3')) assert.doesNotMatch(c.text, /Video-01/, c.id);
  });

  it('la carte H3 corrige "Video-01" et n\'est plus étiquetée Video-01', () => {
    const h3 = MEDIA_VIDEO_CARDS.find((c) => c.id === 'p9_minimax_h3')!;
    assert.match(h3.model || '', /H3/);
    assert.match(h3.text, /Video-01.*ancien/);
    assert.match(h3.text, /\[Shot 1\]/);
    assert.match(h3.text, /<d>/);
  });

  it('les cartes LTX imposent un paragraphe unique, en anglais, ≤200 mots', () => {
    for (const id of ['p8_ltx2_cinematic']) {
      const c = MEDIA_VIDEO_CARDS.find((x) => x.id === id);
      if (!c) continue;
      assert.match(c.text, /UN SEUL paragraphe/);
      assert.match(c.text, /200 mots/);
    }
    const ltxCards = MEDIA_VIDEO_CARDS.filter((c) => /LTX/.test(c.model || ''));
    assert.equal(ltxCards.length, 2);
    for (const c of ltxCards) assert.match(c.text, /8n\+1|multiples? de 32|UN SEUL paragraphe/);
  });

  it('les cartes musique imposent Title / Style / Exclude / Lyrics et les balises seules sur leur ligne', () => {
    const master = MEDIA_MUSIC_CARDS.find((c) => /Style of Music/.test(c.text) && /Lyrics/.test(c.text));
    assert.ok(master, 'carte maître Suno');
    assert.match(master!.text, /Exclude Styles/);
    assert.match(master!.text, /1 ?000/);
    assert.match(master!.text, /seule(s)? sur (sa|leur) ligne/i);
  });

  it('chaque carte garde ses variables [MAJUSCULES] sous le motif du PromptLibraryView', () => {
    const re = /\[([A-ZÀÉÈÊÎÏÔÙÛÇ0-9_][A-ZÀÉÈÊÎÏÔÙÛÇ0-9_ \-:\/,'.?!]{1,90})\]/g;
    for (const c of MEDIA_PROMPT_CARDS) {
      const vars = [...c.text.matchAll(re)].map((m) => m[1]);
      assert.ok(vars.length >= 1, `${c.id} sans variable`);
      for (const tag of ['Verse 1', 'Chorus', 'Shot 1', 'Intro']) assert.ok(!vars.includes(tag), `${c.id}: [${tag}] pris pour une variable`);
    }
  });
});
