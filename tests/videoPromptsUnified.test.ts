import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VIDEO_MODEL_LIMITS, getVideoModelLimits } from '../src/lib/videoModelLimits';
import { MODELS_WITHOUT_GUIDE, VIDEO_MODEL_GUIDES, buildNativeSystemInstruction, getVideoModelGuide, splitNativeStory, validateNativePrompt } from '../src/lib/videoModelGuides';
import { generateCinematicPrompt } from '../src/lib/cinematicVideoPrompt';
import { DEFAULT_PROMPTS } from '../src/data/defaultData';
import { LEGACY_VIDEO_PROMPT_IDS, MEDIA_MUSIC_CARDS } from '../src/data/mediaPromptCards';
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
  it('carte vidéo unifiée et spécialiste LTX TikTok, Suno intact, anciennes cartes retirées', () => {
    const video = DEFAULT_PROMPTS.filter((p) => p.cat === 'video' || p.cat === 'wangp');
    assert.deepEqual(video.map((p) => p.id), ['p_video_unified', 'p_ltx_tiktok_15s']);
    for (const id of LEGACY_VIDEO_PROMPT_IDS) assert.ok(!DEFAULT_PROMPTS.some((p) => p.id === id), id);
    for (const m of VIDEO_MODEL_LIMITS) assert.ok(video.find(p => p.id === 'p_video_unified')!.text.includes(m.label), m.label);
    assert.deepEqual(MEDIA_MUSIC_CARDS.map((c) => c.id), ['p_suno_master', 'p_suno_style', 'p_suno_persona_v6']);
  });
  it('migration : copies persistées des anciennes cartes supprimées, doublons vidéo par titre réduits au plus récent', () => {
    const custom = [
      { id: 'p8_ltx2_cinematic', cat: 'video', title: 'LTX', text: 'old', updatedAt: 1 },
      { id: 'u1', cat: 'video', title: 'Mon plan', text: 'a', updatedAt: 1 },
      { id: 'u2', cat: 'video', title: 'mon plan !', text: 'b', updatedAt: 5 },
      { id: 'u3', cat: 'musique', title: 'Mon plan', text: 'c', updatedAt: 1 },
    ] as any[];
    assert.deepEqual(migrateVideoPrompts(custom).map((p) => p.id), ['u2', 'u3']);
    const all = withDefaultPrompts(DEFAULT_PROMPTS, custom);
    assert.ok(!all.some((p) => p.id === 'p8_ltx2_cinematic'));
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
  it('UI : un champ, un bouton, liste des modèles, image au même endroit pour tous, calibreurs en mode expert', () => {
    const src = readFileSync(new URL('../src/components/videoStudio/VideoPromptGeneratorWidget.tsx', import.meta.url), 'utf8');
    assert.match(src, /data-testid="cine-target"/);
    assert.match(src, /data-testid="cine-image-input"/);
    assert.match(src, /data-testid="video-expert"/);
    assert.match(src, /format: cineFormat/);
    assert.doesNotMatch(src.slice(0, src.indexOf('data-testid="cinematic-prompt"')), /setEngine\('ltx2'\)/);
  });
});
