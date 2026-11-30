import { formatH3PromptWithHeader, sectionsFromSimpleIdea } from './h3StoryPrefill';
import { composeH3MiniPrompt } from './videoPromptSkills';
/**
 * Gabarits de prompt par modèle vidéo (calibreur).
 * Chaque gabarit suit le guide de prompting officiel du modèle : ordre des blocs,
 * syntaxe caméra, prompt négatif, limites de longueur et paramètres (format, durée, seed).
 * Sources et date de vérification dans `sources` / `checkedAt`.
 */

export type CameraMove = 'none' | 'static' | 'push_in' | 'pull_out' | 'pan_left' | 'pan_right' | 'tilt_up' | 'tilt_down' | 'tracking' | 'orbit' | 'crane_up' | 'handheld' | 'fpv';
export type MotionStrength = 'low' | 'medium' | 'high';

export const CAMERA_MOVES: { id: CameraMove; label: string; en: string; h3: string | null }[] = [
  { id: 'none', label: 'Laisser le modèle choisir', en: '', h3: null },
  { id: 'static', label: 'Plan fixe', en: 'locked-off static camera', h3: 'Static shot' },
  { id: 'push_in', label: 'Avancée (push in)', en: 'push in toward the subject', h3: 'Push in' },
  { id: 'pull_out', label: 'Recul (pull out)', en: 'pull out away from the subject', h3: 'Pull out' },
  { id: 'pan_left', label: 'Panoramique gauche', en: 'pan left', h3: 'Pan left' },
  { id: 'pan_right', label: 'Panoramique droite', en: 'pan right', h3: 'Pan right' },
  { id: 'tilt_up', label: 'Bascule haut', en: 'tilt up', h3: 'Tilt up' },
  { id: 'tilt_down', label: 'Bascule bas', en: 'tilt down', h3: 'Tilt down' },
  { id: 'tracking', label: 'Travelling suivi', en: 'tracking shot following the subject', h3: 'Tracking shot' },
  { id: 'orbit', label: 'Orbite', en: 'orbit around the subject', h3: 'Arc shot' },
  { id: 'crane_up', label: 'Grue montante', en: 'crane up rising above the scene', h3: 'Pedestal up' },
  { id: 'handheld', label: 'Caméra épaule', en: 'handheld camera with slight shake', h3: 'Shake slightly' },
  { id: 'fpv', label: 'Drone FPV', en: 'FPV drone flight', h3: 'POV' },
];

const SPEED: Record<MotionStrength, string> = { low: 'slow', medium: 'smooth', high: 'fast' };

export interface FormatInput {
  idea: string;
  aspect?: string;
  durationSec?: number;
  camera?: CameraMove;
  motion?: MotionStrength;
  style?: string;
  negative?: string;
  dialogue?: string;
  /** Langue de la réplique (balise <d>[Langue] de MiniMax H3). Défaut : français. */
  dialogueLang?: string;
  seed?: number | null;
  hasImage?: boolean;
  /** Échelle de plan (« medium shot », « close-up »…) — LTX étape 1 « Establish the Shot ». */
  shotScale?: string;
  /** Lumière du décor — LTX étape 2 « Set the Scene » (une seule logique de lumière par plan). */
  lighting?: string;
  /** Ambiance sonore du lieu — LTX étape 6 « Describe the Audio » (toujours décrite). */
  audioBed?: string;
  /** Timbre / delivery de la voix pour la réplique (LTX : langue + accent/style de jeu). */
  voice?: string;
}

export interface FormatResult {
  modelId: string;
  prompt: string;
  negativePrompt?: string;
  params: Record<string, string | number | boolean | object>;
  warnings: string[];
  why: string;
}

interface ModelFormat {
  id: string;
  label: string;
  /** Ordre des blocs, affiché dans la note « pourquoi ce format ». */
  order: string;
  why: string;
  maxPromptChars: number;
  /** Longueur max du prompt négatif ; 0 = non supporté. */
  maxNegativeChars: number;
  durations: number[] | { min: number; max: number };
  /** Durées image→vidéo si différentes du texte→vidéo (ex. Pika : 5 s seul, 5/10 s avec image). */
  durationsI2V?: number[];
  aspects: string[];
  audio: boolean;
  seed: boolean;
  retired?: string;
  sources: { url: string; title: string }[];
  checkedAt: string;
  render: (i: Required<Pick<FormatInput, 'idea'>> & FormatInput, cam: string) => { prompt: string; params?: Record<string, string | number | boolean | object> };
}

const CHECKED = '2026-11-03';
const sentence = (s: string) => { const t = s.trim(); return !t ? '' : /[.!?…»"]$/.test(t) ? t : `${t}.`; };
const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).map((p) => sentence(p as string)).filter(Boolean).join(' ');
const camPhrase = (i: FormatInput) => {
  const c = CAMERA_MOVES.find((m) => m.id === (i.camera ?? 'none'));
  if (!c || !c.en) return '';
  return c.id === 'static' ? c.en : `${SPEED[i.motion ?? 'medium']} ${c.en}`;
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * MiniMax H3 — mouvement caméra au format officiel : type + amplitude + vitesse,
 * écrit comme une action anglaise dans le plan (guide VIDEO_PROMPT_WRITING_GUIDE_base_en.md §4.3).
 * Amplitude « medium » et vitesse « normale » sont les défauts implicites : on les omet.
 */
const H3_CAMERA_VERB: Record<CameraMove, string> = {
  none: '', static: 'holds a static shot', push_in: 'pushes in', pull_out: 'pulls out',
  pan_left: 'pans left', pan_right: 'pans right', tilt_up: 'tilts up', tilt_down: 'tilts down',
  tracking: 'follows the subject in a tracking shot', orbit: 'arcs around the subject',
  crane_up: 'pedestals up', handheld: 'shakes slightly', fpv: 'moves in a POV shot',
};
function h3CameraSentence(i: FormatInput): string {
  const verb = H3_CAMERA_VERB[i.camera ?? 'none'];
  if (!verb) return '';
  const amplitude = i.motion === 'low' ? ' with small amplitude' : i.motion === 'high' ? ' with large amplitude' : '';
  const speed = i.motion === 'low' ? ' at slow speed' : i.motion === 'high' ? ' at fast speed' : '';
  return `The camera ${verb}${amplitude}${speed}.`;
}
/** Réplique H3 : locuteur (S1) + voix hors balises, texte exact dans <d>[Langue] …</d> (§4.4). */
function h3Dialogue(i: FormatInput): string {
  const line = (i.dialogue ?? '').trim().replace(/^["«“\s]+|["»”\s]+$/g, '');
  if (!line) return '';
  const lang = (i.dialogueLang ?? 'French').trim() || 'French';
  return ` The subject with a natural voice (S1) says: <d>[${lang}] ${line}</d>`;
}

/**
 * LTX-2.5 — paragraphe unique au présent (guide officiel Lightricks / Wan2GP, 2026-11-21) :
 * T2V, 6 couches : 1. Shot (plan + objectif) · 2. Scene (décor, lumière) · 3. Character
 * · 4. Action chronologique · 5. Caméra · 6. Audio toujours décrit.
 * I2V : ne pas redécrire l'image ; caméra, animation, effets, audio.
 * Voix off : A calm French male voiceover speaking French, saying: "…".
 * Pas de tags Stable Diffusion, pas de JSON, pas de saut de ligne.
 */
function ltxRender(i: FormatInput, cam: string): { prompt: string } {
  const scale = i.shotScale?.trim();
  const style = i.style?.trim();
  const establish = scale && style ? `A ${scale} shot, ${style}` : scale ? `A ${scale} shot` : style ? `A ${style} shot` : '';
  const light = i.lighting?.trim() ? `The scene is lit by ${i.lighting.trim()}` : '';
  const camera = cam ? `The camera performs a ${cam}, keeping the subject in frame` : '';
  // Étape 6 : l'audio est TOUJOURS présent (ambiance seule, ou ambiance + réplique).
  const bed = i.audioBed?.trim() ? `The ambient sound is ${i.audioBed.trim()}` : 'Natural ambient sound accompanies the action';
  const line = (i.dialogue ?? '').trim().replace(/^["«“\s]+|["»”\s]+$/g, '');
  let audio = bed;
  if (line) {
    const lang = (i.dialogueLang ?? 'French').trim() || 'French';
    const voice = i.voice?.trim() || 'calm French male';
    audio = `${bed}. A ${voice} voiceover speaking ${lang}, saying: "${line}"`;
  }
  // I2V : ne pas redécrire le plan, le style ou la lumière déjà visibles sur l'image.
  if (i.hasImage) {
    const i2vCam = cam ? `${cam.charAt(0).toUpperCase()}${cam.slice(1)} as the subject comes to life` : 'The camera holds as the subject comes to life';
    return { prompt: join(i2vCam, i.idea, audio) };
  }
  return { prompt: join(establish, light, i.idea, camera, audio) };
}

/** Kling camera_control (type simple, une seule valeur non nulle entre -10 et 10). */
function klingCameraControl(i: FormatInput): object | undefined {
  const v = { low: 2, medium: 5, high: 8 }[i.motion ?? 'medium'];
  const map: Partial<Record<CameraMove, Record<string, number>>> = {
    push_in: { zoom: v }, pull_out: { zoom: -v }, pan_left: { pan: -v }, pan_right: { pan: v },
    tilt_up: { tilt: v }, tilt_down: { tilt: -v }, crane_up: { vertical: v },
  };
  const cfg = i.camera ? map[i.camera] : undefined;
  return cfg ? { type: 'simple', config: { horizontal: 0, vertical: 0, pan: 0, tilt: 0, roll: 0, zoom: 0, ...cfg } } : undefined;
}

export const VIDEO_PROMPT_FORMATS: readonly ModelFormat[] = [
  {
    id: 'veo-3.1', label: 'Veo 3.1 (Google)', order: 'Cinématographie → Sujet → Action → Contexte → Style & ambiance → Audio (dialogue après « says: » sans guillemets, SFX, ambiance)',
    why: 'Formule Google [Cinematography] + [Subject] + [Action] + [Context] + [Style & Ambiance], plus « SFX: » / « Ambient noise: ». Best-practice API : dialogue après deux-points SANS guillemets (les guillemets peuvent incruster le texte à l’image). Prompt en anglais.',
    maxPromptChars: 4000, maxNegativeChars: 1000, durations: [4, 6, 8], aspects: ['16:9', '9:16'], audio: true, seed: true, checkedAt: '2026-11-04',
    sources: [
      { url: 'https://cloud.google.com/blog/products/ai-machine-learning/ultimate-prompting-guide-for-veo-3-1', title: 'Ultimate prompting guide for Veo 3.1 (formule en 5 parties, SFX, ambiance)' },
      { url: 'https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/video/best-practice', title: 'Best practices – éviter les guillemets (dialogue après « says: »)' },
    ],
    render: (i, cam) => ({
      prompt: [
        join(cam && cap(cam), i.idea, i.style),
        i.dialogue ? `The character says: ${i.dialogue.trim().replace(/^["«“\s]+|["»”\s]+$/g, '')}` : '',
        'SFX: sounds that match the on-screen action. Ambient noise: the natural soundscape of the location.',
      ].filter(Boolean).join('\n'),
    }),
  },
  {
    id: 'gemini-omni-flash', label: 'Gemini Omni Flash (Google, remplaçant de Veo)', order: 'Plan (unique ou découpé) → Sujet + action → Décor & lumière → Caméra → Son (musique, ambiance, dialogue) → Interdits en clair',
    why: 'Guide officiel Omni : sans consigne, le modèle enchaîne plusieurs plans — écrire « single continuous shot » pour un plan unique ; décrire le son voulu (musique comprise) ; minutage en langage naturel ou [0-5s] ; pas de prompt négatif séparé ni d’instruction système : les interdits vont dans le prompt (« No dialogue »). Anglais pleinement pris en charge.',
    maxPromptChars: 4000, maxNegativeChars: 0, durations: { min: 3, max: 15 }, aspects: ['16:9', '9:16'], audio: true, seed: false, checkedAt: '2026-11-30',
    sources: [
      { url: 'https://ai.google.dev/gemini-api/docs/omni#prompt-guide', title: 'Gemini Omni Flash prompt guide (plan unique, audio, minutage, texte à l’écran)' },
      { url: 'https://ai.google.dev/gemini-api/docs/omni#limitations', title: 'Limitations (pas de negative prompt ni system instruction ; 3–10 s avec première + dernière image)' },
    ],
    render: (i, cam) => ({
      prompt: [
        join(cam && cap(cam), i.idea, i.style),
        i.dialogue ? `The character says: "${i.dialogue.trim().replace(/^["«“\s]+|["»”\s]+$/g, '')}"` : '',
        i.dialogue ? 'Sound design: natural ambience matching the action.' : 'Sound design: natural ambience and subtle music matching the action. No dialogue.',
        (i.negative ?? '').trim() ? `Do not include: ${(i.negative ?? '').trim().replace(/[.\s]+$/, '')}.` : '',
      ].filter(Boolean).join('\n'),
    }),
  },
  {
    id: 'kling-4.0', label: 'Kling 4.0', order: 'Sujet + action → Décor → Caméra → Lumière & style → Son / dialogue',
    why: 'Kling lit des phrases naturelles décrivant sujet, mouvement, décor puis caméra et esthétique. Sur Kling 2.6+ le prompt négatif et cfg_scale ne sont plus acceptés : les exclusions sont réécrites en positif.',
    maxPromptChars: 26000, maxNegativeChars: 0, durations: { min: 3, max: 30 }, aspects: ['16:9', '9:16', '1:1', '21:9'], audio: true, seed: false, checkedAt: CHECKED,
    sources: [
      { url: 'https://kling.ai/document-api/updates/api.md', title: 'Kling API – mises à jour (Kling 4.0, 28/10/2026)' },
      { url: 'https://kling.ai/document-api/api/video/2-6/text-to-video.md', title: 'Kling 2.6 Text to Video (sans negative_prompt)' },
    ],
    render: (i, cam) => ({ prompt: join(i.idea, cam && cap(cam), i.style, i.dialogue && `The character says, "${i.dialogue.trim()}"`) }),
  },
  {
    id: 'kling-3.0', label: 'Kling 3.0', order: 'Sujet + action → Décor → Caméra → Lumière & style → Son / dialogue',
    why: 'Même structure que Kling 4.0, plafond 15 s par plan ; pas de prompt négatif sur les versions 2.6 et suivantes.',
    maxPromptChars: 2500, maxNegativeChars: 0, durations: { min: 3, max: 15 }, aspects: ['16:9', '9:16', '1:1'], audio: true, seed: false, checkedAt: CHECKED,
    sources: [{ url: 'https://kling.ai/document-api/guides/capability-map/video.md', title: 'Kling capability map (20/10/2026)' }],
    render: (i, cam) => ({ prompt: `Shot 1: ${join(i.idea, cam && cap(cam), i.style, i.dialogue && `The character says, "${i.dialogue.trim()}"`)}` }),
  },
  {
    id: 'kling-2.1', label: 'Kling 2.1 / 1.x (prompt négatif + camera_control)', order: 'Sujet + action → Décor → Style | negative_prompt séparé | camera_control simple (-10 à 10)',
    why: 'Les anciennes versions de l’API Kling acceptent negative_prompt (≤ 2 500 caractères) et un camera_control « simple » avec une seule valeur non nulle : la caméra passe en paramètre plutôt que dans le texte.',
    maxPromptChars: 2500, maxNegativeChars: 2500, durations: [5, 10], aspects: ['16:9', '9:16', '1:1'], audio: false, seed: false, checkedAt: CHECKED,
    sources: [{ url: 'https://cdn.jsdelivr.net/npm/@ai-sdk/klingai@4.0.47/src/klingai-video-model-options.ts', title: 'Options Kling (negative_prompt, cfg_scale, camera_control)' }],
    render: (i, cam) => {
      const cc = klingCameraControl(i);
      return { prompt: join(i.idea, !cc && cam && `Camera: ${cam}`, i.style), params: cc ? { camera_control: cc } : {} };
    },
  },
  {
    id: 'runway-gen-4.5', label: 'Runway Gen-4.5', order: 'Texte seul : sujet → caméra → scène → style · Avec image : caméra en tête (« The camera [motion] as the subject [action] »)',
    why: 'Runway demande des phrases simples et positives (la négation n’est pas supportée) centrées sur le mouvement, et de désigner les sujets en termes génériques (« the subject »). En image→vidéo, le guide Gen-4.5 place la caméra en tête et ne redécrit pas l’image. Une seule scène par génération.',
    maxPromptChars: 1000, maxNegativeChars: 0, durations: { min: 2, max: 10 }, aspects: ['16:9', '9:16'], audio: false, seed: true, checkedAt: '2026-11-04',
    sources: [
      { url: 'https://help.runwayml.com/hc/en-us/articles/39789879462419-Gen-4-Video-Prompting-Guide', title: 'Gen-4 Video Prompting Guide' },
      { url: 'https://help.runwayml.com/hc/en-us/articles/48324313115155-Image-to-Video-Prompting-Guide', title: 'Gen-4.5 Image-to-Video Prompting Guide' },
    ],
    render: (i, cam) => ({ prompt: i.hasImage && cam
      ? join(cap(cam), i.idea, i.style)
      : join(i.idea, cam && (i.camera === 'static' ? 'The camera remains still' : `The camera moves in a ${cam}`), i.style) }),
  },
  {
    id: 'luma-ray3', label: 'Luma Ray3', order: 'Caméra en tête → Sujet en pleine action → Décor → Mouvement secondaire → Lumière / ambiance',
    why: 'Luma confirme que placer la caméra au début améliore la précision du mouvement (le modèle privilégie le début du prompt). Prompt d’environ 100 mots, au présent, centré sur l’action en cours, un seul mouvement caméra par plan, formulations positives.',
    maxPromptChars: 2000, maxNegativeChars: 0, durations: [5, 10], aspects: ['9:16', '3:4', '1:1', '4:3', '16:9', '21:9'], audio: false, seed: false, checkedAt: '2026-11-04',
    sources: [
      { url: 'https://lumalabs.ai/learning-hub/luma-video-models-guide-ray3.14-veo-sora-kling-compared', title: 'Luma Video Models Guide (Ray3)' },
      { url: 'https://lumalabs.ai/news/ai-camera-movement-prompts', title: 'AI Camera Movement Prompts' },
    ],
    render: (i, cam) => ({ prompt: join(cam && cap(cam), i.idea, i.style) }),
  },
  {
    id: 'minimax-h3', label: 'MiniMax H3 / Hailuo', order: 'Pour Hailuo : 6 cases officielles (Personnages, Résumé, Ce qu’on garde, Déroulé, Sons, Musique) ; instruction d’alignement image en tête si I2VA',
    why: 'Format officiel Hailuo H3 (6 cases, mêmes clés que l’éditeur). Caméra = type + amplitude + vitesse dans le déroulé ; réplique exacte dans <d>[Langue] …</d> avec locuteur (S1). Avec image, l’instruction « <Picture 1> … fully referenced » ouvre le prompt (I2VA). L’ancien format à 3 champs reste lisible.',
    maxPromptChars: 7000, maxNegativeChars: 0, durations: { min: 4, max: 15 }, aspects: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'], audio: true, seed: false, checkedAt: '2026-11-04',
    sources: [
      { url: 'https://huggingface.co/MiniMaxAI/MiniMax-H3/blob/main/docs/VIDEO_PROMPT_WRITING_GUIDE_base_en.md', title: 'MiniMax H3 – Video Prompt Writing Guide (T2VA / I2VA / FL2VA / L2VA)' },
      { url: 'https://huggingface.co/MiniMaxAI/MiniMax-H3', title: 'MiniMax H3 – model card (4–15 s, 24 i/s, stéréo 32 kHz)' },
    ],
    render: (i) => {
      const head = i.hasImage ? 'For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.' : '';
      const sections = sectionsFromSimpleIdea({
        idea: i.idea,
        style: i.style,
        cameraSentence: h3CameraSentence(i),
        dialogue: i.dialogue,
        dialogueLang: i.dialogueLang,
        hasImage: i.hasImage,
      });
      return { prompt: formatH3PromptWithHeader(sections, head) };
    },
  },
  {
    id: 'minimax-h3-wan2gp', label: 'MiniMax H3 Mini (Wan2GP / Pinokio)', order: 'References (si image) → Core Idea & timecodes [0s-3s] → Overall Soundscape & Non-Diegetic Music. Prompt Enhancer off, mode FG',
    why: 'Guide officiel MiniMax H3 (H3 Mini) & Wan2GP (2026-11-21) : 3 blocs, timecodes, voix off Voiceover (S1) <d>[Fr] …</d>, 2,5 mots/s, I2VA avec @image1 fully_preserved sans redécrire l’image. Dans Wan2GP : Prompt Enhancer désactivé, mode FG pour un prompt multi-blocs.',
    maxPromptChars: 7000, maxNegativeChars: 0, durations: { min: 4, max: 15 }, aspects: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'], audio: true, seed: false, checkedAt: '2026-11-21',
    sources: [
      { url: 'https://huggingface.co/MiniMaxAI/MiniMax-H3', title: 'MiniMax H3 – model card' },
    ],
    render: (i) => {
      const line = (i.dialogue ?? '').trim().replace(/^["«“\s]+|["»”\s]+$/g, '');
      const dur = i.durationSec && i.durationSec >= 4 ? i.durationSec : 10;
      const mid = Math.round(dur * 0.3);
      const mid2 = Math.round(dur * 0.7);
      const cam = i.camera === 'push_in' ? 'Push in with small amplitude at slow speed.' : i.camera === 'pull_out' ? 'Pull out with small amplitude at slow speed.' : i.camera === 'orbit' ? 'Arc shot moving slowly to the right.' : i.camera === 'static' ? 'Static shot.' : '';
      const prompt = composeH3MiniPrompt({
        mode: i.hasImage ? 'i2va' : 't2va',
        durationSec: dur,
        coreIdea: i.hasImage ? undefined : [i.style, i.idea].filter(Boolean).join('. '),
        imageRetention: 'fully_preserved',
        segments: [
          { startSec: 0, endSec: mid, visual: i.hasImage ? 'The subject comes to life from the first frame.' : i.idea, camera: cam, voiceover: line || undefined },
          { startSec: mid, endSec: mid2, visual: 'The motion continues with the same subject and lighting.', camera: cam || undefined },
          { startSec: mid2, endSec: dur, visual: 'The motion settles.', noOnScreenText: true },
        ],
        soundscape: 'Ambient sound matching the scene, synchronized with the visible action.',
        music: 'N/A',
      });
      return { prompt };
    },
  },
  {
    id: 'wan-3.0', label: 'Wan 3.0 (Alibaba)', order: 'Entité + Scène + Mouvement + Contrôle esthétique (lumière, plan, caméra) + Stylisation + Son (prose additive) | negative_prompt | seed | prompt_extend=false',
    why: 'Formule officielle Alibaba : Prompt = Entité + Scène + Mouvement + Contrôle esthétique + Stylisation, puis le son (voix = réplique + émotion + ton + débit + timbre + accent). « No background music. » évite une musique inventée. negative_prompt séparé (≤ 500), seed, prompt_extend coupé pour envoyer le texte tel quel.',
    maxPromptChars: 1500, maxNegativeChars: 500, durations: { min: 2, max: 30 }, aspects: ['16:9', '9:16', '1:1', '4:3', '3:4'], audio: true, seed: true, checkedAt: CHECKED,
    sources: [
      { url: 'https://www.alibabacloud.com/help/en/model-studio/text-to-video-prompt', title: 'Wan – text-to-video / image-to-video prompt guide' },
      { url: 'https://www.alibabacloud.com/help/en/model-studio/wan3-video-generation-guide', title: 'Wan 3.0 video generation guide' },
    ],
    render: (i, cam) => ({ prompt: join(i.idea, cam && `The camera performs a ${cam}`, i.style, i.dialogue ? `The character says, "${i.dialogue.trim()}" in a natural tone, at a moderate speed` : 'Ambient sound matching the action. No background music.'), params: { prompt_extend: false } }),
  },
  {
    id: 'wan-2.6', label: 'Wan 2.6 (Alibaba)', order: 'Sujet → Scène → Mouvement → Caméra → Style | negative_prompt | seed',
    why: 'Même structure que Wan 3.0, prompt limité à 1 500 caractères et negative_prompt à 500.',
    maxPromptChars: 1500, maxNegativeChars: 500, durations: { min: 2, max: 15 }, aspects: ['16:9', '9:16', '1:1', '4:3', '3:4'], audio: true, seed: true, checkedAt: CHECKED,
    sources: [{ url: 'https://www.alibabacloud.com/help/en/model-studio/text-to-video-prompt', title: 'Wan – prompt guide' }],
    render: (i, cam) => ({ prompt: sentence([i.idea.replace(/[.\s]+$/, ''), cam && `camera: ${cam}`, i.style].filter(Boolean).join(', ')), params: { prompt_extend: false } }),
  },
  {
    id: 'wan-2.2', label: 'Wan 2.2 (local / WanGP)', order: 'Sujet → Scène → Mouvement → Caméra → Style | negative prompt | seed',
    why: 'Modèle open source muet : prompt descriptif court, prompt négatif classique (flou, artefacts, texte) et seed pour reproduire un rendu.',
    maxPromptChars: 1500, maxNegativeChars: 500, durations: { min: 2, max: 5 }, aspects: ['16:9', '9:16'], audio: false, seed: true, checkedAt: CHECKED,
    sources: [{ url: 'https://huggingface.co/Wan-AI/Wan2.2-I2V-A14B', title: 'Wan2.2 I2V A14B (model card)' }],
    render: (i, cam) => ({ prompt: [i.idea.replace(/[.\s]+$/, ''), cam, i.style, 'high detail, natural motion'].filter(Boolean).join(', ') }),
  },
  {
    id: 'seedance-2.5', label: 'Seedance 2.5 (ByteDance)', order: 'Résumé en une phrase → Plan(s) détaillé(s) « Shot 1 » (visuel, caméra, action, dialogue, son) → Notes de cohérence',
    why: 'Le guide ByteDance demande un résumé (sujet + lieu + événement + style + caméra), puis un découpage en « Shot N » ou par horodatage, puis les éléments constants. Les seuls négatifs supportés concernent sous-titres et musique.',
    maxPromptChars: 5000, maxNegativeChars: 0, durations: { min: 4, max: 30 }, aspects: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], audio: true, seed: true, checkedAt: CHECKED,
    sources: [{ url: 'https://ai.byteplus.com/ark/region:ap-southeast-1/docs/seedance-2-5-prompt-guide', title: 'Dreamina Seedance 2.5 prompt guide (16/10/2026)' }],
    render: (i, cam) => ({
      prompt: [
        `Summary: ${join(i.idea.split(/(?<=[.!?])\s/)[0], i.style)}`,
        `Shot 1 (0-${i.durationSec ?? 5}s): ${join(cam && `Camera: ${cam}`, i.idea, i.dialogue && `Dialogue: "${i.dialogue.trim()}"`, 'Sound: ambient sound matching the action')}`,
        `Notes: keep the subject, wardrobe, lighting and setting consistent throughout.${/sous-titre|subtitle/i.test(i.negative ?? '') ? ' No subtitles.' : ''}${/musique|music|bgm/i.test(i.negative ?? '') ? ' No BGM.' : ''}`,
      ].join('\n'),
    }),
  },
  {
    id: 'ltx-2.5', label: 'LTX-2.5 (Lightricks)', order: 'T2V, un paragraphe au présent : Shot → Scene → Character → Action → Camera → Audio (voix off officielle). I2V : caméra, animation, effets, audio — ne pas redécrire l’image',
    why: 'Guide officiel LTX-2.5 (2026-11-21) : un paragraphe anglais au présent, 4–8 phrases, encodeur Gemma 4 12B (pas de tags 4k/masterpiece). T2V en 6 couches (Shot, Scene, Character, Action, Camera, Audio). I2V : ne pas redécrire l’image, seulement caméra, animation, effets et audio. Voix off : A calm French male voiceover speaking French, saying: "…". Wan2GP Advanced : Two Phases, CFG 5.0, Audio Guidance 7.0, Modality Guidance 3.0, Guidance Rescale 0.7, Sampler Euler.',
    maxPromptChars: 5000, maxNegativeChars: 0, durations: [6, 8, 10, 12, 14, 16, 18, 20], aspects: ['16:9', '9:16', '1:1', '3:2', '2:3'], audio: true, seed: true, checkedAt: '2026-11-21',
    sources: [
      { url: 'https://docs.ltx.io/api-documentation/implementation-guides/prompting-guide', title: 'LTX Prompting Guide (LTX-2.5, 6 couches T2V / 4 couches I2V)' },
      { url: 'https://docs.ltx.io/models/ltx-2-5/', title: 'LTX-2.5 – limites (durées 6–20 s, formats 16:9/9:16/1:1/3:2/2:3)' },
    ],
    render: (i, cam) => ltxRender(i, cam),
  },
  {
    id: 'ltx-2.3', label: 'LTX-2.3 (Lightricks)', order: 'Un seul paragraphe au présent : échelle de plan & genre → lumière → action chronologique + personnage → caméra relative au sujet → audio TOUJOURS décrit (ambiance + réplique entre guillemets)',
    why: 'Même syntaxe officielle que LTX-2.5 (un paragraphe au présent, 4–8 phrases, les 6 étapes dont l’audio toujours décrit, dialogue entre guillemets avec langue et delivery). Pas de tags ni de shot-list d’un autre moteur.',
    maxPromptChars: 5000, maxNegativeChars: 0, durations: { min: 2, max: 20 }, aspects: ['16:9', '9:16'], audio: true, seed: true, checkedAt: CHECKED,
    sources: [
      { url: 'https://docs.ltx.io/api-documentation/implementation-guides/prompting-guide', title: 'LTX Prompting Guide (6 étapes, audio)' },
      { url: 'https://docs.ltx.io/models/ltx-2-3/', title: 'LTX-2.3 (limites)' },
    ],
    render: (i, cam) => ltxRender(i, cam),
  },
  {
    id: 'agnes-video-2.5', label: 'Agnes Video 2.5', order: 'Sujet / décor → Action / changement → Caméra → Style visuel → Son / rythme → Cohérence',
    why: 'Ordre officiel Agnes (« Prompting Recommendations ») : sujet/décor, action, caméra, style, son/rythme, cohérence. Durée 4–12 s (paramètre seconds, chaîne), 6 formats, seed supporté. Avec image de départ : mode keyframe ; le mode reference nomme les médias via <Picture N>/<Audio N>/<Video N>.',
    maxPromptChars: 2000, maxNegativeChars: 0, durations: { min: 4, max: 12 }, aspects: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'], audio: true, seed: true, checkedAt: '2026-11-04',
    sources: [{ url: 'https://www.agnes-ai.com/en/docs/agnes-video-25', title: 'Agnes Video 2.5 – docs' }],
    render: (i, cam) => ({ prompt: join(i.idea, cam && cap(cam), i.style, i.dialogue ? `Dialogue: "${i.dialogue.trim()}"` : 'Natural ambient sound', 'Keep the subject consistent from start to end'), params: { mode: i.hasImage ? 'keyframe' : 'text' } }),
  },
  {
    id: 'pika-2.5', label: 'Pika 2.5', order: 'Texte seul : prose éditoriale (sujet, tenue, décor, ambiance, étalonnage, cadrage) + un seul mouvement caméra · Avec image : seulement le mouvement',
    why: 'Pika conseille une prose éditoriale précise en texte seul, et seulement le mouvement (sujet + caméra) avec une image. Un seul mouvement caméra avec son allure, micro-mouvements physiques. Clips muets : le son est retiré du prompt (bande-son via Pika Soundtrack). Texte seul = 5 s ; avec image = 5 ou 10 s.',
    maxPromptChars: 2000, maxNegativeChars: 0, durations: [5], durationsI2V: [5, 10], aspects: ['16:9', '9:16', '1:1', '4:5', '5:4'], audio: false, seed: false, checkedAt: '2026-11-04',
    sources: [
      { url: 'https://pika.art/learn/pika-2-5-prompt-guide', title: 'Pika 2.5: Prompt Guide' },
      { url: 'https://create.pika.art/apps/pika-2-5', title: 'Pika 2.5 (app : durées, Frames)' },
    ],
    render: (i, cam) => ({ prompt: join(i.idea, i.style, cam && `One camera move: ${cam}`) }),
  },
  {
    id: 'krea-video', label: 'Krea Video', order: 'Sujet → Action / changement pendant le clip → Décor → Caméra explicite → Lumière & style',
    why: 'Krea demande des descriptions de mouvement explicites (« camera pans left », « character walks smoothly »). Clips courts de 5 à 12 s. Krea est un hub : le modèle sous-jacent (Veo, Sora, Hailuo, Seedance, Kling, Wan…) se choisit dans Krea et détermine audio et capacités — ne pas présumer un rendu muet.',
    maxPromptChars: 2000, maxNegativeChars: 0, durations: { min: 5, max: 12 }, aspects: ['16:9', '9:16', '1:1'], audio: true, seed: false, checkedAt: '2026-11-04',
    sources: [{ url: 'https://www.krea.ai/docs/user-guide/features/video', title: 'Krea – Video generation' }],
    render: (i, cam) => ({ prompt: join(i.idea, cam && `Throughout the clip the camera performs a ${cam}`, i.style && `Lighting and style: ${i.style}`) }),
  },
  {
    id: 'sora-2', label: 'Sora 2 (OpenAI) — API arrêtée', order: 'Description en prose → Cinematography (cadrage, ambiance) → Actions en temps → Dialogue',
    why: 'Format « storyboard » du guide Sora 2 : prose puis blocs Cinematography / Actions / Dialogue. L’API Sora 2 a été arrêtée le 24/09/2026 ; gardé pour les prompts existants.',
    maxPromptChars: 4000, maxNegativeChars: 0, durations: [4, 8, 12, 16, 20], aspects: ['16:9', '9:16'], audio: true, seed: false, retired: 'API Sora 2 arrêtée le 24/09/2026 (OpenAI).', checkedAt: '2026-11-04',
    sources: [
      { url: 'https://developers.openai.com/cookbook/examples/sora/sora2_prompting_guide', title: 'Sora 2 Prompting Guide (mars 2026)' },
      { url: 'https://developers.openai.com/api/docs/guides/video-generation', title: 'Video generation with Sora (arrêt 24/09/2026)' },
    ],
    render: (i, cam) => ({
      prompt: [
        sentence(i.idea),
        `Cinematography:\nCamera shot: ${cam || 'medium shot, eye level'}\nMood: ${i.style || 'cinematic, natural'}`,
        'Actions:\n- the action unfolds in one clear beat',
        i.dialogue ? `Dialogue:\n- "${i.dialogue.trim()}"` : '',
      ].filter(Boolean).join('\n\n'),
    }),
  },
];

export const DEFAULT_FORMAT_ID = 'veo-3.1';

export function getVideoPromptFormat(id?: string | null): ModelFormat {
  return VIDEO_PROMPT_FORMATS.find((f) => f.id === id) ?? VIDEO_PROMPT_FORMATS.find((f) => f.id === DEFAULT_FORMAT_ID)!;
}

export function allowedDurations(f: ModelFormat): number[] {
  if (Array.isArray(f.durations)) return f.durations;
  const out: number[] = [];
  for (let s = f.durations.min; s <= f.durations.max; s++) out.push(s);
  return out;
}

/** Durées valides selon le mode : image→vidéo peut autoriser plus que texte→vidéo (Pika). */
export function allowedDurationsFor(f: ModelFormat, hasImage?: boolean): number[] {
  if (hasImage && f.durationsI2V) return f.durationsI2V;
  return allowedDurations(f);
}

const NEGATION = /\b(no|not|don't|do not|without|never)\b|\b(pas de|sans|aucun|jamais)\b/i;

/** Construit le prompt calibré pour un modèle, avec paramètres et avertissements. */
export function buildModelPrompt(modelId: string, input: FormatInput): FormatResult {
  const f = getVideoPromptFormat(modelId);
  const warnings: string[] = [];
  const idea = (input.idea ?? '').trim();
  if (!idea) warnings.push('Décris ton idée (sujet + action) pour obtenir un prompt.');
  if (f.retired) warnings.push(f.retired);
  const cam = camPhrase(input);
  const { prompt, params = {} } = f.render({ ...input, idea }, cam);

  const all: Record<string, string | number | boolean | object> = {};
  const durs = allowedDurationsFor(f, input.hasImage);
  if (input.durationSec != null) {
    if (!durs.includes(input.durationSec)) {
      const nearest = durs.reduce((a, b) => (Math.abs(b - input.durationSec!) < Math.abs(a - input.durationSec!) ? b : a));
      warnings.push(`Durée ${input.durationSec} s non prise en charge par ${f.label} (valeurs : ${Array.isArray(f.durations) ? durs.join(', ') : `${durs[0]}–${durs[durs.length - 1]}`} s) : ${nearest} s retenu.`);
      all.duration = nearest;
    } else all.duration = input.durationSec;
  }
  if (input.aspect) {
    if (!f.aspects.includes(input.aspect)) {
      warnings.push(`Format ${input.aspect} non pris en charge par ${f.label} (${f.aspects.join(', ')}) : ${f.aspects[0]} retenu.`);
      all.aspect_ratio = f.aspects[0];
    } else all.aspect_ratio = input.aspect;
  }
  if (input.seed != null && Number.isFinite(input.seed)) {
    if (f.seed) all.seed = Math.max(0, Math.min(2147483647, Math.round(input.seed)));
    else warnings.push(`${f.label} n’expose pas de seed : le rendu ne sera pas reproductible.`);
  }
  Object.assign(all, params);
  // Agnes : l'API officielle nomme la durée `seconds` (chaîne), pas `duration`.
  if (f.id === 'agnes-video-2.5' && all.duration != null) { all.seconds = String(all.duration); delete all.duration; }

  let negativePrompt: string | undefined;
  const neg = (input.negative ?? '').trim();
  if (neg) {
    if (f.maxNegativeChars > 0) {
      negativePrompt = neg.slice(0, f.maxNegativeChars);
      if (neg.length > f.maxNegativeChars) warnings.push(`Prompt négatif trop long : ${neg.length}/${f.maxNegativeChars} caractères, tronqué.`);
    } else if (f.id !== 'seedance-2.5' && f.id !== 'gemini-omni-flash') {
      warnings.push(`${f.label} ne prend pas de prompt négatif : décris plutôt ce que tu veux voir (ex. « ciel dégagé » au lieu de « pas de nuages »).`);
    }
  }
  if (f.id === 'runway-gen-4.5' || f.id === 'luma-ray3') {
    if (NEGATION.test(idea)) warnings.push(`${f.label} interprète mal les négations (« no », « sans »…) : reformule en positif.`);
  }
  if (input.dialogue?.trim() && !f.audio) warnings.push(`${f.label} génère une vidéo muette : le dialogue est ignoré.`);
  if (prompt.length > f.maxPromptChars) warnings.push(`Prompt trop long : ${prompt.length}/${f.maxPromptChars} caractères pour ${f.label}.`);
  if (f.id === 'veo-3.1' && /[àâçéèêëîïôûùüÿœ]/i.test(idea)) warnings.push('Veo 3.1 est documenté en anglais : écris l’idée en anglais pour un meilleur respect du prompt.');

  return { modelId: f.id, prompt, negativePrompt, params: all, warnings, why: f.why };
}

/** Bloc à copier : prompt + négatif + paramètres. */
export function formatForCopy(r: FormatResult): string {
  const lines = [r.prompt];
  if (r.negativePrompt) lines.push('', `Negative prompt: ${r.negativePrompt}`);
  const p = Object.entries(r.params);
  if (p.length) lines.push('', `Paramètres : ${p.map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ')}`);
  return lines.join('\n');
}
