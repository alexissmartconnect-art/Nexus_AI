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
  seed?: number | null;
  hasImage?: boolean;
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
    id: 'veo-3.1', label: 'Veo 3.1 (Google)', order: 'Cinématographie → Sujet → Action → Contexte → Style & ambiance → Audio (dialogue entre guillemets, SFX, ambiance)',
    why: 'Google recommande la formule [Cinematography] + [Subject] + [Action] + [Context] + [Style & Ambiance], le dialogue entre guillemets et des lignes « SFX: » / « Ambient noise: ». Prompt en anglais.',
    maxPromptChars: 4000, maxNegativeChars: 1000, durations: [4, 6, 8], aspects: ['16:9', '9:16'], audio: true, seed: true, checkedAt: CHECKED,
    sources: [
      { url: 'https://cloud.google.com/blog/products/ai-machine-learning/ultimate-prompting-guide-for-veo-3-1', title: 'Ultimate prompting guide for Veo 3.1 (15/10/2025)' },
      { url: 'https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/veo/3-1-generate', title: 'Veo 3.1 – spécifications (durées 4/6/8 s, 16:9 et 9:16)' },
    ],
    render: (i, cam) => ({
      prompt: [
        join(cam && cap(cam), i.idea, i.style),
        i.dialogue ? `Dialogue: the character says, "${i.dialogue.trim()}"` : '',
        'SFX: sounds that match the on-screen action. Ambient noise: the natural soundscape of the location.',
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
    render: (i, cam) => ({ prompt: [`Subject & action: ${sentence(i.idea)}`, cam && `Camera: ${sentence(cap(cam))}`, i.style && `Look: ${sentence(i.style)}`, `Audio: ${i.dialogue ? `the character says, "${i.dialogue.trim()}"; ` : ''}natural stereo ambience matching the scene.`].filter(Boolean).join('\n') }),
  },
  {
    id: 'kling-3.0', label: 'Kling 3.0', order: 'Sujet + action → Décor → Caméra → Lumière & style → Son / dialogue',
    why: 'Même structure que Kling 4.0, plafond 15 s par plan ; pas de prompt négatif sur les versions 2.6 et suivantes.',
    maxPromptChars: 2500, maxNegativeChars: 0, durations: { min: 3, max: 15 }, aspects: ['16:9', '9:16', '1:1'], audio: true, seed: false, checkedAt: CHECKED,
    sources: [{ url: 'https://kling.ai/document-api/guides/capability-map/video.md', title: 'Kling capability map (20/10/2026)' }],
    render: (i, cam) => ({ prompt: `Shot 1: ${join(i.idea, cam && `Camera: ${cam}`, i.style, i.dialogue && `The character says: "${i.dialogue.trim()}"`)}` }),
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
    id: 'runway-gen-4.5', label: 'Runway Gen-4.5', order: 'Mouvement du sujet → Mouvement caméra → Mouvement de scène → Style (phrases simples, positives)',
    why: 'Runway conseille un prompt court centré sur le mouvement, en phrases positives : la négation n’est pas supportée et peut produire l’inverse. Avec une image, ne pas redécrire ce qu’elle montre.',
    maxPromptChars: 1000, maxNegativeChars: 0, durations: { min: 2, max: 10 }, aspects: ['16:9', '9:16'], audio: false, seed: true, checkedAt: CHECKED,
    sources: [{ url: 'https://help.runwayml.com/hc/en-us/articles/39789879462419-Gen-4-Video-Prompting-Guide', title: 'Gen-4 Video Prompting Guide' }],
    render: (i, cam) => ({ prompt: join(i.idea, cam && (i.camera === 'static' ? 'The camera remains still' : `The camera moves in a ${cam}`), i.style) }),
  },
  {
    id: 'luma-ray3', label: 'Luma Ray3', order: 'Caméra en tête → Sujet en pleine action → Décor → Mouvement secondaire → Lumière / ambiance',
    why: 'Luma place la caméra au début (le modèle privilégie le début du prompt), un seul mouvement par plan, des verbes d’action en cours et des formulations positives.',
    maxPromptChars: 2000, maxNegativeChars: 0, durations: [5, 10], aspects: ['9:16', '3:4', '1:1', '4:3', '16:9', '21:9'], audio: false, seed: false, checkedAt: CHECKED,
    sources: [
      { url: 'https://lumalabs.ai/learning-center/articles/luma-video-models-field-guide', title: 'Luma Video Models Field Guide' },
      { url: 'https://lumalabs.ai/news/ai-camera-movement-prompts', title: 'AI Camera Movement Prompts' },
    ],
    render: (i, cam) => ({ prompt: join(cam && cap(cam), i.idea, i.style) }),
  },
  {
    id: 'minimax-h3', label: 'MiniMax H3 / Hailuo', order: 'Description de scène + commandes caméra entre crochets [Push in], plusieurs mouvements simultanés dans un même crochet',
    why: 'MiniMax lit les mouvements caméra comme des commandes entre crochets dans le texte ([Pan left], [Push in]) ; les mouvements successifs suivent l’ordre du prompt.',
    maxPromptChars: 2000, maxNegativeChars: 0, durations: { min: 4, max: 15 }, aspects: ['16:9', '9:16'], audio: true, seed: false, checkedAt: CHECKED,
    sources: [
      { url: 'https://platform.minimax.io/docs/api-reference/video-generation-t2v', title: 'MiniMax Text-to-Video API (commandes caméra)' },
      { url: 'https://platform.minimax.io/docs/guides/video-generation', title: 'MiniMax video generation guide' },
    ],
    render: (i) => {
      const c = CAMERA_MOVES.find((m) => m.id === i.camera);
      const tag = c?.h3 ? `[${c.h3}] ` : '';
      return { prompt: `${tag}${join(i.idea, i.style, i.dialogue && `The character says: "${i.dialogue.trim()}"`)}` };
    },
  },
  {
    id: 'wan-3.0', label: 'Wan 3.0 (Alibaba)', order: 'Sujet → Scène → Mouvement → Caméra → Esthétique / style | negative_prompt | seed | prompt_extend=false',
    why: 'Alibaba sépare le prompt du negative_prompt (≤ 500 caractères) et fournit seed + prompt_extend ; prompt_extend est coupé pour que le texte calibré soit envoyé tel quel.',
    maxPromptChars: 1500, maxNegativeChars: 500, durations: { min: 2, max: 30 }, aspects: ['16:9', '9:16', '1:1', '4:3', '3:4'], audio: true, seed: true, checkedAt: CHECKED,
    sources: [
      { url: 'https://www.alibabacloud.com/help/en/model-studio/text-to-video-prompt', title: 'Wan – text-to-video / image-to-video prompt guide' },
      { url: 'https://www.alibabacloud.com/help/en/model-studio/wan3-video-generation-guide', title: 'Wan 3.0 video generation guide' },
    ],
    render: (i, cam) => ({ prompt: [`Subject and motion: ${sentence(i.idea)}`, cam && `Camera: ${sentence(cam)}`, i.style && `Aesthetics: ${sentence(i.style)}`, i.dialogue ? `Audio: the character says, "${i.dialogue.trim()}"` : 'Audio: ambient sound and effects matching the action.'].filter(Boolean).join('\n'), params: { prompt_extend: false } }),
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
    id: 'ltx-2.3', label: 'LTX-2.3 (Lightricks)', order: 'Un seul paragraphe au présent : plan & genre → lumière / palette → action chronologique → caméra → son',
    why: 'LTX recommande un paragraphe fluide de 4 à 8 phrases au présent, l’action décrite dans l’ordre, la caméra relative au sujet et le son (ambiance, dialogue entre guillemets).',
    maxPromptChars: 5000, maxNegativeChars: 0, durations: { min: 2, max: 20 }, aspects: ['16:9', '9:16'], audio: true, seed: true, checkedAt: CHECKED,
    sources: [
      { url: 'https://docs.ltx.io/api-documentation/implementation-guides/prompting-guide', title: 'LTX Prompting Guide' },
      { url: 'https://docs.ltx.io/models/ltx-2-3/', title: 'LTX-2.3 (limites)' },
    ],
    render: (i, cam) => ({ prompt: join(i.style && `A ${i.style} shot`, i.idea, cam && `The camera performs a ${cam}`, i.dialogue ? `The character says, "${i.dialogue.trim()}"` : 'Natural ambient sound accompanies the action') }),
  },
  {
    id: 'agnes-video-2.5', label: 'Agnes Video 2.5', order: 'Sujet / décor → Action / changement → Caméra → Style visuel → Son / rythme → Cohérence',
    why: 'La doc Agnes donne cet ordre précis ; durée 4 à 12 s et format en paramètres (seconds, aspect_ratio).',
    maxPromptChars: 2000, maxNegativeChars: 0, durations: { min: 4, max: 12 }, aspects: ['16:9', '9:16', '1:1'], audio: true, seed: false, checkedAt: CHECKED,
    sources: [{ url: 'https://www.agnes-ai.com/en/docs/agnes-video-25', title: 'Agnes Video 2.5 – docs' }],
    render: (i, cam) => ({ prompt: join(i.idea, cam && cap(cam), i.style, i.dialogue ? `Dialogue: "${i.dialogue.trim()}"` : 'Natural ambient sound', 'Keep the subject consistent from start to end'), params: { mode: i.hasImage ? 'keyframe' : 'text' } }),
  },
  {
    id: 'pika-2.5', label: 'Pika 2.5', order: 'Texte seul : prose éditoriale (sujet, tenue, décor, ambiance, étalonnage, cadrage) + un seul mouvement caméra · Avec image : seulement le mouvement',
    why: 'Pika conseille un seul mouvement caméra avec son allure, des micro-mouvements physiques, et rend des clips muets de 5 ou 10 s : le son est retiré du prompt.',
    maxPromptChars: 2000, maxNegativeChars: 0, durations: [5, 10], aspects: ['16:9', '9:16', '1:1', '4:5', '5:4'], audio: false, seed: false, checkedAt: CHECKED,
    sources: [{ url: 'https://pika.art/learn/pika-2-5-prompt-guide', title: 'Pika 2.5: Prompt Guide' }],
    render: (i, cam) => ({ prompt: join(i.idea, i.style, cam && `One camera move: ${cam}`) }),
  },
  {
    id: 'krea-video', label: 'Krea Video', order: 'Sujet → Action / changement pendant le clip → Décor → Caméra explicite → Lumière & style',
    why: 'Krea demande de décrire explicitement le mouvement et la caméra, plus décor, lumière, ambiance et style ; le modèle sous-jacent (Seedance, Kling, Wan…) se choisit dans Krea.',
    maxPromptChars: 2000, maxNegativeChars: 0, durations: { min: 4, max: 10 }, aspects: ['16:9', '9:16', '1:1'], audio: false, seed: false, checkedAt: CHECKED,
    sources: [{ url: 'https://www.krea.ai/docs/user-guide/features/video', title: 'Krea – Video generation' }],
    render: (i, cam) => ({ prompt: join(i.idea, cam && `Throughout the clip the camera performs a ${cam}`, i.style && `Lighting and style: ${i.style}`) }),
  },
  {
    id: 'sora-2', label: 'Sora 2 (OpenAI) — API arrêtée', order: 'Description en prose → Cinematography (cadrage, ambiance) → Actions en temps → Dialogue',
    why: 'Format « storyboard » du guide Sora 2 : prose puis blocs Cinematography / Actions / Dialogue. L’API Sora 2 a été arrêtée le 24/09/2026 ; gardé pour les prompts existants.',
    maxPromptChars: 4000, maxNegativeChars: 0, durations: [4, 8, 12, 16, 20], aspects: ['16:9', '9:16'], audio: true, seed: false, retired: 'API Sora 2 arrêtée le 24/09/2026 (OpenAI).', checkedAt: CHECKED,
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
  const durs = allowedDurations(f);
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

  let negativePrompt: string | undefined;
  const neg = (input.negative ?? '').trim();
  if (neg) {
    if (f.maxNegativeChars > 0) {
      negativePrompt = neg.slice(0, f.maxNegativeChars);
      if (neg.length > f.maxNegativeChars) warnings.push(`Prompt négatif trop long : ${neg.length}/${f.maxNegativeChars} caractères, tronqué.`);
    } else if (f.id !== 'seedance-2.5') {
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
