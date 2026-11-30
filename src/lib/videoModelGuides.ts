/**
 * Guides de prompt OFFICIELS par modèle vidéo (une fiche par id de videoModelLimits).
 * Chaque fiche résume la doc de l'éditeur : structure et ordre recommandés, longueur, mots-clés,
 * prompt négatif, syntaxe du dialogue/son, conseils image → vidéo. Source + date de vérification par fiche.
 */
import { VIDEO_MODEL_LIMITS, type VideoModelLimits } from './videoModelLimits';

export interface VideoModelGuide {
  id: string;
  /** Ordre recommandé des éléments du prompt. */
  structure: string;
  /** Longueur conseillée (lisible) + plafond en caractères pour le validateur. */
  length: string;
  maxChars: number;
  keywords: string;
  /** Prompt négatif : 'field' = champ séparé, 'inline' = dans le prompt, 'none' = à éviter. */
  negative: 'field' | 'inline' | 'none';
  negativeTip: string;
  dialogue: string;
  /** Conseils quand une image de référence est fournie (image → vidéo). */
  imageToVideo: string;
  /** Format multi-plans natif. */
  multiShot: string;
  /** Interdire les guillemets (Veo : sinon texte incrusté). */
  noQuotes?: boolean;
  /** Formulation positive obligatoire (Runway). */
  positiveOnly?: boolean;
  source: string;
  checkedAt: string;
}

const CHECKED = '2026-10-30';

const LTX: Omit<VideoModelGuide, 'id'> = {
  structure: 'Un seul paragraphe fluide, en anglais au présent, 4 à 8 phrases : 1) Shot (plan et objectif), 2) Scene (décor, lumière, couleurs, atmosphère), 3) Character (âge, coiffure, vêtements, posture), 4) Action (mouvements visibles, pas d’émotions abstraites), 5) Camera (trajectoire et point d’arrêt), 6) audio (ambiance, bruitages, voix off). Encodeur Gemma 4 12B : pas de tags 4k / masterpiece / (word:1.3).',
  length: '4 à 8 phrases pour un plan simple ; plus long pour une vidéo longue (prompt court = vidéo vide).',
  maxChars: 2500,
  keywords: 'slow dolly in, handheld tracking, shallow depth of field, close-up, wide shot ; éviter états internes (« triste »), texte/logos, physique chaotique, éclairages contradictoires.',
  negative: 'field',
  negativeTip: 'Champ négatif séparé dans LTX Studio/ComfyUI ; dans le prompt, ne décrire que ce qu’on veut voir.',
  dialogue: 'Répliques entre guillemets. Voix off officielle LTX-2.5 : A calm French male voiceover speaking French, saying: "Votre texte exact." Tout son non décrit est inventé aléatoirement.',
  imageToVideo: 'Ne pas redécrire ce qui est déjà visible sur l’image : décrire le mouvement, la caméra, l’évolution et le son.',
  multiShot: 'Un paragraphe chronologique ; les coupes sont décrites en prose (« cut to a close-up of… »), pas de liste de plans.',
  source: 'https://docs.ltx.io/api-documentation/implementation-guides/prompting-guide ; https://ltx.io/blog/ltx-2-3-prompt-guide',
  checkedAt: CHECKED,
};

const LTX25: Omit<VideoModelGuide, 'id'> = {
  ...LTX,
  length: '4 à 8 phrases pour un plan simple ; longueur adaptée à la complexité (pas de remplissage). Multi-plans : 2–4 plans dans un seul paragraphe chronologique.',
  keywords: 'slow dolly in, medium full shot, 35mm lens ; éviter tags Stable Diffusion, textes longs à l’écran (un mot ou un chiffre massif : « 98% », « TURING »).',
  multiShot: 'Multi-plans natif (2.5) : 2–4 plans reliés par des coupes nommées en prose (« A hard cut transitions to… »), recadrage et ré-identification des sujets à chaque coupe, continuité audio précisée. Pas de liste de plans ni de sluglines. Wan2GP : modes G/PG/W/PW ; balises #, macros, [/new_shot], [/duration=10], [/overlap=16]. Advanced : Two Phases, CFG 5.0, Audio Guidance 7.0, Modality Guidance 3.0, Guidance Rescale 0.7, Sampler Euler.',
  source: 'https://docs.ltx.io/api-documentation/implementation-guides/prompting-guide ; https://ltx.io/blog/ltx-2-5-prompt-guide',
  checkedAt: '2026-11-21',
};

const VEO: Omit<VideoModelGuide, 'id'> = {
  structure: '[Cinématographie] + [Sujet] + [Action] + [Contexte] + [Style & ambiance], puis le son en phrases séparées.',
  length: 'Clair et précis, 3 à 6 phrases (≈ 100–150 mots).',
  maxChars: 1800,
  keywords: 'medium shot, low-angle close-up, dolly shot, aerial view, shallow depth of field, macro lens, warm tones, film grain.',
  negative: 'field',
  negativeTip: 'Paramètre negativePrompt : lister ce qu’on ne veut pas (« wall, frame ») sans « no » ni « don’t ».',
  dialogue: 'Locuteur + « says: » + réplique SANS guillemets (sinon texte incrusté), ex. « The detective says: Your story has holes. » Son : « SFX: … », « Ambient noise: … ».',
  imageToVideo: 'L’image sert de première image : décrire l’action, la caméra et le son, rester cohérent avec le sujet et la lumière de l’image.',
  multiShot: 'Un clip = un plan (4, 6 ou 8 s) ; enchaîner plusieurs générations en répétant personnage, décor et style.',
  noQuotes: true,
  source: 'https://docs.cloud.google.com/vertex-ai/generative-ai/docs/video/best-practice ; https://cloud.google.com/blog/products/ai-machine-learning/ultimate-prompting-guide-for-veo-3-1',
  checkedAt: CHECKED,
};

const GEMINI_OMNI: Omit<VideoModelGuide, 'id'> = {
  ...VEO,
  dialogue: 'Répliques entre guillemets attribuées au locuteur (« "This must be the key," he murmured. ») ; son décrit explicitement (SFX, ambiance).',
  noQuotes: false,
  multiShot: 'Sans consigne, Omni enchaîne plusieurs plans : écrire « single continuous shot, no scene cuts » pour un plan unique, ou minuter les plans ([0-5s] …, [5-10s] …). 3–15 s par clip.',
  negative: 'inline',
  negativeTip: 'Pas de prompt négatif séparé : écrire les interdits dans le prompt (« No dialogue », « Do not show text »).',
  source: 'https://ai.google.dev/gemini-api/docs/omni#prompt-guide',
  checkedAt: '2026-11-30',
};

const KLING: Omit<VideoModelGuide, 'id'> = {
  structure: 'Décor, personnages et style d’abord, puis l’action ; caméra et cadrage pour chaque temps fort ; dialogue rattaché au personnage qui parle.',
  length: '≤ 2 500 caractères conseillés (max 3 072) ; 512 caractères max par plan en multi-plans.',
  maxChars: 2500,
  keywords: 'close-up, profile shot, low-angle, over-the-shoulder, tracking, handheld, shot-reverse-shot, voice-over.',
  negative: 'inline',
  negativeTip: 'Le champ prompt accepte descriptions positives et négatives ; préférer décrire ce qu’on veut.',
  dialogue: 'Nommer le locuteur et attacher la réplique entre guillemets : « Anna says "Hello". » ; accent/langue possibles.',
  imageToVideo: 'L’image fixe le sujet et le décor : décrire mouvement, caméra et dialogue ; éléments de référence pour garder un personnage constant.',
  multiShot: 'Multi-plans personnalisé : « shot 1, 3, <texte>; shot 2, 4, <texte>; » (n° de plan, durée en s, texte) — somme des durées = durée totale, 6 plans max.',
  source: 'https://kling.ai/quickstart/klingai-video-3-model-user-guide ; https://kling.ai/document-api/api/video/3-0-omni/text-to-video.md',
  checkedAt: CHECKED,
};

const WAN: Omit<VideoModelGuide, 'id'> = {
  structure: 'Entité (description) + Scène (description) + Mouvement (amplitude, vitesse) + Contrôle esthétique (lumière, valeur de plan, angle, objectif, mouvement caméra) + Stylisation, puis le son (voix, bruitages, musique).',
  length: '≤ 1 500 caractères (Wan 2.6) ; détaillé mais concret.',
  maxChars: 1500,
  keywords: 'camera pushes in, camera pulls out, tracking shot, orbit, fixed camera, close-up, low angle, cyberpunk, line art.',
  negative: 'field',
  negativeTip: 'Paramètre negative_prompt séparé (ex. « blurry, distorted hands, watermark »).',
  dialogue: 'Voix = réplique entre guillemets + émotion + ton + débit + timbre + accent (« He says, "…" in a relaxed tone, at a moderate speed »).',
  imageToVideo: 'L’image définit entité, scène et style : le prompt = Mouvement + Mouvement de caméra (« fixed camera » pour une caméra fixe).',
  multiShot: 'Description générale + numéro de plan + horodatage + contenu (« Shot 1 [0-3s] … Shot 2 [3-6s] … »).',
  source: 'https://www.alibabacloud.com/help/en/model-studio/text-to-video-prompt',
  checkedAt: CHECKED,
};

const SEEDANCE: Omit<VideoModelGuide, 'id'> = {
  structure: 'Sujet précis + détails de l’action + scène/environnement + lumière/couleur + mouvement de caméra + style visuel + qualité d’image + contraintes.',
  length: 'Détaillé, 1 paragraphe par plan.',
  maxChars: 2000,
  keywords: 'push in, pull back, orbit, handheld, slow motion, cinematic, 35mm film, high detail.',
  negative: 'inline',
  negativeTip: 'Contraintes en fin de prompt (« keep the face consistent, no text on screen »).',
  dialogue: 'Locuteur nommé + réplique entre guillemets + langue ; lip-sync multilingue.',
  imageToVideo: 'Référencer les éléments : « Reference [élément] in Image 1 » ; décrire surtout le mouvement.',
  multiShot: 'Chronologie « Shot 1: … Shot 2: … Shot 3: … » dans un même prompt.',
  source: 'https://docs.byteplus.com/en/docs/modelark/seedance-2-0-prompt-guide',
  checkedAt: CHECKED,
};

const MINIMAX: Omit<VideoModelGuide, 'id'> = {
  structure: 'Wan2GP / H3 Mini (2026-11-21) : 3 blocs — References (si média), idée centrale & timecodes ([0s-3s], [3s-7s]…), puis Overall Soundscape et Non-Diegetic Music. L’interface Hailuo accepte aussi les 6 cases (subject_definitions, summary, retention_analysis, detailed_description, overall_soundscape, non_diegetic_music) ou l’ancien format à 3 champs. Prompt Enhancer désactivé dans Wan2GP.',
  length: 'Chronologie par timecodes sur la durée (souvent 10 s) ; Overall Soundscape et Non-Diegetic Music (N/A si pas de musique). En Ref2VA Hailuo, detailed_description ≈ 350–500 mots.',
  maxChars: 7000,
  keywords: 'Caméra H3 : push in, pull out, zoom in, zoom out, pan left, pan right, truck left, truck right, arc shot, static shot ; modificateur « with small amplitude at slow speed ».',
  negative: 'none',
  negativeTip: 'Pas de champ négatif : décrire ce qu’on veut voir. Sans texte à l’écran : « No subtitles, on-screen text, or watermarks. »',
  dialogue: 'Voix off Wan2GP / H3 Mini : Voiceover (S1) with no visible speaker <d>[Fr] Votre texte exact.</d> Budget vocal : 2,5 mots/s maximum. L’interface Hailuo accepte aussi (S1) says: <d>[Langue] …</d>, <scenetrans>, <cutoff>.',
  imageToVideo: 'I2VA Wan2GP : déclarer @image1 ou <Picture 1> en References (fully_preserved pour verrouiller le visage/corps, ou keyframe). Ne pas redécrire l’image : seulement caméra et évolution temporelle. L’interface Hailuo ouvre parfois par « For the target video, at 0.00 seconds… <Picture 1> … fully referenced. »',
  multiShot: 'H3 Mini / Wan2GP : blocs [0s-3s], [3s-7s], [7s-10s] (durée typique 10 s). Mode FG pour un prompt multi-blocs = une seule vidéo ; PG pour plusieurs clips ; pas le mode G. Balises # et [/duration=10]. Hailuo : [Shot 1] puis [Shot N] At MM:SS.mmm.',
  source: 'https://huggingface.co/MiniMaxAI/MiniMax-H3/blob/main/docs/VIDEO_PROMPT_WRITING_GUIDE_base_en.md ; Guide officiel MiniMax H3 (H3 Mini) & Wan2GP (Pinokio), 2026-11-21',
  checkedAt: '2026-11-21',
};

const RUNWAY: Omit<VideoModelGuide, 'id'> = {
  structure: 'Simple d’abord : mouvement du sujet, puis mouvement de caméra, mouvement de la scène, descripteurs de style (un élément à la fois).',
  length: 'Court et direct (≤ 1 000 caractères).',
  maxChars: 1000,
  keywords: 'locked camera, handheld, dolly, pan, tilt, tracking, orbit, arc, zoom, whip pan, cinematic live-action.',
  negative: 'none',
  negativeTip: 'Négations non supportées (effet inverse possible) : « Locked camera » plutôt que « no camera movement ».',
  dialogue: 'Modèle muet : aucun dialogue.',
  imageToVideo: 'L’image est la première image : ne pas la redécrire, décrire uniquement le mouvement. Le guide Gen-4.5 place la caméra en tête (« The camera [motion] as the subject [action] ») ; désigner les sujets par « the subject », « the woman on the left ».',
  multiShot: 'Un plan par génération ; pas de multi-scènes dans un prompt.',
  positiveOnly: true,
  source: 'https://help.runwayml.com/hc/en-us/articles/39789879462419-Gen-4-Video-Prompting-Guide ; https://help.runwayml.com/hc/en-us/articles/48324313115155-Image-to-Video-Prompting-Guide',
  checkedAt: '2026-11-04',
};

const WAN22: Omit<VideoModelGuide, 'id'> = {
  ...WAN,
  dialogue: 'Modèle muet : aucun dialogue ni son.',
  source: 'https://huggingface.co/Wan-AI/Wan2.2-I2V-A14B ; https://www.alibabacloud.com/help/en/model-studio/text-to-video-prompt',
};

export const VIDEO_MODEL_GUIDES: readonly VideoModelGuide[] = [
  { id: 'ltx-2.5', ...LTX25 },
  { id: 'ltx-2.3', ...LTX },
  { id: 'veo-3.1', ...VEO },
  { id: 'gemini-omni-flash', ...GEMINI_OMNI },
  { id: 'kling-4.0', ...KLING, source: `${KLING.source} (guide 3.0, toujours valable pour 4.0)` },
  { id: 'kling-3.0', ...KLING },
  { id: 'wan-3.0', ...WAN },
  { id: 'wan-2.6', ...WAN },
  { id: 'wan-2.2', ...WAN22 },
  { id: 'seedance-2.5', ...SEEDANCE, source: `${SEEDANCE.source} (guide 2.0, série Seedance 2.x)` },
  { id: 'minimax-h3', ...MINIMAX },
  { id: 'runway-gen-4.5', ...RUNWAY },
];

export function getVideoModelGuide(id: string): VideoModelGuide {
  return VIDEO_MODEL_GUIDES.find((g) => g.id === id) ?? VIDEO_MODEL_GUIDES[0];
}

/** Instruction système « prompt natif » : le format officiel du modèle choisi. */
export function buildNativeSystemInstruction(m: VideoModelLimits, o: { story?: boolean; shots?: number; hasImage?: boolean } = {}): string {
  const g = getVideoModelGuide(m.id);
  return [
    `Tu es rédacteur de prompts vidéo pour ${m.label}. Tu écris le prompt final EN ANGLAIS (sauf les répliques, gardées dans leur langue) selon le guide officiel de l'éditeur :`,
    `- Structure et ordre : ${g.structure}`,
    `- Longueur : ${g.length} Ne dépasse jamais ${g.maxChars} caractères${o.story ? ' par plan' : ''}.`,
    `- Vocabulaire efficace : ${g.keywords}`,
    m.audio ? `- Dialogue et son : ${g.dialogue}` : '- Modèle MUET : aucun dialogue, aucun son, aucune musique.',
    g.noQuotes ? '- N’utilise AUCUN guillemet (") dans le prompt.' : '',
    g.positiveOnly ? '- Formulation uniquement positive : jamais « no », « not », « don’t », « without ».' : '',
    o.hasImage ? `- Image → vidéo : ${g.imageToVideo}` : '',
    o.story
      ? `- Mode HISTOIRE COMPLÈTE : début, développement, chute, découpés en ${o.shots ? `exactement ${o.shots}` : '3 à 6'} plans. Chaque plan commence sur sa propre ligne par « Shot N (X s): » (N = 1, 2, 3…, X = durée entre ${m.minShotSec} et ${m.maxShotSec} s), est autonome et répète personnages, tenue, décor et style. Plans séparés par une ligne vide. (Format natif conseillé par l’éditeur : ${g.multiShot})`
      : `- Un seul plan de ${m.minShotSec} à ${m.maxShotSec} s.`,
    g.negative !== 'none' ? `- Termine par une dernière ligne « Negative prompt: … » (liste de mots, sans « no ») ; ${g.negativeTip}` : `- Pas de prompt négatif : ${g.negativeTip}`,
    'Réponds uniquement par le prompt, sans titre, sans markdown, sans bloc de code ni commentaire.',
  ].filter(Boolean).join('\n');
}

export interface NativeCheck { ok: boolean; errors: string[] }

const SHOT_RE = /^\s*Shot\s+(\d+)\s*(?:\((\d+(?:[.,]\d+)?)\s*s\))?\s*:/gim;

/** Sépare le prompt de sa ligne « Negative prompt: ». */
export function splitNegative(text: string): { prompt: string; negative?: string } {
  const m = (text || '').match(/\n?\s*Negative prompt\s*:\s*(.*)\s*$/i);
  return m ? { prompt: text.slice(0, m.index).trim(), negative: m[1].trim() } : { prompt: (text || '').trim() };
}

export function splitNativeStory(text: string): string[] {
  const { prompt } = splitNegative(text);
  const starts = [...prompt.matchAll(SHOT_RE)].map((x) => x.index ?? 0);
  return starts.map((s, i) => prompt.slice(s, starts[i + 1] ?? prompt.length).trim());
}

export function validateNativePrompt(text: string, m: VideoModelLimits, o: { story?: boolean; maxShots?: number } = {}): NativeCheck {
  const g = getVideoModelGuide(m.id);
  const errors: string[] = [];
  const { prompt, negative } = splitNegative(text);
  if (!prompt) errors.push('Prompt vide.');
  if (/^\s*```|integrated_multimodal_description\s*:/m.test(prompt)) errors.push('Format cinématique ou markdown au lieu du format natif.');
  if (g.noQuotes && /["“”]/.test(prompt)) errors.push(`Guillemets interdits pour ${m.label} (texte incrusté) : écrire « says: réplique ».`);
  if (g.positiveOnly && /\b(no|not|don't|without|never)\b/i.test(prompt)) errors.push(`${m.label} : formulation positive uniquement.`);
  if (g.negative === 'none' && negative) errors.push(`${m.label} : pas de prompt négatif.`);
  if (negative && /\b(no|don't)\b/i.test(negative)) errors.push('Prompt négatif : lister des mots, sans « no ».');
  if (o.story) {
    const shots = splitNativeStory(text);
    if (shots.length < 2) errors.push(`Histoire trop courte : ${shots.length} plan(s).`);
    if (o.maxShots && shots.length > o.maxShots) errors.push(`Trop de plans : ${shots.length} (max ${o.maxShots}).`);
    let total = 0;
    shots.forEach((s, i) => {
      const h = s.match(/^\s*Shot\s+(\d+)\s*(?:\((\d+(?:[.,]\d+)?)\s*s\))?/i);
      if (Number(h?.[1]) !== i + 1) errors.push(`Plan ${i + 1} : numérotation attendue « Shot ${i + 1} ».`);
      const sec = h?.[2] ? Number(h[2].replace(',', '.')) : null;
      if (sec !== null && sec > m.maxShotSec) errors.push(`Plan ${i + 1} : ${sec} s (max ${m.maxShotSec} s).`);
      total += sec ?? 0;
      if (s.length > g.maxChars) errors.push(`Plan ${i + 1} : ${s.length} caractères (max ${g.maxChars}).`);
    });
    if (total > m.maxStorySec) errors.push(`Histoire trop longue : ${total} s (max ${m.maxStorySec} s).`);
  } else {
    if (/^\s*Shot\s+2\b/im.test(prompt)) errors.push('Un seul plan attendu.');
    if (prompt.length > g.maxChars) errors.push(`Prompt trop long : ${prompt.length} caractères (max ${g.maxChars}).`);
  }
  return { ok: errors.length === 0, errors };
}

/** Garde-fou : chaque modèle du menu a sa fiche. */
export const MODELS_WITHOUT_GUIDE = VIDEO_MODEL_LIMITS.filter((m) => !VIDEO_MODEL_GUIDES.some((g) => g.id === m.id)).map((m) => m.id);
