import { migrateH3Prompt, validateHailuoH3Prompt } from './h3StoryPrefill';
/**
 * Structures de prompts officielles pour LTX-2, MiniMax H3 (Hailuo 3.0) et Suno v6.
 *
 * Module pur (aucun import React / réseau) : constantes, générateurs d'instructions
 * système, composeurs déterministes et validateurs. Tout prompt produit par l'app
 * (modèle ou repli procédural) doit passer par les validateurs ci-dessous : on ne
 * promet jamais un format que l'on n'a pas vérifié.
 *
 * Sources (consultées le 2026-10-25) :
 *  - LTX-2 prompting guide : https://docs.ltx.video/api-documentation/prompting-guide
 *  - LTX-2 README (cadences, 8n+1, /32) : https://github.com/Lightricks/LTX-2
 *  - MiniMax H3 skill `h3-prompt-writing` :
 *    https://github.com/MiniMax-AI/MiniMax-H3/blob/main/skills/h3-prompt-writing/references/base-en.txt
 *  - Guide fal H3 (limite 7 000 caractères) : https://fal.ai/learn/devs/minimax-h3-prompting-guide
 *  - Suno v6 FAQ : https://help.suno.com/en/articles/13924481
 *  - Limites Suno (Style/Exclude 1 000, Lyrics 5 000) : https://docs.sunoapi.org/suno-api/generate-music
 *    (source tierce : à reconfirmer dans l'interface Suno).
 */

export interface PromptCheck {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const finish = (errors: string[], warnings: string[]): PromptCheck => ({ ok: errors.length === 0, errors, warnings });

const countWords = (text: string): number => (text.trim().match(/\S+/g) || []).length;

/** Découpe grossière en phrases (suffisante pour compter 4–8 phrases). */
export function countSentences(text: string): number {
  const cleaned = text.replace(/"[^"]*"/g, (m) => m.replace(/[.!?]/g, '')).replace(/\d+\.\d+/g, (m) => m.replace('.', ''));
  return (cleaned.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) || []).filter((s) => s.trim().length > 1).length;
}

/* ───────────────────────────── LTX-2 ───────────────────────────── */

export const LTX_LIMITS = {
  maxWords: 200,
  minSentences: 4,
  maxSentences: 8,
  fps: 24,
  /** Largeur / hauteur divisibles par 32 ; nombre d'images = 8n+1. */
  sizeStep: 32,
  /** Au-delà, qualité moindre selon le README LTX-2 (257 images ≈ 10,7 s à 24 fps). */
  comfortFrames: 257,
} as const;

/** Nombre d'images valide pour LTX (8n+1, minimum 9) le plus proche de `seconds`·`fps`. */
export function ltxFrameCount(seconds: number, fps: number = LTX_LIMITS.fps): number {
  const raw = Math.max(1, Math.round(seconds * fps));
  const n = Math.max(1, Math.round((raw - 1) / 8));
  return n * 8 + 1;
}

export function ltxSnapSize(px: number): number {
  return Math.max(LTX_LIMITS.sizeStep, Math.floor(px / LTX_LIMITS.sizeStep) * LTX_LIMITS.sizeStep);
}

export const isValidLtxFrameCount = (frames: number): boolean => Number.isInteger(frames) && frames >= 9 && (frames - 1) % 8 === 0;

const BRACKET_LABEL = /\[[^\]]{1,80}:[^\]]*\]/;
const CLI_FLAG = /(^|\s)--[a-z][a-z-]*/i;

export function validateLtxPrompt(text: string, opts: { maxWords?: number } = {}): PromptCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const t = (text || '').trim();
  if (!t) return finish(['Prompt LTX vide.'], warnings);
  if (/\n\s*\n/.test(t) || /\n/.test(t)) errors.push('Le prompt LTX doit être un seul paragraphe (pas de saut de ligne ni de liste).');
  if (/^\s*([-*•]|\d+[.)])\s/m.test(t)) errors.push('Pas de liste à puces : décrire en prose continue.');
  if (BRACKET_LABEL.test(t) || /\[[A-Z][^\]]{2,60}\]/.test(t)) errors.push('Pas de balises entre crochets [Label: …] : LTX attend de la prose.');
  if (CLI_FLAG.test(t)) errors.push('Pas d\'options en ligne de commande (--flag) dans le texte du prompt.');
  const words = countWords(t);
  const maxWords = opts.maxWords ?? LTX_LIMITS.maxWords;
  if (words > maxWords) errors.push(`Trop long : ${words} mots (maximum ${maxWords}).`);
  const sentences = countSentences(t);
  if (sentences < LTX_LIMITS.minSentences) warnings.push(`Seulement ${sentences} phrase(s) : viser ${LTX_LIMITS.minSentences}–${LTX_LIMITS.maxSentences}.`);
  if (sentences > LTX_LIMITS.maxSentences) warnings.push(`${sentences} phrases : viser ${LTX_LIMITS.minSentences}–${LTX_LIMITS.maxSentences}.`);
  if (/\b(8k|4k|masterpiece|best quality|ultra[- ]?hd)\b/i.test(t)) warnings.push('Mots-clés de qualité (4K, masterpiece…) inutiles : la résolution se règle dans l\'outil, pas dans le texte.');
  return finish(errors, warnings);
}

/**
 * Répare un ancien prompt « à balises » : [Camera Movement: x] [Subject: y] → phrases.
 * Ne devine rien : retire les étiquettes, garde le contenu, remet en un paragraphe.
 */
export function flattenBracketPrompt(text: string): string {
  const parts: string[] = [];
  const re = /\[([^\]:]{1,80}):\s*([^\]]*)\]/g;
  let rest = text;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const body = m[2].trim().replace(/[.\s]+$/, '');
    if (body) parts.push(body.charAt(0).toUpperCase() + body.slice(1) + '.');
  }
  rest = text.replace(re, ' ').replace(/\[[^\]]*\]/g, ' ').replace(/--[a-z-]+\s+\S+/gi, ' ');
  const tail = rest.replace(/\s+/g, ' ').trim();
  if (tail) parts.push(/[.!?]$/.test(tail) ? tail : tail + '.');
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

export const LTX_FORMAT_RULES = `FORMAT LTX-2.5 (guide officiel Lightricks / Wan2GP) :
- Encodeur Gemma 4 12B : langage naturel uniquement. Pas de tags Stable Diffusion (4k, masterpiece, (word:1.3)).
- UN SEUL paragraphe fluide en ANGLAIS, au présent, 4 à 8 phrases (environ 200 mots maximum), sans liste, sans titres, sans balises entre crochets, sans options "--".
- T2V (sans image), 6 couches dans cet ordre : (1) Shot — plan et objectif, (2) Scene — décor, éclairage, couleurs, atmosphère, (3) Character — âge, coiffure, vêtements, posture, (4) Action — mouvements visibles et chronologiques (pas d'émotions abstraites), (5) Camera — trajectoire et point d'arrêt, (6) Audio.
- I2V (avec image) : NE PAS redécrire le physique, les vêtements ou le décor déjà visibles (drift). 4 couches : caméra, animation du sujet, évolution des effets, audio.
- Audio (LTX-2.5 génère le son et l'image ensemble) : tout son non décrit est inventé. Voix off officielle : A calm French male voiceover speaking French, saying: "Votre texte exact." Dialogues entre guillemets.
- Texte à l'écran : un mot unique ou un chiffre massif (« 98% », « TURING »), jamais un texte long.
- La résolution et la durée sont des réglages de l'outil, pas du texte : largeur et hauteur multiples de 32, nombre d'images = 8n+1 (ex. 121 images ≈ 5 s à 24 fps).
- Wan2GP Advanced (hors prompt) : Two Phases, CFG 5.0, Audio Guidance 7.0, Modality Guidance 3.0, Guidance Rescale 0.7, Sampler Euler. Modes G/PG/W/PW. Balises #, ! {Nom}="valeur" :, [/new_shot], [/duration=10], [/overlap=16].`;

export function buildLtxSystemInstruction(): string {
  return `Tu es un réalisateur et rédacteur de prompts pour LTX-2.5 (Lightricks). Tu écris des prompts prêts à coller, jamais de commentaire.\n\n${LTX_FORMAT_RULES}`;
}

export const LTX_SHOT_BY_ENERGY: Record<string, string> = {
  intro: 'Wide establishing shot',
  verse: 'Medium tracking shot',
  build: 'Medium close-up',
  chorus: 'Dynamic medium-wide shot',
  drop: 'Low-angle wide shot',
  outro: 'Slow wide shot',
};

export interface LtxParagraphInput {
  shot: string;
  look: string;
  setting: string;
  lighting: string;
  subject: string;
  action: string;
  camera: string;
  audio: string;
}

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const dot = (s: string) => { const t = s.trim().replace(/[\s,;:]+$/, ''); return /[.!?]$/.test(t) ? t : t + '.'; };

/** Compose un paragraphe LTX-2.5 valide : plan → décor/éclairage → personnage → action → caméra → audio. */
export function composeLtxParagraph(i: LtxParagraphInput): string {
  const sentences = [
    dot(`${cap(i.shot)} in ${i.look}, set in ${i.setting}`),
    dot(`The scene is lit by ${i.lighting}`),
    dot(`The main subject is ${i.subject.replace(/[.\s]+$/, '')}`),
    dot(cap(i.action)),
    dot(cap(i.camera)),
    dot(cap(i.audio)),
  ];
  return sentences.join(' ');
}

/* ─────────────────────── MiniMax H3 (Hailuo 3.0) ─────────────────────── */

export const H3_LIMITS = { minSec: 5, maxSec: 15, maxChars: 7000, maxSoundscapeSentences: 4, maxMusicSentences: 3 } as const;

export const H3_CAMERA_TYPES = [
  'Zoom In', 'Zoom Out', 'Push In', 'Pull Out', 'Pan Left', 'Pan Right', 'Truck Left', 'Truck Right',
  'Tilt Up', 'Tilt Down', 'Pedestal Up', 'Pedestal Down', 'Arc Shot', 'Tracking Shot', 'Static Shot',
  'Shake Slightly', 'Shake Strongly', 'POV', 'Roll Clockwise', 'Roll Counterclockwise',
] as const;
export type H3CameraType = (typeof H3_CAMERA_TYPES)[number];

/** Phrase de caméra naturelle : type + amplitude + vitesse (les valeurs moyennes/normales sont omises). */
export function h3CameraSentence(type: H3CameraType, amplitude: 'small' | 'medium' | 'large' = 'medium', speed: 'slow' | 'normal' | 'fast' = 'normal'): string {
  const mods = [amplitude !== 'medium' ? `with ${amplitude} amplitude` : '', speed !== 'normal' ? `at ${speed} speed` : ''].filter(Boolean).join(' ');
  const verbs: Record<H3CameraType, string> = {
    'Zoom In': 'zooms in', 'Zoom Out': 'zooms out', 'Push In': 'pushes in', 'Pull Out': 'pulls out',
    'Pan Left': 'pans left', 'Pan Right': 'pans right', 'Truck Left': 'trucks left', 'Truck Right': 'trucks right',
    'Tilt Up': 'tilts up', 'Tilt Down': 'tilts down', 'Pedestal Up': 'pedestals up', 'Pedestal Down': 'pedestals down',
    'Arc Shot': 'arcs around the subject', 'Tracking Shot': 'follows the subject in a tracking shot',
    'Static Shot': 'holds a static shot', 'Shake Slightly': 'shakes slightly', 'Shake Strongly': 'shakes strongly',
    'POV': 'takes the subject\'s point of view', 'Roll Clockwise': 'rolls clockwise', 'Roll Counterclockwise': 'rolls counterclockwise',
  };
  return `The camera ${verbs[type]}${mods ? ' ' + mods : ''}.`;
}

export interface H3PromptInput {
  /** Style global : Cinematic, live-action, 2D-animated, 3D CG, claymation, watercolor, vintage film… */
  style: string;
  /** Cadrage initial + sujet + décor (une phrase). */
  opening: string;
  /** Actions dans l'ordre (une ou plusieurs phrases). */
  action: string;
  camera: string;
  /** Dialogue optionnel : texte verbatim (sans guillemets) + langue + description de la voix. */
  dialogue?: { speaker: string; voice: string; language: string; line: string };
  soundscape: string;
  /** 'N/A' si aucune musique non diégétique. */
  music: string;
}

export function composeH3Prompt(i: H3PromptInput): string {
  const dialogue = i.dialogue && i.dialogue.line.trim()
    ? ` ${cap(i.dialogue.speaker)} with ${i.dialogue.voice.replace(/^an?\s+/i, '')} (S1) says: <d>[${i.dialogue.language}] ${i.dialogue.line.trim()}</d>`
    : '';
  const desc = [`[Shot 1] ${cap(i.style)}, ${dot(i.opening.replace(/^[A-Z]/, (c) => c.toLowerCase()))}`, dot(cap(i.action)), dot(cap(i.camera))].join(' ') + dialogue;
  return `integrated_multimodal_description: ${desc.trim()}\n\noverall_soundscape: ${dot(i.soundscape)}\n\nnon_diegetic_music: ${i.music.trim() === 'N/A' ? 'N/A' : dot(i.music)}`;
}

export function validateH3Prompt(text: string, opts: { durationSec?: number } = {}): PromptCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const t = (text || '').trim();
  if (!t) return finish(['Prompt H3 vide.'], warnings);
  if (t.length > H3_LIMITS.maxChars) errors.push(`Prompt trop long : ${t.length} caractères (max ${H3_LIMITS.maxChars}).`);

  const hailuo = validateHailuoH3Prompt(t);
  const migrated = migrateH3Prompt(t);
  const iDesc = migrated.search(/(?:detailed_description|integrated_multimodal_description):/);
  const iSound = migrated.indexOf('overall_soundscape:');
  const iMusic = migrated.indexOf('non_diegetic_music:');
  if (hailuo.issues.length && !hailuo.sections.detailed_description) errors.push(...hailuo.issues);
  if (iSound < 0) errors.push('Champ overall_soundscape manquant.');
  if (iMusic < 0) errors.push('Champ non_diegetic_music manquant.');
  if (!hailuo.sections.detailed_description && iDesc < 0) errors.push('Case « Déroulé détaillé » manquante.');
  if (errors.length) return finish(errors, warnings);
  if (!(iDesc < iSound && iSound < iMusic) && !hailuo.sections.detailed_description) errors.push('Ordre attendu des cases Hailuo incorrect.');

  const desc = hailuo.sections.detailed_description || migrated.slice(iDesc, iSound).replace(/^[^:]+:/, '').trim();
  const sound = hailuo.sections.overall_soundscape || migrated.slice(iSound + 'overall_soundscape:'.length, iMusic).trim();
  const music = hailuo.sections.non_diegetic_music || migrated.slice(iMusic + 'non_diegetic_music:'.length).trim();

  if (!/^\[Shot 1\]/.test(desc)) errors.push('La description doit commencer par [Shot 1] (sans horodatage).');
  const shots = [...desc.matchAll(/\[Shot (\d+)\]\s*(At (\d{2}):(\d{2})\.(\d{3}),)?/g)];
  let prevTime = 0;
  shots.forEach((m, idx) => {
    if (Number(m[1]) !== idx + 1) errors.push(`Numérotation des plans incorrecte autour de [Shot ${m[1]}].`);
    if (idx > 0) {
      if (!m[2]) { errors.push(`[Shot ${m[1]}] doit commencer par "At MM:SS.mmm,".`); return; }
      const sec = Number(m[3]) * 60 + Number(m[4]) + Number(m[5]) / 1000;
      if (sec <= prevTime) errors.push(`Horodatage de [Shot ${m[1]}] non croissant.`);
      if (opts.durationSec && sec >= opts.durationSec) errors.push(`Horodatage de [Shot ${m[1]}] hors durée (${opts.durationSec}s).`);
      prevTime = sec;
    }
  });
  if (/\[[A-Za-z ]+:[^\]]*\]/.test(desc)) errors.push('Pas de balises [Label: …] : décrire en phrases.');
  if (!/camera|shot/i.test(desc)) warnings.push('Aucun mouvement de caméra décrit.');
  if (opts.durationSec && (opts.durationSec < H3_LIMITS.minSec || opts.durationSec > H3_LIMITS.maxSec)) {
    warnings.push(`H3 génère ${H3_LIMITS.minSec}–${H3_LIMITS.maxSec} s ; durée demandée : ${opts.durationSec}s.`);
  }

  for (const m of desc.matchAll(/<d>/g)) {
    const before = desc.slice(Math.max(0, (m.index ?? 0) - 220), m.index);
    if (!/\(S\d+(,S\d+)*\)/.test(before)) errors.push('Chaque dialogue <d>…</d> doit être précédé d\'un identifiant de locuteur (S1).');
  }
  const opens = (desc.match(/<d>/g) || []).length;
  const closes = (desc.match(/<\/d>/g) || []).length;
  if (opens !== closes) errors.push('Balises <d> … </d> non appariées.');
  for (const m of desc.matchAll(/<d>([^<]*)<\/d>/g)) {
    if (!/^\[[A-Za-zÀ-ÿ ]+\]/.test(m[1].trim())) errors.push('Chaque <d> doit commencer par une balise de langue, ex. <d>[English] …</d>.');
  }

  if (sound !== 'N/A') {
    const n = countSentences(sound);
    if (n < 1 || n > H3_LIMITS.maxSoundscapeSentences) errors.push(`overall_soundscape : 1 à ${H3_LIMITS.maxSoundscapeSentences} phrases (actuel : ${n}).`);
    if (/\n/.test(sound)) errors.push('overall_soundscape : un seul paragraphe.');
  }
  if (music !== 'N/A') {
    const n = countSentences(music);
    if (n < 1 || n > H3_LIMITS.maxMusicSentences) errors.push(`non_diegetic_music : 1 à ${H3_LIMITS.maxMusicSentences} phrases (actuel : ${n}) ou N/A.`);
    if (/\b(emotional|moving|beautiful|epic mood|tense atmosphere)\b/i.test(music)) warnings.push('non_diegetic_music : décrire instruments, tempo, rythme, dynamique — pas des mots d\'ambiance abstraits.');
  }
  return finish(errors, warnings);
}

export const H3_FORMAT_RULES = `FORMAT MiniMax H3 / Hailuo 3.0 (skill officiel h3-prompt-writing, mode texte → vidéo) — sortie EXACTEMENT sous cette forme, en ANGLAIS (seuls les dialogues gardent leur langue) :

integrated_multimodal_description: [Shot 1] <style global>, <cadrage initial, sujet, décor>. <actions dans l'ordre>. The camera <mouvement>. [Shot 2] At 00:05.000, the camera cuts to …

overall_soundscape: <1 à 4 phrases : ambiance, bruits physiques, sons non verbaux ; sans dialogues>

non_diegetic_music: <1 à 3 phrases : instruments, tempo, rythme, dynamique ; ou N/A>

Règles :
- [Shot 1] sans horodatage ; chaque plan suivant commence par "At MM:SS.mmm," strictement croissant et inférieur à la durée. Un nouveau plan seulement s'il apporte une information nouvelle (sinon, mouvement de caméra).
- Style global au début de [Shot 1] : Cinematic, live-action, 2D-animated, 3D CG, claymation, watercolor, vintage film…
- Caméra = type + amplitude + vitesse, en phrase naturelle ("The camera pushes in with small amplitude at slow speed toward …"). Types : ${H3_CAMERA_TYPES.join(', ')}.
- Dialogue : identifiant stable TOUJOURS entre parenthèses : (S1), (S2) ; description de la voix hors balise ; dans la balise : <d>[Language] texte verbatim</d>. Voix off : "says in an off-screen voiceover" puis "while his lips remain completely closed". Texte visible à l'écran entre guillemets doubles.
- Concret avant abstrait : tout détail doit être visible ou audible. Durée totale cohérente avec 5–15 s. 7 000 caractères maximum.
- Interdit : balises [Label: …], options "--" (jamais "--ar"), mots de qualité (8K, hyper-réaliste), promesses de fps.`;

export function buildH3SystemInstruction(): string {
  return `Tu es un rédacteur de prompts pour MiniMax H3 (Hailuo 3.0). Tu écris le prompt final seulement, sans commentaire ni bloc de code.\n\n${H3_FORMAT_RULES}`;
}

/* ───────────────────────────── Suno v6 ───────────────────────────── */

export const SUNO_LIMITS = {
  style: 1000,
  /** Taille de style conseillée (descripteurs concis en tête). */
  styleComfort: 300,
  exclude: 1000,
  lyrics: 5000,
  /** Au-delà, les paroles sont souvent expédiées (retour communautaire). */
  lyricsComfort: 3000,
  title: 80,
  maxMinutes: 8,
} as const;

/**
 * Voix et instruments HUMAINS : la seule priorité d'un prompt de musique IA.
 *
 * Constat de terrain : un prompt « brouillon » (effets, ambiance abstraite,
 * promesses de production) produit une voix synthétique criarde sans émotion et
 * un tapis de bruits électroniques. Ce bloc recentre le modèle sur ce qui rend
 * une prise crédible : un souffle, une respiration, un grain de gorge, un
 * instrument réellement joué dans une pièce.
 *
 * Renforcé (2026-12) : même en mode électro/techno, les instruments restent
 * réels et joués (batterie live, basse réelle, synthés analogiques joués à la
 * main) et la voix garde souffle + respirations audibles. Les bruits
 * reconnaissables « IA » (risers, whooshes, glitch, bitcrush, fausses cordes,
 * batteries plastiques quantifiées) sont systématiquement écartés.
 */
export const HUMAN_VOICE_AND_INSTRUMENTS_RULES = `VOIX ET INSTRUMENTS HUMAINS — PRIORITÉ ABSOLUE (avant tout effet, tout genre, toute ambiance) :
- LA VOIX D'ABORD. Décris une personne qui chante, pas un « type de voix » : âge, registre, timbre de poitrine ou de tête, grain légèrement voilé, air dans la voix, accent, débit, fragilité assumée. Exemple : "warm alto with audible breath, close-miked, slight rasp, intimate whisper on the verses".
- LA RESPIRATION EST AUDIBLE. Une inspiration avant la phrase, une reprise de souffle entre deux lignes, une fin de mot qui s'éteint, une note qui se casse ou glisse légèrement : ces imperfections sont ce qui rend la voix humaine crédible. Toujours : souffle, respirations, micro proche, prise vivante.
- LES INSTRUMENTS SONT JOUÉS. Nomme 2 à 3 instruments réels et leur geste : piano droit avec pédale et bruit de touches, guitare nylon dont les doigts glissent, contrebasse frottée avec le bois qui craque, batterie aux baguettes, violoncelle avec l'archet qui accroche, cuivres avec les respirations de section.
- MÊME EN ÉLECTRO / TECHNO, LES INSTRUMENTS RESTENT RÉELS. Batterie live (kick, caisse claire, charleston joués), basse électrique ou contrebasse réelle, synthés analogiques joués à la main, guitare ou piano réels en appui : jamais de batterie plastique quantifiée, de basse MIDI sans jeu, de cordes synthétiques « fausses » ni de pads génériques. L'électro reste une performance de musiciens, pas une grille.
- LA PRISE DE SON SE SENT. Une seule prise, un peu de bruit de pièce, micro proche de la bouche, léger désaccord entre les musiciens, tempo qui respire : c'est une performance, pas une grille quantifiée.
- L'ÉMOTION PASSE PAR LA VOIX, JAMAIS PAR UN EFFET. Un effet électronique reste discret et derrière la voix ; aucune voix ne doit sonner comme une machine.
- EXCLUDE STYLES (ce qu'on écarte pour obtenir ce résultat) : robotic vocals, autotune, vocoder, synthetic choir, talk-box, AI voice artifacts, EDM synth lead, riser, whoosh, glitch noise, bitcrush, quantized drums, plastic drums, fake strings, stock sound effects, over-compressed loudness, digital noise, cheap synth presets.
- Style : 4 à 8 descripteurs, la voix en premier, puis les instruments, puis le tempo — jamais de promesse de qualité ni de matériel de studio.`;

/**
 * Inspiration ultra-proche SANS clonage (mode Analyse d'un style connu).
 *
 * L'utilisateur donne un titre connu (ex. « Petit Papa Noël »). Le modèle
 * analyse ses traits (genre, époque, BPM, tonalité, instrumentation, type de
 * voix, structure, thèmes des paroles) puis produit un pack Suno ORIGINAL :
 * même ADN sonore, nouvelle composition, nouveau titre, nouvelles paroles sur
 * le même thème. Jamais de copie de mélodie, jamais de paroles recopiées,
 * jamais de nom d'artiste dans le Style.
 */
export const SUNO_ANTI_CLONE_RULES = `INSPIRATION ULTRA-PROCHE, SANS CLONAGE (MODE ANALYSE) :
- Tu analyses les TRAITS du morceau connu, jamais son identité : genre et sous-genre, époque, BPM, tonalité ressentie, instruments principaux, type de voix (âge, timbre, souffle), structure (intro / couplets / refrain / pont), thèmes et émotions des paroles.
- Tu produis une composition ORIGINALE qui garde précisément ces traits : même famille sonore, même époque, même type de voix, même énergie, même structure — mais nouvelle mélodie, nouveau titre, nouvelles paroles sur le même thème.
- INTERDIT : recopier les paroles du morceau d'origine, copier sa mélodie note pour note, mettre le nom de l'artiste ou « in the style of <artiste> » dans le Style, ou reprendre le titre d'origine.
- Le Style décrit l'époque, le genre et les traits sonores (ex. « 1960s French Christmas ballad, warm male vocals with audible breath, upright piano and brushed drums, 95 BPM »), jamais une personne.
- Les paroles sont neuves, dans la langue demandée, sur le même thème et la même émotion — pas une traduction ni une paraphrase ligne à ligne de l'original.`;

/**
 * Transformation de style : garder l'original, changer le mode.
 *
 * L'utilisateur donne un style original (ex. « Papa Noël ») et un mode cible
 * (ex. « techno electro », « classique »). Le modèle conserve l'ADN de
 * l'original (thème, structure, type de voix, arc émotionnel, paroles ou
 * thème) et le re-skinne dans le mode demandé, avec des instruments réels
 * même en électro.
 */
export const SUNO_TRANSFORM_RULES = `TRANSFORMATION DE STYLE (MODE TRANSFORME) :
- CONSERVE de l'original : le thème et les paroles (ou le thème si les paroles ne sont pas fournies), la structure (intro / couplets / refrain / pont), le type de voix (âge, timbre, souffle), l'arc émotionnel et la langue.
- CHANGE le mode : genre, instrumentation, rythme, production et ambiance selon le mode cible demandé (techno electro, classique, jazz, rock, folk, lo-fi, house, synthwave, trap, metal, bossa nova…).
- MÊME EN ÉLECTRO / TECHNO : batterie live, basse réelle, synthés analogiques joués à la main, voix humaine avec souffle et respirations audibles. Jamais de batterie plastique, de basse MIDI sans jeu, de voix robotique ni de bruit IA (riser, whoosh, glitch, bitcrush).
- Le titre est nouveau (variante du thème, pas le titre d'origine recopié). Les paroles gardent le thème et la structure ; si l'utilisateur fournit des paroles, les conserver mot pour mot dans la langue demandée.
- Le Style commence par le genre cible, puis la voix humaine (timbre + souffle), puis les instruments réels du mode cible, puis le tempo. Exclude Styles écarte les artefacts IA et les genres non demandés.`;

/**
 * ANTI-BLOCAGE COPYRIGHT : le point le plus sensible du produit.
 *
 * Suno refuse (ou signale) un prompt qui contient un nom d'artiste, un titre de
 * chanson protégée, une mention « cover / remix / tribute / in the style of » ou
 * des paroles recopiées. L'utilisateur, lui, veut « un truc comme Petit Papa
 * Noël » : c'est parfaitement légitime — mais ce nom ne doit JAMAIS quitter
 * l'analyse interne pour atterrir dans le Style, le titre ou les paroles.
 *
 * Ces règles sont injectées dans TOUS les modes, et un filtre déterministe
 * (`sanitizeSunoPackForSuno`) nettoie le pack avant de l'afficher.
 */
export const SUNO_COPYRIGHT_SAFETY_RULES = `ANTI-BLOCAGE COPYRIGHT (règle absolue, avant toute autre) :
- Le nom d'artiste et le titre de la chanson de référence servent UNIQUEMENT à ton analyse interne : ils ne doivent apparaître NULLE PART dans le livrable — ni dans Title, ni dans Style of Music, ni dans Exclude Styles, ni dans Lyrics, ni dans l'analyse affichée.
- INTERDIT littéralement : « in the style of », « à la manière de », « like <artiste> », « cover », « reprise de », « remix de », « tribute to », « soundalike », « version de <titre> », le nom de l'artiste, le titre du morceau. Un seul de ces mots peut faire refuser ou bloquer la génération.
- Décris la MUSIQUE, pas l'identité : époque + genre + instrumentation + type de voix + tempo. Exemple correct : « 1940s French Christmas ballad, warm male vocals with audible breath, upright piano, brushed drums, 95 BPM ». Exemple INTERDIT : « like Petit Papa Noël ».
- Aucune parole d'une chanson existante, aucune traduction ligne à ligne, aucun titre existant recopié : les paroles et le titre sont 100 % originaux.
- Cas des chansons du domaine public (traditionnels, comptines anciennes) : tu peux en décrire le genre et l'époque, mais tu écris quand même des paroles NEUVES — c'est la seule façon de garantir zéro blocage.
- Le titre généré est original et ne doit pas être la référence avec un mot ajouté (« Petit Papa Noël en techno » est interdit : préférer « Traîneau de néon »).`;

/** Marqueurs de dérivation explicite que Suno refuse dans un Style (on coupe jusqu'au séparateur). */
const SUNO_DERIVATIVE_MARKERS: Array<[RegExp, string]> = [
  [/\b(in the style of|inspired by|à la manière de|a la maniere de|dans le style de|à la façon de)\b[^,;]*/gi, ''],
  [/\b(like)\s+[A-ZÀ-Ý][^,;]*/g, ''],
  [/\b(cover version|cover|reprise de|reprise|remix of|remix de|remix|tribute to|tribute|soundalike|sound-alike|version de)\b[^,;]*/gi, ''],
  [/\b(chanson|song)\s+(de|by)\s+[^,;]*/gi, ''],
];

/** Retire les mentions dérivées (« cover », « in the style of X »…) d'un texte libre. */
export function stripDerivativeMarkers(text: string): string {
  let out = text || '';
  for (const [re] of SUNO_DERIVATIVE_MARKERS) out = out.replace(re, '');
  return out.replace(/\s*,\s*(?=,)/g, ', ').replace(/,\s*,/g, ',').replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s{2,}/g, ' ').trim();
}

/** Normalise pour comparer (minuscules, sans accents, sans ponctuation). */
function normForCompare(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const DERIVATIVE_TEXT = /\b(in the style of|à la manière de|a la maniere de|cover|reprise|remix|tribute|soundalike|sound-alike|version de|d'après|d apres)\b/i;

export interface SunoCopyrightCheck {
  errors: string[];
  warnings: string[];
  /** Références retrouvées dans le livrable (à retirer). */
  leaked: string[];
}

/**
 * Vérifie qu'un pack Suno ne contient pas de contenu qui ferait bloquer la
 * génération : titre/artiste de référence, marqueur de dérivation, titre recopié.
 * `references` = les libellés saisis par l'utilisateur (« Petit Papa Noël »).
 */
export function checkSunoCopyrightSafety(
  pack: SunoPack,
  opts: { references?: string[]; userLyrics?: string } = {},
): SunoCopyrightCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const leaked: string[] = [];
  const refs = (opts.references || []).map((r) => r.trim()).filter((r) => r.length >= 3);
  const fields: Array<[string, string]> = [
    ['Title', pack.title],
    ['Style of Music', pack.style],
    ['Exclude Styles', pack.excludeStyles],
    ['Lyrics', pack.lyrics],
  ];

  for (const ref of refs) {
    const n = normForCompare(ref);
    if (!n) continue;
    const words = n.split(' ').filter((w) => w.length >= 4 && !['papa', 'noel', 'chanson', 'song', 'style'].includes(w));
    for (const [name, value] of fields) {
      const v = normForCompare(value);
      const direct = v.includes(n);
      // Titre approché : tous les mots significatifs de la référence sont présents.
      const approx = words.length >= 2 && words.every((w) => v.includes(w));
      if (direct || (approx && name === 'Title')) {
        leaked.push(ref);
        errors.push(`${name} : la référence « ${ref} » y apparaît — Suno peut bloquer la génération. Décris la musique (époque, genre, voix, instruments), jamais son identité.`);
      } else if (approx && name === 'Style of Music' && v.length < 400) {
        warnings.push(`Style of Music : le Style semble reprendre la référence « ${ref} » mot pour mot — décrire le genre et l'époque plutôt que le titre.`);
      }
    }
  }

  // Exclude Styles est une liste de ce qu'on REFUSE : y bannir « cover / soundalike »
  // est au contraire souhaitable, on ne le signale donc pas comme une dérivation.
  for (const [name, value] of fields) {
    if (name === 'Exclude Styles') continue;
    const m = value.match(DERIVATIVE_TEXT);
    if (m) errors.push(`${name} : mention « ${m[0]} » interdite (cover / remix / à la manière de) — c'est exactement ce qui déclenche un refus Suno.`);
  }

  // Un titre qui n'est que la référence avec un mot de plus reste une dérivation.
  if (!pack.title.trim()) errors.push('Titre manquant.');
  if (pack.title.length > SUNO_LIMITS.title) errors.push(`Titre trop long : ${pack.title.length}/${SUNO_LIMITS.title}.`);
  if (opts.userLyrics?.trim() && normForCompare(opts.userLyrics) && refs.some((r) => normForCompare(opts.userLyrics!).includes(normForCompare(r)))) {
    warnings.push('Les paroles fournies mentionnent la chanson de référence : vérifie qu’elles sont bien les tiennes (des paroles protégées recopiées font bloquer la génération).');
  }
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)], leaked: [...new Set(leaked)] };
}

/** Termes ajoutés à Exclude Styles pour éloigner toute imitation d'artiste. */
export const SUNO_COPYRIGHT_EXCLUDE_ADDITIONS = 'artist imitation, soundalike';

export interface SunoSafetyResult {
  pack: SunoPack;
  /** Nettoyages appliqués (affichés à l'utilisateur). */
  changes: string[];
  warnings: string[];
}

/**
 * Filtre déterministe appliqué AVANT affichage : retire les marqueurs de
 * dérivation, efface toute trace du titre/de l'artiste de référence, remplace un
 * titre trop proche de l'original et complète Exclude Styles contre l'imitation.
 * Objectif : le texte collé dans Suno ne doit jamais pouvoir être lu comme une
 * demande de reprise.
 */
export function sanitizeSunoPackForSuno(pack: SunoPack, opts: { references?: string[]; userLyrics?: string } = {}): SunoSafetyResult {
  const changes: string[] = [];
  const refs = (opts.references || []).map((r) => r.trim()).filter((r) => r.length >= 3);

  const cleanField = (label: string, value: string): string => {
    const stripped = stripDerivativeMarkers(value);
    let out = stripped;
    for (const ref of refs) {
      const parts = ref.split(/\s+/).filter((w) => w.length >= 4);
      const re = new RegExp(`\\b${ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
      if (re.test(out)) {
        out = out.replace(re, '');
        changes.push(`${label} : référence « ${ref} » retirée`);
      } else if (parts.length >= 2) {
        // Forme approchée : chaque mot de la référence apparaît séparément.
        const norm = normForCompare(out);
        if (parts.every((w) => norm.includes(normForCompare(w)))) {
          for (const w of parts) out = out.replace(new RegExp(`\\b${w}\\b`, 'gi'), '');
          changes.push(`${label} : mots de la référence retirés`);
        }
      }
      out = out.replace(/\s*,\s*(?=,)/g, ', ').replace(/,\s*,/g, ',').replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s{2,}/g, ' ').trim();
    }
    if (stripped !== (value || '')) changes.push(`${label} : mention de dérivation retirée (cover / remix / « à la manière de »)`);
    return out;
  };

  let title = cleanField('Title', pack.title);
  const style = cleanField('Style of Music', pack.style) || 'warm human vocals with audible breath, real instruments played live';
  const excludeStyles = cleanField('Exclude Styles', pack.excludeStyles);
  const lyrics = pack.lyrics;

  // Titre encore trop proche de l'original (ou réduit à des miettes après nettoyage)
  // → titre neutre tiré du genre décrit.
  const meaningful = (title.match(/[A-Za-zÀ-ÿ]{4,}/g) || []).length;
  const titleRisk = meaningful < 2 || refs.some((r) => {
    const n = normForCompare(title);
    const rn = normForCompare(r);
    return n && (n.includes(rn) || (rn.split(' ').filter((w) => w.length >= 4).every((w) => n.includes(w)) && rn.split(' ').filter((w) => w.length >= 4).length >= 2));
  });
  if (titleRisk || !title.trim()) {
    const genre = style.split(',')[0].trim().replace(/[^\w\sÀ-ÿ'-]/g, '').trim();
    const fallback = (genre ? genre.replace(/^./, (c) => c.toUpperCase()) + ' (original)' : 'Morceau original').slice(0, SUNO_LIMITS.title);
    changes.push(`Title : remplacé par « ${fallback} » (titre trop proche de l’original)`);
    title = fallback;
  }

  // Exclude Styles : écarter explicitement l'imitation d'artiste, sans dépasser la limite.
  let exclude = excludeStyles;
  const missing = SUNO_COPYRIGHT_EXCLUDE_ADDITIONS.split(', ').filter((t) => !exclude.toLowerCase().includes(t));
  if (missing.length) {
    const add = missing.join(', ');
    exclude = exclude ? `${exclude}, ${add}` : add;
    if (exclude.length > SUNO_LIMITS.exclude) exclude = `${excludeStyles.slice(0, SUNO_LIMITS.exclude - add.length - 2).replace(/,\s*$/, '')}, ${add}`;
  }

  const check = checkSunoCopyrightSafety({ ...pack, title, style, excludeStyles: exclude }, opts);
  return { pack: { title, style, excludeStyles: exclude, lyrics }, changes: [...new Set(changes)], warnings: check.warnings };
}

/** Mode cible de transformation : instruments réels + voix humaine, même en électro. */
export interface SunoTransformTarget {
  id: string;
  label: string;
  /** Descripteurs anglais prêts pour le Style (genre + voix + instruments réels + tempo). */
  styleDescriptors: string;
  /** Ajouts à Exclude Styles pour ce mode. */
  excludeAdditions: string;
  /** Note de production (français, pour l'analyse affichée à l'utilisateur). */
  productionNote: string;
}

export const SUNO_TRANSFORM_TARGETS: SunoTransformTarget[] = [
  {
    id: 'techno-electro',
    label: 'Techno Electro (live, instruments réels)',
    styleDescriptors: 'live techno electro, warm male vocals with audible breath, live kick drum and real bass guitar, analog synths played by hand, 128 BPM',
    excludeAdditions: 'plastic drums, quantized drums, fake strings, riser, whoosh, glitch noise, robotic vocals',
    productionNote: 'Techno jouée en live : kick et basse réels, synthés analogiques à la main, voix soufflée — aucun bruit IA.',
  },
  {
    id: 'classique',
    label: 'Classique orchestral',
    styleDescriptors: 'classical orchestral, warm female vocals with audible breath, real string orchestra and grand piano, 90 BPM',
    excludeAdditions: 'synthetic choir, fake strings, electronic drums, robotic vocals, glitch noise',
    productionNote: 'Orchestre réel (cordes, piano, bois) et voix humaine — pas de chœur synthétique.',
  },
  {
    id: 'jazz',
    label: 'Jazz swing',
    styleDescriptors: 'jazz swing, warm male vocals with audible breath, upright piano and double bass, brushed drums, 120 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, robotic vocals, glitch noise',
    productionNote: 'Trio jazz réel (piano, contrebasse, batterie aux balais) et voix de crooner soufflée.',
  },
  {
    id: 'rock',
    label: 'Rock live',
    styleDescriptors: 'live rock, raspy male vocals with audible breath, real electric guitar and live drums, 130 BPM',
    excludeAdditions: 'synthetic choir, electronic drums, robotic vocals, plastic drums',
    productionNote: 'Rock joué en groupe : guitare électrique réelle, batterie live, voix éraillée et respirante.',
  },
  {
    id: 'folk',
    label: 'Folk acoustique',
    styleDescriptors: 'acoustic folk, warm female vocals with audible breath, fingerpicked guitar and upright piano, 95 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, robotic vocals, over-compressed loudness',
    productionNote: 'Folk intime : guitare fingerpicking, piano droit, voix proche du micro.',
  },
  {
    id: 'lo-fi',
    label: 'Lo-fi hip hop',
    styleDescriptors: 'lo-fi hip hop, soft female vocals with audible breath, dusty piano and live drums, 82 BPM',
    excludeAdditions: 'synthetic choir, robotic vocals, glitch noise, over-compressed loudness',
    productionNote: 'Lo-fi chaleureux : piano poussiéreux, batterie live feutrée, voix douce et respirante.',
  },
  {
    id: 'house',
    label: 'House deep (live)',
    styleDescriptors: 'deep house, soulful female vocals with audible breath, live drums and real bass guitar, 122 BPM',
    excludeAdditions: 'plastic drums, quantized drums, robotic vocals, riser, whoosh',
    productionNote: 'House deep jouée : batterie live, basse réelle, voix soul soufflée — pas de drums plastiques.',
  },
  {
    id: 'synthwave',
    label: 'Synthwave 80s (analogique)',
    styleDescriptors: 'synthwave 80s, breathy male vocals with audible breath, analog synths played by hand and live drums, 105 BPM',
    excludeAdditions: 'plastic drums, fake strings, robotic vocals, glitch noise, bitcrush',
    productionNote: 'Synthwave analogique : synthés joués à la main, batterie live, voix respirante.',
  },
  {
    id: 'trap',
    label: 'Trap moderne (live)',
    styleDescriptors: 'modern trap, melodic male vocals with audible breath, live drums and real bass guitar, 140 BPM',
    excludeAdditions: 'synthetic choir, robotic vocals, plastic drums, glitch noise',
    productionNote: 'Trap moderne : batterie live, basse réelle, voix mélodique soufflée.',
  },
  {
    id: 'metal',
    label: 'Metal live',
    styleDescriptors: 'live metal, powerful male vocals with audible breath, real electric guitar and live drums, 150 BPM',
    excludeAdditions: 'synthetic choir, electronic drums, robotic vocals, plastic drums',
    productionNote: 'Metal joué en groupe : guitares réelles, batterie live, voix puissante et humaine.',
  },
  {
    id: 'bossa',
    label: 'Bossa nova',
    styleDescriptors: 'bossa nova, soft female vocals with audible breath, nylon guitar and brushed drums, 110 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, robotic vocals, glitch noise',
    productionNote: 'Bossa nova : guitare nylon, batterie aux balais, voix douce et respirante.',
  },
];

export const SUNO_TRANSFORM_TARGET_IDS = SUNO_TRANSFORM_TARGETS.map((t) => t.id) as readonly string[];

/** Retrouve un mode cible par id (insensible à la casse) ; null si inconnu. */
export function getSunoTransformTarget(id: string): SunoTransformTarget | null {
  const k = (id || '').trim().toLowerCase();
  return SUNO_TRANSFORM_TARGETS.find((t) => t.id === k || t.label.toLowerCase() === k) || null;
}

/**
 * Style Suno déterministe pour une transformation (repli sans IA).
 * Combine l'indice du style original avec les descripteurs du mode cible,
 * en gardant voix humaine + instruments réels. Toujours une seule ligne,
 * sans crochets ni nom d'artiste.
 */
export function composeSunoStyleForTransform(originalHint: string, targetId: string, bpm?: number): string {
  const target = getSunoTransformTarget(targetId);
  const base = target ? target.styleDescriptors : 'warm vocals with audible breath, real instruments played live';
  const hint = (originalHint || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const tempo = bpm && Number.isFinite(bpm) ? `, ${Math.round(bpm)} BPM` : '';
  const withHint = hint ? `${base}, ${hint}` : base;
  return (withHint + tempo).replace(/,\s*,/g, ',').slice(0, 300);
}

/**
 * ÉCRITURE DE PAROLES — « machine à tube ».
 *
 * Constat : un prompt de musique IA se juge sur son refrain. Les paroles molles
 * (vers longs, pas de rime, refrain jamais répété, formules vagues « je m'envole
 * vers l'infini ») donnent un morceau plat que personne ne retient. Ce bloc impose
 * la craft d'un vrai tube : accroche courte et répétée, rimes qui claquent,
 * enchaînements percutants, structure identifiable.
 */
export const SUNO_HIT_LYRICS_RULES = `PAROLES — MACHINE À TUBE (aussi important que la voix) :
- STRUCTURE RECONNAISSABLE : [Intro] → [Verse 1] → [Pre-Chorus] → [Chorus] → [Verse 2] → [Chorus] → [Bridge] → [Chorus] → [Outro]. Deux couplets minimum, au moins DEUX refrains, un pont qui casse la monotonie, une intro et une fin courtes.
- BALISES SUNO : chaque balise [Section] est SEULE sur sa ligne, en crochets carrés, sans texte avant ni après. Un descripteur court après deux-points est permis (« [Verse 1: soft, intimate vocals] », 6 mots max). Jamais de balise dans une phrase, jamais de parenthèses à la place des crochets, jamais de Markdown.
- L'ACCROCHE AVANT TOUT : le refrain doit contenir UNE phrase de 3 à 6 mots qui se retient au premier écoute, et cette phrase revient au moins deux fois, à l'identique, dans le morceau. Le titre peut reprendre cette accroche.
- REFRAIN RÉPÉTÉ À L'IDENTIQUE : même texte, même ordre, même rythme. C'est la répétition qui rend un refrain mémorable — inutile de le réécrire à chaque passage.
- RIMES QUI CLAQUENT : rimes consonantes et régulières (AABB ou ABAB), sur la dernière syllabe accentuée, et la rime tombe sur le temps fort. Une rime pauvre (« toi / moi ») ne porte pas : chercher des sons pleins.
- ENCHAÎNEMENTS PERCUTANTS : le dernier mot d'un vers appelle le premier du suivant (question/réponse, opposition, relance). Le pre-chorus crée la tension, le refrain la libère ; le pont surprend puis ramène le refrain.
- VERS COURTS ET CHANTABLES : 6 à 10 syllabes par vers, une idée par vers, une image concrète plutôt qu'un concept abstrait. Le rythme des vers reste régulier d'une strophe à l'autre.
- PAS DE « LANGUE IA » : interdits — « je m'envole vers l'infini », « briser mes chaînes », « un océan de larmes », « des étoiles plein les yeux », « libre comme un oiseau », « au bout de mes rêves », « je suis né pour briller », « la vie est un voyage », « dans la nuit infinie », « toujours plus haut ». Être concret, sensoriel, spécifique : un objet, un geste, un lieu, une heure.
- PAS DE REMPLISSAGE : supprimer « vraiment », « tellement », « juste », « un peu », « tout le temps » quand ils ne portent pas le rythme. Un vers = une image, pas une explication.
- EXACTEMENT CE QU'IL FAUT : 6 à 10 lignes par couplet, 4 à 6 lignes par refrain, 2 à 4 lignes par pont, intro et outro réduites aux balises (+ éventuellement un ad-lib de 3 mots max entre parenthèses).
- CHANTABLE DANS LA LANGUE DEMANDÉE : rimer et compter les syllabes dans cette langue (pas une traduction de l'anglais), avec des sons ouverts sur les voyelles finales des refrains.`;

export const SUNO_SECTION_TAGS = [
  'Intro', 'Verse', 'Pre-Chorus', 'Chorus', 'Post-Chorus', 'Hook', 'Bridge', 'Breakdown', 'Build', 'Drop',
  'Interlude', 'Instrumental', 'Instrumental Break', 'Solo', 'Guitar Solo', 'Drum Break', 'Outro', 'End', 'Fade Out', 'Spoken', 'Refrain',
] as const;

export interface SunoPack {
  title: string;
  style: string;
  excludeStyles: string;
  lyrics: string;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+\d+$/, '').trim();
const KNOWN_TAGS = new Set(SUNO_SECTION_TAGS.map((t) => t.toLowerCase()));

const LYRIC_VOWELS = 'aeiouyàâäéèêëîïôöùûüœæ';
const VOWEL_RE = new RegExp(`[${LYRIC_VOWELS}]+`, 'g');
const FRENCH_SHORT_WORDS = /^(le|de|ce|je|me|ne|se|que|te|re|la|ma|ta|sa)$/;

/** Nombre de syllabes approximatif d'un vers (français / anglais), pour la prosodie. */
export function countSyllables(line: string): number {
  const words = (line || '').toLowerCase().replace(/[^a-zà-ÿœæ' ]+/g, ' ').split(/\s+/).filter(Boolean);
  let total = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    let n = (w.match(VOWEL_RE) || []).length;
    // Le e final ne se chante que devant une consonne : « chante plus » (chan-te
    // plus) mais « tombe au loin » et « la ville » gardent le e muet.
    const mute = /e?s?e$/.test(w) && w.length > 3 && n > 1 && !FRENCH_SHORT_WORDS.test(w);
    if (mute) {
      const next = words[i + 1];
      const beforeConsonant = !!next && !/^[aeiouyàâäéèêëîïôöùûüœæh]/.test(next);
      if (!beforeConsonant) n -= 1;
    }
    total += Math.max(1, n);
  }
  return total;
}

/**
 * Clé de rime : à partir de la dernière voyelle accentuée du dernier mot
 * (« fort » → « or », « décor » → « or », « encore » → « or », « lumière » →
 * « ere », « bruit » → « ui »). Le e final muet est ignoré, comme au chant.
 */
export function rhymeKey(line: string): string {
  const words = (line || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z' ]+/g, ' ').split(/\s+/).filter(Boolean);
  let last = (words[words.length - 1] || '').replace(/'/g, '');
  if (!last) return '';
  // « encore » → « encor » : le e final muet ne porte pas la rime.
  if (/e$/.test(last) && last.length > 3) last = last.slice(0, -1);
  // Consonnes finales muettes du français : « fort » rime avec « encore »,
  // « nuit » avec « lui », « amours » avec « toujours ».
  if (/[tsxz]$/.test(last) && last.length > 3) last = last.slice(0, -1);
  if (/e?s$/.test(last) && last.length > 3) last = last.replace(/e?s$/, '');
  // Son de rime = dernière voyelle + consonne(s) qui suivent : « fort » → « or »,
  // « encore » → « or », « nuit » → « ui », « amours » → « our ».
  const src = last.replace(/[^a-z]/g, '');
  const m = src.match(new RegExp(`([${LYRIC_VOWELS}][^${LYRIC_VOWELS}]*)$`));
  return m ? m[1] : src.slice(-2);
}

/** Formules creuses typiques d'un texte écrit par une IA (à bannir). */
const SUNO_AI_LYRIC_CLICHES: Array<[RegExp, string]> = [
  [/m'envole vers l'infini|m'envoler vers l'infini/i, '« je m’envole vers l’infini »'],
  [/briser? (les|mes|nos|tes) cha[iî]nes/i, '« briser les chaînes »'],
  [/(un )?oc[ée]an de larmes/i, '« un océan de larmes »'],
  [/[ée]toiles plein les yeux/i, '« des étoiles plein les yeux »'],
  [/libre comme (un oiseau|l'oiseau)/i, '« libre comme un oiseau »'],
  [/au bout de (mes|nos) r[êe]ves/i, '« au bout de mes rêves »'],
  [/(je suis )?n[ée]e? pour briller/i, '« né pour briller »'],
  [/la vie est un voyage/i, '« la vie est un voyage »'],
  [/dans la nuit infinie/i, '« dans la nuit infinie »'],
  [/toujours plus haut/i, '« toujours plus haut »'],
  [/comme un papillon dans la nuit/i, '« comme un papillon dans la nuit »'],
  [/quand la nuit tombe sur la ville/i, '« quand la nuit tombe sur la ville »'],
  [/la musique dans (le|mon) c[œoe]ur/i, '« la musique dans le cœur »'],
  [/danser? sous les [ée]toiles/i, '« danser sous les étoiles »'],
];

export interface SunoLyricCraftItem {
  id: string;
  label: string;
  ok: boolean;
  hint: string;
}

/**
 * Contrôle éditorial des paroles : balises, refrain répété, accroche, rimes,
 * longueur des vers, clichés IA, structure. Utilisé à la fois par le validateur
 * (avertissements) et par l'interface (checklist « machine à tube »).
 */
export function checkSunoLyricCraft(lyrics: string, opts: { instrumental?: boolean } = {}): SunoLyricCraftItem[] {
  const items: SunoLyricCraftItem[] = [];
  const text = (lyrics || '').trim();
  const rawLines = text.split('\n').map((l) => l.trim());
  const isTag = (l: string) => /^\[[^\]]+\]$/.test(l);
  const inlineTag = rawLines.some((l) => !isTag(l) && /\[[^\]]+\]/.test(l));
  items.push({
    id: 'tags',
    label: 'Balises seules sur leur ligne',
    ok: rawLines.filter(Boolean).length === 0 || (!inlineTag && rawLines.some(isTag)),
    hint: 'Chaque [Section] est seule sur sa ligne, sans texte autour.',
  });
  if (opts.instrumental) return items;

  // Découpage en sections.
  const sections: Array<{ tag: string; lines: string[] }> = [];
  for (const l of rawLines) {
    if (!l) continue;
    if (isTag(l)) sections.push({ tag: l.slice(1, -1).split(/[:|]/)[0].trim().toLowerCase().replace(/\s+\d+$/, ''), lines: [] });
    else if (sections.length) sections[sections.length - 1].lines.push(l);
    else sections.push({ tag: '', lines: [l] });
  }
  const nonEmpty = (s: { lines: string[] }) => s.lines.filter((l) => !/^\(.*\)$/.test(l));
  const chorus = sections.filter((s) => s.tag === 'chorus');
  const verses = sections.filter((s) => s.tag === 'verse');
  const chorusTexts = chorus.map((s) => nonEmpty(s).join('\n').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z\n]/g, '').trim()).filter(Boolean);

  items.push({
    id: 'structure',
    label: 'Deux couplets et au moins deux refrains',
    ok: verses.length >= 2 && chorus.length >= 2,
    hint: 'Structure : [Verse 1] … [Chorus] … [Verse 2] … [Chorus] … [Bridge] … [Chorus] … [Outro].',
  });

  items.push({
    id: 'chorus-repeat',
    label: 'Refrain répété à l’identique',
    ok: chorusTexts.length >= 2 && new Set(chorusTexts).size === 1,
    hint: 'Ne réécris pas le refrain : la répétition à l’identique est ce qui le rend mémorable.',
  });

  // Accroche : phrase courte répétée dans le morceau, priorité au refrain.
  const lines = rawLines.filter((l) => l && !isTag(l) && !/^\(.*\)$/.test(l));
  const normLine = (l: string) => l.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const counts = new Map<string, number>();
  for (const l of lines) {
    const first = normLine(l).split(/[,.;!?]/)[0].trim();
    if (first) counts.set(first, (counts.get(first) || 0) + 1);
  }
  const hook = [...counts.entries()].filter(([l, n]) => n >= 2 && l.split(' ').length >= 2 && l.split(' ').length <= 6).map(([l]) => l)[0];
  items.push({
    id: 'hook',
    label: 'Accroche courte répétée',
    ok: !!hook,
    hint: 'Une phrase de 3 à 6 mots qui revient au moins deux fois : c’est elle qu’on retient (et qui peut devenir le titre).',
  });

  // Rimes : proportion de vers adjacents qui riment.
  let pairs = 0;
  let rhymes = 0;
  for (const s of sections) {
    const ls = nonEmpty(s);
    for (let i = 1; i < ls.length; i++) {
      const a = rhymeKey(ls[i - 1]);
      const b = rhymeKey(ls[i]);
      if (!a || !b) continue;
      pairs++;
      if (a === b) rhymes++;
    }
  }
  items.push({
    id: 'rhyme',
    label: 'Rimes qui claquent',
    ok: pairs === 0 ? false : rhymes / pairs >= 0.5,
    hint: 'Viser AABB ou ABAB avec des sons pleins sur la syllabe accentuée : une rime doit s’entendre.',
  });

  // Longueur des vers (6 à 10 syllabes, jamais plus de 12).
  const longLines = lines.filter((l) => countSyllables(l) > 12);
  items.push({
    id: 'line-length',
    label: 'Vers courts et chantables',
    ok: longLines.length === 0,
    hint: longLines.length ? `Vers trop long : « ${longLines[0].slice(0, 60)} »` : '6 à 10 syllabes par vers.',
  });

  // Clichés IA.
  const cliche = SUNO_AI_LYRIC_CLICHES.find(([re]) => re.test(text));
  items.push({
    id: 'no-cliche',
    label: 'Aucune formule « IA »',
    ok: !cliche,
    hint: cliche ? `Formule creuse détectée : ${cliche[1]} — préférer une image concrète.` : 'Images concrètes (objet, geste, lieu) plutôt que concepts abstraits.',
  });

  return items;
}

/**
 * Corrige les maladresses de balisage les plus fréquentes des modèles, SANS
 * toucher au texte des paroles : balise collée au vers, balise entre parenthèses,
 * balise en fin de ligne.
 */
export function repairSunoLyricsFormatting(lyrics: string): { lyrics: string; changed: boolean } {
  const original = lyrics || '';
  let out = original;
  // (Chorus) ou (Refrain) seuls sur la ligne → [Chorus] / [Refrain]
  out = out.replace(/^\s*\((intro|verse\s*\d*|chorus|refrain|pre-chorus|bridge|pont|outro|hook|solo|instrumental|end|fade out)\)\s*$/gim, (_m, tag: string) => `[${tag.trim().replace(/^./, (c) => c.toUpperCase())}]`);
  const lines = out.split('\n');
  const fixed: string[] = [];
  for (const raw of lines) {
    const line = raw.trimEnd();
    const m = line.match(/^\s*(\[[^\]]{1,80}\])\s*(.+)$/);
    if (m && m[2].trim()) {
      fixed.push(m[1]);
      fixed.push(m[2].trim());
      continue;
    }
    const end = line.match(/^\s*(.+?)\s*(\[[^\]]{1,80}\])$/);
    if (end && end[1].trim()) {
      fixed.push(end[2]);
      fixed.push(end[1].trim());
      continue;
    }
    fixed.push(line);
  }
  out = fixed.join('\n');
  return { lyrics: out, changed: out !== original };
}

export type SunoPromptMode = 'libre' | 'analyse' | 'transform';

export function validateSunoPack(
  pack: SunoPack,
  opts: { instrumental?: boolean; mode?: SunoPromptMode; targetId?: string } = {},
): PromptCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const { title, style, excludeStyles, lyrics } = pack;

  if (!title.trim()) errors.push('Titre manquant.');
  if (title.length > SUNO_LIMITS.title) errors.push(`Titre trop long : ${title.length}/${SUNO_LIMITS.title}.`);

  if (!style.trim()) errors.push('Style manquant.');
  if (style.length > SUNO_LIMITS.style) errors.push(`Style trop long : ${style.length}/${SUNO_LIMITS.style}.`);
  if (/[[\]]/.test(style)) errors.push('Pas de crochets dans le champ Style (les balises vont dans les paroles).');
  if (/\n/.test(style.trim())) errors.push('Style : une seule ligne de descripteurs.');
  if (style.length > SUNO_LIMITS.styleComfort && style.length <= SUNO_LIMITS.style) warnings.push(`Style long (${style.length} car.) : les descripteurs essentiels doivent venir en premier.`);
  const descriptors = style.split(',').map((s) => s.trim()).filter(Boolean);
  if (descriptors.length < 3) warnings.push('Style : viser 4 à 8 descripteurs (genre, ambiance, voix, instruments, tempo).');
  if (descriptors.length > 12) warnings.push(`Style : ${descriptors.length} descripteurs, trop dilués (viser 4 à 8).`);
  if (!opts.instrumental && !/\b(vocal|vocals|voice|singer|rap|choir)\b/i.test(style)) warnings.push('Style : préciser le type de voix (ex. "female vocals").');
  if (/\bin the style of\b/i.test(style)) warnings.push('Éviter « in the style of <artiste> » : décrire l\'époque, le genre et les traits sonores.');

  // Priorité « voix et instruments humains » : on signale ce qui produit une
  // voix IA flagrante (machine) et ce qui manque pour sonner humain (souffle).
  const humanCue = /\b(breath|breathy|breathing|breaths|whisper|whispered|rasp|raspy|air|airy|sigh|sighs|grain|chest|fistul|falsetto|close-miked|intimate|live take|room|live|real|played)\b/i;
  const machineCue = /\b(robotic|robot|autotune|auto-tune|vocoder|synthetic|android|cyborg|talk ?box|ai voice)\b/i;
  if (!opts.instrumental && machineCue.test(style)) {
    warnings.push('Style : « robotic / autotune / synthetic » donne une voix IA flagrante — décrire plutôt un grain humain et mettre ces mots dans Exclude Styles.');
  }
  if (!opts.instrumental && !humanCue.test(style)) {
    warnings.push('Style : préciser le grain de voix humain (souffle, respirations, timbre, proximité du micro) — c\'est ce qui évite la voix IA lisse.');
  }
  if (!opts.instrumental && !/\b(autotune|auto-tune|vocoder|robotic|synthetic)\b/i.test(excludeStyles)) {
    warnings.push('Exclude Styles : écarter autotune, vocoder et robotic vocals (voix IA sans émotion).');
  }

  // Artefacts IA reconnaissables : risers, whooshes, glitch, bitcrush, fausses
  // cordes, batteries plastiques — à écarter, jamais à demander dans le Style.
  const aiArtifactCue = /\b(riser|whoosh|glitch|bitcrush|fake strings|plastic drums|quantized drums|stock sound|digital noise|cheap synth)\b/i;
  if (aiArtifactCue.test(style)) {
    warnings.push('Style : bruit reconnaissable « IA » (riser, whoosh, glitch, bitcrush, fausses cordes, batterie plastique) — le retirer du Style et l\'écarter dans Exclude Styles.');
  }
  if (!/\b(riser|whoosh|glitch|bitcrush|plastic drums|fake strings)\b/i.test(excludeStyles)) {
    warnings.push('Exclude Styles : écarter les bruits IA (riser, whoosh, glitch, bitcrush, plastic drums, fake strings).');
  }

  // Mode Transformation : le genre cible doit être présent et les instruments
  // réels doivent être nommés (même en électro/techno).
  if (opts.mode === 'transform' && opts.targetId) {
    const target = getSunoTransformTarget(opts.targetId);
    if (target) {
      // Le genre cible doit apparaître : on compare aux mots de genre du libellé et
      // des deux premiers descripteurs (le Style reste en anglais), en ignorant les
      // mots génériques de voix / production qui reviennent dans tous les modes.
      const GENERIC = new Set([
        'instruments', 'reels', 'warm', 'female', 'male', 'vocals', 'vocal', 'singer', 'voice',
        'audible', 'breath', 'breathy', 'live', 'real', 'played', 'analog', 'hand', 'drums', 'with',
      ]);
      const genreText = `${target.label} ${target.styleDescriptors.split(',').slice(0, 2).join(' ')}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      const words = genreText
        .replace(/[()]/g, ' ')
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 5 && !GENERIC.has(w));
      const styleNorm = style.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (!words.some((w) => styleNorm.includes(w))) {
        warnings.push(`Style (transformation) : le genre cible « ${target.label} » n\'apparaît pas dans le Style — commencer par le genre cible.`);
      }
      if (!/\b(live|real|played|acoustic|upright|orchestra|bass guitar|live drums)\b/i.test(style)) {
        warnings.push('Style (transformation) : préciser les instruments réels joués (live / real / played / analog), même en électro.');
      }
    }
  }

  if (excludeStyles.length > SUNO_LIMITS.exclude) errors.push(`Exclude Styles trop long : ${excludeStyles.length}/${SUNO_LIMITS.exclude}.`);
  if (/[[\]]/.test(excludeStyles)) errors.push('Pas de crochets dans Exclude Styles.');

  const lyr = lyrics.trim();
  if (!lyr) errors.push('Paroles / structure manquantes.');
  if (lyrics.length > SUNO_LIMITS.lyrics) errors.push(`Paroles trop longues : ${lyrics.length}/${SUNO_LIMITS.lyrics}.`);
  else if (lyrics.length > SUNO_LIMITS.lyricsComfort) warnings.push(`Paroles > ${SUNO_LIMITS.lyricsComfort} car. : risque de sections expédiées.`);
  if (lyr) {
    const lines = lyr.split('\n').map((l) => l.trim());
    const firstLine = lines.find(Boolean) || '';
    if (!/^\[[^\]]+\]$/.test(firstLine)) errors.push('Les paroles doivent commencer par une balise de section seule sur sa ligne (ex. [Intro]).');
    const tagLines = lines.filter((l) => /^\[[^\]]*\]$/.test(l));
    const inline = lines.filter((l) => /\S\[[^\]]+\]|\[[^\]]+\]\S/.test(l) && !/^\[[^\]]*\]$/.test(l));
    if (inline.length) errors.push('Chaque balise [Section] doit être seule sur sa ligne.');
    const baseTags = tagLines.map((l) => norm(l.slice(1, -1).split(/[:|]/)[0]));
    if (!baseTags.length) errors.push('Aucune balise de structure ([Verse], [Chorus]…).');
    const unknown = [...new Set(baseTags.filter((b) => !KNOWN_TAGS.has(b)))];
    if (unknown.length) warnings.push(`Balises non standard : ${unknown.join(', ')}.`);
    if (tagLines.some((l) => l.length > 120)) errors.push('Une balise dépasse 120 caractères : garder des descripteurs courts après « : ».');
    if (!opts.instrumental) {
      if (!baseTags.includes('verse')) warnings.push('Aucun [Verse].');
      if (!baseTags.includes('chorus')) warnings.push('Aucun [Chorus].');
    }
    if (/```|\*\*|^#+\s/m.test(lyrics)) errors.push('Pas de Markdown dans les paroles.');
    if (/\b(Dm|Am|Cmaj7|G7|BPM)\b/.test(tagLines.join(' '))) warnings.push('Tempo/tonalité dans une balise de section : à placer dans Style.');
    const adlibs = lyrics.match(/\(([^)]*)\)/g) || [];
    if (adlibs.some((a) => countWords(a) > 3)) warnings.push('Ad-libs entre parenthèses : 3 mots maximum.');
    // « Machine à tube » : un morceau se retient par son refrain. On signale ce qui
    // rend un texte plat (pas de refrain répété, pas d'accroche, pas de rimes,
    // vers trop longs, formules IA) sans bloquer la génération.
    for (const item of checkSunoLyricCraft(lyrics, { instrumental: opts.instrumental })) {
      if (!item.ok) warnings.push(`Paroles (${item.label}) : ${item.hint}`);
    }
  }
  return finish(errors, warnings);
}

/** Extrait un SunoPack d'une réponse au format ### Title / Style of Music / Exclude Styles / Lyrics. */
export function parseSunoPack(markdown: string): SunoPack | null {
  const block = (heading: string): string | null => {
    const re = new RegExp(`###\\s*${heading}\\s*\\n\`\`\`[a-z]*\\n([\\s\\S]*?)\\n\`\`\``, 'i');
    const m = markdown.match(re);
    return m ? m[1].trim() : null;
  };
  const title = block('Title');
  const style = block('Style of Music');
  const exclude = block('Exclude Styles');
  const lyrics = block('Lyrics');
  if (title === null || style === null || lyrics === null) return null;
  return { title, style, excludeStyles: exclude && !/^none$/i.test(exclude) ? exclude : '', lyrics };
}

export interface SunoAnalysisPack {
  /** Résumé d'analyse du style (genre, époque, BPM, voix, instruments, structure). */
  analysis: string;
  pack: SunoPack;
}

/**
 * Extrait l'analyse + le pack d'une réponse en mode Analyse / Transformation :
 * ### Analyse du style (bloc texte) puis les 4 blocs du pack. L'analyse est
 * optionnelle : si absente, seul le pack est renvoyé avec analysis vide.
 */
export function parseSunoAnalysisPack(markdown: string): SunoAnalysisPack | null {
  const pack = parseSunoPack(markdown);
  if (!pack) return null;
  const re = /###\s*Analyse du style\s*\n```[a-z]*\n([\s\S]*?)\n```/i;
  const m = markdown.match(re);
  return { analysis: m ? m[1].trim() : '', pack };
}

export const SUNO_FORMAT_RULES = `FORMAT SUNO v6 (aide officielle Suno + API) — réponds EXACTEMENT avec ces quatre blocs, rien d'autre :

### Title
\`\`\`text
<titre, 80 caractères maximum>
\`\`\`
### Style of Music
\`\`\`text
<UNE ligne de descripteurs en anglais séparés par des virgules>
\`\`\`
### Exclude Styles
\`\`\`text
<éléments à bannir séparés par des virgules, ou none>
\`\`\`
### Lyrics
\`\`\`text
[Intro]
[Verse 1]
…
[End]
\`\`\`

Règles :
- Voix et instruments humains AVANT tout effet : décrire une personne qui chante (âge, timbre, souffle, respirations audibles) et 2–3 instruments réellement joués ; écarter autotune, vocoder et voix robotique dans Exclude Styles (voir « VOIX ET INSTRUMENTS HUMAINS »).
- Style of Music (champ séparé, 1 000 caractères max ; viser 100–300) : genre et sous-genre D'ABORD, puis ambiance, type de voix (genre + timbre + souffle), 2–3 instruments clés, tempo (BPM) et tonalité si utile, production. 4 à 8 descripteurs, texte simple, AUCUN crochet, AUCUN nom d'artiste ni "in the style of" : décrire époque, genre et traits sonores.
- Exclude Styles (1 000 max) : ce qu'on ne veut pas (instruments, genres, types de voix), mots simples. "none" si rien.
- Lyrics (5 000 max ; viser 3 000 : au-delà les sections sont souvent expédiées) : chaque balise de structure SEULE sur sa ligne — [Intro], [Verse 1], [Pre-Chorus], [Chorus], [Verse 2], [Chorus], [Bridge], [Instrumental Break], [Chorus], [Outro], [End]. Un descripteur court après deux-points est permis ("[Verse 1: soft, intimate vocals]", 6 mots max). Le tempo, la tonalité et les instruments vont dans Style, pas dans les balises.
- Vers courts (6–10 syllabes), rimes qui claquent, refrain répété à l'identique, accroche de 3 à 6 mots répétée. Ad-libs entre parenthèses rares, 3 mots maximum. Pas de Markdown, pas d'accords dans les paroles.
- Applique intégralement « PAROLES — MACHINE À TUBE » : structure identifiable, refrain mémorable, images concrètes, zéro formule creuse. C'est le refrain qui fait le morceau, pas le couplet.
- Durée : une génération v6 dure jusqu'à 8 min ; 3–4 min ≈ 2 couplets + 3 refrains + pont. Instrumental : seulement des balises ([Intro], [Solo], [Instrumental Break], [Outro], [End]) ; mettre "instrumental" dans Style et "vocals" dans Exclude Styles.
- Aucune promesse de rendu ("qualité studio", fréquence d'échantillonnage, matériel de studio) : Suno ne les garantit pas.`;

/** Format de sortie des modes Analyse / Transformation : analyse + pack Suno. */
export const SUNO_ANALYSIS_FORMAT_RULES = `FORMAT DE SORTIE (MODES ANALYSE / TRANSFORMATION) — réponds EXACTEMENT avec ces cinq blocs, rien d'autre :

### Analyse du style
\`\`\`text
<résumé en français : genre, époque, BPM, tonalité, instruments, type de voix, structure, thèmes — ce qui est gardé et ce qui change>
\`\`\`
### Title
\`\`\`text
<titre NOUVEAU, 80 caractères maximum>
\`\`\`
### Style of Music
\`\`\`text
<UNE ligne de descripteurs en anglais séparés par des virgules>
\`\`\`
### Exclude Styles
\`\`\`text
<éléments à bannir séparés par des virgules, ou none>
\`\`\`
### Lyrics
\`\`\`text
[Intro]
[Verse 1]
…
[End]
\`\`\`

L'analyse est courte (5 à 8 lignes) et factuelle : elle explique ce qui est conservé de l'original et ce qui est transformé. Le pack suit les mêmes règles que le format Suno v6 (voix humaine, instruments réels, balises seules sur leur ligne).`;

export function buildSunoSystemInstruction(mode: SunoPromptMode = 'libre', opts: { targetId?: string } = {}): string {
  const base = `Tu es parolier, producteur et prompt-designer Suno v6. Tu produis un pack prêt à coller dans le mode Custom de Suno, dont la priorité absolue est une voix humaine crédible et des instruments réellement joués — et dont le refrain doit rester en tête après une seule écoute.`;
  if (mode === 'analyse') {
    return `${base}\n\n${SUNO_COPYRIGHT_SAFETY_RULES}\n\n${SUNO_HIT_LYRICS_RULES}\n\n${HUMAN_VOICE_AND_INSTRUMENTS_RULES}\n\n${SUNO_ANTI_CLONE_RULES}\n\n${SUNO_FORMAT_RULES}\n\n${SUNO_ANALYSIS_FORMAT_RULES}`;
  }
  if (mode === 'transform') {
    const target = opts.targetId ? getSunoTransformTarget(opts.targetId) : null;
    const targetLine = target
      ? `\n\nMODE CIBLE DEMANDÉ : ${target.label}. Descripteurs de référence : "${target.styleDescriptors}". À écarter : ${target.excludeAdditions}. ${target.productionNote}`
      : `\n\nMODE CIBLE DEMANDÉ : celui indiqué dans la demande utilisateur (techno electro, classique, jazz, rock, folk, lo-fi, house, synthwave, trap, metal, bossa nova…).`;
    return `${base}\n\n${SUNO_COPYRIGHT_SAFETY_RULES}\n\n${SUNO_HIT_LYRICS_RULES}\n\n${HUMAN_VOICE_AND_INSTRUMENTS_RULES}\n\n${SUNO_TRANSFORM_RULES}${targetLine}\n\n${SUNO_FORMAT_RULES}\n\n${SUNO_ANALYSIS_FORMAT_RULES}`;
  }
  return `${base}\n\n${SUNO_COPYRIGHT_SAFETY_RULES}\n\n${SUNO_HIT_LYRICS_RULES}\n\n${HUMAN_VOICE_AND_INSTRUMENTS_RULES}\n\n${SUNO_FORMAT_RULES}`;
}

/** Instruction système du mode Analyse (style connu → inspiration ultra-proche). */
export function buildSunoAnalysisSystemInstruction(): string {
  return buildSunoSystemInstruction('analyse');
}

/** Instruction système du mode Transformation (original gardé, mode changé). */
export function buildSunoTransformSystemInstruction(targetId?: string): string {
  return buildSunoSystemInstruction('transform', { targetId });
}

/** Style Suno plain-text issu d'une analyse audio (tempo + énergie), sans crochets ni jargon inventé. */
export function buildSunoStyleFromAnalysis(bpm: number, energy: 'low' | 'moderate' | 'high' | 'explosive'): string {
  const tempo = bpm >= 135 ? 'fast tempo' : bpm <= 90 ? 'slow downtempo' : 'midtempo';
  const feel =
    energy === 'explosive' ? 'high energy, live drums, real bass guitar'
    : energy === 'high' ? 'driving rhythm, real bass guitar, live drums'
    : energy === 'low' ? 'intimate, soft dynamics, upright piano'
    : 'balanced, organic, steady groove';
  return `${tempo}, ${bpm} BPM, warm vocals with audible breath, ${feel}`;
}

/* ───────────────────────────── LTX-2.3 22B Distilled ───────────────────────────── */

/**
 * Faits vérifiés (Hugging Face Lightricks/LTX-2.3, docs.ltx.io) :
 *  - le checkpoint « 22B distilled » appartient à LTX-2.3 (LTX-2 initial = 19B) : 8 étapes, CFG = 1 ;
 *  - audio 48 kHz (vocodeur BWE) synchronisé avec la vidéo ; 24 fps ; largeur/hauteur multiples de 32 ;
 *  - la résolution n'est PAS fixée à 720p : elle se règle dans l'outil (l'API officielle propose 720p à 4K).
 * Sources : https://huggingface.co/Lightricks/LTX-2.3 · https://docs.ltx.io/models/ltx-2-3.md
 *           https://ltx.io/blog/ltx-2-3-prompt-guide · https://ltx.io/blog/directing-dialogue-and-acting
 */
export const LTX_DIALOGUE_RULES = `AUDIO ET DIALOGUE LTX-2.3 (guide officiel Lightricks) :
- Décrire l'audio dans le même paragraphe, pas en appendice : ambiance (son principal + caractère de l'espace), bruitages, musique éventuelle.
- Dialogue entre guillemets ; préciser langue et accent si utile ; décrire la voix (âge, timbre, débit, souffle).
- Découper une longue réplique en courtes phrases séparées par une direction d'acteur physique (pause, regard, souffle, voix qui se brise). Exprimer l'émotion par des indices physiques, jamais par une étiquette.
- Adapter la longueur du prompt à la durée : un prompt court pour un clip long fait expédier l'action (10 s ≈ 241 images à 24 fps ; 8n+1).`;

/* ───────────────────────────── Kling ───────────────────────────── */

/**
 * Faits vérifiés (kling.ai, 2026-10-25) : modèle le plus récent = Kling 4.0 (3–30 s, 720p/1080p/4K, audio
 * stéréo natif, texte ≤ 8 000 tokens). Kling 3.0 : 3–15 s. Kling 2.6 : 5 ou 10 s. La carte « Kling 1.5 Pro » est
 * obsolète (absente de la carte officielle des capacités).
 * Sources : https://kling.ai/quickstart/kling-4-model-user-guide · https://kling.ai/document-api/guides/capability-map/video.md
 *           Structure sujet+mouvement+décor : https://docs.klipse-ai.com/en/prompts/kling (source tierce)
 */
export const KLING_LIMITS = { maxChars: 8000, minSec: 3, maxSec: 30 } as const;

export function validateKlingPrompt(text: string, opts: { durationSec?: number } = {}): PromptCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const t = (text || '').trim();
  if (!t) return finish(['Prompt Kling vide.'], warnings);
  if (CLI_FLAG.test(t)) errors.push('Pas d\'options "--" : Kling ne les lit pas.');
  if (t.length > KLING_LIMITS.maxChars) errors.push(`Trop long : ${t.length} caractères (≈ 8 000 tokens max, on borne à ${KLING_LIMITS.maxChars}).`);
  if (/\b(masterwork|masterpiece|8k|4k|best quality)\b/i.test(t)) warnings.push('Mots de qualité inutiles : la résolution se choisit dans Kling.');
  const negations = (t.match(/\b(no|never|without|don't|do not)\b/gi) || []).length;
  if (negations > 4) warnings.push('Trop de négations : Kling recommande de décrire ce qu\'on veut voir (seuls « no subtitles » et « no background music » sont utiles).');
  let prev = -1;
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*s\b/g)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (b <= a) errors.push(`Intervalle ${m[0]} incohérent.`);
    if (a < prev) errors.push(`Intervalle ${m[0]} non croissant.`);
    if (opts.durationSec && b > opts.durationSec + 0.01) errors.push(`Intervalle ${m[0]} dépasse la durée (${opts.durationSec}s).`);
    prev = b;
  }
  if (opts.durationSec && (opts.durationSec < KLING_LIMITS.minSec || opts.durationSec > KLING_LIMITS.maxSec)) warnings.push(`Durée Kling 4.0 : ${KLING_LIMITS.minSec}–${KLING_LIMITS.maxSec} s.`);
  return finish(errors, warnings);
}

export const KLING_FORMAT_RULES = `FORMAT KLING (guide officiel Kling 4.0 ; 3.0 et 2.6 : même logique, durées plus courtes) — prompt final en ANGLAIS, prose descriptive, sans balises ni options "--" :
1. Réglages globaux : scène et matière, style visuel, ton de caméra.
2. Séquence chronologique avec intervalles "0–4 s: …", "4–9 s: …", "9 s–fin: …" (image + action + émotion ; mouvement de caméra + détails ; plan final). Les intervalles couvrent exactement la durée demandée, sans dépasser. Pour un plan simple : sujet + mouvement + décor, puis caméra, lumière, ambiance, en phrases courtes, un seul mouvement principal par plan.
3. Audio : dialogue ou voix off entre guillemets dans leur langue (préciser âge, timbre, débit, émotion), ambiance, bruitages, musique.
- Décrire ce qu'on veut voir avec des détails concrets (pas "premium look" mais "contre-jour latéral, fond flou, grain mat"). Pas de négations, sauf "no subtitles" et "no background music" si nécessaire. Pas de mots de qualité (4K, masterwork) : résolution et durée se règlent dans Kling.
- Limites : Kling 4.0 = 3–30 s, 720p/1080p/4K, audio stéréo natif, texte ≤ 8 000 tokens ; Kling 3.0 = 3–15 s ; Kling 2.6 = 5 ou 10 s.`;

/* ───────────────────────────── Krea ───────────────────────────── */

/**
 * Faits vérifiés : Krea 2 (et Krea 3, sorti le 2026-10-15) sont des modèles d'IMAGE ; la vidéo temps réel de Krea est
 * « Krea Realtime 14B » (distillé de Wan 2.1 14B, génération autorégressive en flux) ; l'upscaler vidéo est un outil
 * séparé (facteurs 1x/2x/4x/8x selon le plan). Aucun paramètre « Motion Strength » ni « Upscale Sharpness » n'est documenté.
 * Sources : https://www.krea.ai/blog/krea-realtime-14b · https://docs.daydream.live/scope/reference/pipelines/krea-realtime
 *           https://www.krea.ai/blog/introducing-krea-3 · https://www.krea.ai/blog/best-ai-video-enhancers-in-2026-blurry-video-to-hd-and-4k
 */
export function validateKreaPrompt(text: string): PromptCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const t = (text || '').trim();
  if (!t) return finish(['Prompt Krea vide.'], warnings);
  if (CLI_FLAG.test(t)) errors.push('Pas d\'options "--".');
  if (/\([^)]+:\s*\d+(\.\d+)?\)/.test(t)) errors.push('Pas de pondération (mot:1.2) : non documentée par Krea.');
  if (/motion strength|upscale sharpness/i.test(t)) errors.push('Paramètres inventés (Motion Strength / Upscale Sharpness) : non documentés par Krea.');
  if (countWords(t) < 20) warnings.push('Prompt court : Krea répond mieux aux descriptions longues et précises.');
  if (/\b(8k|octane render|masterpiece|trending on artstation)\b/i.test(t)) warnings.push('Mots-clés de qualité à retirer.');
  return finish(errors, warnings);
}

export const KREA_FORMAT_RULES = `FORMAT KREA (docs Krea + guide Krea Realtime) — deux livrables, en ANGLAIS :
A) IMAGE-CLÉ (Krea 2 ou Krea 3 : modèles d'image, pas de vidéo) : un paragraphe descriptif long — sujet, décor, éclairage, ambiance, style, matière — au ratio exact de la future vidéo. Tout ce qui compte (tenue, lumière, météo) doit être figé dans l'image. Pas de pondération (mot:1.2), pas d'options "--", pas de mots de qualité.
B) VIDÉO TEMPS RÉEL (Krea Realtime 14B) : chaque prompt contient un SUJET et un DÉCOR ancrés ; plans-séquences continus plutôt que montage rapide ; prompts longs et détaillés. Fournir 1 prompt de départ + 2 prompts d'évolution qui réutilisent le même sujet/décor (changement en direct pendant le flux).
C) UPSCALE (outil Krea Video Upscale, séparé) : indiquer seulement un facteur (2x pour une source compressée, 4x pour 720p propre → 4K ; disponibilité selon le plan).
- Ne cite aucun paramètre chiffré (Motion Strength, Sharpness…) : ils ne sont pas documentés.`;

/* ───────────────────────────── Udio ───────────────────────────── */

/**
 * Sources : https://help.udio.com/en/articles/10716541-prompt-like-a-master (topic + tags séparés par des virgules,
 * Style Reduction, chœurs entre parenthèses) · https://help.udio.com/en/articles/11166249-level-up-your-creations-with-guidance-tags
 * Limites : aucune limite de caractères publiée par Udio ; durée 32 s ou 2:10 par génération, extension jusqu'à 10 sections ;
 * téléchargements désactivés depuis le 29 octobre 2025 (relevé par apmonster.ai d'après l'aide Udio, à reconfirmer).
 */
export const UDIO_GUIDANCE_TAGS = ['Verse', 'Chorus', 'Intro', 'Outro', 'Bridge', 'Hook', 'Pre-chorus', 'Refrain', 'Post-chorus', 'Drop', 'Interlude', 'Instrumental Break', 'Instrumental', 'Build', 'Breakdown', 'Solo', 'Spoken Word', 'Choir', 'Announcer'] as const;

export function validateUdioPrompt(prompt: string, styleReduction = ''): PromptCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const t = prompt.trim();
  if (!t) errors.push('Prompt Udio vide.');
  if (/\n/.test(t)) errors.push('Prompt Udio : une seule ligne.');
  if (/[[\]]/.test(t)) errors.push('Pas de crochets dans le prompt Udio (les balises vont dans les paroles).');
  // Voix et instruments humains : signaler ce qui produit une voix IA flagrante.
  if (/\b(robotic|robot|autotune|auto-tune|vocoder|synthetic|ai voice)\b/i.test(t) && !/\b(robotic|autotune|vocoder|synthetic)\b/i.test(styleReduction)) {
    warnings.push('Prompt Udio : « robotic / autotune / synthetic » produit une voix IA flagrante — décrire un grain humain (souffle, respirations) et écarter ces mots via Style Reduction.');
  }
  if (t.length > 1500) warnings.push('Prompt Udio long (> 1 500 car., limite de travail).');
  if (t.split(',').map((s) => s.trim()).filter(Boolean).length < 3) errors.push('Format Udio : un sujet puis des tags séparés par des virgules (genre, ambiance…).');
  if (/[[\]]/.test(styleReduction)) errors.push('Pas de crochets dans Style Reduction.');
  return finish(errors, warnings);
}

export const UDIO_FORMAT_RULES = `FORMAT UDIO (aide Udio) :
- Prompt = un sujet court puis des tags séparés par des virgules, dans l'ordre : genre, voix humaine (timbre + souffle + respirations), ambiance, instruments acoustiques joués, tempo ("92 BPM"). Une seule ligne, sans crochets. Aucune limite de caractères publiée par Udio : rester sous 1 500.
- Style Reduction (Advanced Controls) : genres/styles à atténuer, sur une ligne séparée — c'est là qu'on écarte ce qui rend une génération artificielle (autotune, vocoder, robotic vocals, EDM synth lead, glitch, bruit numérique).
- Paroles : balises guidage seules sur leur ligne, parmi celles de l'aide Udio ([Verse], [Chorus], [Pre-chorus], [Bridge], [Instrumental Break], [Spoken Word], [Choir]…) ; chœurs entre (parenthèses). Les balises guident, elles ne commandent pas.
- Une génération dure 32 s ou 2:10 ; les morceaux plus longs se construisent avec Extend (jusqu'à 10 sections). Udio a désactivé les téléchargements en octobre 2025 : à vérifier dans l'application avant de promettre un export.`;

/* ───────────────────── Storyboard LTX (Studio Audio) ───────────────────── */

/** Instruction système du découpage audio → clips LTX-2 : mêmes règles officielles + sortie JSON. */
export function buildLtxStoryboardSystemInstruction(chunkDurationSec: number): string {
  return `Tu es un réalisateur de clips musicaux et un rédacteur de prompts pour LTX-2 (Lightricks). Tu analyses la demande de clip et les repères audio, puis tu conçois un storyboard continu : un clip de ${chunkDurationSec} s par morceau découpé.

CONTINUITÉ : le sujet principal (tenue, traits), l'ambiance et la palette restent identiques d'un clip à l'autre ; chaque clip décrit une action continue et naturelle (pas de téléportation). Adapte l'énergie au rôle du morceau (intro, verse, build, chorus, drop, outro).

SON HUMAIN D'ABORD : dans la description sonore de chaque clip (voix, ambiance, musique), privilégie une voix humaine réaliste (timbre, souffle, respirations audibles, micro proche) et des instruments acoustiques réellement joués. Jamais de voix robotique, d'autotune criard ni de bruit électronique de remplissage : l'émotion vient de la voix et du geste instrumental, pas d'un effet.

${LTX_FORMAT_RULES}

Le champ "ltxPrompt" de chaque clip applique ces règles à la lettre : un seul paragraphe anglais, 4 à 8 phrases, jamais de crochets.

FORMAT DE RÉPONSE : EXCLUSIVEMENT un JSON valide, sans texte autour :
{
  "storyAnalysis": "Direction artistique et continuité, en français (3 à 4 phrases).",
  "clips": [
    {
      "index": 1,
      "timecode": "00:00 - 00:20",
      "energy": "intro | verse | build | chorus | drop | outro",
      "sceneDescriptionFr": "Ce qui se passe dans ce morceau, en français (1 à 2 phrases).",
      "cameraMovement": "Une phrase anglaise sur la caméra.",
      "subjectAction": "Une phrase anglaise sur l'action.",
      "lightingAtmosphere": "Une phrase anglaise sur la lumière.",
      "voiceSync": "Lien avec la voix ou l'audio, en français.",
      "ltxPrompt": "Un seul paragraphe anglais conforme aux règles ci-dessus."
    }
  ]
}`;
}

/**
 * Nettoie le prompt d'un clip renvoyé par un LLM : aplatit les anciennes balises [Label: …], puis valide.
 * Renvoie '' si le résultat reste invalide (l'appelant utilise alors le prompt procédural, sans fausse réussite).
 */
export function sanitizeLtxClipPrompt(raw: unknown): { prompt: string; repaired: boolean } {
  if (typeof raw !== 'string' || !raw.trim()) return { prompt: '', repaired: false };
  const original = raw.trim().replace(/\s*\n+\s*/g, ' ');
  if (validateLtxPrompt(original).ok && countSentences(original) >= 3) return { prompt: original, repaired: false };
  const flat = flattenBracketPrompt(original).replace(/\s*\n+\s*/g, ' ');
  return validateLtxPrompt(flat).ok && countSentences(flat) >= 3 ? { prompt: flat, repaired: true } : { prompt: '', repaired: false };
}

/* ─────────────── MiniMax Hailuo H3 · FL2VA Pruned 20B (format #!PROMPT!) ─────────────── */

/**
 * Formalisme imposé pour MiniMax Hailuo H3 (FL2VA Pruned 20B) : huit blocs séparés par des lignes vides.
 * Principe : le modèle de langage ne rédige jamais la structure. Il renvoie une SPEC JSON (contenu créatif) ;
 * `parseFl2vaSpec` la nettoie, `composeFl2vaPrompt` produit le texte exact et `validateFl2vaPrompt` le vérifie.
 * `normalizeFl2vaText` répare mécaniquement un texte « presque bon » (balises <d>, titres de sections…).
 * Ce format est distinct du format « skill officiel h3-prompt-writing » (integrated_multimodal_description) ci-dessus.
 */
export const FL2VA_LIMITS = { maxChars: 7000, maxShots: 4, maxSubjects: 4, maxDialogueChars: 400 } as const;
export const FL2VA_HEADER = '#!PROMPT!: subject_definitions:';
export const FL2VA_ONE_SCENE = 'One continuous scene, one clear gag, no scene change, no additional dialogue.';
export const FL2VA_LAST_SHOT_END = 'End of the final shot, no additional dialogue.';
export const FL2VA_CUT = 'The scene then cuts cleanly to the next shot.';
export const FL2VA_LETTERING = 'Keep the lettering simple, correctly spelled and stable.';

export type Fl2vaGender = 'male' | 'female' | 'neutral';
export type Fl2vaOrgan = 'beak' | 'lip' | 'mouth';

export interface Fl2vaSubject {
  name: string;
  /** Description physique et vêtements, détaillée (anglais). */
  appearance: string;
  /** Style visuel à conserver, sans le mot « style » (ex. « anime-inspired visual »). */
  keepStyle: string;
  gender: Fl2vaGender;
  /** Organe de la synchronisation labiale : bec, lèvres, bouche. */
  organ: Fl2vaOrgan;
  /** true si une image de référence (<Picture N>) existe pour ce sujet. */
  hasReference: boolean;
}
export interface Fl2vaVoice { speaker: string; language: string; voice: string }
export type Fl2vaBeat = { action: string } | { dialogue: string; speaker: string; language: string };
export interface Fl2vaShot {
  scene: string;
  voices: Fl2vaVoice[];
  /** Répliques et actions dans l'ordre d'apparition (après la phrase de voix). */
  beats: Fl2vaBeat[];
  /** Mouvement de caméra final (la formule de fin est ajoutée automatiquement). */
  ending: string;
}
export interface Fl2vaSpec {
  /** Style global : genre, éclairage, animation, synchro labiale précise. */
  globalStyle: string;
  subjects: Fl2vaSubject[];
  shots: Fl2vaShot[];
  soundscape: string;
  music: string;
}

const LANGUAGE_NAMES: Record<string, string> = {
  fr: 'French', français: 'French', francais: 'French', french: 'French',
  en: 'English', anglais: 'English', english: 'English',
  es: 'Spanish', espagnol: 'Spanish', spanish: 'Spanish', español: 'Spanish',
  de: 'German', allemand: 'German', german: 'German', deutsch: 'German',
  it: 'Italian', italien: 'Italian', italian: 'Italian',
  pt: 'Portuguese', portugais: 'Portuguese', portuguese: 'Portuguese',
  nl: 'Dutch', néerlandais: 'Dutch', neerlandais: 'Dutch', dutch: 'Dutch',
  ar: 'Arabic', arabe: 'Arabic', arabic: 'Arabic',
  ja: 'Japanese', japonais: 'Japanese', japanese: 'Japanese',
  zh: 'Chinese', chinois: 'Chinese', chinese: 'Chinese',
  ko: 'Korean', coréen: 'Korean', coreen: 'Korean', korean: 'Korean',
  ru: 'Russian', russe: 'Russian', russian: 'Russian',
};

/** « français », « fr », « FRENCH » → « French » ; une langue inconnue garde son nom, avec une majuscule. */
export function fl2vaLanguageName(input: string): string {
  const k = (input || '').trim().toLowerCase();
  if (!k) return 'French';
  if (LANGUAGE_NAMES[k]) return LANGUAGE_NAMES[k];
  const clean = k.replace(/[^a-zà-ÿ -]/g, '').trim();
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : 'French';
}

const squash = (s: string) => (s || '').replace(/\s+/g, ' ').trim();
/** « N/A » est une valeur valide de non_diegetic_music (scène sans musique). */
export const MUSIC_NA = /^N\/A\.?$/i;
/** Phrase terminée par . ! ? ou … (jamais de double ponctuation). */
const endSentence = (s: string) => {
  const t = squash(s).replace(/[\s,;:]+$/, '');
  if (!t) return '';
  return /[.!?…]["'”»)]?$/.test(t) ? t : `${t}.`;
};
const article = (s: string) => (/^[aeiouAEIOU]/.test(s) ? 'an' : 'a');
const stripLeadingArticle = (s: string) => squash(s).replace(/^(an?|the)\s+/i, '');
const pronoun = (g: Fl2vaGender) => (g === 'male' ? 'His' : g === 'female' ? 'Her' : 'Their');

/** Insère « Keep the lettering simple… » après toute phrase qui décrit un texte lisible entre guillemets. */
export function ensureLettering(scene: string): string {
  if (scene.includes(FL2VA_LETTERING)) return scene;
  const parts = squash(scene).split(/(?<=[.!?])\s+/);
  const idx = parts.findIndex((p) => /\b(readable|legible)\b/i.test(p) && /["“«]/.test(p));
  if (idx < 0) {
    // « readable » et un texte entre guillemets dans le même paragraphe mais pas dans la même phrase : ajouter la consigne à la fin.
    return /\b(readable|legible)\b/i.test(scene) && /["“«]/.test(scene) ? `${squash(scene)} ${FL2VA_LETTERING}` : squash(scene);
  }
  parts.splice(idx + 1, 0, FL2VA_LETTERING);
  return parts.join(' ');
}

function subjectDefinition(s: Fl2vaSubject, pictureNo: number | null): string {
  const keep = squash(s.keepStyle).replace(/\s*\bstyle$/i, '') || 'original visual';
  const head = pictureNo
    ? `<${s.name}> is the person or character in <Picture ${pictureNo}>, preserving their identity and recognizable appearance.`
    : `<${s.name}> is a character of the target video, with an identity and appearance kept consistent in every shot.`;
  const tail = pictureNo
    ? `Keep exactly the same face, proportions, recognizable appearance and ${keep} style as Picture ${pictureNo}. Do not redesign the character.`
    : `Keep exactly the same face, proportions, recognizable appearance and ${keep} style in every shot. Do not redesign the character.`;
  return `${head} ${endSentence(s.appearance)} ${tail}`;
}

function referenceLine(pictures: number[]): string {
  const base = 'For the target video, at 0.00 seconds into the target video,';
  if (!pictures.length) return `${base} no reference picture is provided: every subject is fully defined by subject_definitions (from [Shot 1]).`;
  const tags = pictures.map((n) => `<Picture ${n}>`);
  const list = tags.length === 1 ? tags[0] : `${tags.slice(0, -1).join(', ')} and ${tags[tags.length - 1]}`;
  return `${base} ${list} (from [Shot 1]) ${tags.length === 1 ? 'is' : 'are'} fully referenced.`;
}

function voiceSentence(v: Fl2vaVoice, subjects: Fl2vaSubject[]): string {
  const sub = subjects.find((s) => s.name.toLowerCase() === v.speaker.toLowerCase());
  const organ = sub?.organ ?? 'lip';
  const pr = pronoun(sub?.gender ?? 'neutral');
  const voice = stripLeadingArticle(v.voice).replace(/[.\s]+$/, '');
  return `${v.speaker} speaks directly in ${v.language} with ${article(voice)} ${voice}. ${pr} ${organ} movements must precisely match every ${v.language} syllable.`;
}

/** Texte exact du formalisme. Hypothèse : la spec a déjà été nettoyée par parseFl2vaSpec. */
export function composeFl2vaPrompt(spec: Fl2vaSpec): string {
  let pic = 0;
  const pictures: number[] = [];
  const defs = spec.subjects.map((s) => {
    if (s.hasReference) { pic += 1; pictures.push(pic); return subjectDefinition(s, pic); }
    return subjectDefinition(s, null);
  });
  const blocks: string[] = [
    `${FL2VA_HEADER} ${defs.join(' ')} ${endSentence(spec.globalStyle)}`.trim(),
    referenceLine(pictures),
  ];
  const lastIdx = spec.shots.length - 1;
  spec.shots.forEach((shot, i) => {
    blocks.push(`[Shot ${i + 1}]`);
    blocks.push(endSentence(ensureLettering(shot.scene)));
    for (const v of shot.voices) blocks.push(voiceSentence(v, spec.subjects));
    for (const b of shot.beats) {
      if ('dialogue' in b) blocks.push(`<d>[${b.language}] ${squash(b.dialogue)}</d>`);
      else blocks.push(endSentence(b.action));
    }
    const closing = i === lastIdx ? (spec.shots.length === 1 ? FL2VA_ONE_SCENE : FL2VA_LAST_SHOT_END) : FL2VA_CUT;
    blocks.push(`${endSentence(shot.ending)} ${closing}`);
  });
  blocks.push('overall_soundscape', endSentence(spec.soundscape), 'non_diegetic_music', MUSIC_NA.test(spec.music.trim()) ? 'N/A' : endSentence(spec.music));
  return blocks.join('\n\n');
}

/* ── Spec : nettoyage déterministe d'un JSON de modèle ── */

export interface Fl2vaParseOptions {
  /** Une image de référence (<Picture 1>) accompagne la demande. */
  hasReference?: boolean;
  /** Nombre maximal de sujets référencés par une image (les suivants sont définis par le texte). Défaut : tous. */
  maxReferences?: number;
  /** Langue forcée des répliques (nom FR/EN/code). */
  language?: string;
  /** false : aucune réplique ni phrase de voix. */
  dialogue?: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? squash(v) : '');
const cleanName = (v: unknown) => str(v).replace(/[<>\[\]:#]/g, '').trim().slice(0, 40);
const cleanDialogue = (v: unknown) => str(v).replace(/<\/?d>/gi, '').replace(/[<>]/g, '').replace(/^\[[^\]]{1,30}\]\s*/, '').replace(/^["“«]\s*|\s*["”»]$/g, '').trim();

/** Nettoie et complète une spec ; lève une Error lisible (renvoyée au modèle pour le retry) si elle est inexploitable. */
export function parseFl2vaSpec(raw: unknown, opts: Fl2vaParseOptions = {}): { spec: Fl2vaSpec; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isObj(raw)) throw new Error('La spec doit être un objet JSON { globalStyle, subjects, shots, soundscape, music }.');
  const withDialogue = opts.dialogue !== false;
  const forcedLang = opts.language ? fl2vaLanguageName(opts.language) : '';

  const rawSubjects = Array.isArray(raw.subjects) ? raw.subjects : [];
  if (!rawSubjects.length) errors.push('subjects : au moins un sujet { name, appearance, keepStyle, gender, speaks }.');
  const subjects: Fl2vaSubject[] = [];
  let refs = 0;
  rawSubjects.slice(0, FL2VA_LIMITS.maxSubjects).forEach((s, i) => {
    if (!isObj(s)) { errors.push(`subjects[${i}] doit être un objet.`); return; }
    const name = cleanName(s.name);
    const appearance = str(s.appearance);
    if (!name) errors.push(`subjects[${i}].name manquant.`);
    if (appearance.length < 40) errors.push(`subjects[${i}].appearance trop court (description physique et vêtements détaillée, ≥ 40 caractères).`);
    const g = str(s.gender).toLowerCase();
    const o = str(s.speaks ?? s.organ).toLowerCase();
    const hasReference = !!opts.hasReference && refs === i && refs < (opts.maxReferences ?? Infinity);
    if (hasReference) refs += 1;
    subjects.push({
      name, appearance,
      keepStyle: str(s.keepStyle) || 'original visual',
      gender: g === 'male' || g === 'female' ? g : 'neutral',
      organ: o === 'beak' || o === 'mouth' ? o : 'lip',
      hasReference,
    });
  });

  const rawShots = Array.isArray(raw.shots) ? raw.shots : [];
  if (!rawShots.length) errors.push('shots : au moins un plan { scene, voices, beats, ending }.');
  const known = (n: string) => subjects.find((s) => s.name.toLowerCase() === n.toLowerCase());
  const shots: Fl2vaShot[] = [];
  rawShots.slice(0, FL2VA_LIMITS.maxShots).forEach((sh, i) => {
    if (!isObj(sh)) { errors.push(`shots[${i}] doit être un objet.`); return; }
    const scene = str(sh.scene);
    if (scene.length < 60) errors.push(`shots[${i}].scene trop court : cadrage, caméra, décor, lumière, action, accessoires (≥ 60 caractères).`);
    const ending = str(sh.ending);
    if (!ending) errors.push(`shots[${i}].ending manquant (mouvement de caméra final).`);
    const voices: Fl2vaVoice[] = [];
    const beats: Fl2vaBeat[] = [];
    const rawVoices = Array.isArray(sh.voices) ? sh.voices : [];
    const rawBeats = Array.isArray(sh.beats) ? sh.beats : [];
    const defaultSpeaker = subjects[0]?.name || '';
    for (const v of rawVoices) {
      if (!withDialogue || !isObj(v)) continue;
      const speaker = known(cleanName(v.speaker))?.name || defaultSpeaker;
      const language = forcedLang || fl2vaLanguageName(str(v.language));
      let voice = str(v.voice) || 'clear, expressive voice';
      if (!/\bvoice\b/i.test(voice)) voice = `${voice} voice`;
      if (speaker && !voices.some((x) => x.speaker === speaker)) voices.push({ speaker, language, voice });
    }
    rawBeats.forEach((b, j) => {
      if (!isObj(b)) { errors.push(`shots[${i}].beats[${j}] doit être { action } ou { dialogue, speaker }.`); return; }
      if (typeof b.dialogue === 'string') {
        if (!withDialogue) { warnings.push('Réplique ignorée (dialogue désactivé).'); return; }
        const text = cleanDialogue(b.dialogue);
        if (!text) { errors.push(`shots[${i}].beats[${j}].dialogue vide.`); return; }
        if (text.length > FL2VA_LIMITS.maxDialogueChars) { errors.push(`shots[${i}].beats[${j}].dialogue trop long (${text.length} > ${FL2VA_LIMITS.maxDialogueChars}).`); return; }
        const speaker = known(cleanName(b.speaker))?.name || defaultSpeaker;
        let voice = voices.find((v) => v.speaker === speaker);
        if (!voice) {
          voice = { speaker, language: forcedLang || fl2vaLanguageName(str(b.language)), voice: 'clear, expressive voice' };
          voices.push(voice);
          warnings.push(`Voix de ${speaker} ajoutée automatiquement (plan ${i + 1}).`);
        }
        beats.push({ dialogue: text, speaker, language: forcedLang || voice.language });
      } else if (typeof b.action === 'string') {
        const a = str(b.action);
        if (a.length < 8) { errors.push(`shots[${i}].beats[${j}].action trop court.`); return; }
        beats.push({ action: a });
      } else errors.push(`shots[${i}].beats[${j}] : clé « action » ou « dialogue » attendue.`);
    });
    // Les voix ne sont écrites que pour les personnages qui parlent réellement dans ce plan.
    const speaking = new Set(beats.flatMap((b) => ('dialogue' in b ? [b.speaker] : [])));
    shots.push({ scene, ending, voices: voices.filter((v) => speaking.has(v.speaker)), beats });
  });

  const globalStyle = str(raw.globalStyle);
  const soundscape = str(raw.soundscape);
  const music = str(raw.music);
  if (globalStyle.length < 10) errors.push('globalStyle manquant (genre, éclairage cinématographique, animation expressive, synchro labiale précise).');
  if (soundscape.length < 30) errors.push('soundscape manquant (ambiances, bruitages synchronisés, voix prépondérante, intelligible et synchronisée).');
  if (music.length < 20 && !MUSIC_NA.test(music)) errors.push('music manquant (thème, évolution, coupure ou sting, ou « N/A »).');
  if (errors.length) throw new Error(errors.slice(0, 8).join(' ; '));
  if (withDialogue && !shots.some((s) => s.beats.some((b) => 'dialogue' in b))) warnings.push('Aucune réplique : la scène sera muette côté dialogue.');
  return { spec: { globalStyle, subjects, shots, soundscape, music }, warnings };
}

/* ── Validateur du texte final ── */

const FL2VA_LANG_TAG = '[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ -]{1,28}';
const VOICE_RE = new RegExp(`^(.{1,40}?) speaks directly in (${FL2VA_LANG_TAG}) with an? (.{3,200}?)\\. (His|Her|Their) (beak|lip|mouth) movements must precisely match every \\2 syllable\\.$`);
const DIALOGUE_RE = new RegExp(`^<d>\\[(${FL2VA_LANG_TAG})\\] ([^<>]+?)</d>$`);
const SECTION_TITLES = ['overall_soundscape', 'non_diegetic_music'] as const;

export interface Fl2vaCheckOptions {
  /** Une image de référence est attendue (<Picture 1>). Si omis : déduit du texte. */
  hasReference?: boolean;
  /** Impose que les répliques existent (ou soient absentes si false). */
  dialogue?: boolean;
}

function splitBlocks(text: string): string[] {
  const out: string[] = [];
  for (const b of text.replace(/\r\n?/g, '\n').trim().split(/\n[ \t]*\n+/)) {
    const m = b.match(/^(overall_soundscape|non_diegetic_music)[ \t]*\n([\s\S]+)$/);
    if (m) out.push(m[1], m[2].trim());
    else out.push(b.trim());
  }
  return out.filter(Boolean);
}

export function validateFl2vaPrompt(text: string, opts: Fl2vaCheckOptions = {}): PromptCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const t = (text || '').trim();
  if (!t) return finish(['Prompt FL2VA vide.'], warnings);
  if (/```/.test(t)) errors.push('Pas de bloc de code ni de Markdown dans le prompt.');
  if (CLI_FLAG.test(t)) errors.push('Pas d\'options "--".');
  if (t.length > FL2VA_LIMITS.maxChars) errors.push(`Prompt trop long : ${t.length} caractères (max ${FL2VA_LIMITS.maxChars}).`);

  const blocks = splitBlocks(t);
  const b0 = blocks[0] || '';
  if (!b0.startsWith(FL2VA_HEADER)) { errors.push(`Le prompt doit commencer par « ${FL2VA_HEADER} ».`); return finish(errors, warnings); }
  if (/\n/.test(b0)) errors.push('Le bloc subject_definitions doit tenir sur un seul paragraphe.');

  // 1. subject_definitions
  const refDefs = [...b0.matchAll(/<([^<>]{1,40})> is the person or character in <Picture (\d+)>, preserving their identity and recognizable appearance\./g)];
  const freeDefs = [...b0.matchAll(/<([^<>]{1,40})> is a character of the target video, with an identity and appearance kept consistent in every shot\./g)];
  const subjectNames = [...refDefs.map((m) => m[1]), ...freeDefs.map((m) => m[1])];
  if (!subjectNames.length) errors.push('Aucune définition de sujet « <Nom> is the person or character in <Picture 1>, preserving their identity and recognizable appearance. ».');
  refDefs.forEach((m, i) => {
    if (Number(m[2]) !== i + 1) errors.push(`Numérotation des images incorrecte : <Picture ${m[2]}> à la place de <Picture ${i + 1}>.`);
    if (!new RegExp(`Keep exactly the same face, proportions, recognizable appearance and [^.]{2,80} style as Picture ${m[2]}\\.`).test(b0)) errors.push(`Phrase « Keep exactly the same face, proportions, recognizable appearance and … style as Picture ${m[2]}. » manquante.`);
  });
  if (freeDefs.length && !/Keep exactly the same face, proportions, recognizable appearance and [^.]{2,80} style in every shot\./.test(b0)) errors.push('Phrase « Keep exactly the same face, proportions, recognizable appearance and … style in every shot. » manquante.');
  const redesign = (b0.match(/Do not redesign the character\./g) || []).length;
  if (redesign !== subjectNames.length) errors.push(`« Do not redesign the character. » attendu une fois par sujet (${subjectNames.length}), trouvé ${redesign}.`);
  const afterDefs = b0.slice(b0.lastIndexOf('Do not redesign the character.') + 'Do not redesign the character.'.length).trim();
  if (afterDefs.length < 10) errors.push('Style global manquant après les définitions de sujets (genre, éclairage, animation, synchro labiale).');
  if (opts.hasReference === true && !refDefs.length) errors.push('Une image de référence est annoncée mais aucun <Picture 1> n\'est défini.');
  if (opts.hasReference === false && refDefs.length) errors.push('Aucune image de référence annoncée : retirer <Picture N>.');

  // 2. ligne de référence
  const b1 = blocks[1] || '';
  const refLine = b1.match(/^For the target video, at 0\.00 seconds into the target video, (.+)$/);
  if (!refLine) errors.push('Deuxième bloc attendu : « For the target video, at 0.00 seconds into the target video, … ».');
  else if (refDefs.length) {
    const pics = [...refLine[1].matchAll(/<Picture (\d+)>/g)].map((m) => Number(m[1]));
    if (pics.length !== refDefs.length) errors.push('La ligne de référence doit citer chaque <Picture N> défini.');
    if (!/\(from \[Shot 1\]\) (is|are) fully referenced\.$/.test(refLine[1])) errors.push('La ligne de référence doit se terminer par « (from [Shot 1]) is fully referenced. ».');
  } else if (!/\(from \[Shot 1\]\)\.$/.test(refLine[1])) errors.push('Sans image de référence : « … every subject is fully defined by subject_definitions (from [Shot 1]). ».');

  // 3-6. plans
  let i = 2;
  let shotNo = 0;
  let dialogues = 0;
  let lastClosing = '';
  let lastDialogueIdx = -1;
  const total = blocks.filter((b) => /^\[Shot \d+\]$/.test(b)).length;
  if (total < 1) errors.push('[Shot 1] manquant.');
  while (i < blocks.length && !SECTION_TITLES.includes(blocks[i] as (typeof SECTION_TITLES)[number])) {
    const m = blocks[i].match(/^\[Shot (\d+)\]$/);
    if (!m) { errors.push(`Bloc inattendu avant [Shot ${shotNo + 1}] : « ${blocks[i].slice(0, 60)}… ».`); i++; continue; }
    shotNo += 1;
    if (Number(m[1]) !== shotNo) errors.push(`Numérotation des plans incorrecte : [Shot ${m[1]}] à la place de [Shot ${shotNo}].`);
    i++;
    const body: string[] = [];
    while (i < blocks.length && !/^\[Shot \d+\]$/.test(blocks[i]) && !SECTION_TITLES.includes(blocks[i] as (typeof SECTION_TITLES)[number])) body.push(blocks[i++]);
    if (body.length < 2) { errors.push(`[Shot ${shotNo}] : paragraphe de scène et phrase de fin attendus.`); continue; }
    if (/<\/?d>|^\[Shot/.test(body[0]) || VOICE_RE.test(body[0])) errors.push(`[Shot ${shotNo}] : le premier paragraphe doit décrire la scène (cadrage, décor, lumière, action).`);
    else if (body[0].length < 60) warnings.push(`[Shot ${shotNo}] : scène très courte.`);
    if (/\b(readable|legible)\b/i.test(body[0]) && /["“«]/.test(body[0]) && !body[0].includes(FL2VA_LETTERING)) errors.push(`[Shot ${shotNo}] : un texte lisible exige « ${FL2VA_LETTERING} ».`);
    const voiceLangs: string[] = [];
    body.slice(1, -1).forEach((b) => {
      const v = b.match(VOICE_RE);
      const d = b.match(DIALOGUE_RE);
      if (v) {
        voiceLangs.push(v[2]);
        if (subjectNames.length && !subjectNames.includes(v[1])) warnings.push(`Phrase de voix pour « ${v[1]} », absent des subject_definitions.`);
      } else if (d) {
        dialogues++;
        lastDialogueIdx = i;
        if (!voiceLangs.length) errors.push(`[Shot ${shotNo}] : une phrase « X speaks directly in <langue> with … » doit précéder la première réplique.`);
        else if (!voiceLangs.includes(d[1])) errors.push(`[Shot ${shotNo}] : langue [${d[1]}] différente de la voix annoncée (${voiceLangs.join(', ')}) : utiliser le même nom de langue partout.`);
      } else if (/<\/?d>/.test(b)) errors.push(`[Shot ${shotNo}] : balise <d> mal formée : « ${b.slice(0, 70)} ». Attendu : <d>[Langue] texte</d> seul sur son paragraphe.`);
      else if (/speaks directly in/.test(b)) errors.push(`[Shot ${shotNo}] : phrase de voix non conforme : « ${b.slice(0, 80)} ».`);
    });
    const closing = body[body.length - 1];
    if (/<\/?d>/.test(closing)) errors.push(`[Shot ${shotNo}] : le dernier paragraphe doit être le mouvement de caméra final, sans dialogue.`);
    lastClosing = closing;
    if (shotNo < total && !closing.includes(FL2VA_CUT)) warnings.push(`[Shot ${shotNo}] : transition « ${FL2VA_CUT} » conseillée.`);
  }
  if (total >= 1) {
    if (total === 1 && !lastClosing.includes(FL2VA_ONE_SCENE)) errors.push(`La fin de scène doit contenir « ${FL2VA_ONE_SCENE} ».`);
    if (total > 1 && !/no additional dialogue\.$/.test(lastClosing)) errors.push('La fin du dernier plan doit contenir « no additional dialogue. ».');
  }
  if (total > FL2VA_LIMITS.maxShots) errors.push(`Trop de plans (${total}, max ${FL2VA_LIMITS.maxShots}).`);
  if (opts.dialogue === true && !dialogues) errors.push('Aucune réplique <d>[Langue] …</d> alors que des dialogues sont demandés.');
  if (opts.dialogue === false && dialogues) errors.push('Des répliques sont présentes alors que les dialogues sont désactivés.');
  void lastDialogueIdx;

  // 7-8. sections sonores
  const sections = blocks.slice(i);
  const expected = ['overall_soundscape', 'non_diegetic_music'];
  if (sections.length !== 4 || sections[0] !== expected[0] || sections[2] !== expected[1]) {
    errors.push('Fin attendue : « overall_soundscape » (titre seul) + paragraphe, puis « non_diegetic_music » (titre seul) + paragraphe, dans cet ordre.');
  } else {
    if (sections[1].length < 30 || /\n/.test(sections[1])) errors.push('overall_soundscape : un seul paragraphe (ambiances, bruitages, voix).');
    if ((sections[3].length < 20 && !MUSIC_NA.test(sections[3])) || /\n/.test(sections[3])) errors.push('non_diegetic_music : un seul paragraphe (thème, évolution, coupure) ou « N/A ».');
    if (dialogues && !/\bvoice\b/i.test(sections[1])) warnings.push('overall_soundscape : mentionner la voix (prépondérante, intelligible, synchronisée).');
  }
  return finish(errors, warnings);
}

/* ── Normaliseur de texte : répare sans inventer ── */

export interface Fl2vaNormalizeResult { text: string; repairs: string[]; check: PromptCheck }

/** Répare mécaniquement un texte quasi conforme (fences, titres, <d> sans langue, plans collés, formule de fin). */
export function normalizeFl2vaText(raw: string, opts: Fl2vaCheckOptions & { language?: string } = {}): Fl2vaNormalizeResult {
  const repairs: string[] = [];
  let s = (raw || '').replace(/\r\n?/g, '\n');
  const fence = s.match(/```[a-z]*\n([\s\S]*?)```/i);
  if (fence) { s = fence[1]; repairs.push('bloc de code retiré'); }
  const start = s.indexOf('#!PROMPT!');
  if (start > 0) { s = s.slice(start); repairs.push('texte avant l\'en-tête retiré'); }
  s = s.replace(/\*\*(overall_soundscape|non_diegetic_music)\*\*/g, '$1').replace(/^#{1,4}\s*(overall_soundscape|non_diegetic_music)\b/gm, '$1');
  s = s.replace(/<D>/g, '<d>').replace(/<\/D>/g, '</d>');
  s = s.replace(/^[ \t]+|[ \t]+$/gm, '');
  if (!/^#!PROMPT!:\s*subject_definitions:/.test(s) && /subject_definitions:/.test(s)) {
    s = `#!PROMPT!: ${s.slice(s.indexOf('subject_definitions:'))}`;
    repairs.push('en-tête #!PROMPT! ajouté');
  }
  s = s.replace(/^(#!PROMPT!:\s*subject_definitions:)\s*\n+/, '$1 ');
  // sections : « overall_soundscape: texte » → titre seul + paragraphe
  s = s.replace(/^(overall_soundscape|non_diegetic_music):[ \t]*\n*/gm, (_m, t) => { repairs.push(`titre ${t} isolé`); return `${t}\n\n`; });
  s = s.replace(/^(overall_soundscape|non_diegetic_music)[ \t]*\n(?!\n)/gm, '$1\n\n');
  // [Shot n] seul sur sa ligne
  s = s.replace(/^(\[Shot \d+\])[ \t]*\n?/gm, (_m, tag) => `\n\n${tag}\n\n`);
  // <d> : un paragraphe par réplique, balise de langue obligatoire
  s = s.replace(/<d>/g, '\n\n<d>').replace(/<\/d>/g, '</d>\n\n');
  const blocks = s.split(/\n[ \t]*\n+/).map((b) => b.trim()).filter(Boolean);
  let lang = opts.language ? fl2vaLanguageName(opts.language) : '';
  const fixed = blocks.map((b) => {
    const v = b.match(VOICE_RE);
    if (v) lang = opts.language ? fl2vaLanguageName(opts.language) : v[2];
    const d = b.match(/^<d>([\s\S]*?)(<\/d>)?$/);
    if (d) {
      let inner = d[1].trim().replace(/\s*\n\s*/g, ' ');
      if (!/^\[[^\]]{2,30}\]/.test(inner)) { inner = `[${lang || 'French'}] ${inner}`; repairs.push('langue ajoutée dans une balise <d>'); }
      if (!d[2]) repairs.push('balise </d> refermée');
      return `<d>${inner}</d>`;
    }
    return b.replace(/\s*\n\s*/g, ' ');
  });
  // formule de fin d'une scène unique
  const shotCount = fixed.filter((b) => /^\[Shot \d+\]$/.test(b)).length;
  const iSound = fixed.indexOf('overall_soundscape');
  if (shotCount === 1 && iSound > 0 && !fixed[iSound - 1].includes(FL2VA_ONE_SCENE) && !/<\/?d>/.test(fixed[iSound - 1])) {
    fixed[iSound - 1] = `${endSentence(fixed[iSound - 1])} ${FL2VA_ONE_SCENE}`;
    repairs.push('formule de fin de scène ajoutée');
  }
  // texte lisible : formule de lettrage
  const sceneIdx = fixed.findIndex((b) => /^\[Shot 1\]$/.test(b)) + 1;
  for (let k = 0; k < fixed.length; k++) {
    if (/^\[Shot \d+\]$/.test(fixed[k]) && fixed[k + 1]) {
      const fixedScene = ensureLettering(fixed[k + 1]);
      if (fixedScene !== squash(fixed[k + 1])) { fixed[k + 1] = fixedScene; repairs.push('formule de lettrage ajoutée'); }
    }
  }
  void sceneIdx;
  const text = fixed.join('\n\n');
  return { text, repairs: Array.from(new Set(repairs)), check: validateFl2vaPrompt(text, opts) };
}

/** Segments entre guillemets (« », “ ”, " ") ou <d> dans la demande : à conserver mot pour mot. */
export function extractVerbatimQuotes(userText: string): string[] {
  const out: string[] = [];
  const re = /<d>(?:\[[^\]]+\]\s*)?([^<]{2,300})<\/d>|«\s*([^»]{2,300}?)\s*»|“([^”]{2,300})”|"([^"\n]{2,300})"/g;
  for (const m of (userText || '').matchAll(re)) {
    const q = squash(m[1] || m[2] || m[3] || m[4] || '');
    if (q.length >= 2 && !out.includes(q)) out.push(q);
  }
  return out;
}

/** Citations de la demande absentes du prompt final (il faut les garder mot pour mot). */
export function missingVerbatimQuotes(userText: string, finalPrompt: string): string[] {
  const hay = squash(finalPrompt);
  return extractVerbatimQuotes(userText).filter((q) => !hay.includes(q));
}

export const FL2VA_GOLDEN_SPEC: Fl2vaSpec = {
  globalStyle: 'French adult animated comedy, cinematic lighting, expressive animation, precise French beak lip-sync.',
  subjects: [{
    name: 'Kwark',
    appearance: 'Anthropomorphic black-feathered duck, large wide rounded orange duck beak, expressive dark eyes, spiky purple mohawk, muscular build, wearing his signature black leather biker jacket with metal studs and spikes and a clearly visible "HOTROCK" patch, black t-shirt, black leather pants, studded knee patches, chain belt and black leather boots.',
    keepStyle: 'anime-inspired visual', gender: 'male', organ: 'beak', hasReference: true,
  }],
  shots: [{
    scene: 'A medium cinematic shot frames Kwark standing proudly on the deck of a luxurious yacht sailing across a turquoise tropical ocean. The bright sun reflects off the water. Palm-covered islands are visible in the distance. Kwark wears his signature black leather HOTROCK jacket, black clothes, chains and metal studs. In his right hand, he holds an official appointment letter with the clearly readable French title "ÎLE DE KWARK". A gentle sea breeze moves his jacket as he looks toward the horizon with an arrogant grin. His posture is expansive and self-important.',
    voices: [{ speaker: 'Kwark', language: 'French', voice: 'deep, raspy, aggressive and sarcastic male voice' }],
    beats: [
      { dialogue: "Enfin ! Une île rien qu'à moi ! Soleil, pognon, pouvoir… et pas un seul trou du cul pour me faire chier !", speaker: 'Kwark', language: 'French' },
      { action: "As he finishes speaking, a seagull flies overhead from left to right. A cartoonish blob of bird droppings falls directly onto the top of Kwark's head. He freezes in disbelief. His arrogant smile disappears. He slowly raises his eyes toward the sky, then explodes with rage." },
      { dialogue: 'AH ! ÇA COMMENCE BIEN, BORDEL !', speaker: 'Kwark', language: 'French' },
    ],
    ending: 'The camera rapidly pushes in toward his furious face. End on an angry close-up of his wide eyes and open orange beak.',
  }],
  soundscape: "Gentle ocean waves against the yacht, light tropical wind, subtle yacht creaking, distant seagull cries, a brief airy whoosh as the bird crosses the frame, followed by a distinct wet cartoon splat. Kwark's voice is prominent, intelligible and synchronized with his beak. His final scream is loud, raspy and comically explosive.",
  music: "A short, grandiose orchestral theme suggesting an emperor's triumphant arrival. The music builds during Kwark's speech, abruptly cuts at the moment of impact, then ends with a brief ridiculous musical sting during his furious close-up.",
};

/** Exemple de référence (golden) : le texte exact que le formalisme doit produire. */
export const FL2VA_GOLDEN_PROMPT = String.raw`#!PROMPT!: subject_definitions: <Kwark> is the person or character in <Picture 1>, preserving their identity and recognizable appearance. Anthropomorphic black-feathered duck, large wide rounded orange duck beak, expressive dark eyes, spiky purple mohawk, muscular build, wearing his signature black leather biker jacket with metal studs and spikes and a clearly visible "HOTROCK" patch, black t-shirt, black leather pants, studded knee patches, chain belt and black leather boots. Keep exactly the same face, proportions, recognizable appearance and anime-inspired visual style as Picture 1. Do not redesign the character. French adult animated comedy, cinematic lighting, expressive animation, precise French beak lip-sync.

For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.

[Shot 1]

A medium cinematic shot frames Kwark standing proudly on the deck of a luxurious yacht sailing across a turquoise tropical ocean. The bright sun reflects off the water. Palm-covered islands are visible in the distance. Kwark wears his signature black leather HOTROCK jacket, black clothes, chains and metal studs. In his right hand, he holds an official appointment letter with the clearly readable French title "ÎLE DE KWARK". Keep the lettering simple, correctly spelled and stable. A gentle sea breeze moves his jacket as he looks toward the horizon with an arrogant grin. His posture is expansive and self-important.

Kwark speaks directly in French with a deep, raspy, aggressive and sarcastic male voice. His beak movements must precisely match every French syllable.

<d>[French] Enfin ! Une île rien qu'à moi ! Soleil, pognon, pouvoir… et pas un seul trou du cul pour me faire chier !</d>

As he finishes speaking, a seagull flies overhead from left to right. A cartoonish blob of bird droppings falls directly onto the top of Kwark's head. He freezes in disbelief. His arrogant smile disappears. He slowly raises his eyes toward the sky, then explodes with rage.

<d>[French] AH ! ÇA COMMENCE BIEN, BORDEL !</d>

The camera rapidly pushes in toward his furious face. End on an angry close-up of his wide eyes and open orange beak. One continuous scene, one clear gag, no scene change, no additional dialogue.

overall_soundscape

Gentle ocean waves against the yacht, light tropical wind, subtle yacht creaking, distant seagull cries, a brief airy whoosh as the bird crosses the frame, followed by a distinct wet cartoon splat. Kwark's voice is prominent, intelligible and synchronized with his beak. His final scream is loud, raspy and comically explosive.

non_diegetic_music

A short, grandiose orchestral theme suggesting an emperor's triumphant arrival. The music builds during Kwark's speech, abruptly cuts at the moment of impact, then ends with a brief ridiculous musical sting during his furious close-up.`;

export const FL2VA_FORMAT_RULES = `FORMAT MiniMax Hailuo H3 (FL2VA Pruned 20B) — sortie EXACTEMENT sous cette forme : 8 blocs dans cet ordre, séparés par UNE ligne vide, texte brut (ni Markdown, ni bloc de code, ni commentaire), prose en ANGLAIS (seules les répliques gardent leur langue).

1. Une seule ligne : « #!PROMPT!: subject_definitions: » puis, par sujet : « <Nom> is the person or character in <Picture 1>, preserving their identity and recognizable appearance. » + description physique et vêtements détaillée + « Keep exactly the same face, proportions, recognizable appearance and <style visuel> style as Picture 1. Do not redesign the character. » ; puis, une fois, le style global (genre, cinematic lighting, expressive animation, precise <langue> lip-sync si dialogue). Sans image de référence : « <Nom> is a character of the target video, with an identity and appearance kept consistent in every shot. » … « … and <style> style in every shot. Do not redesign the character. ».
2. « For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced. » (sans image : « no reference picture is provided: every subject is fully defined by subject_definitions (from [Shot 1]). »).
3. « [Shot 1] » seul sur sa ligne, puis un paragraphe de scène : cadrage et caméra, décor, lumière, action, accessoires ; tout texte lisible entre guillemets doubles, simple et exact, suivi de « Keep the lettering simple, correctly spelled and stable. ».
4. Phrase de voix : « <Nom> speaks directly in <Language> with a <description de la voix>. His/Her/Their beak/lip/mouth movements must precisely match every <Language> syllable. »
5. Répliques : une balise par paragraphe, « <d>[French] texte exact</d> » (langue entre crochets), intercalées avec les paragraphes d'action (action après la réplique, puis réplique suivante).
6. Fin de scène : mouvement de caméra final puis « One continuous scene, one clear gag, no scene change, no additional dialogue. » (plusieurs plans : « [Shot 2] » etc., chaque plan se termine par « The scene then cuts cleanly to the next shot. » et le dernier par « End of the final shot, no additional dialogue. »).
7. « overall_soundscape » (titre seul sur sa ligne), ligne vide, UN paragraphe : ambiances, bruitages synchronisés, voix prépondérante, intelligible et synchronisée, intensité du cri final.
8. « non_diegetic_music » (titre seul), ligne vide, UN paragraphe : thème, évolution, coupure ou sting.

Règles : une seule scène continue, un seul gag clair ; répliques courtes (≤ 400 caractères) dans la langue demandée, texte à l'écran en français simple et correctement orthographié ; ne jamais modifier une réplique ou un titre fourni par l'utilisateur ; 7 000 caractères maximum.

EXEMPLE COMPLET (référence) :

${FL2VA_GOLDEN_PROMPT}`;

const FL2VA_SPEC_SCHEMA = `{
  "globalStyle": "genre, cinematic lighting, expressive animation, precise <Language> lip-sync (anglais)",
  "subjects": [{ "name": "Prénom/nom du personnage", "appearance": "description physique et vêtements, détaillée, en anglais (≥ 40 caractères)", "keepStyle": "ex. anime-inspired visual", "gender": "male | female | neutral", "speaks": "beak | lip | mouth" }],
  "shots": [{
    "scene": "cadrage/caméra, décor, lumière, action, accessoires (anglais, 4 à 8 phrases ; texte lisible entre guillemets doubles)",
    "voices": [{ "speaker": "nom du sujet", "language": "French", "voice": "ex. deep, raspy, aggressive and sarcastic male voice" }],
    "beats": [ { "dialogue": "réplique exacte dans sa langue", "speaker": "nom" }, { "action": "action en anglais (2-3 phrases)" }, { "dialogue": "…", "speaker": "nom" } ],
    "ending": "mouvement de caméra final et dernier plan (anglais, SANS la formule 'One continuous scene…')"
  }],
  "soundscape": "un paragraphe anglais : ambiances, bruitages synchronisés, voix prépondérante/intelligible/synchronisée, intensité du cri final",
  "music": "un paragraphe anglais : thème, évolution, coupure ou sting"
}`;

export function buildFl2vaSpecSystemInstruction(o: { hasReference?: boolean; language?: string; dialogue?: boolean; shots?: number } = {}): string {
  const lang = o.language ? fl2vaLanguageName(o.language) : 'French';
  const shots = Math.min(FL2VA_LIMITS.maxShots, Math.max(1, o.shots ?? 1));
  return `Tu es scénariste et rédacteur de prompts pour MiniMax Hailuo H3 (FL2VA Pruned 20B). À partir d'une demande courte, dans n'importe quelle langue, tu inventes un court gag cohérent et tu renvoies EXCLUSIVEMENT un objet JSON (sans Markdown, sans commentaire) : la structure finale du prompt est assemblée et vérifiée par le code, ne l'écris pas toi-même.

SCHÉMA :
${FL2VA_SPEC_SCHEMA}

Contraintes :
- ${o.hasReference ? 'Une image de référence existe pour le premier sujet : décris son apparence de façon cohérente avec la demande ; le code ajoutera <Picture 1>.' : 'Pas d\'image de référence : décris l\'apparence de chaque sujet avec assez de détails (espèce/âge, traits, coiffure, tenue, accessoires, couleurs) pour qu\'elle reste identique.'}
- ${shots === 1 ? 'UN seul plan, une seule scène continue, un seul gag clair.' : `${shots} plans exactement (un seul gag clair réparti sur les plans).`}
- ${o.dialogue === false ? 'Aucun dialogue : "voices": [] et aucune réplique dans "beats".' : `Dialogues : 2 répliques courtes (≤ 25 mots chacune) séparées par une action, en ${lang} sauf demande contraire ; "voices" décrit la voix de chaque personnage qui parle. Toute réplique ou tout titre cité entre guillemets dans la demande est conservé MOT POUR MOT.`}
- Texte lisible à l'écran (titre, patch, panneau) : français simple, court, en MAJUSCULES si pertinent, entre guillemets doubles dans "scene" ; ne dis rien d'autre sur la typographie (le code ajoute la règle).
- Prose en anglais, concrète : seulement ce qui est visible ou audible. Pas de personne réelle, pas de marque déposée, pas de mots de qualité (4K, masterpiece).
- N'invente pas de faits sur le sujet de la demande : tu ne fais que mettre en scène ce qui est demandé.

EXEMPLE (le texte final que le code assemblera à partir d'une spec équivalente) :

${FL2VA_GOLDEN_PROMPT}`;
}
