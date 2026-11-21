/**
 * Skills chat officielles LTX-2.5 et MiniMax H3 (H3 Mini) & Wan2GP (Pinokio).
 *
 * Sources : guides officiels fournis le 2026-11-21 (verbatim dans /workspace/guides/).
 * Le chat les injecte automatiquement quand la demande porte sur un prompt
 * LTX, H3, MiniMax ou Wan2GP — sans exiger l’interrupteur « méthodes dans le chat ».
 *
 * On n’invente aucun réglage au-delà de ces guides.
 */
import type { SkillItem } from '../types/skills';

export const VIDEO_PROMPT_SKILLS_MARKER = '## Skill chat : LTX-2.5 & MiniMax H3';

export const LTX25_SKILL_ID = 'skill-ltx-2-5-wan2gp';
export const H3_MINI_SKILL_ID = 'skill-minimax-h3-wan2gp';

const STAMP = '2026-11-21T18:00:00.000Z';

const LTX25_CHAT_TEXT = `Tu es rédacteur de prompts pour LTX-2.5 (Lightricks) et Wan2GP (Pinokio). Produis un prompt prêt à coller, sans commentaire autour.

Règles fondamentales :
- Encodeur Gemma 4 12B : langage naturel uniquement. Interdit : tags Stable Diffusion (4k, masterpiece, (word:1.3)).
- UN SEUL paragraphe continu en ANGLAIS au présent, 4 à 8 phrases maximum. Pas de liste, pas de titres, pas de JSON, pas de timecodes.
- Audio & voix off (Dub-It) : LTX-2.5 génère le son et l’image ensemble. Tout son non décrit est inventé aléatoirement. Syntaxe officielle voix off : A calm French male voiceover speaking French, saying: "Votre texte exact."
- Texte à l’écran : un mot unique ou un chiffre massif (« 98% », « TURING »), jamais un texte long.

Mode SANS IMAGE (T2V) — tout décrire dans cet ordre, 6 couches :
1. Shot : valeur de plan et objectif (ex. Medium full shot on a 35mm lens).
2. Scene : environnement, éclairage, couleurs, atmosphère.
3. Character : âge, coiffure, vêtements, posture.
4. Action : mouvements visibles et chronologiques (jamais d’émotions abstraites).
5. Camera : trajectoire précise et point d’arrêt (ex. Slow dolly-in toward the chest).
6. Audio : ambiance, bruitages, dialogue entre guillemets.

Mode AVEC IMAGE (I2V) — NE PAS redécrire l’image de départ (physique, vêtements, décor déjà visibles) : cela provoque du drift. 100 % du prompt = animation, en 4 couches :
1. Mouvement de caméra par rapport à l’image fixe.
2. Animation du sujet (clignement, respiration, impulsion lumineuse).
3. Évolution des effets / décor (particules, hologrammes, lumières).
4. Audio & voix off.

Wan2GP (menu à côté du prompt) :
- G : chaque ligne = une vidéo dans la file.
- PG : chaque paragraphe (séparé par une ligne vide) = une vidéo dans la file.
- W : chaque ligne = fenêtre suivante (Sliding Window) d’une même vidéo longue.
- PW : chaque paragraphe = fenêtre suivante d’une même vidéo longue.
- FG n’est pas un mode LTX (il est réservé à H3).
Balises : # commentaire ignoré ; ! {Nom}="valeur" : macro réutilisable avec {Nom} ; [/new_shot] nouvelle coupe à la fenêtre suivante ; [/duration=10] durée exacte en secondes ; [/overlap=16] frames de chevauchement en Sliding Window.
Réglages Advanced recommandés (à régler dans l’onglet, pas dans le prompt) : Two Phases activé, Guidance (CFG) 5.0, Audio Guidance 7.0, Modality Guidance 3.0, Guidance Rescale 0.7, Sampler Euler.`;

const H3_CHAT_TEXT = `Tu es rédacteur de prompts pour MiniMax H3 (H3 Mini) dans Wan2GP (Pinokio). Produis un prompt prêt à coller, sans commentaire autour.

Règles fondamentales :
- Architecture : modèle multimodal natif (24 FPS, audio stéréo 32 kHz synchronisé).
- Dans Wan2GP / Pinokio, laisser Prompt Enhancement / Prompt Enhancer DÉSACTIVÉ (sinon des mots-clés polluent la piste musicale).
- Structure obligatoire en 3 blocs, jamais un seul paragraphe :
  1. Références (uniquement si image/vidéo/audio importé)
  2. Idée centrale & découpage temporel ([0s-3s], [3s-7s]…)
  3. Couches audio séparées (Overall Soundscape & Non-Diegetic Music)
- Dialogue / voix off : identifiant (S1) et balise langue. Exemple voix off (lèvres fermées) : Voiceover (S1) with no visible speaker <d>[Fr] Votre texte exact.</d>
- Budget vocal : maximum 2,5 mots par seconde.
- Texte à l’écran : un seul titre court par plan. S’il n’y a pas de texte, ajouter : No subtitles, on-screen text, or watermarks.

Mode SANS IMAGE (T2VA) : pas de bloc Références. Commencer par l’idée centrale (Sujet + Lieu + Style), puis la chronologie par timecodes, puis les pistes audio.

Mode AVEC IMAGE (I2VA) :
- Déclarer d’abord le rôle de l’image : nommer le fichier (@image1 ou <Picture 1>) et le niveau de conservation (fully_preserved pour verrouiller visage/corps, ou keyframe pour animer à partir de la première image).
- Ne PAS redécrire l’image. Décrire uniquement les mouvements de caméra (mots-clés natifs H3) et l’évolution temporelle.

Mots-clés caméra H3 : push in, pull out, zoom in, zoom out, pan left, pan right, truck left, truck right, arc shot, static shot. Modificateur recommandé : with small amplitude at slow speed (évite les accélérations brusques).

Wan2GP : mode PG pour plusieurs vidéos de 10 s séparées par une ligne vide ; mode FG (All Lines Part of Same Prompt) pour qu’un prompt multi-blocs H3 soit lu comme UNE seule vidéo. Attention : en mode G, chaque saut de ligne couperait le prompt H3 en plusieurs vidéos. Balises utilisables : # commentaire, [/duration=10] pour verrouiller la durée à 10 secondes.`;

function officialSkill(partial: Omit<SkillItem, 'learnedNaturally' | 'isActive' | 'createdAt' | 'updatedAt' | 'level' | 'category' | 'icon'>): SkillItem {
  return {
    category: 'redaction',
    level: 'expert',
    icon: '🎬',
    learnedNaturally: true,
    isActive: false,
    createdAt: STAMP,
    updatedAt: STAMP,
    ...partial,
  };
}

export const LTX25_CHAT_SKILL: SkillItem = officialSkill({
  id: LTX25_SKILL_ID,
  title: 'LTX-2.5 & Wan2GP (Pinokio)',
  slug: 'ltx-2-5-wan2gp',
  description: 'Rédige des prompts LTX-2.5 conformes : un paragraphe anglais au présent, 6 couches en T2V, 4 couches en I2V sans redécrire l’image, voix off officielle, balises Wan2GP.',
  sourceContext: 'Guide officiel de prompting LTX-2.5 & Wan2GP (Pinokio), 2026-11-21.',
  rules: [
    'Un seul paragraphe continu en anglais au présent, 4 à 8 phrases. Encodeur Gemma 4 12B : pas de tags Stable Diffusion (4k, masterpiece, (word:1.3)).',
    'T2V (sans image) : 6 couches dans l’ordre — Shot, Scene, Character, Action, Camera, Audio.',
    'I2V (avec image) : ne pas redécrire le physique, les vêtements ou le décor déjà visibles. 4 couches — caméra, animation du sujet, effets, audio.',
    'Voix off officielle : A calm French male voiceover speaking French, saying: "Votre texte exact." Tout son non décrit est inventé.',
    'Texte à l’écran : un mot ou un chiffre massif (« 98% », « TURING »), jamais un texte long.',
    'Wan2GP : modes G / PG / W / PW. Balises #, ! {Nom}="valeur" :, [/new_shot], [/duration=10], [/overlap=16].',
    'Réglages Advanced Wan2GP (hors prompt) : Two Phases, CFG 5.0, Audio Guidance 7.0, Modality Guidance 3.0, Guidance Rescale 0.7, Sampler Euler.',
  ],
  workflow: [
    '1. Déterminer si une image de référence est fournie (I2V) ou non (T2V).',
    '2. En T2V, décrire plan, décor, personnage, action, caméra, puis audio.',
    '3. En I2V, décrire uniquement le passage de l’immobilité au mouvement : caméra, animation, effets, son.',
    '4. Ajouter la voix off avec la syntaxe officielle si un texte est fourni, et l’ambiance sonore.',
    '5. Indiquer le mode Wan2GP (G, PG, W, PW) et les balises utiles, sans les mélanger au paragraphe LTX sauf #, macros et [/…].',
  ],
  examples: [
    {
      input: 'Prompt LTX I2V, voix off dossier Turing.',
      output: 'Slow dolly-in on a 35mm lens as the translucent holographic figure comes to life, golden neural pathways pulsing softly inside his torso while semi-transparent glass panels glide smoothly around him and green checkmarks light up. Floating dust particles drift slowly through the cyan and amber light beams as the camera settles on a medium close-up. A deep sci-fi ambient hum blends with soft electronic chimes and a calm French male voiceover speaking French, saying: "Dossier déclassifié : Alan Turing. Cryptanalyste en chef à Bletchley Park."',
    },
  ],
  pitfallsToAvoid: [
    'Ne pas redécrire l’image de départ en I2V (drift du visage ou dédoublement).',
    'Ne pas écrire de liste, de titres, de JSON ni de tags (word:1.3).',
    'Ne pas omettre l’audio : le modèle inventerait le son.',
  ],
  suggestedInternModel: 'gemini-3.5-flash',
  tags: ['ltx', 'ltx-2.5', 'wan2gp', 'pinokio', 't2v', 'i2v', 'prompt-video', 'lightricks'],
});

export const H3_CHAT_SKILL: SkillItem = officialSkill({
  id: H3_MINI_SKILL_ID,
  title: 'MiniMax H3 (H3 Mini) & Wan2GP (Pinokio)',
  slug: 'minimax-h3-wan2gp',
  description: 'Rédige des prompts MiniMax H3 Mini conformes : 3 blocs, timecodes, Soundscape & Music, voix off (S1) <d>[Fr], 2,5 mots/s, Prompt Enhancer désactivé.',
  sourceContext: 'Guide officiel de prompting MiniMax H3 (H3 Mini) & Wan2GP (Pinokio), 2026-11-21.',
  rules: [
    'Ne jamais tout mélanger dans un seul paragraphe. Ordre : Références (si média), idée centrale & timecodes [0s-3s], puis Overall Soundscape et Non-Diegetic Music.',
    'T2VA : pas de bloc Références. Commencer par l’idée centrale (sujet + lieu + style), puis la chronologie, puis l’audio.',
    'I2VA : déclarer @image1 ou <Picture 1> (fully_preserved ou keyframe). Ne pas redécrire l’image. Décrire caméra et évolution temporelle seulement.',
    'Voix off : Voiceover (S1) with no visible speaker <d>[Fr] Votre texte exact.</d> Maximum 2,5 mots par seconde.',
    'S’il n’y a pas de texte à l’écran : No subtitles, on-screen text, or watermarks.',
    'Caméra H3 : push in, pull out, zoom in/out, pan left/right, truck left/right, arc shot, static shot, avec « with small amplitude at slow speed » si besoin.',
    'Wan2GP : Prompt Enhancer désactivé. Mode FG pour un prompt multi-blocs = une seule vidéo ; PG pour plusieurs clips de 10 s. Pas le mode G. Balises # et [/duration=10].',
  ],
  workflow: [
    '1. Déterminer T2VA (sans image) ou I2VA (avec image) et la durée (souvent 10 s).',
    '2. En I2VA, ouvrir par References : @image1 … (fully_preserved likeness …) ou keyframe.',
    '3. Écrire l’idée centrale puis les blocs [0s-3s], [3s-7s], [7s-10s] (adapter si autre durée).',
    '4. Placer la voix off dans chaque segment concerné, en respectant 2,5 mots/s.',
    '5. Terminer par Overall Soundscape et Non-Diegetic Music (N/A si pas de musique).',
  ],
  examples: [
    {
      input: 'Prompt H3 T2VA 10 s, briefing Turing, voix off française.',
      output: 'Core Idea: Cinematic 9:16 vertical sci-fi briefing inside a dark futuristic laboratory lit by volumetric cyan and warm amber spotlights with floating dust particles. One continuous take without cuts.\n\n[0s-3s] Medium full shot on a 35mm lens. A 41-year-old British mathematician with neatly parted dark hair stands upright on a circular dark pedestal as a translucent glass-and-gold holographic figure, revealing glowing golden neural pathways and an illuminated cyan brain. Voiceover (S1) <d>[Fr] Dossier déclassifié : Alan Turing.</d>\n[3s-7s] Push in with small amplitude at slow speed toward his chest. Semi-transparent glass HUD panels with clean geometric waveforms and green checkmarks glide smoothly around his silhouette while golden synaptic sparks pulse inside his torso. Voiceover (S1) <d>[Fr] Cryptanalyste en chef à Bletchley Park.</d>\n[7s-10s] Slow pull out back to medium framing as luminous cyan and amber energy ribbons spiral around him. No subtitles, on-screen text, or watermarks. Voiceover (S1) <d>[Fr] Pionnier de l’informatique moderne.</d>\n\nOverall Soundscape: Deep futuristic laboratory server hum, crisp holographic interface chimes, and subtle digital telemetry clicks.\nNon-Diegetic Music: Minimalist, tense dark-ambient synthesizer drone with soft pulsing sub-bass.',
    },
  ],
  pitfallsToAvoid: [
    'Ne pas laisser le Prompt Enhancer activé dans Wan2GP.',
    'Ne pas utiliser le mode G : chaque saut de ligne couperait le prompt H3 en plusieurs vidéos.',
    'Ne pas redécrire l’image en I2VA, ni dépasser 2,5 mots/s à la voix off.',
  ],
  suggestedInternModel: 'gemini-3.5-flash',
  tags: ['minimax', 'h3', 'h3-mini', 'wan2gp', 'pinokio', 't2va', 'i2va', 'prompt-video'],
});

export const VIDEO_PROMPT_SKILLS: SkillItem[] = [LTX25_CHAT_SKILL, H3_CHAT_SKILL];

export function isOfficialVideoPromptSkillId(id: string): boolean {
  return id === LTX25_SKILL_ID || id === H3_MINI_SKILL_ID;
}

/** Texte normalisé pour le déclenchement (minuscules, sans accents). */
export function normalizeSkillQuery(raw: string): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const LTX_RE = /\b(ltx(?:\s*[-.]?\s*2(?:\s*[.]\s*[35])?)?|lightricks)\b/;
const H3_EXPLICIT_RE = /\b(minimax(?:\s*[-]?\s*h3)?|hailuo|h3\s*mini|maestro\s*h3|t2va|i2va)\b/;
const H3_LOOSE_RE = /\bh3\b/;
const WAN_RE = /\b(wan\s*2\s*gp|wan2gp|wan-2gp|pinokio)\b/;
const VIDEO_INTENT_RE = /\b(prompt|video|video|voix\s*off|voiceover|i2v|t2v|image\s*to\s*video|text\s*to\s*video|holospin|helice|sliding\s*window|\[\/duration|\[\/new_shot|\[\/overlap)\b/;
const SEO_H3_RE = /\b(balise|titre|hierarchie|heading|html|seo|h1[\s-]*h3)\b/;

export type VideoPromptSkillMatch = {
  skills: SkillItem[];
  engines: Array<'ltx' | 'h3' | 'wan2gp'>;
};

/**
 * Détecte si le message demande un prompt LTX, MiniMax H3 ou Wan2GP.
 * « h3 » seul ne suffit pas (faux positifs SEO / HTML) : il faut un contexte vidéo,
 * ou un nom explicite (MiniMax, H3 Mini, Hailuo, T2VA, I2VA).
 */
export function matchVideoPromptSkills(userMessage: string): VideoPromptSkillMatch {
  const q = normalizeSkillQuery(userMessage);
  if (!q.trim()) return { skills: [], engines: [] };
  const engines: Array<'ltx' | 'h3' | 'wan2gp'> = [];
  const wantLtx = LTX_RE.test(q);
  const wantH3 = H3_EXPLICIT_RE.test(q) || (H3_LOOSE_RE.test(q) && VIDEO_INTENT_RE.test(q) && !SEO_H3_RE.test(q));
  const wantWan = WAN_RE.test(q);
  if (wantLtx) engines.push('ltx');
  if (wantH3) engines.push('h3');
  if (wantWan) engines.push('wan2gp');
  const skills: SkillItem[] = [];
  if (wantLtx || (wantWan && !wantH3 && !wantLtx) || (wantWan && wantLtx)) {
    skills.push(LTX25_CHAT_SKILL);
  }
  if (wantH3 || (wantWan && !wantH3 && !wantLtx) || (wantWan && wantH3)) {
    skills.push(H3_CHAT_SKILL);
  }
  // Dédupliquer tout en conservant l’ordre LTX puis H3.
  const seen = new Set<string>();
  const unique = skills.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
  return { skills: unique, engines };
}

export function officialSkillFullText(skillId: string): string | null {
  if (skillId === LTX25_SKILL_ID) return LTX25_CHAT_TEXT;
  if (skillId === H3_MINI_SKILL_ID) return H3_CHAT_TEXT;
  return null;
}

export function buildVideoPromptSkillsBlock(userMessage: string): string {
  const { skills } = matchVideoPromptSkills(userMessage);
  if (skills.length === 0) return '';
  const parts = [
    VIDEO_PROMPT_SKILLS_MARKER,
    'La demande porte sur un prompt vidéo LTX-2.5, MiniMax H3 et/ou Wan2GP. Applique strictement la skill correspondante. Produis un prompt prêt à coller, conforme au guide, sans inventer de réglages absents du guide.',
  ];
  for (const skill of skills) {
    const body = officialSkillFullText(skill.id) ?? '';
    parts.push(`### ${skill.title}\n${body}`);
  }
  return parts.join('\n\n');
}

/** Ajoute le bloc officiel au prompt système (une seule fois, rien si le message ne déclenche pas la skill). */
export function appendVideoPromptSkillsToSystemPrompt(systemPrompt: string, userMessage: string): string {
  const block = buildVideoPromptSkillsBlock(userMessage);
  if (!block) return systemPrompt;
  if (systemPrompt.includes(VIDEO_PROMPT_SKILLS_MARKER)) return systemPrompt;
  return systemPrompt ? `${systemPrompt}\n\n${block}` : block;
}

const cap = (s: string) => {
  const t = s.trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
};
const dot = (s: string) => {
  const t = s.trim().replace(/[\s,;:]+$/, '');
  return !t ? '' : /[.!?]$/.test(t) ? t : `${t}.`;
};

export function ltxOfficialVoiceover(text: string, voice = 'A calm French male voiceover speaking French'): string {
  const line = text.trim().replace(/^["«“]+|["»”]+$/g, '');
  if (!line) return '';
  return `${voice}, saying: "${line}"`;
}

export interface Ltx25PromptInput {
  mode: 't2v' | 'i2v';
  shot?: string;
  scene?: string;
  character?: string;
  action?: string;
  camera: string;
  effects?: string;
  audio?: string;
  /** Texte de voix off (souvent en français) — encapsulé dans la syntaxe officielle. */
  voiceover?: string;
}

/** Compose un paragraphe LTX-2.5 conforme (T2V 6 couches / I2V 4 couches, sans redécrire l’image). */
export function composeLtx25Prompt(i: Ltx25PromptInput): string {
  const vo = i.voiceover ? ltxOfficialVoiceover(i.voiceover) : '';
  const bed = (i.audio ?? '').trim();
  const audio = vo && bed ? `${bed.replace(/[.]+$/, '')} and ${vo}` : (vo || bed);
  if (i.mode === 'i2v') {
    const sentences = [i.camera, i.action, i.effects, audio].map((s) => dot(cap(s || ''))).filter(Boolean);
    return sentences.join(' ');
  }
  const sentences = [i.shot, i.scene, i.character, i.action, i.camera, audio].map((s) => dot(cap(s || ''))).filter(Boolean);
  return sentences.join(' ');
}

export interface H3MiniSegment {
  startSec: number;
  endSec: number;
  visual?: string;
  camera?: string;
  voiceover?: string;
  noOnScreenText?: boolean;
}

export interface H3MiniPromptInput {
  mode: 't2va' | 'i2va';
  durationSec?: number;
  coreIdea?: string;
  imageRef?: string;
  imageRetention?: 'fully_preserved' | 'keyframe';
  segments: H3MiniSegment[];
  soundscape: string;
  music: string;
}

export function h3OfficialVoiceover(text: string, opts?: { closedLips?: boolean }): string {
  const line = text.trim().replace(/^["«“]+|["»”]+$/g, '');
  if (!line) return '';
  const lips = opts?.closedLips === false ? '' : ' with no visible speaker';
  return `Voiceover (S1)${lips} <d>[Fr] ${line}</d>`;
}

function formatTimecode(start: number, end: number): string {
  const n = (v: number) => (Number.isInteger(v) ? String(v) : String(v));
  return `[${n(start)}s-${n(end)}s]`;
}

/** Compose un prompt H3 Mini / Wan2GP (3 blocs, timecodes, Soundscape & Music). */
export function composeH3MiniPrompt(i: H3MiniPromptInput): string {
  const lines: string[] = [];
  if (i.mode === 'i2va') {
    const ref = (i.imageRef || '@image1').trim() || '@image1';
    const retention = i.imageRetention || 'fully_preserved';
    lines.push(`References: ${ref} is the first keyframe and character reference (${retention} likeness).`);
    lines.push('');
  }
  if (i.coreIdea?.trim()) {
    lines.push(`Core Idea: ${i.coreIdea.trim()}`);
    lines.push('');
  }
  const segs = i.segments.length
    ? i.segments
    : [{ startSec: 0, endSec: i.durationSec ?? 10, visual: '', camera: '', noOnScreenText: true }];
  for (const seg of segs) {
    const vo = seg.voiceover ? h3OfficialVoiceover(seg.voiceover) : '';
    const bits = [seg.camera, seg.visual, seg.noOnScreenText ? 'No subtitles, on-screen text, or watermarks.' : '', vo]
      .map((x) => (x ?? '').trim())
      .filter(Boolean);
    lines.push(`${formatTimecode(seg.startSec, seg.endSec)} ${bits.join(' ')}`.trim());
  }
  lines.push('');
  lines.push(`Overall Soundscape: ${dot(i.soundscape || 'Ambient room tone matching the scene')}`);
  const music = (i.music || '').trim() || 'N/A';
  lines.push(`Non-Diegetic Music: ${music === 'N/A' ? 'N/A' : dot(music)}`);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export interface VideoPromptSkillCheck {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const countWords = (text: string): number => (text.trim().match(/\S+/g) || []).length;

/** Vérifie qu’un prompt LTX-2.5 I2V ne redécrit pas une apparence fournie seulement comme référence. */
export function validateLtx25Prompt(text: string, opts?: { mode?: 't2v' | 'i2v'; forbiddenAppearance?: string[] }): VideoPromptSkillCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const t = (text || '').trim();
  if (!t) return { ok: false, errors: ['Prompt LTX vide.'], warnings };
  if (/\n/.test(t)) errors.push('Le prompt LTX-2.5 doit être un seul paragraphe, sans saut de ligne.');
  if (/\b(masterpiece|best quality|\(word\s*:\s*\d|4k\b|8k\b)\b/i.test(t)) {
    errors.push('Tags Stable Diffusion interdits (4k, masterpiece, (word:1.3)).');
  }
  if (opts?.mode === 'i2v' && opts.forbiddenAppearance) {
    for (const phrase of opts.forbiddenAppearance) {
      const p = phrase.trim();
      if (p && t.toLowerCase().includes(p.toLowerCase())) {
        errors.push(`I2V ne doit pas redécrire l’image (« ${p} »).`);
      }
    }
  }
  return { ok: errors.length === 0, errors, warnings };
}

/** Vérifie un prompt H3 Mini (timecodes, 3 blocs, voix off, budget 2,5 mots/s). */
export function validateH3MiniPrompt(text: string, opts?: { mode?: 't2va' | 'i2va' }): VideoPromptSkillCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const t = (text || '').trim();
  if (!t) return { ok: false, errors: ['Prompt H3 vide.'], warnings };
  if (!/\[\d+(?:\.\d+)?s-\d+(?:\.\d+)?s\]/.test(t)) errors.push('Timecodes H3 manquants (ex. [0s-3s]).');
  if (!/Overall Soundscape:/i.test(t)) errors.push('Bloc Overall Soundscape manquant.');
  if (!/Non-Diegetic Music:/i.test(t)) errors.push('Bloc Non-Diegetic Music manquant.');
  if (opts?.mode === 't2va' && /^\s*References:/im.test(t)) {
    errors.push('T2VA ne doit pas contenir de bloc References.');
  }
  if (opts?.mode === 'i2va') {
    if (!/References:/i.test(t)) errors.push('I2VA : bloc References manquant.');
    if (!/(@image\d|<Picture\s+\d>)/i.test(t)) errors.push('I2VA : nommer @image1 ou <Picture 1>.');
    if (!/fully_preserved|keyframe/i.test(t)) errors.push('I2VA : indiquer fully_preserved ou keyframe.');
  }
  const opens = (t.match(/<d>/g) || []).length;
  const closes = (t.match(/<\/d>/g) || []).length;
  if (opens !== closes) errors.push('Balises <d> … </d> non appariées.');
  for (const m of t.matchAll(/Voiceover\s*\(S(\d+)\)[^<\n]*<d>\[Fr\]\s*([^<]*)<\/d>/gi)) {
    const words = countWords(m[2] || '');
    const seg = t.slice(0, m.index).match(/\[(\d+(?:\.\d+)?)s-(\d+(?:\.\d+)?)s\][^\[]*$/);
    if (seg) {
      const dur = Number(seg[2]) - Number(seg[1]);
      if (dur > 0 && words / dur > 2.5 + 1e-9) {
        errors.push(`Voix off trop longue : ${words} mots en ${dur} s (max 2,5 mots/s).`);
      }
    }
  }
  return { ok: errors.length === 0, errors, warnings };
}

export const LTX25_WAN2GP_ADVANCED = {
  phases: 'Two Phases',
  cfg: 5.0,
  audioGuidance: 7.0,
  modalityGuidance: 3.0,
  guidanceRescale: 0.7,
  sampler: 'Euler',
} as const;

export const H3_WAN2GP_SETTINGS = {
  promptEnhancer: false,
  queueModeSinglePrompt: 'FG',
  queueModeMultiClips: 'PG',
  durationTag: '[/duration=10]',
} as const;
