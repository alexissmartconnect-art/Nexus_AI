import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  parseH3FormattedPrompt,
  migrateH3Prompt,
  validateHailuoH3Prompt,
  sectionsFromSimpleIdea,
  formatH3PromptWithHeader,
  formatH3Sections,
  H3_SECTIONS,
} from '../src/lib/h3StoryPrefill';
import { windowsToMaestroSpec, windowToMaestroScene, totalWindowsSeconds } from '../src/lib/windowsToMaestro';
import type { StoryPlan } from '../src/lib/storyToWindows';
import {
  stashVideoChainPrefill,
  hasVideoChainPrefill,
  peekVideoChainOpenTab,
  takeVideoChainPrefill,
  remakeToChainPrefill,
  VIDEO_CHAIN_PREFILL_KEY,
} from '../src/lib/videoChainPrefill';
import { VIDEO_TOOL_FLAGS, visibleVideoPromptFormats, visibleStudioMoreChoices } from '../src/lib/featureFlags';
import { VIDEO_PROMPT_FORMATS } from '../src/lib/videoPromptFormats';
import { VideoChainIndicator } from '../src/components/videoStudio/VideoChainIndicator';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel: string) => readFileSync(join(root, rel), 'utf8');

const memoryStorage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
};

describe('C — format Hailuo H3 unifié', () => {
  it('relit l’ancien format à 3 champs et le migre vers les 6 cases officielles', () => {
    const legacy = 'integrated_multimodal_description: [Shot 1] A duck lifts a kettlebell. The subject (S1) says: <d>[French] Je gère.</d>\n\noverall_soundscape: Room tone and a metallic clang.\n\nnon_diegetic_music: N/A';
    const parsed = parseH3FormattedPrompt(legacy);
    assert.equal(parsed.legacy, true);
    assert.match(parsed.sections.detailed_description, /\[Shot 1\] A duck lifts/);
    assert.equal(parsed.sections.overall_soundscape, 'Room tone and a metallic clang.');
    assert.equal(parsed.sections.non_diegetic_music, 'N/A');
    const migrated = migrateH3Prompt(legacy);
    assert.match(migrated, /^detailed_description:\n\[Shot 1\] /);
    assert.doesNotMatch(migrated, /integrated_multimodal_description:/);
    const v = validateHailuoH3Prompt(legacy);
    assert.equal(v.ok, true, v.issues.join(' | '));
    assert.equal(v.legacy, true);
  });

  it('accepte aussi les libellés français et refuse un prompt incomplet', () => {
    const fr = 'Déroulé détaillé (avec dialogues):\n[Shot 1] Un canard lève un haltère.\n\nSons et ambiance:\nBruit de salle.\n\nMusique de fond:\nN/A';
    const parsed = parseH3FormattedPrompt(fr);
    assert.equal(parsed.legacy, false);
    assert.match(parsed.sections.detailed_description, /\[Shot 1\]/);
    assert.equal(validateHailuoH3Prompt(fr).ok, true);
    assert.equal(validateHailuoH3Prompt('[Shot 1] tout seul').ok, false);
  });

  it('les 6 cases ont un libellé français et l’idée simple n’invente pas de nom', () => {
    assert.deepEqual(H3_SECTIONS.map((s) => s.key), [
      'subject_definitions', 'summary', 'retention_analysis', 'detailed_description', 'overall_soundscape', 'non_diegetic_music',
    ]);
    assert.deepEqual(H3_SECTIONS.map((s) => s.label), [
      'Personnages', 'Résumé de la tâche', 'Ce qu’on garde de l’image', 'Déroulé détaillé (avec dialogues)', 'Sons et ambiance', 'Musique de fond',
    ]);
    const sections = sectionsFromSimpleIdea({ idea: 'a lone surfer paddles out', dialogue: 'La mer reviendra.', dialogueLang: 'French' });
    const text = formatH3PromptWithHeader(sections);
    assert.doesNotMatch(text, /Kwark|Rico/);
    assert.match(text, /\(S1\) says: <d>\[French\] La mer reviendra\.<\/d>/);
    assert.match(formatH3Sections(sections), /^summary:\n/);
  });
});

describe('B — fenêtres → plans Maestro', () => {
  const plan: StoryPlan = {
    title: 'La poêle en feu',
    style: 'cinematic comedy',
    characters: [
      { name: 'Kwark', appearance: 'black duck with a purple crest', voice: 'raspy duck voice', gender: 'male', organ: 'beak' },
      { name: '', appearance: 'ignored', voice: 'quiet voice', gender: 'neutral', organ: 'mouth' },
    ],
    windows: [
      {
        title: 'Cuisine', gag: '', transition: 'first', transitionNote: '', setting: 'a night kitchen',
        continuity: 'Kwark stands at the stove', characters: ['Kwark'],
        scene: 'Kwark cracks eggs', beats: [{ action: 'Kwark cracks eggs into a pan' }, { dialogue: "Je suis le roi des omelettes !", speaker: 'Kwark' }],
        ending: 'The pan catches fire', durationSec: 6, onScreenText: [], soundscape: 'sizzle', music: 'sting',
      },
      {
        title: 'Rico entre', gag: '', transition: 'same', transitionNote: 'Rico enters', setting: 'a night kitchen',
        continuity: 'The pan is on fire', characters: ['Kwark', 'Rico'],
        scene: 'Rico walks in', beats: [{ action: 'Rico walks in from the doorway' }, { dialogue: "T'es surtout le roi des pompiers.", speaker: 'Rico' }],
        ending: 'They stare at the flames', durationSec: 6, onScreenText: [], soundscape: 'whoosh', music: 'N/A',
      },
    ],
  };

  it('transforme chaque fenêtre en plan Début / Action / Fin, sans inventer de personnage', () => {
    const spec = windowsToMaestroSpec(plan);
    assert.equal(spec.scenes.length, 2);
    assert.equal(spec.mainLocation, 'a night kitchen');
    assert.equal(spec.genreArtStyle, 'cinematic comedy');
    assert.deepEqual(spec.characters.map((c) => c.name), ['Kwark']);
    assert.match(spec.scenes[0].action, /cracks eggs/);
    assert.match(spec.scenes[0].dialogue, /roi des omelettes/);
    assert.equal(spec.scenes[0].startState, 'Kwark stands at the stove');
    assert.equal(spec.scenes[0].endState, 'The pan catches fire');
    assert.equal(spec.scenes[1].startState, 'The pan catches fire');
    assert.equal(spec.scenes[1].finalAction, spec.scenes[1].action);
    assert.equal(totalWindowsSeconds(plan), 12);
    const lonely = windowToMaestroScene({ ...plan.windows[0], beats: [], characters: [] }, 0);
    assert.equal(lonely.name, '');
  });
});

describe('A — préremplissage Recréer → Maestro / Hailuo', () => {
  it('stocke, ouvre l’onglet H3, puis consomme une seule fois', () => {
    const prev = globalThis.localStorage;
    const mem = memoryStorage();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: mem });
    try {
      assert.equal(hasVideoChainPrefill(), false);
      stashVideoChainPrefill({ story: 'Kwark casse des œufs.', source: 'recreate' });
      assert.equal(hasVideoChainPrefill(), true);
      assert.equal(peekVideoChainOpenTab(), 'h3');
      const taken = takeVideoChainPrefill();
      assert.equal(taken?.story, 'Kwark casse des œufs.');
      assert.equal(hasVideoChainPrefill(), false);
      assert.equal(peekVideoChainOpenTab(), null);
      assert.equal(mem.getItem(VIDEO_CHAIN_PREFILL_KEY), null);
    } finally {
      if (prev) Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prev });
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it('ne reprend que les faits de Recréer, et refuse une analyse ratée', () => {
    assert.equal(remakeToChainPrefill({ ok: false, reason: 'Aucune scène' }), null);
    const pre = remakeToChainPrefill({
      ok: true,
      fr: 'Un canard casse des œufs.',
      en: 'A duck cracks eggs.',
      scenes: [{ timestamp: '00:00', fr: '[00:00] Plan rapproché — Un canard casse des œufs.', en: 'A duck cracks eggs.' }],
    });
    assert.ok(pre);
    assert.match(pre!.story, /Un canard casse des œufs/);
    assert.match(pre!.hailuoSections!.detailed_description, /\[Shot 1\] Plan rapproché/);
    assert.equal(pre!.hailuoSections!.overall_soundscape, '');
    assert.equal(pre!.source, 'recreate');
  });

  it('affiche l’indicateur Histoire → Fenêtres → Maestro/Hailuo → Studio', () => {
    const html = renderToStaticMarkup(React.createElement(VideoChainIndicator, { current: 'fenetres', done: ['histoire'] }));
    assert.match(html, /data-testid="video-chain"/);
    assert.match(html, /Histoire/);
    assert.match(html, /Fenêtres/);
    assert.match(html, /Maestro\/Hailuo/);
    assert.match(html, /Studio/);
    const panel = src('src/components/videoStudio/H3StoryPrefillPanel.tsx');
    assert.match(panel, /data-testid="h3-maestro-copy"/);
    assert.match(panel, /data-testid="h3-maestro-save"/);
    assert.match(panel, /data-testid="h3-maestro-send"/);
    assert.match(panel, /data-testid="h3-hailuo-copy"/);
    assert.match(panel, /data-testid="h3-hailuo-save"/);
    assert.match(panel, /data-testid="h3-hailuo-send"/);
    assert.match(panel, /Enregistrer dans les notes/);
    assert.match(panel, /Envoyer au studio vidéo/);
    assert.match(panel, /data-testid="h3-cut-windows"/);
    assert.match(panel, /generateStoryWindows/);
    assert.match(panel, /windowsToMaestroSpec/);
    const rec = src('src/components/videoAnalyzer/RecreateVideoPanel.tsx');
    assert.match(rec, /Ouvrir dans Maestro \/ Hailuo/);
    assert.match(rec, /stashVideoChainPrefill/);
    const lib = src('src/components/PromptLibraryView.tsx');
    assert.match(lib, /hasVideoChainPrefill/);
    assert.match(lib, /onNavigateTab=\{onNavigateTab\}/);
  });
});

describe('D — doublons masqués, code conservé', () => {
  it('masque Histoire virale 60 s et Sora 2, et les réaffiche si le flag est vrai', () => {
    assert.equal(VIDEO_TOOL_FLAGS.toonViral, false);
    assert.equal(VIDEO_TOOL_FLAGS.sora2, false);
    const formats = visibleVideoPromptFormats(VIDEO_PROMPT_FORMATS);
    assert.ok(VIDEO_PROMPT_FORMATS.some((f) => f.id === 'sora-2'));
    assert.ok(!formats.some((f) => f.id === 'sora-2'));
    assert.ok(visibleVideoPromptFormats(VIDEO_PROMPT_FORMATS, { sora2: true }).some((f) => f.id === 'sora-2'));
    const more = [{ id: 'toon' }, { id: 'nova' }];
    assert.deepEqual(visibleStudioMoreChoices(more).map((c) => c.id), ['nova']);
    assert.deepEqual(visibleStudioMoreChoices(more, { toonViral: true }).map((c) => c.id), ['toon', 'nova']);
    const studio = src('src/components/CreativeStudioView.tsx');
    assert.match(studio, /visibleStudioMoreChoices/);
    assert.match(studio, /VIDEO_TOOL_FLAGS\.toonViral && <ToonViralView/);
    assert.match(src('src/components/videoStudio/ToonViralView.tsx'), /ToonViralView/);
    const widget = src('src/components/videoStudio/VideoPromptGeneratorWidget.tsx');
    assert.match(widget, /visibleVideoPromptFormats/);
  });
});

describe('E — accueil et libellés', () => {
  it('retire le passcode mort et l’e-mail admin, et propose Continuer sans compte', () => {
    const landing = src('src/components/LandingPageView.tsx');
    const app = src('src/App.tsx');
    assert.doesNotMatch(landing, /LaptekAI/);
    assert.doesNotMatch(landing, /alexis\.smartconnect@gmail\.com/);
    assert.doesNotMatch(landing, /Tapez LaptekAI|Passcode requis|Master Admin/);
    assert.match(landing, /Continuer sans compte/);
    assert.match(landing, /data-testid="continue-as-guest"/);
    assert.match(landing, /onContinueAsGuest/);
    assert.match(app, /onContinueAsGuest=/);
    assert.match(app, /laptek_passcode_verified/);
    assert.doesNotMatch(app, /Cloud Sync Firestore/);
    assert.match(app, /Synchronisation cloud active/);
  });

  it('traduit les restes anglais et aligne Lecteur de page et préparation Suno', () => {
    assert.doesNotMatch(src('src/components/studio/GoogleStudioStructuredPromptView.tsx'), /Few-Shot Studio|Google Studio Format/);
    assert.match(src('src/components/studio/GoogleStudioStructuredPromptView.tsx'), /Prompt structuré \(par exemples\)/);
    assert.match(src('src/components/studio/GoogleStudioStructuredPromptView.tsx'), /Format Google Studio/);
    const catalog = src('src/lib/toolsCatalog.ts');
    assert.match(catalog, /Navigateur et lecteur de page/);
    assert.match(catalog, /vrai navigateur Chromium/);
    const suno = src('src/components/audioStudio/SunoAudioLtxStudioView.tsx');
    assert.doesNotMatch(suno, /Anti-Fingerprint|contourner le filtre de copyright/);
    assert.match(suno, /Préparation audio pour Suno/);
    assert.doesNotMatch(src('src/lib/audioProcessing.ts'), /Anti-Fingerprint/);
    assert.match(src('src/lib/audioProcessing.ts'), /Traitement renforcé/);
  });
});
