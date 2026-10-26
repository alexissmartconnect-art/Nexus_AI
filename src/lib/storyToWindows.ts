/**
 * « Histoire → fenêtres vidéo » pour MiniMax Hailuo H3 / Maestro.
 * Le modèle de langage ne renvoie qu'un PLAN JSON (une entrée par fenêtre). Le code :
 *   1. valide le plan (schéma zod + contrôles narratifs, visuels, audio) ;
 *   2. assemble DÉTERMINISTEMENT un bloc FL2VA autonome par fenêtre (composeur existant) : définitions fixes de Kwark
 *      et des secondaires, phrase de transition/continuité, répliques mot pour mot avec leur locuteur ;
 *   3. revalide chaque bloc (validateFl2vaPrompt) ; échec → nouvelle tentative avec l'erreur → modèle suivant →
 *      repli procédural marqué « dégradé ».
 * Module pur : le LLM est injecté (testable sans réseau).
 */
import { z } from 'zod';
import { extractJson } from './deck/json';
import { generateFl2vaPrompt, type Fl2vaLlm } from './fl2vaGenerate';
import {
  FL2VA_LIMITS,
  MUSIC_NA,
  composeFl2vaPrompt,
  extractVerbatimQuotes,
  fl2vaLanguageName,
  missingVerbatimQuotes,
  parseFl2vaSpec,
  validateFl2vaPrompt,
  type Fl2vaGender,
  type Fl2vaOrgan,
  type PromptCheck,
} from './promptStructures';
import { buildStorySystemInstruction, buildStoryUserPrompt } from './storyToWindowsPrompt';

/* ─────────────── Personnages ─────────────── */

export interface StoryCharacterDef {
  name: string;
  /** Physique et vêtements, anglais. */
  appearance: string;
  /** Voix distincte, anglais (contient « voice »). */
  voice: string;
  gender: Fl2vaGender;
  organ: Fl2vaOrgan;
}

export const KWARK_NAME = 'Kwark';
export const KWARK_APPEARANCE = 'Anthropomorphic duck with black plumage, a large, wide, ROUNDED bright orange beak (never long or pointed), expressive and often aggressive eyes, a bristling purple crest, a muscular build, wearing a black leather biker jacket with metal studs and a clearly visible "HOTROCK" patch, black trousers, chains and black boots.';
export const KWARK_KEEP_STYLE = 'anime-inspired visual';

export function kwarkVoice(language = 'French'): string {
  return `deep, slightly raspy, aggressive, sarcastic and expressive ${language} male voice`;
}

/** Secondaires récurrents : apparence et voix FIXES (continuité entre fenêtres), jamais redessinés par le modèle. */
export const RECURRING_CHARACTERS: StoryCharacterDef[] = [
  { name: 'Rico', gender: 'male', organ: 'mouth', appearance: 'Scheming anthropomorphic raccoon with grey and black fur, a black mask around the eyes, a leather jacket, a thick gold chain around the neck and dark sunglasses.', voice: 'smooth, nasal, scheming male voice with a street-wise drawl' },
  { name: 'Ginette', gender: 'female', organ: 'mouth', appearance: 'Elderly anthropomorphic character walking with a white cane, wearing a purple-feather hairdo, red glasses and a burgundy jacket.', voice: 'warm, husky, teasing elderly female voice' },
  { name: 'Professeur Glandu', gender: 'male', organ: 'mouth', appearance: 'Small anthropomorphic green frog wearing round glasses, a blue sweatshirt and a white lab coat.', voice: 'high-pitched, fast, nervous male voice' },
  { name: 'Commissaire Boulet', gender: 'male', organ: 'mouth', appearance: 'Heavily built anthropomorphic grey bulldog with a big moustache, wearing a navy blue police uniform.', voice: 'gravelly, heavy, slow and gruff authoritative male voice' },
];

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const squash = (s: string) => (s || '').replace(/\s+/g, ' ').trim();
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const words = (s: string) => (s.trim().match(/\S+/g) || []).length;

const CATALOG_KEYS: Array<[string, string]> = [
  ['rico', 'Rico'], ['ginette', 'Ginette'],
  ['professeur glandu', 'Professeur Glandu'], ['prof glandu', 'Professeur Glandu'], ['glandu', 'Professeur Glandu'],
  ['commissaire boulet', 'Commissaire Boulet'], ['boulet', 'Commissaire Boulet'],
];

/** Nom canonique d'un personnage (Kwark, secondaires récurrents) ; sinon le nom nettoyé tel quel. */
export function canonicalCharacterName(name: string): string {
  const n = norm(name);
  if (n === 'kwark') return KWARK_NAME;
  const hit = CATALOG_KEYS.find(([k]) => k === n);
  if (hit) return hit[1];
  return squash(name).replace(/[<>\[\]:#]/g, '').slice(0, 40);
}

/* ─────────────── Plan (schéma) ─────────────── */

export type StoryTransition = 'first' | 'same' | 'new_location' | 'time_skip';
export type StoryBeat = { action: string } | { dialogue: string; speaker: string };

export interface StoryWindow {
  title: string;
  gag: string;
  transition: StoryTransition;
  transitionNote: string;
  setting: string;
  continuity: string;
  characters: string[];
  scene: string;
  beats: StoryBeat[];
  ending: string;
  durationSec: number;
  onScreenText: string[];
  soundscape: string;
  music: string;
  /** Raison narrative d'un changement de tenue ou de décor (sinon tout changement est signalé). */
  changeReason?: string;
}

export interface StoryPlan {
  title: string;
  style?: string;
  characters: StoryCharacterDef[];
  windows: StoryWindow[];
}

const TRANSITION_ALIASES: Record<string, StoryTransition> = {
  first: 'first', start: 'first', opening: 'first', debut: 'first', début: 'first',
  same: 'same', same_place: 'same', same_location: 'same', continue: 'same', continuation: 'same', suite: 'same', meme_lieu: 'same',
  new_location: 'new_location', new: 'new_location', new_place: 'new_location', change: 'new_location', location_change: 'new_location', nouveau_lieu: 'new_location', cut: 'new_location',
  time_skip: 'time_skip', time: 'time_skip', jump: 'time_skip', ellipsis: 'time_skip', rupture: 'time_skip', saut: 'time_skip', saut_temporel: 'time_skip', later: 'time_skip',
};

const S = (min: number, max: number, label?: string) => z.string().min(min, label ? `${label} trop court (≥ ${min} caractères)` : undefined).max(max, label ? `${label} trop long (≤ ${max} caractères)` : undefined);

const BeatSchema = z.union([
  z.object({ action: S(8, 700, 'action') }),
  z.object({ dialogue: S(1, 400, 'dialogue'), speaker: S(1, 40, 'speaker') }),
]);
const CharacterSchema = z.object({
  name: S(1, 40), appearance: S(40, 700, 'appearance'), voice: S(5, 200, 'voice'),
  gender: z.enum(['male', 'female', 'neutral']), organ: z.enum(['beak', 'lip', 'mouth']),
});
const WindowSchema = z.object({
  title: S(2, 90, 'title'),
  gag: S(8, 320, 'gag'),
  transition: z.enum(['first', 'same', 'new_location', 'time_skip']),
  transitionNote: z.string().max(240),
  setting: S(30, 600, 'setting'),
  continuity: z.string().max(800),
  characters: z.array(S(1, 40)).min(1, 'characters : au moins un personnage').max(FL2VA_LIMITS.maxSubjects, `characters : ${FL2VA_LIMITS.maxSubjects} personnages au maximum`),
  scene: S(60, 1400, 'scene'),
  beats: z.array(BeatSchema).min(1, 'beats : au moins une action ou une réplique').max(14),
  ending: S(15, 420, 'ending'),
  durationSec: z.number().min(3).max(30),
  onScreenText: z.array(S(1, 80)).max(3),
  soundscape: S(20, 700, 'soundscape'),
  music: S(3, 420, 'music'),
  changeReason: z.string().max(240).optional(),
});
const PlanSchema = z.object({
  title: S(1, 160),
  style: z.string().max(320).optional(),
  characters: z.array(CharacterSchema).max(6),
  windows: z.array(WindowSchema).min(1, 'windows : au moins une fenêtre').max(16),
});

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const sv = (v: unknown) => (typeof v === 'string' ? squash(v) : typeof v === 'number' ? String(v) : '');
const pick = (o: Record<string, unknown>, ...keys: string[]) => { for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k]; return undefined; };
const toArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? [v] : []);

function normalizeBeat(b: unknown): unknown {
  if (typeof b === 'string') return { action: squash(b) };
  if (!isObj(b)) return b;
  const dialogue = pick(b, 'dialogue', 'line', 'text', 'réplique', 'replique');
  const speaker = pick(b, 'speaker', 'character', 'name', 'locuteur', 'who');
  if (typeof dialogue === 'string' && dialogue.trim()) return { dialogue: squash(dialogue), speaker: sv(speaker) ? canonicalCharacterName(sv(speaker)) : '' };
  const action = pick(b, 'action', 'description', 'visual');
  return { action: sv(action) };
}

function normalizeWindow(w: unknown, i: number): unknown {
  if (!isObj(w)) return w;
  const tRaw = norm(sv(pick(w, 'transition', 'transitionType'))).replace(/ /g, '_');
  const transition = TRANSITION_ALIASES[tRaw] ?? (i === 0 ? 'first' : 'same');
  const dur = Number(pick(w, 'durationSec', 'duration', 'seconds'));
  const chars = toArr(pick(w, 'characters', 'present', 'cast')).map((c) => canonicalCharacterName(sv(isObj(c) ? c.name : c))).filter(Boolean);
  const music = sv(pick(w, 'music', 'non_diegetic_music'));
  return {
    title: sv(pick(w, 'title', 'titre')),
    gag: sv(pick(w, 'gag', 'summary', 'objective')),
    transition,
    transitionNote: sv(pick(w, 'transitionNote', 'transition_note', 'note')),
    setting: sv(pick(w, 'setting', 'place', 'location', 'set')),
    continuity: sv(pick(w, 'continuity', 'continuité', 'carryover')),
    characters: [...new Set(chars)],
    scene: sv(pick(w, 'scene', 'staging', 'opening')),
    beats: toArr(pick(w, 'beats', 'actions', 'dialogues')).map(normalizeBeat),
    ending: sv(pick(w, 'ending', 'endImage', 'end')),
    durationSec: Number.isFinite(dur) && dur > 0 ? dur : 12,
    onScreenText: toArr(pick(w, 'onScreenText', 'on_screen_text', 'texts')).map(sv).filter(Boolean),
    soundscape: sv(pick(w, 'soundscape', 'sounds', 'sfx')),
    music: MUSIC_NA.test(music) || /^(n\/a\b|none\b|aucune?\b|silence\b)/i.test(music) ? 'N/A' : music,
    changeReason: sv(pick(w, 'changeReason', 'change_reason')) || undefined,
  };
}

function normalizeCharacter(c: unknown): unknown {
  if (!isObj(c)) return c;
  const g = sv(c.gender).toLowerCase();
  const o = sv(pick(c, 'speaks', 'organ')).toLowerCase();
  return {
    name: canonicalCharacterName(sv(c.name)), appearance: sv(c.appearance), voice: sv(c.voice),
    gender: g === 'male' || g === 'female' ? g : 'neutral', organ: o === 'beak' || o === 'mouth' ? o : 'lip',
  };
}

export interface ParsedStoryPlan { plan?: StoryPlan; question?: string }

/** Valide le JSON du modèle ; lève une Error lisible (renvoyée au modèle pour la nouvelle tentative). */
export function parseStoryPlan(raw: unknown): ParsedStoryPlan {
  if (!isObj(raw)) throw new Error('Le plan doit être un objet JSON { title, characters, windows }.');
  const question = sv(raw.question);
  const rawWindows = toArr(raw.windows);
  if (question && !rawWindows.length) return { question };
  const input = {
    title: sv(raw.title) || 'Histoire',
    style: sv(raw.style) || undefined,
    // Kwark et les secondaires récurrents sont décrits par le code : toute description du modèle est écartée.
    characters: toArr(raw.characters).map(normalizeCharacter).filter((c) => !(isObj(c) && (c.name === KWARK_NAME || RECURRING_CHARACTERS.some((r) => r.name === c.name)))),
    windows: rawWindows.map(normalizeWindow),
  };
  const r = PlanSchema.safeParse(input);
  if (!r.success) {
    const issues = r.error.issues.slice(0, 6).map((is) => `${is.path.map((p) => (typeof p === 'number' ? `[${p}]` : `.${String(p)}`)).join('').replace(/^\./, '')} : ${is.message}`);
    throw new Error(issues.join(' ; '));
  }
  const plan = r.data as unknown as StoryPlan;
  plan.windows.forEach((w, i) => { w.transition = i === 0 ? 'first' : w.transition === 'first' ? 'new_location' : w.transition; });
  return { plan };
}

/* ─────────────── Analyse de charge (fenêtre trop chargée) ─────────────── */

export interface WindowLoad { words: number; budgetWords: number; dialogues: number; actions: number; characters: number; reasons: string[]; overloaded: boolean }

export const MAX_LINE_WORDS = 25;

/** Budget de paroles d'une fenêtre : ~2,4 mots/s en tenant compte des pauses et du temps de réaction. */
export const speechBudget = (durationSec: number) => Math.max(6, Math.floor(durationSec * 2.4));

export function analyzeLoad(w: Pick<StoryWindow, 'beats' | 'characters' | 'durationSec'>): WindowLoad {
  const dialogues = w.beats.filter((b): b is { dialogue: string; speaker: string } => 'dialogue' in b);
  const actions = w.beats.filter((b) => 'action' in b);
  const wordCount = dialogues.reduce((n, d) => n + words(d.dialogue), 0);
  const budget = speechBudget(w.durationSec);
  const actionSentences = actions.reduce((n, a) => n + (('action' in a ? a.action : '').split(/(?<=[.!?])\s+/).filter((x) => x.length > 3).length), 0);
  const reasons: string[] = [];
  if (wordCount > budget) reasons.push(`${wordCount} mots de dialogue pour ${w.durationSec} s (maximum conseillé : ${budget})`);
  if (dialogues.length > 4) reasons.push(`${dialogues.length} répliques (maximum conseillé : 4)`);
  if (actionSentences > 8) reasons.push(`${actionSentences} actions à enchaîner (maximum conseillé : 8)`);
  if (new Set(w.characters.map((c) => c.toLowerCase())).size > 3) reasons.push(`${w.characters.length} personnages dans le plan (maximum conseillé : 3)`);
  return { words: wordCount, budgetWords: budget, dialogues: dialogues.length, actions: actionSentences, characters: w.characters.length, reasons, overloaded: reasons.length > 0 };
}

/* ─────────────── Options et résultat ─────────────── */

export interface StoryWindowsOptions {
  llm: Fl2vaLlm;
  /** Modèles essayés dans l'ordre (gratuits d'abord). */
  models: string[];
  /** Nombre de fenêtres voulu ; absent = automatique. */
  windows?: number;
  /** Durée cible d'une fenêtre (défaut 12 s ; bornée à 5–15 s). */
  durationSec?: number;
  /** Langue des répliques (défaut French). */
  language?: string;
  /** Image de référence de Kwark jointe (<Picture 1>). Défaut : oui. */
  hasReference?: boolean;
  /** Une image de fin de la fenêtre précédente sera fournie comme image de départ. */
  useEndFrame?: boolean;
  /** Remplace la description par défaut de Kwark (adapter à l'image de référence réelle). */
  kwarkAppearance?: string;
  attemptsPerModel?: number;
  signal?: AbortSignal;
}

export interface StoryAlert { window: number; kind: 'overload'; message: string; suggestion: string }

export interface WindowResult {
  index: number;
  title: string;
  /** « FENÊTRE N — Titre » */
  heading: string;
  gag: string;
  /** Bloc FL2VA complet, directement copiable. */
  text: string;
  check: PromptCheck;
  durationSec: number;
  load?: WindowLoad;
  tips: string[];
  /** Données de la fenêtre (absentes pour des prompts déjà validés repris tels quels). */
  window?: StoryWindow;
  source: 'llm' | 'fallback' | 'existing' | 'normalized' | 'split';
}

export interface StoryWindowsResult {
  kind: 'windows' | 'question';
  question?: string;
  windows: WindowResult[];
  alerts: StoryAlert[];
  plan?: StoryPlan;
  model?: string;
  degraded: boolean;
  warnings: string[];
  log: string[];
}

export const FALLBACK_NOTICE = 'Repli procédural : découpage simple de ton texte, personnage principal Kwark ; relis, enrichis et vérifie les locuteurs.';
const DURATION_NOTICE = 'Durée indicative : Maestro peut raccourcir ou allonger une fenêtre, aucune durée n\'est garantie.';

export const clampDuration = (d?: number) => Math.min(15, Math.max(5, Math.round(Number.isFinite(d as number) && (d as number) > 0 ? (d as number) : 12)));

/* ─────────────── Composition d'une fenêtre ─────────────── */

const FORBIDDEN_REFERENCES = /\b(same as (above|before|previous(ly)?|the (last|previous))|as (before|above|previously)|as in the (previous|last) (window|clip|scene|video)|like (before|the previous)|comme (avant|ci-dessus|précédemment|precedemment|la fenêtre précédente))\b/i;
const CAMERA_TERMS = /\b(wide|medium|close-up|close up|tracking|push-in|push in|pushes in|static|dolly|pan|tilt|framing|frames|shot)\b/i;
const BEAK_MUTATION = /\b(long|pointed|sharp|thin|narrow)\b[^.]{0,20}\b(beak|bill)\b/i;
const OUTFIT_CHANGE = /\b(changes?|changed|puts on|swaps?|swapped|new|different)\b[^.]{0,30}\b(outfit|clothes|jacket|costume|suit|uniform)\b/i;
const EN_STOP = new Set(['the', 'you', 'and', 'is', 'are', 'to', 'of', 'what', 'this', 'that', 'with', 'for', 'my', 'your', 'have', 'not', 'it', 'was', 'will', 'i']);
const FR_STOP = new Set(['le', 'la', 'les', 'de', 'des', 'du', 'je', 'tu', 'un', 'une', 'est', 'pas', 'que', 'qui', 'moi', 'ça', 'ca', 'et', 'mon', 'ma', 'mes', 'ce', 'cette', 'sur', 'pour', 'dans', 'avec', 'ici', 'elle', 'il', 'on', 'nous', 'vous', 'c\'est', 'j\'ai', 'qu\'est', 'putain', 'bordel', 'merde']);

/** Réplique manifestement écrite en anglais alors que la langue attendue est le français. */
export function looksEnglish(line: string): boolean {
  const toks = line.toLowerCase().replace(/[^a-zàâçéèêëîïôûùüÿœ' ]/g, ' ').split(/\s+/).filter(Boolean);
  if (toks.length < 3) return false;
  const en = toks.filter((t) => EN_STOP.has(t)).length;
  const fr = toks.filter((t) => FR_STOP.has(t) || t.includes('\'') && FR_STOP.has(t)).length;
  return en >= 2 && fr === 0;
}

function characterDef(name: string, plan: Pick<StoryPlan, 'characters'>, o: Pick<StoryWindowsOptions, 'kwarkAppearance' | 'language'>): StoryCharacterDef | undefined {
  const canon = canonicalCharacterName(name);
  const lang = fl2vaLanguageName(o.language || 'French');
  if (canon === KWARK_NAME) return { name: KWARK_NAME, appearance: squash(o.kwarkAppearance || '') || KWARK_APPEARANCE, voice: kwarkVoice(lang), gender: 'male', organ: 'beak' };
  const cat = RECURRING_CHARACTERS.find((c) => c.name === canon);
  if (cat) return cat;
  return plan.characters.find((c) => canonicalCharacterName(c.name) === canon);
}

const sentence = (s: string) => { const t = squash(s).replace(/[\s,;:]+$/, ''); return t ? (/[.!?…]["'”»)]?$/.test(t) ? t : `${t}.`) : ''; };

/** Phrase d'ouverture qui rend la fenêtre autonome (lieu, transition, continuité, image de départ). */
export function openingParagraph(w: StoryWindow, index: number, o: Pick<StoryWindowsOptions, 'useEndFrame'>): string {
  const parts: string[] = [];
  if (index === 0 || w.transition === 'first') parts.push(sentence(w.setting));
  else if (w.transition === 'same') parts.push(`Continue in the same location, immediately after the previous incident: ${sentence(w.setting)}`);
  else if (w.transition === 'new_location') parts.push(`Change of location: the story now moves to a new place, described here in full from the start. ${sentence(w.setting)}`);
  else parts.push(`Time skip${w.transitionNote ? `: ${squash(w.transitionNote).replace(/[.!?…]+$/, '')}` : ' (a short while later)'}. ${sentence(w.setting)}`);
  if (w.continuity) parts.push(sentence(w.continuity));
  if (o.useEndFrame && index > 0 && w.transition === 'same') parts.push('The opening frame matches the final frame of the previous window exactly: same composition, positions, outfits, props and lighting.');
  return parts.join(' ');
}

const pronounOf = (g: Fl2vaGender) => (g === 'male' ? 'his' : g === 'female' ? 'her' : 'their');

/** Spec JSON (cru) d'une fenêtre, nettoyée ensuite par parseFl2vaSpec ; lève si un locuteur n'a pas de définition. */
function windowSpecRaw(plan: StoryPlan, index: number, o: StoryWindowsOptions): unknown {
  const w = plan.windows[index];
  const lang = fl2vaLanguageName(o.language || 'French');
  const names = [...new Set(w.characters.map(canonicalCharacterName))];
  for (const b of w.beats) if ('dialogue' in b) {
    const sp = canonicalCharacterName(b.speaker);
    if (!sp) throw new Error(`Fenêtre ${index + 1} : une réplique n'a pas de locuteur.`);
    if (!names.includes(sp)) throw new Error(`Fenêtre ${index + 1} : le locuteur « ${sp} » n'est pas dans characters (il doit être présent et visible quand il parle).`);
  }
  const kwarkIn = names.includes(KWARK_NAME);
  const ordered = kwarkIn ? [KWARK_NAME, ...names.filter((n) => n !== KWARK_NAME)] : names;
  const defs: StoryCharacterDef[] = ordered.map((n) => {
    const d = characterDef(n, plan, o);
    if (!d) throw new Error(`Fenêtre ${index + 1} : personnage « ${n} » sans définition (ajoute-le dans characters avec appearance, voice, gender, speaks).`);
    return d;
  });
  const hasLines = w.beats.some((b) => 'dialogue' in b);
  const speakers = [...new Set(w.beats.flatMap((b) => ('dialogue' in b ? [canonicalCharacterName(b.speaker)] : [])))];

  const voices = speakers.map((s) => ({ speaker: s, language: lang, voice: defs.find((d) => d.name === s)!.voice }));
  const beats: unknown[] = [];
  let lastSpeaker = '';
  for (const b of w.beats) {
    if ('dialogue' in b) {
      const sp = canonicalCharacterName(b.speaker);
      if (speakers.length > 1 && sp !== lastSpeaker) {
        const others = names.filter((n) => n !== sp);
        const d = defs.find((x) => x.name === sp)!;
        beats.push({ action: `${sp} speaks next, in the foreground and fully visible on screen, with ${pronounOf(d.gender)} ${d.organ} moving in sync${others.length ? `, while ${others.join(' and ')} listen${others.length === 1 ? 's' : ''} in silence with eyes on ${sp}` : ''}.` });
      }
      beats.push({ dialogue: b.dialogue, speaker: sp, language: lang });
      lastSpeaker = sp;
    } else {
      beats.push({ action: b.action });
    }
  }

  // texte à l'écran : guillemets doubles exacts ; la phrase n'est ajoutée que si la scène ne le montre pas déjà
  let sceneText = w.scene;
  const texts = w.onScreenText.map((t) => {
    const clean = t.replace(/["“”«»]/g, '').trim();
    sceneText = sceneText.replace(new RegExp(`['‘’]${clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['‘’]`, 'g'), `"${clean}"`);
    return sceneText.includes(`"${clean}"`) ? '' : `The on-screen text reads "${clean}", clearly readable.`;
  }).filter(Boolean);
  const scene = [openingParagraph(w, index, o), sentence(sceneText), ...texts].filter(Boolean).join(' ');

  let soundscape = sentence(w.soundscape);
  if (hasLines && !/intelligible/i.test(soundscape)) soundscape += ` ${speakers.length > 1 ? 'Each speaker\'s voice' : `${speakers[0]}'s voice`} is prominent, intelligible and synchronized with the visible mouth; sound effects stay synchronized with every visible action and never cover a line of dialogue.`;
  let music = MUSIC_NA.test(w.music) ? 'N/A' : sentence(w.music);
  if (music !== 'N/A' && hasLines && !/(below|under|beneath|never cover|lower than|ducks?)/i.test(music)) music += ' The music stays below the voices and never covers a line of dialogue.';

  const style = [
    'French adult animated comedy, stylized animation faithful to the reference picture, cinematic lighting, expressive exaggerated acting',
    hasLines ? `precise ${lang} lip-sync with natural pauses between lines` : 'clear, readable action',
    'no automatic subtitles',
  ].join(', ');

  const extraStyle = squash(plan.style || '').replace(/[.!?…]+$/, '').split(/\s*,\s*/)
    .filter((part) => part && !style.toLowerCase().includes(part.toLowerCase()) && !/^(french adult animated comedy|cinematic lighting|expressive (character )?animation|expressive exaggerated acting)$/i.test(part))
    .join(', ');

  return {
    globalStyle: `${style}${extraStyle ? `, ${extraStyle}` : ''}.`,
    subjects: defs.map((d) => ({ name: d.name, appearance: d.appearance, keepStyle: d.name === KWARK_NAME ? KWARK_KEEP_STYLE : 'original visual', gender: d.gender, speaks: d.organ })),
    shots: [{ scene, voices, beats, ending: w.ending.replace(/\s*One continuous scene[^.]*\./gi, '').trim() || w.ending }],
    soundscape, music,
  };
}

function composeWindowText(plan: StoryPlan, index: number, o: StoryWindowsOptions): { text: string; kwarkIn: boolean; warnings: string[] } {
  const w = plan.windows[index];
  const raw = windowSpecRaw(plan, index, o);
  const kwarkIn = w.characters.map(canonicalCharacterName).includes(KWARK_NAME);
  const hasLines = w.beats.some((b) => 'dialogue' in b);
  const { spec, warnings } = parseFl2vaSpec(raw, { hasReference: kwarkIn && o.hasReference !== false, maxReferences: 1, language: o.language, dialogue: hasLines });
  return { text: composeFl2vaPrompt(spec), kwarkIn, warnings };
}

/** Contrôles propres au découpage (narratif, visuel, audio), en plus du validateur de format. */
function checkWindow(plan: StoryPlan, index: number, text: string, o: StoryWindowsOptions): { errors: string[]; warnings: string[] } {
  const w = plan.windows[index];
  const n = index + 1;
  const errors: string[] = [];
  const warnings: string[] = [];
  const lang = fl2vaLanguageName(o.language || 'French');
  const all = [w.scene, w.setting, w.continuity, w.ending, ...w.beats.map((b) => ('action' in b ? b.action : ''))].join(' ');

  // narratif
  if (w.gag.length < 8) errors.push(`Fenêtre ${n} : gag principal manquant.`);
  if (!/[.!?…]$/.test(w.ending) && w.ending.length < 30) warnings.push(`Fenêtre ${n} : fin peu claire.`);
  // visuel
  if (index > 0 && w.transition !== 'new_location' && w.continuity.length < 30) errors.push(`Fenêtre ${n} : « continuity » doit rappeler tenues, taches, blessures, objets, foule et conséquences des fenêtres précédentes (phrases complètes).`);
  if (index > 0 && w.transition === 'time_skip' && w.transitionNote.length < 5) warnings.push(`Fenêtre ${n} : saut dans le temps sans « transitionNote ».`);
  const refs = all.match(FORBIDDEN_REFERENCES);
  if (refs) errors.push(`Fenêtre ${n} : référence à une autre fenêtre (« ${refs[0]} ») interdite : chaque fenêtre est autonome, recopie le lieu, les tenues et les objets.`);
  if (!CAMERA_TERMS.test(`${w.scene} ${w.ending}`)) errors.push(`Fenêtre ${n} : cadrage ou mouvement de caméra absent (wide shot, medium shot, close-up, tracking shot, slow push-in ou static shot).`);
  if (BEAK_MUTATION.test(all)) errors.push(`Fenêtre ${n} : le bec de Kwark reste large et ARRONDI (jamais long, fin ni pointu).`);
  if (OUTFIT_CHANGE.test(all) && !w.changeReason) warnings.push(`Fenêtre ${n} : changement de tenue possible sans raison narrative explicite (« changeReason »).`);
  // audio
  const lines = w.beats.filter((b): b is { dialogue: string; speaker: string } => 'dialogue' in b);
  for (const l of lines) {
    const wc = words(l.dialogue);
    if (wc > MAX_LINE_WORDS) errors.push(`Fenêtre ${n} : réplique de ${l.speaker} trop longue (${wc} mots, max ${MAX_LINE_WORDS}) : propose une version plus courte de même intention, sans accélérer la voix.`);
    if (lang === 'French' && looksEnglish(l.dialogue)) errors.push(`Fenêtre ${n} : réplique en anglais (« ${clip(l.dialogue, 40)} ») : les dialogues restent en français.`);
  }
  const voiceKeys = new Set<string>();
  for (const s of new Set(lines.map((l) => canonicalCharacterName(l.speaker)))) {
    const v = characterDef(s, plan, o)?.voice.toLowerCase();
    if (v && voiceKeys.has(v)) errors.push(`Fenêtre ${n} : deux personnages ont la même voix : donne-leur des voix distinctes.`);
    if (v) voiceKeys.add(v);
  }
  const fromSpeaker = new Set(lines.map((l) => canonicalCharacterName(l.speaker)));
  if (fromSpeaker.size > 2) warnings.push(`Fenêtre ${n} : ${fromSpeaker.size} personnages parlent : risque de voix mélangées.`);
  if (!lines.length) warnings.push(`Fenêtre ${n} : aucune réplique (scène muette côté dialogue).`);
  // fidélité des répliques : chaque réplique du plan figure mot pour mot dans le bloc
  const flat = squash(text);
  for (const l of lines) {
    const expected = squash(l.dialogue).replace(/^["“«]\s*|\s*["”»]$/g, '');
    if (!flat.includes(`] ${expected}</d>`)) errors.push(`Fenêtre ${n} : réplique absente ou modifiée dans le bloc final : « ${clip(l.dialogue, 50)} ».`);
  }
  // format
  const check = validateFl2vaPrompt(text, { hasReference: w.characters.map(canonicalCharacterName).includes(KWARK_NAME) && o.hasReference !== false ? true : undefined, dialogue: lines.length ? true : false });
  errors.push(...check.errors.map((e) => `Fenêtre ${n} : ${e}`));
  warnings.push(...check.warnings.map((e) => `Fenêtre ${n} : ${e}`));
  if ((text.match(/#!PROMPT!/g) || []).length !== 1) errors.push(`Fenêtre ${n} : exactement un « #!PROMPT! » par bloc.`);
  if ((text.match(/^\[Shot \d+\]$/gm) || []).length !== 1) errors.push(`Fenêtre ${n} : un seul plan « [Shot 1] » par fenêtre.`);
  return { errors, warnings };
}

export interface ComposedStory { windows: WindowResult[]; alerts: StoryAlert[]; errors: string[]; warnings: string[] }

function tipsFor(plan: StoryPlan, index: number, o: StoryWindowsOptions): string[] {
  const w = plan.windows[index];
  const tips: string[] = [];
  if (index > 0) tips.push(o.useEndFrame
    ? `Dans Maestro, donne la DERNIÈRE image de la fenêtre ${index} comme image de départ (ou référence) : le texte reprend déjà tenues, lieu et objets.`
    : `Si tu as la dernière image de la fenêtre ${index}, utilise-la comme image de départ ou de référence ; sinon la continuité repose sur le texte de ce bloc (lieu, tenues, objets rappelés).`);
  for (const t of w.onScreenText) if (t.length > 22 || w.onScreenText.length > 1) tips.push(`Texte à l'écran « ${t} » : s'il sort déformé, il vaut mieux l'ajouter au montage.`);
  if (w.transition === 'time_skip') tips.push('Rupture voulue : saut dans le temps annoncé dans le texte.');
  return tips;
}

/** Assemble (déterministe) puis contrôle chaque fenêtre. Ne lève pas : les erreurs sont renvoyées pour la nouvelle tentative. */
export function composeStoryWindows(plan: StoryPlan, o: StoryWindowsOptions, source: WindowResult['source'] = 'llm'): ComposedStory {
  const results: WindowResult[] = [];
  const alerts: StoryAlert[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  if (o.windows && plan.windows.length !== o.windows) errors.push(`Il faut EXACTEMENT ${o.windows} fenêtres (reçu ${plan.windows.length}).`);
  if (plan.windows.length > 12) warnings.push(`${plan.windows.length} fenêtres : vérifie que la série reste lisible.`);
  const gags = new Set<string>();
  plan.windows.forEach((w, i) => {
    const n = i + 1;
    const key = norm(w.gag);
    if (gags.has(key)) errors.push(`Fenêtre ${n} : même gag que la fenêtre précédente : un gag principal distinct par fenêtre.`);
    gags.add(key);
    let text = '';
    let wr: string[] = [];
    try {
      const c = composeWindowText(plan, i, o);
      text = c.text; wr = c.warnings;
    } catch (e) {
      errors.push((e as Error).message.startsWith('Fenêtre') ? (e as Error).message : `Fenêtre ${n} : ${(e as Error).message}`);
      return;
    }
    const c = checkWindow(plan, i, text, o);
    errors.push(...c.errors);
    warnings.push(...c.warnings, ...wr.map((m) => `Fenêtre ${n} : ${m}`));
    const load = analyzeLoad(w);
    if (load.overloaded) alerts.push({ window: n, kind: 'overload', message: `Fenêtre ${n} trop chargée pour ${w.durationSec} s : ${load.reasons.join(' ; ')}.`, suggestion: 'Diviser cette fenêtre en deux pour que le gag et les répliques restent lisibles.' });
    results.push({
      index: n, title: w.title, heading: `FENÊTRE ${n} — ${w.title}`, gag: w.gag, text,
      check: { ok: c.errors.length === 0, errors: c.errors, warnings: c.warnings },
      durationSec: w.durationSec, load, tips: tipsFor(plan, i, o), window: w, source,
    });
  });
  return { windows: results, alerts, errors, warnings };
}

/** Livraison : « FENÊTRE N — Titre » + un bloc complet par fenêtre. */
export function formatWindow(r: Pick<WindowResult, 'heading' | 'text'>): string {
  return `${r.heading}\n\n${r.text}`;
}
export function formatDelivery(rs: Array<Pick<WindowResult, 'heading' | 'text'>>): string {
  return rs.map(formatWindow).join('\n\n\n');
}

/* ─────────────── Division d'une fenêtre trop chargée ─────────────── */

/** Divise une fenêtre en deux (déterministe) : la seconde reprend en continuité immédiate à la fin de la première. */
export function splitStoryWindow(plan: StoryPlan, index: number): StoryPlan {
  const w = plan.windows[index];
  if (!w) throw new Error('Fenêtre introuvable.');
  if (w.beats.length < 2) throw new Error('Cette fenêtre est trop courte pour être divisée.');
  // coupe après la réplique ou l'action qui équilibre le mieux les mots
  const weight = (b: StoryBeat) => ('dialogue' in b ? words(b.dialogue) + 2 : words(b.action) / 2);
  const total = w.beats.reduce((n, b) => n + weight(b), 0);
  let acc = 0;
  let cut = 1;
  let best = Infinity;
  for (let i = 0; i < w.beats.length - 1; i++) {
    acc += weight(w.beats[i]);
    const gap = Math.abs(acc - total / 2);
    if (gap < best) { best = gap; cut = i + 1; }
  }
  const first = w.beats.slice(0, cut);
  const second = w.beats.slice(cut);
  const lastAction = [...first].reverse().find((b) => 'action' in b) as { action: string } | undefined;
  const a: StoryWindow = {
    ...w, title: `${w.title} (1/2)`, beats: first, onScreenText: w.onScreenText,
    gag: `Mise en place : ${w.gag.replace(/^mise en place : /i, '')}`,
    ending: `${sentence(w.ending.split(/(?<=[.!?])\s+/)[0] || w.ending)} The shot holds for a clean beat on the characters' reaction.`.replace(/\s+/g, ' '),
    soundscape: w.soundscape, music: w.music,
  };
  const b: StoryWindow = {
    ...w, title: `${w.title} (2/2)`, beats: second, transition: 'same', transitionNote: '',
    onScreenText: [],
    continuity: [w.continuity, `Everything from the first half of the previous window carries over: ${(lastAction?.action || w.scene).slice(0, 220).replace(/[.!?…]+$/, '')}.`].filter(Boolean).join(' '),
  };
  const windows = [...plan.windows];
  windows.splice(index, 1, a, b);
  return { ...plan, windows };
}

/** Résultat complet après division de la fenêtre n (1-based). Les fenêtres déjà valides sont recomposées à l'identique. */
export function splitWindowInResult(res: StoryWindowsResult, windowNumber: number, o: StoryWindowsOptions): StoryWindowsResult {
  if (!res.plan) throw new Error('Division impossible : plan indisponible.');
  const plan = splitStoryWindow(res.plan, windowNumber - 1);
  const o2 = { ...o, windows: undefined };
  const c = composeStoryWindows(plan, o2, 'split');
  return { ...res, plan, windows: c.windows, alerts: c.alerts, warnings: [...c.warnings], log: [...res.log, `Fenêtre ${windowNumber} divisée en deux.`] };
}

/* ─────────────── Repli procédural ─────────────── */

const SENTENCE_RE = /[^.!?…\n]+(?:[.!?…]+["»”)]*|\n|$)/g;

function splitSentences(text: string): string[] {
  // protège les citations (une réplique n'est jamais coupée)
  const protectedText = text.replace(/(«[^»]*»|“[^”]*”|"[^"\n]*")/g, (m) => m.replace(/[.!?…]/g, (c) => `§${c.charCodeAt(0)}§`));
  const raw = (protectedText.match(SENTENCE_RE) || [protectedText]).map((s) => squash(s)).filter((s) => s.length > 2);
  return raw.map((s) => s.replace(/§(\d+)§/g, (_m, c) => String.fromCharCode(Number(c))));
}

function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = Array.from({ length: n }, () => []);
  arr.forEach((x, i) => out[Math.min(n - 1, Math.floor((i * n) / arr.length))].push(x));
  return out.filter((c) => c.length);
}

const stripQuotes = (s: string) => s.replace(/<\/?d>/gi, '').replace(/[«»“”"<>]/g, '').replace(/\s+/g, ' ').trim();

/** Repli sans modèle : découpe le texte, garde les répliques entre guillemets mot pour mot (attribuées à Kwark, à relire). */
export function fallbackStoryPlan(story: string, o: Pick<StoryWindowsOptions, 'windows' | 'durationSec' | 'language'>): StoryPlan {
  const sents = splitSentences(story);
  const dur = clampDuration(o.durationSec);
  const n = Math.max(1, Math.min(o.windows ?? Math.min(6, Math.max(2, Math.ceil(sents.length / 2))), Math.max(1, sents.length)));
  const groups = chunk(sents.length ? sents : [squash(story)], n);
  const target = o.windows ?? groups.length;
  while (groups.length < target) groups.push([groups[groups.length - 1].join(' ')]);
  const windows: StoryWindow[] = groups.map((g, i) => {
    const text = g.join(' ');
    const quotes = extractVerbatimQuotes(text).filter((q) => q.split(/\s+/).length >= 2 && words(q) <= MAX_LINE_WORDS);
    const excerpt = clip(stripQuotes(text) || 'the creator\'s story', 380);
    const beats: StoryBeat[] = [];
    quotes.slice(0, 2).forEach((q, j) => {
      if (j > 0) beats.push({ action: 'The characters react with a clear, readable change of expression and body language.' });
      beats.push({ dialogue: q, speaker: KWARK_NAME });
    });
    if (!beats.length) beats.push({ action: 'The main character reacts with a clear, readable change of expression and body language.' });
    const present = [KWARK_NAME, ...RECURRING_CHARACTERS.filter((c) => norm(story).includes(norm(c.name.split(' ').pop() || c.name)) && norm(text).includes(norm(c.name.split(' ').pop() || c.name))).map((c) => c.name)];
    return {
      title: `Scène ${i + 1} (à renommer)`,
      gag: clip(excerpt, 200),
      transition: i === 0 ? 'first' : 'same', transitionNote: '',
      setting: `The setting exactly as the creator describes it (creator's text, not translated): ${excerpt}`,
      continuity: i === 0 ? '' : `The same characters, outfits, props and place as in the previous part of the creator's story remain unchanged, with all earlier consequences still visible: ${clip(stripQuotes(groups[i - 1].join(' ')), 200)}`,
      characters: [...new Set(present)].slice(0, 3),
      scene: `A medium shot frames the main character clearly, staged exactly as the creator describes (creator's text, not translated): ${excerpt}. The lighting is consistent and the action is readable.`,
      beats, ending: 'The camera slowly pushes in toward the main character for a clear final close-up.',
      durationSec: dur, onScreenText: [],
      soundscape: 'Natural ambient sound matching the setting, with synchronized sound effects for every visible action.',
      music: 'A short, subtle instrumental theme that follows the action and ends cleanly with the scene.',
    };
  });
  return { title: 'Histoire', characters: [], windows };
}

/* ─────────────── Génération ─────────────── */

/** Idée courte → le modèle développe l'histoire ; texte long ou avec répliques → il la découpe sans l'altérer. */
export function detectInputKind(text: string): 'idea' | 'story' {
  return words(text) < 60 && !extractVerbatimQuotes(text).length ? 'idea' : 'story';
}

const WORD_FLOOR_FOR_QUESTION = 12;

/** Blocs « #!PROMPT! » déjà fournis (avec ou sans titre « FENÊTRE N — … »). */
export function splitExistingPrompts(text: string): Array<{ title?: string; text: string }> {
  const out: Array<{ title?: string; text: string }> = [];
  const parts = text.split(/(?=^[ \t]*#!PROMPT!)/m);
  for (const p of parts) {
    if (!/#!PROMPT!/.test(p)) continue;
    out.push({ text: p.trim() });
  }
  // titres : la ligne « FENÊTRE N — … » qui précède le bloc suivant est rattachée au bloc suivant
  const heads = [...text.matchAll(/^\s*(?:#+\s*)?(?:\*\*)?FEN[ÊE]TRE\s+\d+\s*[—–:-]\s*(.+?)(?:\*\*)?\s*$/gim)].map((m) => squash(m[1]));
  out.forEach((b, i) => {
    b.text = b.text.replace(/(?:\n\s*)*(?:#+\s*)?(?:\*\*)?FEN[ÊE]TRE\s+\d+\s*[—–:-][^\n]*\s*$/i, '').trim();
    if (heads[i]) b.title = heads[i];
  });
  return out;
}

async function improveExisting(story: string, o: StoryWindowsOptions): Promise<StoryWindowsResult> {
  const blocks = splitExistingPrompts(story);
  const log: string[] = [`${blocks.length} prompt(s) déjà au format détectés : format conservé, seuls les défauts sont réparés.`];
  const results: WindowResult[] = [];
  let degraded = false;
  for (let i = 0; i < blocks.length; i++) {
    const r = await generateFl2vaPrompt(blocks[i].text, { llm: o.llm, models: o.models, hasReference: o.hasReference !== false, language: o.language, attemptsPerModel: o.attemptsPerModel, signal: o.signal });
    if (r.degraded) degraded = true;
    log.push(`Fenêtre ${i + 1} : ${r.source === 'already-compliant' ? 'déjà conforme, inchangée' : r.source === 'normalized' ? `réparée (${r.repairs.join(', ') || 'mise en forme'})` : r.source === 'llm' ? 'reconstruite par le modèle' : 'repli procédural'}`);
    const dials = [...r.text.matchAll(/<d>\[[^\]]+\] ([^<]+)<\/d>/g)].map((m) => m[1]);
    const title = blocks[i].title || `Fenêtre ${i + 1}`;
    results.push({
      index: i + 1, title, heading: `FENÊTRE ${i + 1} — ${title}`, gag: '', text: r.text, check: r.check, durationSec: clampDuration(o.durationSec),
      load: { words: dials.reduce((n, d) => n + words(d), 0), budgetWords: speechBudget(clampDuration(o.durationSec)), dialogues: dials.length, actions: 0, characters: 0, reasons: [], overloaded: false },
      tips: [], source: r.source === 'already-compliant' ? 'existing' : r.source === 'normalized' ? 'normalized' : r.degraded ? 'fallback' : 'llm',
    });
  }
  return { kind: 'windows', windows: results, alerts: [], degraded, warnings: [], log };
}

const clipErr = (s: string) => clip(s, 600);

export async function generateStoryWindows(story: string, opt: StoryWindowsOptions): Promise<StoryWindowsResult> {
  const input = (story || '').trim();
  if (!input) throw new Error('Colle une histoire, un script ou une idée.');
  const o: StoryWindowsOptions = { ...opt, durationSec: clampDuration(opt.durationSec), windows: opt.windows && opt.windows > 0 ? Math.min(12, Math.round(opt.windows)) : undefined };
  const log: string[] = [];

  if (/#!PROMPT!/.test(input)) return improveExisting(input, o);

  const kind = detectInputKind(input);
  const quotes = extractVerbatimQuotes(input);
  const lang = fl2vaLanguageName(o.language || 'French');
  const system = buildStorySystemInstruction({ windows: o.windows, durationSec: o.durationSec, language: lang, endFrame: o.useEndFrame, maxLineWords: MAX_LINE_WORDS });
  const baseUser = buildStoryUserPrompt(input, { windows: o.windows, durationSec: o.durationSec, language: lang, endFrame: o.useEndFrame, quotes, kind });
  const per = Math.max(1, o.attemptsPerModel ?? 2);
  const models = o.models.length ? o.models : ['auto'];
  const inputWords = words(input);

  for (const model of models) {
    let user = baseUser;
    for (let a = 0; a < per; a++) {
      if (o.signal?.aborted) throw new Error('Génération annulée.');
      let raw: string;
      try {
        raw = await o.llm({ model, system, user, signal: o.signal });
      } catch (e) {
        if (o.signal?.aborted) throw new Error('Génération annulée.');
        log.push(`${model} : appel impossible (${clip((e as Error).message, 120)}) → modèle suivant`);
        break;
      }
      let problem = '';
      try {
        const { value } = extractJson(raw);
        const parsed = parseStoryPlan(value);
        if (parsed.question) {
          if (inputWords >= WORD_FLOOR_FOR_QUESTION) throw new Error('Le texte est suffisant : ne pose pas de question, propose le plan complet.');
          return { kind: 'question', question: parsed.question, windows: [], alerts: [], degraded: false, model, warnings: [], log: [...log, `${model} : une information essentielle manque, une question ciblée est posée.`] };
        }
        const plan = parsed.plan!;
        const c = composeStoryWindows(plan, o);
        const errors = [...c.errors];
        const miss = missingVerbatimQuotes(input, c.windows.map((w) => w.text).join('\n'));
        if (miss.length) errors.push(`Texte de l'utilisateur modifié ou absent (à conserver mot pour mot) : ${miss.map((m) => `« ${clip(m, 60)} »`).join(', ')}.`);
        if (errors.length) throw new Error(errors.slice(0, 6).join(' ; '));
        if (a > 0 || log.length) log.push(`${model} : plan valide après correction`);
        const warnings = [...c.warnings, DURATION_NOTICE];
        if (opt.durationSec && opt.durationSec > 15) warnings.push('Durée ramenée à 15 s : au-delà, Maestro ne tient pas une fenêtre.');
        return { kind: 'windows', windows: c.windows, alerts: c.alerts, plan, model, degraded: false, warnings, log };
      } catch (e) {
        problem = clipErr((e as Error).message);
      }
      log.push(`${model} : sortie invalide (${clip(problem, 160)})${a + 1 < per ? ' → nouvelle tentative avec le message d\'erreur' : ' → modèle suivant'}`);
      user = `${baseUser}\n\nTA RÉPONSE PRÉCÉDENTE ÉTAIT INVALIDE : ${problem}\nRenvoie uniquement le JSON du plan, corrigé et complet.`;
    }
  }

  // Repli procédural : structure garantie, contenu minimal, signalé.
  const plan = fallbackStoryPlan(input, o);
  const c = composeStoryWindows(plan, { ...o, windows: undefined }, 'fallback');
  log.push('Aucun modèle n\'a renvoyé de plan exploitable : repli procédural (à relire, texte repris tel quel, non traduit).');
  const fixed = c.windows.map((w) => ({ ...w, tips: [...w.tips, FALLBACK_NOTICE] }));
  return { kind: 'windows', windows: fixed, alerts: c.alerts, plan, degraded: true, warnings: [FALLBACK_NOTICE, ...c.warnings, DURATION_NOTICE], log };
}
