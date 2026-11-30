/**
 * Limites des modèles vidéo cibles du générateur de prompt cinématographique.
 * Une ligne par modèle, chacune avec sa source officielle et la date de vérification.
 * maxShotSec = durée max d'une génération (un plan) ; maxShots / maxStorySec = plafond retenu pour le mode histoire
 * (chaque plan = une génération, montage ensuite).
 */
export interface VideoModelLimits {
  id: string;
  label: string;
  minShotSec: number;
  maxShotSec: number;
  maxShots: number;
  maxStorySec: number;
  /** Son natif (ambiance + musique) généré avec l'image. */
  audio: boolean;
  /** Dialogue parlé synchronisé aux lèvres. */
  dialogue: boolean;
  imageToVideo: boolean;
  resolutions: string;
  aspects: string;
  notes?: string;
  source: string;
  checkedAt: string;
}

const CHECKED = '2026-10-29';

export const VIDEO_MODEL_LIMITS: readonly VideoModelLimits[] = [
  { id: 'ltx-2.5', label: 'LTX-2.5 (Lightricks)', minShotSec: 6, maxShotSec: 20, maxShots: 4, maxStorySec: 60, audio: true, dialogue: true, imageToVideo: true, resolutions: '720p–4K (Fast : 6–20 s en 720p/1080p 24/25 i/s, 6/8/10 s sinon ; Pro : 6/8/10 s)', aspects: '16:9, 9:16, 1:1, 3:2, 2:3', notes: 'multi-plans natif (2–4 plans) ; son natif, generate_audio:false pour le muet ; durée automatique possible (duration:null)', source: 'https://docs.ltx.io/models/ltx-2-5/', checkedAt: '2026-11-04' },
  { id: 'ltx-2.3', label: 'LTX-2.3 (Lightricks)', minShotSec: 2, maxShotSec: 20, maxShots: 6, maxStorySec: 60, audio: true, dialogue: true, imageToVideo: true, resolutions: '720p–4K (20 s max en 720p/1080p Fast, 10 s en 1440p/4K ou Pro)', aspects: '16:9, 9:16', notes: '24/25 ou 48/50 i/s, côtés multiples de 32 ; même syntaxe de prompt que LTX-2.5 (un paragraphe au présent)', source: 'https://docs.ltx.io/models/ltx-2-3/', checkedAt: CHECKED },
  { id: 'veo-3.1', label: 'Veo 3.1 (Google)', minShotSec: 4, maxShotSec: 8, maxShots: 8, maxStorySec: 60, audio: true, dialogue: true, imageToVideo: true, resolutions: '720p, 1080p, 4K (1080p/4K = 8 s)', aspects: '16:9, 9:16', notes: 'durées 4, 6 ou 8 s ; prompt en anglais conseillé ; via Vertex AI (preview Gemini API arrêtée le 22/10/2026)', source: 'https://cloud.google.com/vertex-ai/generative-ai/docs/models/veo/3-1-generate', checkedAt: CHECKED },
  { id: 'gemini-omni-flash', label: 'Gemini Omni Flash (Google)', minShotSec: 3, maxShotSec: 15, maxShots: 6, maxStorySec: 60, audio: true, dialogue: true, imageToVideo: true, resolutions: '360p, 720p (défaut), 1080p et 4K suréchantillonnés', aspects: '16:9, 9:16', notes: 'gemini-omni-1.2-flash : son natif ; 3–10 s avec première + dernière image ; jusqu’à 6 images de référence ; remplaçant de Veo dans l’API Gemini', source: 'https://ai.google.dev/gemini-api/docs/omni', checkedAt: '2026-11-30' },
  { id: 'kling-4.0', label: 'Kling 4.0', minShotSec: 3, maxShotSec: 30, maxShots: 4, maxStorySec: 120, audio: true, dialogue: true, imageToVideo: true, resolutions: '720p, 1080p (4K annoncée)', aspects: '16:9, 9:16, 1:1, 21:9, adaptatif', notes: 'stéréo, lip-sync ; prompt jusqu’à 26 000 caractères', source: 'https://kling.ai/document-api/updates/api.md (28/10/2026)', checkedAt: CHECKED },
  { id: 'kling-3.0', label: 'Kling 3.0', minShotSec: 3, maxShotSec: 15, maxShots: 6, maxStorySec: 90, audio: true, dialogue: true, imageToVideo: true, resolutions: '720p, 1080p, 4K', aspects: '16:9, 9:16, 1:1', notes: 'multi-plans natif', source: 'https://kling.ai/document-api/guides/capability-map/video.md (20/10/2026)', checkedAt: CHECKED },
  { id: 'wan-3.0', label: 'Wan 3.0 (Alibaba)', minShotSec: 2, maxShotSec: 30, maxShots: 4, maxStorySec: 120, audio: true, dialogue: true, imageToVideo: true, resolutions: '720p, 1080p', aspects: '16:9, 9:16, 1:1, 4:3, 3:4', notes: '30 i/s ; dialogue, musique et bruitages natifs', source: 'https://www.alibabacloud.com/help/en/model-studio/wan3-video-generation-guide', checkedAt: CHECKED },
  { id: 'wan-2.6', label: 'Wan 2.6 (Alibaba)', minShotSec: 2, maxShotSec: 15, maxShots: 6, maxStorySec: 90, audio: true, dialogue: true, imageToVideo: true, resolutions: '720p, 1080p', aspects: '16:9, 9:16, 1:1, 4:3, 3:4', notes: 'prompt ≤ 1 500 caractères', source: 'https://www.alibabacloud.com/help/en/model-studio/text-to-video-guide (27/10/2026)', checkedAt: CHECKED },
  { id: 'wan-2.2', label: 'Wan 2.2 (open source, WanGP)', minShotSec: 2, maxShotSec: 5, maxShots: 8, maxStorySec: 40, audio: false, dialogue: false, imageToVideo: true, resolutions: '480p, 720p', aspects: '16:9, 9:16', notes: 'muet, 16–24 i/s en local', source: 'https://huggingface.co/Wan-AI/Wan2.2-I2V-A14B', checkedAt: CHECKED },
  { id: 'seedance-2.5', label: 'Seedance 2.5 (ByteDance)', minShotSec: 4, maxShotSec: 30, maxShots: 4, maxStorySec: 120, audio: true, dialogue: true, imageToVideo: true, resolutions: '720p, 1080p, 2K', aspects: '16:9, 9:16, 1:1, 4:3, 3:4, 21:9', notes: 'lip-sync multilingue', source: 'https://replicate.com/bytedance/seedance-2.5 (sortie 31/07/2026)', checkedAt: CHECKED },
  { id: 'minimax-h3', label: 'MiniMax H3 (Hailuo)', minShotSec: 4, maxShotSec: 15, maxShots: 6, maxStorySec: 90, audio: true, dialogue: true, imageToVideo: true, resolutions: '768p par défaut (2K via H3-Regenerate-2K)', aspects: '21:9, 16:9, 4:3, 1:1, 3:4, 9:16', notes: '24 i/s, stéréo 32 kHz ; 11 langues de dialogue stables ; FL2VA (0/1/2 images) et Ref2VA (≤9 images, ≤3 vidéos, ≤3 audios)', source: 'https://huggingface.co/MiniMaxAI/MiniMax-H3', checkedAt: '2026-11-04' },
  { id: 'runway-gen-4.5', label: 'Runway Gen-4.5', minShotSec: 2, maxShotSec: 10, maxShots: 8, maxStorySec: 60, audio: false, dialogue: false, imageToVideo: true, resolutions: '720p', aspects: '16:9, 9:16 (API)', notes: 'muet ; prompt ≤ 1 000 caractères ; I2V : caméra en tête (« The camera [motion] as the subject [action] »)', source: 'https://docs.dev.runwayml.com/api-details/changelog/ (10/02/2026) ; https://help.runwayml.com/hc/en-us/articles/48324313115155-Image-to-Video-Prompting-Guide', checkedAt: '2026-11-04' },
];

export const DEFAULT_VIDEO_MODEL_ID = 'ltx-2.5';

export function getVideoModelLimits(id?: string | null): VideoModelLimits {
  return VIDEO_MODEL_LIMITS.find((m) => m.id === id) ?? VIDEO_MODEL_LIMITS.find((m) => m.id === DEFAULT_VIDEO_MODEL_ID)!;
}

export function clampShotSeconds(m: VideoModelLimits, sec: number): number {
  return Math.min(m.maxShotSec, Math.max(m.minShotSec, Math.round(sec)));
}

/** Nombre de plans du mode histoire : borné par maxShots et par la durée totale (plans au minimum de durée). */
export function clampShotCount(m: VideoModelLimits, n: number): number {
  const byTotal = Math.max(2, Math.floor(m.maxStorySec / m.minShotSec));
  return Math.max(2, Math.min(Math.round(n), m.maxShots, byTotal));
}

/** Ligne courte affichée sous la liste déroulante. */
export function videoModelLimitsLine(m: VideoModelLimits): string {
  const sound = m.dialogue ? 'son + dialogue' : m.audio ? 'son, sans dialogue' : 'muet';
  return `${m.minShotSec}–${m.maxShotSec} s/plan · ${m.maxShots} plans max · ${sound} · image ${m.imageToVideo ? 'oui' : 'non'} · ${m.resolutions.split(' (')[0]} · ${m.aspects.split(' (')[0]}`;
}

/** Contraintes à ajouter à l'instruction système. */
export function videoModelConstraintText(m: VideoModelLimits, story: boolean, shots?: number): string {
  return [
    `Modèle cible : ${m.label}.`,
    `- Durée de chaque plan : entre ${m.minShotSec} et ${m.maxShotSec} secondes ; indique-la en secondes dans la description (ex. « ${Math.min(m.maxShotSec, 6)} s »).`,
    story ? `- Durée totale de l'histoire : ${m.maxStorySec} secondes au plus.` : '',
    story && shots ? `- Nombre de plans : exactement ${shots}.` : '',
    !m.audio ? '- Ce modèle est MUET : aucun dialogue, aucune ambiance sonore, aucune musique ; tout se raconte par l\'image.' : !m.dialogue ? '- Pas de dialogue parlé (le modèle ne fait pas de lip-sync).' : '',
    `- Format d'image : ${m.aspects} ; résolution : ${m.resolutions}.`,
    m.notes ? `- À noter : ${m.notes}.` : '',
  ].filter(Boolean).join('\n');
}

const choiceKey = (userKey?: string | null) => `nexus.cinematicVideoModel:${userKey || 'anon'}`;

export function loadVideoModelChoice(userKey?: string | null): string {
  try {
    return getVideoModelLimits(typeof localStorage === 'undefined' ? null : localStorage.getItem(choiceKey(userKey))).id;
  } catch {
    return DEFAULT_VIDEO_MODEL_ID;
  }
}

export function saveVideoModelChoice(userKey: string | null | undefined, id: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(choiceKey(userKey), id);
  } catch { /* stockage indisponible */ }
}
