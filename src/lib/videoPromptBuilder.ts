import {
  H3CameraType,
  h3CameraSentence,
  composeFl2vaPrompt,
  fl2vaLanguageName,
  validateFl2vaPrompt,
  Fl2vaSpec,
  ltxFrameCount,
  ltxSnapSize,
  LTX_LIMITS,
  H3_LIMITS,
  KLING_LIMITS,
  PromptCheck,
  validateKlingPrompt,
  validateKreaPrompt,
  validateLtxPrompt,
} from './promptStructures';

export type VideoEngine = 'ltx2' | 'minimax_h3' | 'krea' | 'kling';
export type AspectRatio = '16:9' | '9:16' | '1:1';

export interface VideoPromptInput {
  /** Cadrage et optique (une phrase anglaise : « Medium close-up on a 35mm lens… »). */
  framing: string;
  /** Sujet et action (une phrase anglaise). */
  subjectAction: string;
  lighting: string;
  /** Dynamique : vitesse, physique, micro-expressions. */
  motion: string;
  /** Mouvement de caméra en phrase (LTX / Kling / Krea). */
  camera: string;
  /** Caméra officielle H3 : type + amplitude + vitesse. */
  h3Camera: { type: H3CameraType; amplitude: 'small' | 'medium' | 'large'; speed: 'slow' | 'normal' | 'fast' };
  audio: string;
  /** MiniMax H3 (FL2VA) : personnage principal. Défauts : « Hero », apparence neutre. */
  character?: { name?: string; appearance?: string; gender?: 'male' | 'female' | 'neutral'; speaks?: 'beak' | 'lip' | 'mouth'; keepStyle?: string };
  /** MiniMax H3 (FL2VA) : réplique exacte (texte jamais modifié), langue (« français », « English »…) et voix. */
  dialogue?: { text: string; language?: string; voice?: string };
  /** MiniMax H3 (FL2VA) : une image de référence accompagne la génération (<Picture 1>). */
  hasReference?: boolean;
  /** MiniMax H3 (FL2VA) : musique non diégétique (un paragraphe). */
  music?: string;
  durationSec: number;
  aspectRatio: AspectRatio;
}

export interface VideoPromptResult {
  text: string;
  check: PromptCheck;
  /** Réglages à appliquer dans l'outil (jamais dans le prompt). */
  settings: string;
}

const cap = (s: string) => (s ? s.trim().charAt(0).toUpperCase() + s.trim().slice(1) : s);
const dot = (s: string) => {
  const t = s.trim().replace(/[\s,;:]+$/, '');
  return !t ? '' : /[.!?]$/.test(t) ? t : `${t}.`;
};
const sentences = (...parts: string[]) => parts.map((p) => dot(cap(p))).filter(Boolean).join(' ');
const merge = (...checks: PromptCheck[]): PromptCheck => ({
  ok: checks.every((c) => c.ok),
  errors: checks.flatMap((c) => c.errors),
  warnings: checks.flatMap((c) => c.warnings),
});

const LTX_SIZE: Record<AspectRatio, [number, number]> = { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [768, 768] };

export function ltxSettingsLine(aspect: AspectRatio, durationSec: number): string {
  const [w, h] = LTX_SIZE[aspect].map(ltxSnapSize);
  const frames = ltxFrameCount(durationSec);
  return `${w}×${h} (multiples de 32) · ${frames} images à ${LTX_LIMITS.fps} fps (8n+1 ≈ ${(frames / LTX_LIMITS.fps).toFixed(1)} s)`;
}

export function buildVideoPrompt(engine: VideoEngine, i: VideoPromptInput): VideoPromptResult {
  if (engine === 'ltx2') {
    const text = sentences(i.framing, i.lighting, i.subjectAction, i.motion, i.camera, i.audio);
    return { text, check: validateLtxPrompt(text), settings: ltxSettingsLine(i.aspectRatio, i.durationSec) };
  }

  if (engine === 'minimax_h3') {
    const dur = Math.min(H3_LIMITS.maxSec, Math.max(H3_LIMITS.minSec, Math.round(i.durationSec)));
    const name = (i.character?.name || 'Hero').replace(/[<>\[\]:#]/g, '').trim() || 'Hero';
    const line = i.dialogue?.text?.replace(/<\/?d>/gi, '').trim();
    const lang = fl2vaLanguageName(i.dialogue?.language || 'French');
    const hasReference = !!i.hasReference;
    const spec: Fl2vaSpec = {
      globalStyle: `Cinematic lighting, expressive animation${line ? `, precise ${lang} lip-sync` : ''}`,
      subjects: [{
        name,
        appearance: i.character?.appearance?.trim() || 'Main character with a distinctive, consistent face, outfit and proportions in every frame',
        keepStyle: i.character?.keepStyle || 'original visual',
        gender: i.character?.gender || 'neutral',
        organ: i.character?.speaks || 'lip',
        hasReference,
      }],
      shots: [{
        scene: sentences(i.framing, i.subjectAction, i.lighting, i.motion),
        voices: line ? [{ speaker: name, language: lang, voice: i.dialogue?.voice?.trim() || 'clear, expressive voice' }] : [],
        beats: line ? [{ dialogue: line, speaker: name, language: lang }] : [],
        ending: `${i.camera.trim() ? sentences(i.camera) + ' ' : ''}${h3CameraSentence(i.h3Camera.type, i.h3Camera.amplitude, i.h3Camera.speed)}`,
      }],
      soundscape: `${sentences(i.audio)} Sound effects stay synchronized with every visible action.${line ? ` ${name}'s voice is prominent, intelligible and synchronized with the lip movements.` : ''}`,
      music: i.music?.trim() || 'A short, subtle instrumental theme that follows the action and ends cleanly with the scene.',
    };
    const text = composeFl2vaPrompt(spec);
    return { text, check: validateFl2vaPrompt(text, { hasReference }), settings: `${dur} s · ratio ${i.aspectRatio} · MiniMax Hailuo H3 (FL2VA Pruned 20B)${hasReference ? ' · joindre l\'image de référence (Picture 1)' : ''}` };
  }

  if (engine === 'kling') {
    const dur = Math.min(KLING_LIMITS.maxSec, Math.max(KLING_LIMITS.minSec, Math.round(i.durationSec)));
    const text = sentences(i.framing, i.subjectAction, i.motion, i.camera, i.lighting, `Audio: ${i.audio}`, 'No subtitles');
    return { text, check: validateKlingPrompt(text, { durationSec: dur }), settings: `Kling 4.0 : ${dur} s (3–30 s), ratio ${i.aspectRatio}, 720p/1080p/4K au choix dans Kling` };
  }

  const still = sentences(i.framing, i.subjectAction, i.lighting);
  const realtime = sentences(`${i.subjectAction.replace(/[.\s]+$/, '')}, ${i.framing.replace(/[.\s]+$/, '').toLowerCase()}`, i.motion, i.camera, i.lighting);
  const text = `Image-clé (Krea 2 / Krea 3, modèles d'image) :\n${still}\n\nVidéo temps réel (Krea Realtime 14B) :\n${realtime}`;
  return {
    text,
    check: merge(validateKreaPrompt(still), validateKreaPrompt(realtime)),
    settings: `Image-clé au ratio ${i.aspectRatio} ; l'upscale vidéo est un outil Krea séparé (facteur 2x ou 4x)`,
  };
}
