import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VIDEO_MODEL_LIMITS, getVideoModelLimits } from '../src/lib/videoModelLimits';
import { MODELS_WITHOUT_GUIDE, VIDEO_MODEL_GUIDES, buildNativeSystemInstruction, getVideoModelGuide, splitNativeStory, validateNativePrompt } from '../src/lib/videoModelGuides';
import { generateCinematicPrompt } from '../src/lib/cinematicVideoPrompt';
import { DEFAULT_PROMPTS } from '../src/data/defaultData';
import { LEGACY_VIDEO_PROMPT_IDS, LEGACY_MUSIC_PROMPT_IDS, MUSIC_UNIFIED_PROMPT_ID, MUSIC_MODES, MUSIC_MODE_EXTRA_VARS, MEDIA_MUSIC_CARDS } from '../src/data/mediaPromptCards';
import { migrateVideoPrompts, withDefaultPrompts } from '../src/lib/workspaceSync';

describe('Prompts vidéo unifiés', () => {
  it('chaque modèle du menu a sa fiche officielle datée avec source https', () => {
    assert.deepEqual(MODELS_WITHOUT_GUIDE, []);
    assert.equal(VIDEO_MODEL_GUIDES.length, VIDEO_MODEL_LIMITS.length);
    for (const g of VIDEO_MODEL_GUIDES) {
      assert.match(g.source, /^https:\/\//, g.id);
      assert.match(g.checkedAt, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(g.structure && g.imageToVideo && g.dialogue && g.multiShot && g.maxChars > 0, g.id);
    }
  });
  it('carte vidéo unique (TikTok en annexe), carte musique unique, anciennes cartes retirées', () => {
    const video = DEFAULT_PROMPTS.filter((p) => p.cat === 'video' || p.cat === 'wangp');
    assert.deepEqual(video.map((p) => p.id), ['p_video_unified']);
    for (const id of LEGACY_VIDEO_PROMPT_IDS) assert.ok(!DEFAULT_PROMPTS.some((p) => p.id === id), id);
    for (const m of VIDEO_MODEL_LIMITS) assert.ok(video.find(p => p.id === 'p_video_unified')!.text.includes(m.label), m.label);
    // Musique : 3 anciennes cartes Suno/Udio fusionnées en une seule (mode en liste déroulante).
    assert.deepEqual(MEDIA_MUSIC_CARDS.map((c) => c.id), [MUSIC_UNIFIED_PROMPT_ID]);
    for (const id of LEGACY_MUSIC_PROMPT_IDS) assert.ok(!DEFAULT_PROMPTS.some((p) => p.id === id), id);
    const music = DEFAULT_PROMPTS.find((p) => p.id === MUSIC_UNIFIED_PROMPT_ID)!;
    assert.match(music.text, /\[MODE\]/);
    assert.match(music.text, /MODE A/);
    assert.match(music.text, /MODE B/);
    assert.match(music.text, /MODE C/);
  });
  it('migration : copies persistées des anciennes cartes (vidéo + musique) supprimées, doublons vidéo par titre réduits au plus récent', () => {
    const custom = [
      { id: 'p8_ltx2_cinematic', cat: 'video', title: 'LTX', text: 'old', updatedAt: 1 },
      { id: 'u1', cat: 'video', title: 'Mon plan', text: 'a', updatedAt: 1 },
      { id: 'u2', cat: 'video', title: 'mon plan !', text: 'b', updatedAt: 5 },
      { id: 'u3', cat: 'musique', title: 'Mon plan', text: 'c', updatedAt: 1 },
      { id: 'p_suno_master', cat: 'musique', title: 'Suno pack', text: 'old', updatedAt: 1 },
      { id: 'p_suno_style', cat: 'musique', title: 'Suno style', text: 'old', updatedAt: 1 },
      { id: 'p_suno_persona_v6', cat: 'musique', title: 'Suno voix', text: 'old', updatedAt: 1 },
    ] as any[];
    assert.deepEqual(migrateVideoPrompts(custom).map((p) => p.id), ['u2', 'u3']);
    const all = withDefaultPrompts(DEFAULT_PROMPTS, custom);
    assert.ok(!all.some((p) => p.id === 'p8_ltx2_cinematic'));
    for (const id of LEGACY_MUSIC_PROMPT_IDS) assert.ok(!all.some((p) => p.id === id), id);
  });
  it('musique : liste déroulante [MODE] à 5 choix (A–C + analyse D + transformation E), variables propres à chaque mode présentes dans la carte', () => {
    assert.equal(MUSIC_MODES.length, 5);
    assert.equal(MUSIC_MODES[3], 'Analyse style connu (inspiration ultra-proche)');
    assert.equal(MUSIC_MODES[4], "Transformation de style (garder l'original, changer le mode)");
    const music = DEFAULT_PROMPTS.find((p) => p.id === MUSIC_UNIFIED_PROMPT_ID)!;
    // Chaque mode a une entrée dans la table des variables additionnelles.
    for (const mode of MUSIC_MODES) assert.ok(Array.isArray(MUSIC_MODE_EXTRA_VARS[mode]), mode);
    // Les variables additionnelles de chaque mode existent bien comme [VAR] dans le texte.
    for (const vars of Object.values(MUSIC_MODE_EXTRA_VARS))
      for (const v of vars) assert.ok(music.text.includes(`[${v}]`), v);
    // Le sélecteur de mode et les variables communes sont présents.
    for (const v of ['MODE', 'THÈME DU MORCEAU', 'GENRE', 'AMBIANCE', 'VOIX', 'LANGUE DES PAROLES'])
      assert.ok(music.text.includes(`[${v}]`), v);
    // Les 3 modes sont décrits (A, B, C) et les règles Suno + Udio sont incluses.
    assert.match(music.text, /Suno - Style of Music/);
    assert.match(music.text, /Udio - Prompt/);
    assert.match(music.text, /Voix récurrente/);
  });
  it('instruction native : image → vidéo, muet, guillemets Veo', () => {
    const runway = getVideoModelLimits('runway-gen-4.5');
    const s = buildNativeSystemInstruction(runway, { hasImage: true });
    assert.match(s, /Image → vidéo/);
    assert.match(s, /MUET/);
    assert.match(buildNativeSystemInstruction(getVideoModelLimits('veo-3.1')), /AUCUN guillemet/);
    const veo = getVideoModelLimits('veo-3.1');
    assert.ok(!validateNativePrompt('Medium shot. The man says: "Hi".', veo).ok);
    assert.ok(validateNativePrompt('Medium shot of a man in a rainy alley. The man says: Hi.\nNegative prompt: text, watermark', veo).ok);
    assert.ok(!validateNativePrompt('The camera does not move.', runway).ok);
    assert.equal(getVideoModelGuide('minimax-h3').negative, 'none');
  });
  it('histoire native : plans Shot N (X s), durée max respectée', () => {
    const kling = getVideoModelLimits('kling-3.0');
    const good = 'Shot 1 (5 s): A woman opens a door.\n\nShot 2 (6 s): Close-up, she smiles.';
    assert.equal(splitNativeStory(good).length, 2);
    assert.ok(validateNativePrompt(good, kling, { story: true }).ok);
    assert.ok(!validateNativePrompt(good.replace('6 s', '40 s'), kling, { story: true }).ok);
  });
  it('génération native avec image : Gemini gratuit d\'abord, image transmise, consigne image → vidéo du modèle', async () => {
    const calls: any[] = [];
    const r = await generateCinematicPrompt('un robot jardinier', {
      llm: async (a) => { calls.push(a); return 'Medium shot of a small robot watering a flower, slow dolly in. Soft metallic clicks.\nNegative prompt: blurry'; },
      models: ['auto'], image: 'data:image/jpeg;base64,AAA', target: getVideoModelLimits('wan-2.6'), format: 'native',
    });
    assert.ok(r.check.ok, r.check.errors.join(' '));
    assert.equal(calls[0].model, 'gemini-3.5-flash-lite');
    assert.deepEqual(calls[0].images, ['data:image/jpeg;base64,AAA']);
    assert.match(calls[0].user, /Mouvement \+ Mouvement de caméra/);
  });
  it('UI : une idée, un sélecteur de modèle, image facultative, réglages avancés, une seule carte de sortie', () => {
    const src = readFileSync(new URL('../src/components/videoStudio/VideoPromptGeneratorWidget.tsx', import.meta.url), 'utf8');
    assert.match(src, /data-testid="cine-target"/);
    assert.match(src, /data-testid="cine-image-input"/);
    assert.match(src, /data-testid="video-advanced"/);
    assert.equal(src.match(/data-testid="cinematic-prompt"/g)?.length, 1);
    assert.doesNotMatch(src, /video-expert|PRESET_SCENARIOS|setEngine/);
  });
});
