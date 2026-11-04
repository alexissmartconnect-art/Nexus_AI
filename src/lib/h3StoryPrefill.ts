/**
 * Histoire → prompt MiniMax H3 (Ref2VA) au format exact de l'éditeur :
 * subject_definitions / summary / retention_analysis / detailed_description / overall_soundscape / non_diegetic_music.
 * Le modèle (cascade gratuite d'abord) ne renvoie qu'une spec JSON avec des NOMS de personnages ;
 * le code pose les balises (<Subject N>, <Picture N>, [Shot N] At MM:SS.mmm, (S1) <d>[Langue] …</d>)
 * et écarte toute réplique absente de l'histoire. Module pur (LLM injecté).
 */
import { extractJson } from './deck/json';

export type H3SectionKey =
  | 'subject_definitions' | 'summary' | 'retention_analysis' | 'detailed_description'
  | 'overall_soundscape' | 'non_diegetic_music';

export interface H3SectionInfo { key: H3SectionKey; label: string; help: string; }

export const H3_SECTIONS: H3SectionInfo[] = [
  { key: 'subject_definitions', label: 'Personnages', help: 'Qui apparaît : <Subject 1> = la personne de <Picture 1>, identité conservée.' },
  { key: 'summary', label: 'Résumé de la tâche', help: 'Type de tâche entre crochets + ce qu’on fait en une phrase.' },
  { key: 'retention_analysis', label: 'Ce qu’on garde de l’image', help: 'Pour chaque personnage : niveau de conservation (fully_preserved…) et ce qui est nouveau.' },
  { key: 'detailed_description', label: 'Déroulé détaillé (avec dialogues)', help: 'Le film en un paragraphe : [Shot 1], caméra, lumière, et les répliques (S1) <d>[French] …</d>.' },
  { key: 'overall_soundscape', label: 'Sons et ambiance', help: 'Ambiance, bruitages et « the synchronized spoken line » s’il y a une réplique.' },
  { key: 'non_diegetic_music', label: 'Musique de fond', help: 'Une courte phrase (instruments, rythme) ou N/A.' },
];

export type H3Sections = Record<H3SectionKey, string>;
export const emptyH3Sections = (): H3Sections =>
  Object.fromEntries(H3_SECTIONS.map((s) => [s.key, ''])) as H3Sections;

export const H3_TASK_TYPES = ['reference generation', 'keyframe completion', 'video editing', 'video continuation', 'audio reuse', 'audio reference'] as const;
export const H3_RETENTION = ['fully_preserved', 'partially_preserved', 'attribute_transfer', 'weak_reference', 'fully_copy', 'reference'] as const;
export const H3_DIALOGUE_LANGUAGES = ['French', 'English', 'Spanish', 'Italian', 'German', 'Portuguese', 'Chinese', 'Japanese'] as const;
export type H3Language = (typeof H3_DIALOGUE_LANGUAGES)[number];

export interface H3Spec {
  task?: string;
  subjects: { name: string; picture?: boolean; appearance?: string; retention?: string }[];
  summary: string;
  new_elements?: string;
  intro?: string;
  shots: { start?: number; action: string; dialogue?: { speaker: string; line: string; delivery?: string }[]; after?: string }[];
  overall_soundscape?: string;
  non_diegetic_music?: string;
}

export const H3_PREFILL_SYSTEM = `Tu prépares un prompt vidéo MiniMax H3 à partir d'une HISTOIRE. Renvoie EXCLUSIVEMENT un objet JSON (ni Markdown ni commentaire) :
{"task":"reference generation","subjects":[{"name":"Kwark","picture":true,"appearance":"seulement si picture=false : physique et tenue, anglais","retention":"fully_preserved"}],
 "summary":"Place Kwark in <lieu> where <ce qui se passe> during one five-second shot.",
 "new_elements":"location, lighting, action, and frying-pan prop",
 "intro":"The target video is a five-second cinematic <genre> single take in <lieu>.",
 "shots":[{"start":0,"action":"Kwark stands ..., framed in a steady medium close-up ... Warm light ...","dialogue":[{"speaker":"Kwark","line":"réplique EXACTE copiée de l'histoire","delivery":"saying clearly"}],"after":"ce qui se passe pendant et après la réplique ..."}],
 "overall_soundscape":"ambiance, bruitages, the synchronized spoken line, ...",
 "non_diegetic_music":"A minimal ... phrase ..., resolving softly as ..."}
Règles :
- Tout vient de l'histoire : n'invente ni personnage, ni lieu, ni réplique. Une info absente → chaîne vide.
- Désigne les personnages par leur NOM (le code pose les balises <Subject N>). Écris en ANGLAIS, sauf les répliques.
- Répliques : copiées MOT POUR MOT depuis l'histoire, dans leur langue, sans guillemets. Aucune réplique si personne ne parle.
- "task" parmi : ${H3_TASK_TYPES.join(', ')}. "retention" parmi : ${H3_RETENTION.join(', ')}.
- shots : 1 plan pour un plan-séquence ; "start" en secondes (0 pour le premier, croissant). 5 à 15 s au total.
- intro et action : cinématographique et concret (cadrage, mouvement de caméra, lumière, expressions).
- overall_soundscape : 1 à 4 phrases ; mentionne "the synchronized spoken line" s'il y a une réplique. non_diegetic_music : 1 phrase ou "N/A".`;

export function buildH3PrefillUser(story: string, language: string = 'French'): string {
  return `HISTOIRE :\n${story.trim()}\n\nLangue des répliques : ${language}.\nRenvoie uniquement le JSON.`;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const dot = (s: string) => (!s ? '' : /[.!?…]$/.test(s) ? s : `${s}.`);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const FILLER = /^(n\/?a|none|unknown|not specified|tbd|todo|à compléter|\.\.\.|…|-)$/i;
const clean = (v: unknown) => { const s = str(v); return FILLER.test(s) ? '' : s; };

/** « 3 » → « 00:03.000 ». */
export function h3Timestamp(sec: number): string {
  const ms = Math.round(Math.max(0, sec) * 1000);
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), r = ms % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

export interface H3PrefillResult { sections: H3Sections; warnings: string[]; model?: string; }

/** Spec → sections au format exact. Les noms deviennent <Subject N>, les locuteurs (S1)/(S2). */
export function composeH3Sections(spec: H3Spec, story: string, language: string = 'French'): H3PrefillResult {
  const warnings: string[] = [];
  const subjects = (spec.subjects || []).filter((s) => str(s?.name));
  let pic = 0;
  const subj = subjects.map((s, i) => ({ ...s, name: str(s.name), tag: `<Subject ${i + 1}>`, picTag: s.picture === false ? '' : `<Picture ${++pic}>` }));
  const byLen = [...subj].sort((a, b) => b.name.length - a.name.length);
  const tagNames = (t: string) => byLen.reduce((acc, s) => acc.replace(new RegExp(`(?<![<\\p{L}])${esc(s.name)}(?![\\p{L}>])`, 'gu'), s.tag), t);

  const sd = subj.map((s) => s.picTag
    ? `${s.tag} is the person in ${s.picTag}, preserving their exact identity, facial features, skin tone, hairstyle, body proportions, clothing, footwear, and distinctive accessories.`
    : `${s.tag} is ${dot(clean(s.appearance).replace(/^is\s+/i, '') || 'a character of the target video, with an appearance kept consistent in every shot')}`);

  const task = (H3_TASK_TYPES as readonly string[]).includes(str(spec.task)) ? str(spec.task) : 'reference generation';
  const summary = clean(spec.summary) ? `[${task}] ${dot(tagNames(clean(spec.summary)))}` : '';

  // Plans + répliques ancrées dans l'histoire.
  const storyN = norm(story);
  const speakers: string[] = [];
  let prev = -1;
  const shots = (spec.shots || []).map((sh, i) => {
    let start = typeof sh?.start === 'number' && sh.start > prev ? sh.start : i === 0 ? 0 : prev + 3;
    if (i === 0) start = 0;
    prev = start;
    const parts: string[] = [];
    const action = clean(sh?.action);
    if (action) parts.push(tagNames(action));
    for (const d of sh?.dialogue || []) {
      const line = str(d?.line).replace(/^["«“\s]+|["»”\s]+$/g, '');
      if (!line) continue;
      if (!storyN.includes(norm(line))) { warnings.push(`Réplique écartée (absente de l'histoire) : « ${line.slice(0, 60)} »`); continue; }
      const who = str(d?.speaker) || subj[0]?.name || 'Speaker';
      if (!speakers.includes(who)) speakers.push(who);
      const delivery = clean(d?.delivery) || 'saying clearly';
      const lead = parts.length ? '' : `${tagNames(who)} `;
      const joined = `${lead}${delivery} (S${speakers.indexOf(who) + 1}) <d>[${language}] ${line}</d>`;
      if (parts.length) parts[parts.length - 1] = `${parts[parts.length - 1].replace(/[.,]?$/, ',')} ${joined}`; else parts.push(joined);
    }
    const after = clean(sh?.after);
    if (after) parts.push(dot(tagNames(after)));
    const body = parts.join(' ').trim();
    const head = i === 0 ? '[Shot 1]' : `[Shot ${i + 1}] At ${h3Timestamp(start)},`;
    return { body: body ? `${head} ${body}` : '', text: body };
  }).filter((s) => s.body);
  const intro = dot(tagNames(clean(spec.intro)));
  const detailed = [intro, ...shots.map((s) => s.body)].filter(Boolean).join(' ');

  const newEl = clean(spec.new_elements) || 'location, lighting, and action';
  const ret = subj.filter((s) => s.picTag).map((s) => {
    const inShots = shots.map((sh, i) => (sh.text.includes(s.tag) ? `[Shot ${i + 1}]` : '')).filter(Boolean);
    const r = (H3_RETENTION as readonly string[]).includes(str(s.retention)) ? str(s.retention) : 'fully_preserved';
    return `${s.tag} (appears in ${(inShots.length ? inShots : ['[Shot 1]']).join(', ')}): ${r} - their identity, face, hair, proportions, clothing, footwear, and visible accessories remain recognizable and unchanged; only the ${newEl.replace(/\.$/, '')} are new.`;
  });

  let sound = tagNames(clean(spec.overall_soundscape));
  if (speakers.length && sound && !/synchronized spoken line/i.test(sound)) sound = `${sound.replace(/[.]$/, '')}, with the synchronized spoken line.`;
  const musicRaw = str(spec.non_diegetic_music);
  const sections: H3Sections = {
    subject_definitions: sd.join(' '),
    summary,
    retention_analysis: ret.join(' '),
    detailed_description: detailed,
    overall_soundscape: dot(sound),
    non_diegetic_music: /^n\/?a$/i.test(musicRaw) ? 'N/A' : dot(clean(musicRaw)),
  };
  for (const s of H3_SECTIONS) if (!sections[s.key]) warnings.push(`« ${s.label} » : l'histoire ne donne rien, case laissée vide.`);
  return { sections, warnings };
}

export function parseH3Prefill(raw: string, story: string, language: string = 'French'): H3PrefillResult {
  const { value } = extractJson<H3Spec>(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.shots)) throw new Error('Spec H3 inattendue (plans manquants).');
  if (!Array.isArray(value.subjects)) value.subjects = [];
  return composeH3Sections(value, story, language);
}

export type H3Llm = (a: { model: string; system: string; user: string; signal?: AbortSignal }) => Promise<string>;

/** Essaie chaque modèle dans l'ordre (gratuits d'abord) ; premier JSON valide gagne. */
export async function prefillH3FromStory(o: { llm: H3Llm; models: string[]; story: string; language?: string; signal?: AbortSignal }): Promise<H3PrefillResult> {
  if (!o.story.trim()) throw new Error('Écris ou génère d’abord l’histoire.');
  const lang = o.language || 'French';
  const errors: string[] = [];
  for (const model of o.models) {
    if (o.signal?.aborted) throw new Error('Remplissage annulé.');
    try {
      const raw = await o.llm({ model, system: H3_PREFILL_SYSTEM, user: buildH3PrefillUser(o.story, lang), signal: o.signal });
      return { ...parseH3Prefill(raw, o.story, lang), model };
    } catch (e) { errors.push(`${model} : ${e instanceof Error ? e.message : String(e)}`); }
  }
  throw new Error(`Aucun modèle n'a pu remplir les cases. ${errors.join(' · ')}`);
}

export const H3_STORY_SYSTEM = `Tu es scénariste de clips vidéo courts (5 à 15 s) pour MiniMax Hailuo H3. À partir d'une idée, écris une courte histoire claire en français : personnages (apparence et tenue), lieu, lumière, déroulé en 1 à 3 plans, répliques exactes entre guillemets « … » avec le nom du locuteur, sons, et musique s'il y en a. Texte simple, sans titre ni Markdown.`;

/** Le prompt complet, au format de l'éditeur : « nom_de_section: », retour à la ligne, contenu ; sections séparées par une ligne vide. */
export function formatH3Sections(s: H3Sections): string {
  return H3_SECTIONS.filter((x) => s[x.key].trim()).map((x) => `${x.key}:\n${s[x.key].trim()}`).join('\n\n');
}
