/**
 * « Recréer cette vidéo » : prompts de reproduction construits UNIQUEMENT à partir des faits
 * extraits par l'analyse (scènes horodatées, plans, style observé). Aucun appel de modèle :
 * déterministe, gratuit, et impossible d'y glisser une invention.
 */
import type { VideoViralAnalysis } from '../types/videoAnalysis';

export const VIDEO_STUDIO_PREFILL_KEY = 'nexus.videoStudio.prefill';
const TS = /\d{1,2}:\d{2}/;

export interface RemakeScene { timestamp: string; fr: string; en: string }
export type RemakeResult =
  | { ok: true; fr: string; en: string; scenes: RemakeScene[] }
  | { ok: false; reason: string };

const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const sentence = (v: string) => (v && !/[.!?…»]$/.test(v) ? `${v}.` : v);
const join = (parts: Array<string | false | undefined>) => parts.filter(Boolean).join(' ');

export function buildRemakePrompts(a: Partial<VideoViralAnalysis> | null | undefined): RemakeResult {
  if (!a) return { ok: false, reason: 'Aucune analyse disponible.' };
  if (a.analysisMethod === 'metadata_web_grounded') {
    return { ok: false, reason: 'Le contenu réel de la vidéo n’a pas pu être récupéré : importe le fichier MP4 pour obtenir des prompts fidèles.' };
  }
  const timeline = (a.timelineBreakdown || []).filter((s) => s && TS.test(clean(s.timestamp)) && clean(s.actionDescription));
  if (!timeline.length) {
    return { ok: false, reason: 'Aucune scène horodatée observée : impossible de recréer la vidéo sans inventer.' };
  }
  const st = a.visualStyle || {};
  const en = st.en || {};
  const ratio = clean(st.aspectRatio) || (a.platformCategory === 'youtube_long' ? '16:9' : '9:16');
  const dur = clean(a.durationEstimated);

  const scenes: RemakeScene[] = timeline.map((s) => {
    const ts = clean(s.timestamp);
    const fr = join([
      `[${ts}]`,
      clean(s.shotType) && `${clean(s.shotType)} —`,
      sentence(clean(s.actionDescription)),
      clean(s.cameraMove) && `Caméra : ${clean(s.cameraMove)}.`,
      clean(s.onScreenText) && `Texte à l’écran : « ${clean(s.onScreenText)} ».`,
    ]);
    const enDesc = clean(s.visualDescriptionEn);
    const enText = join([
      `[${ts}]`,
      sentence(enDesc || `(description FR) ${clean(s.actionDescription)}`),
      clean(s.cameraMove) && !enDesc && `Camera: ${clean(s.cameraMove)}.`,
      clean(s.onScreenText) && `On-screen text: "${clean(s.onScreenText)}".`,
    ]);
    return { timestamp: ts, fr, en: enText };
  });

  const styleFr: Array<[string, string]> = [
    ['Sujets', clean(st.subjects)], ['Décor', clean(st.setting)], ['Lumière', clean(st.lighting)],
    ['Couleurs', clean(st.colors)], ['Caméra', clean(st.cameraWork)], ['Textes', clean(st.textOverlays)],
    ['Son', clean(st.musicVoice)], ['Rythme', clean(st.pacing)],
  ];
  const styleEn: Array<[string, string]> = [
    ['Subjects', clean(en.subjects)], ['Setting', clean(en.setting)], ['Lighting', clean(en.lighting)],
    ['Colors', clean(en.colors)], ['Camera', clean(en.cameraWork)], ['Text overlays', clean(en.textOverlays)],
    ['Sound', clean(en.musicVoice)], ['Pacing', clean(en.pacing)],
  ];
  const lines = (rows: Array<[string, string]>) => rows.filter(([, v]) => v).map(([k, v]) => `${k} : ${v}`).join('\n');

  const fr = [
    `${ratio === '9:16' ? 'Vidéo verticale 9:16' : `Vidéo ${ratio}`}${dur ? `, durée ${dur}` : ''}, reproduisant la structure observée de la vidéo analysée.`,
    lines(styleFr),
    'Scènes :',
    ...scenes.map((s) => s.fr),
  ].filter(Boolean).join('\n');
  const enPrompt = [
    `${ratio} video${dur ? `, about ${dur}` : ''}, recreating the observed structure of the analysed clip.`,
    lines(styleEn).replace(/ : /g, ': '),
    'Shots:',
    ...scenes.map((s) => s.en),
  ].filter(Boolean).join('\n');
  return { ok: true, fr, en: enPrompt, scenes };
}

export const VIDEO_STUDIO_PREFILL_META_KEY = 'nexus.videoStudio.prefillMeta';

export interface VideoStudioPrefillMeta {
  imageDataUrl?: string;
  aspectRatio?: string;
  mode?: 'text' | 'keyframe' | 'reference';
  /** Modèle tarifaire présélectionné dans le Studio (ex. « gemini:gemini-omni-1.2-flash »). */
  modelId?: string;
}

/** Passe le prompt au studio vidéo (lu puis effacé à son ouverture). Image éventuelle en session, pas dans Firestore. */
export function stashVideoStudioPrefill(prompt: string, extras?: VideoStudioPrefillMeta): void {
  try { localStorage.setItem(VIDEO_STUDIO_PREFILL_KEY, prompt); } catch { /* stockage indisponible */ }
  try {
    if (extras && (extras.imageDataUrl || extras.aspectRatio || extras.mode || extras.modelId)) {
      sessionStorage.setItem(VIDEO_STUDIO_PREFILL_META_KEY, JSON.stringify(extras));
    } else {
      sessionStorage.removeItem(VIDEO_STUDIO_PREFILL_META_KEY);
    }
  } catch {
    /* quota image : le prompt seul reste disponible */
  }
}
export function takeVideoStudioPrefill(): string | null {
  try {
    const v = localStorage.getItem(VIDEO_STUDIO_PREFILL_KEY);
    if (v) localStorage.removeItem(VIDEO_STUDIO_PREFILL_KEY);
    return v;
  } catch { return null; }
}
export function takeVideoStudioPrefillMeta(): VideoStudioPrefillMeta | null {
  try {
    const raw = sessionStorage.getItem(VIDEO_STUDIO_PREFILL_META_KEY);
    if (raw) sessionStorage.removeItem(VIDEO_STUDIO_PREFILL_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VideoStudioPrefillMeta;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch { return null; }
}
export function hasVideoStudioPrefill(): boolean {
  try { return !!localStorage.getItem(VIDEO_STUDIO_PREFILL_KEY); } catch { return false; }
}
