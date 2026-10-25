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

export const LTX_FORMAT_RULES = `FORMAT LTX-2 (guide officiel Lightricks) :
- UN SEUL paragraphe fluide en ANGLAIS, au présent, sans liste, sans titres, sans balises entre crochets, sans options "--".
- 5 à 6 phrases COURTES, environ 110-140 mots au total (maximum officiel 200 mots ; le modèle de chat dépasse souvent : sois bref, une idée par phrase).
- Ordre : (1) plan et style visuel, (2) décor et éclairage, (3) action dans l'ordre chronologique, (4) personnage (apparence, émotion exprimée par des indices physiques), (5) mouvement de caméra (type, direction, vitesse), (6) audio.
- Audio (LTX-2 génère le son synchronisé) : décrire ambiance, bruitages et musique ; mettre les dialogues entre guillemets, avec langue et accent si utile.
- Être littéral et précis : uniquement ce qui est visible ou audible. Pas de mots de qualité (4K, 8K, masterpiece), pas de nom de marque ni de personne réelle.
- La résolution et la durée sont des réglages de l'outil, pas du texte : largeur et hauteur multiples de 32, nombre d'images = 8n+1 (ex. 121 images ≈ 5 s à 24 fps).`;

export function buildLtxSystemInstruction(): string {
  return `Tu es un réalisateur et rédacteur de prompts pour LTX-2 (Lightricks). Tu écris des prompts prêts à coller, jamais de commentaire.\n\n${LTX_FORMAT_RULES}`;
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

/** Compose un paragraphe LTX valide : plan → décor/éclairage → action → caméra → audio. */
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

  const iDesc = t.indexOf('integrated_multimodal_description:');
  const iSound = t.indexOf('overall_soundscape:');
  const iMusic = t.indexOf('non_diegetic_music:');
  if (iDesc < 0) errors.push('Champ integrated_multimodal_description manquant.');
  if (iSound < 0) errors.push('Champ overall_soundscape manquant.');
  if (iMusic < 0) errors.push('Champ non_diegetic_music manquant.');
  if (errors.length) return finish(errors, warnings);
  if (!(iDesc < iSound && iSound < iMusic)) errors.push('Ordre attendu : integrated_multimodal_description → overall_soundscape → non_diegetic_music.');

  const desc = t.slice(iDesc + 'integrated_multimodal_description:'.length, iSound).trim();
  const sound = t.slice(iSound + 'overall_soundscape:'.length, iMusic).trim();
  const music = t.slice(iMusic + 'non_diegetic_music:'.length).trim();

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

export function validateSunoPack(pack: SunoPack, opts: { instrumental?: boolean } = {}): PromptCheck {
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
- Style of Music (champ séparé, 1 000 caractères max ; viser 100–300) : genre et sous-genre D'ABORD, puis ambiance, type de voix (genre + timbre), 2–3 instruments clés, tempo (BPM) et tonalité si utile, production. 4 à 8 descripteurs, texte simple, AUCUN crochet, AUCUN nom d'artiste ni "in the style of" : décrire époque, genre et traits sonores.
- Exclude Styles (1 000 max) : ce qu'on ne veut pas (instruments, genres, types de voix), mots simples. "none" si rien.
- Lyrics (5 000 max ; viser 3 000 : au-delà les sections sont souvent expédiées) : chaque balise de structure SEULE sur sa ligne — [Intro], [Verse 1], [Pre-Chorus], [Chorus], [Verse 2], [Chorus], [Bridge], [Instrumental Break], [Chorus], [Outro], [End]. Un descripteur court après deux-points est permis ("[Verse 1: soft, intimate vocals]", 6 mots max). Le tempo, la tonalité et les instruments vont dans Style, pas dans les balises.
- Vers courts (6–10 syllabes), rimes cohérentes, refrain répété à l'identique. Ad-libs entre parenthèses rares, 3 mots maximum. Pas de Markdown, pas d'accords dans les paroles.
- Durée : une génération v6 dure jusqu'à 8 min ; 3–4 min ≈ 2 couplets + 3 refrains + pont. Instrumental : seulement des balises ([Intro], [Solo], [Instrumental Break], [Outro], [End]) ; mettre "instrumental" dans Style et "vocals" dans Exclude Styles.
- Aucune promesse de rendu ("qualité studio", fréquence d'échantillonnage, matériel de studio) : Suno ne les garantit pas.`;

export function buildSunoSystemInstruction(): string {
  return `Tu es parolier et prompt-designer Suno v6. Tu produis un pack prêt à coller dans le mode Custom de Suno.\n\n${SUNO_FORMAT_RULES}`;
}

/** Style Suno plain-text issu d'une analyse audio (tempo + énergie), sans crochets ni jargon inventé. */
export function buildSunoStyleFromAnalysis(bpm: number, energy: 'low' | 'moderate' | 'high' | 'explosive'): string {
  const tempo = bpm >= 135 ? 'fast tempo' : bpm <= 90 ? 'slow downtempo' : 'midtempo';
  const feel =
    energy === 'explosive' ? 'high energy, punchy drums, aggressive drive'
    : energy === 'high' ? 'driving rhythm, warm bass, tight drums'
    : energy === 'low' ? 'intimate, soft dynamics, spacious reverb'
    : 'balanced, organic, steady groove';
  return `${tempo}, ${bpm} BPM, ${feel}`;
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
  if (t.length > 1500) warnings.push('Prompt Udio long (> 1 500 car., limite de travail).');
  if (t.split(',').map((s) => s.trim()).filter(Boolean).length < 3) errors.push('Format Udio : un sujet puis des tags séparés par des virgules (genre, ambiance…).');
  if (/[[\]]/.test(styleReduction)) errors.push('Pas de crochets dans Style Reduction.');
  return finish(errors, warnings);
}

export const UDIO_FORMAT_RULES = `FORMAT UDIO (aide Udio) :
- Prompt = un sujet court puis des tags séparés par des virgules, dans l'ordre : genre, voix, ambiance, instruments, tempo ("92 BPM"). Une seule ligne, sans crochets. Aucune limite de caractères publiée par Udio : rester sous 1 500.
- Style Reduction (Advanced Controls) : genres/styles à atténuer, sur une ligne séparée.
- Paroles : balises guidage seules sur leur ligne, parmi celles de l'aide Udio ([Verse], [Chorus], [Pre-chorus], [Bridge], [Instrumental Break], [Spoken Word], [Choir]…) ; chœurs entre (parenthèses). Les balises guident, elles ne commandent pas.
- Une génération dure 32 s ou 2:10 ; les morceaux plus longs se construisent avec Extend (jusqu'à 10 sections). Udio a désactivé les téléchargements en octobre 2025 : à vérifier dans l'application avant de promettre un export.`;

/* ───────────────────── Storyboard LTX (Studio Audio) ───────────────────── */

/** Instruction système du découpage audio → clips LTX-2 : mêmes règles officielles + sortie JSON. */
export function buildLtxStoryboardSystemInstruction(chunkDurationSec: number): string {
  return `Tu es un réalisateur de clips musicaux et un rédacteur de prompts pour LTX-2 (Lightricks). Tu analyses la demande de clip et les repères audio, puis tu conçois un storyboard continu : un clip de ${chunkDurationSec} s par morceau découpé.

CONTINUITÉ : le sujet principal (tenue, traits), l'ambiance et la palette restent identiques d'un clip à l'autre ; chaque clip décrit une action continue et naturelle (pas de téléportation). Adapte l'énergie au rôle du morceau (intro, verse, build, chorus, drop, outro).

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
