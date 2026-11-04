/**
 * Histoire → cases de l'éditeur structuré MiniMax Hailuo H3 (sections 1 à 7).
 * Le modèle (cascade gratuite d'abord) renvoie un JSON ; le code vérifie l'ancrage dans l'histoire :
 * aucune réplique absente de l'histoire, aucune case remplie « pour remplir ». Module pur (LLM injecté).
 */
import { extractJson } from './deck/json';

export type H3SectionKey =
  | 'subject_definitions' | 'summary' | 'retention_analysis' | 'detailed_description'
  | 'overall_soundscape' | 'non_diegetic_music' | 'dialogue';

export interface H3SectionInfo { key: H3SectionKey; label: string; help: string; }

/** Libellés en français simple + aide courte (le nom technique reste visible en petit pour Hailuo). */
export const H3_SECTIONS: H3SectionInfo[] = [
  { key: 'subject_definitions', label: 'Personnages', help: 'Qui apparaît : physique, vêtements, style. Un paragraphe par personnage.' },
  { key: 'summary', label: 'Résumé de la vidéo', help: 'En 1 ou 2 phrases : ce qui se passe dans le clip.' },
  { key: 'retention_analysis', label: 'Ce qu’on garde de l’image', help: 'Ce qui doit rester identique à l’image de départ (visage, tenue, décor).' },
  { key: 'detailed_description', label: 'Déroulé plan par plan', help: 'Chaque plan : décor, action, caméra, réaction. Dans l’ordre.' },
  { key: 'overall_soundscape', label: 'Sons et ambiance', help: 'Bruits et ambiance entendus dans la scène (1 à 4 phrases), sans la musique.' },
  { key: 'non_diegetic_music', label: 'Musique de fond', help: 'Musique ajoutée par-dessus (instruments, tempo) ou N/A si aucune.' },
  { key: 'dialogue', label: 'Dialogues', help: 'Les répliques exactes de l’histoire, avec qui parle. Vide si personne ne parle.' },
];

export type H3Sections = Record<H3SectionKey, string>;

export const emptyH3Sections = (): H3Sections =>
  Object.fromEntries(H3_SECTIONS.map((s) => [s.key, ''])) as H3Sections;

export const H3_PREFILL_SYSTEM = `Tu remplis l'éditeur structuré MiniMax Hailuo H3 à partir d'une HISTOIRE fournie. Renvoie EXCLUSIVEMENT un objet JSON (ni Markdown ni commentaire) :
{"subject_definitions": "...", "summary": "...", "retention_analysis": "...", "shots": [{"scene": "...", "camera": "..."}], "overall_soundscape": "...", "non_diegetic_music": "...", "dialogue": [{"speaker": "...", "line": "..."}]}
Règles :
- Tout vient de l'histoire : n'invente ni personnage, ni lieu, ni réplique, ni gag. Si l'histoire ne dit rien pour une case, mets une chaîne vide "" (jamais de texte générique).
- Prose en ANGLAIS (descriptions, sons, musique). Les répliques gardent leur langue et sont copiées MOT POUR MOT depuis l'histoire.
- subject_definitions : chaque personnage nommé avec son apparence décrite dans l'histoire.
- summary : 1 à 2 phrases. retention_analysis : ce qui doit rester identique à l'image de départ (identité, tenue, décor).
- shots : un objet par plan, dans l'ordre ; scene = lieu, actions, expressions ; camera = mouvement en phrase naturelle.
- overall_soundscape : 1 à 4 phrases, sans dialogue ni musique. non_diegetic_music : 1 à 3 phrases (instruments, tempo) ou "N/A" si l'histoire n'implique pas de musique.`;

export function buildH3PrefillUser(story: string, language = 'French'): string {
  return `HISTOIRE :\n${story.trim()}\n\nLangue des répliques : ${language}.\nRenvoie uniquement le JSON.`;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
/** Texte générique de remplissage : rejeté (la case reste vide, à compléter). */
const FILLER = /^(n\/?a|none|unknown|not specified|tbd|todo|à compléter|\.\.\.|…|-)$/i;

export interface H3PrefillResult { sections: H3Sections; warnings: string[]; model?: string; }

/** JSON du modèle → cases. Ignore le remplissage et les répliques absentes de l'histoire. */
export function parseH3Prefill(raw: string, story: string): H3PrefillResult {
  const { value } = extractJson<Record<string, unknown>>(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('JSON H3 inattendu.');
  const warnings: string[] = [];
  const s = emptyH3Sections();
  const keep = (k: H3SectionKey, v: string) => { if (v && !FILLER.test(v)) s[k] = v; };
  keep('subject_definitions', str(value.subject_definitions));
  keep('summary', str(value.summary));
  keep('retention_analysis', str(value.retention_analysis));
  keep('overall_soundscape', str(value.overall_soundscape));
  const music = str(value.non_diegetic_music);
  s.non_diegetic_music = /^n\/?a$/i.test(music) ? 'N/A' : music;

  const shots = Array.isArray(value.shots) ? value.shots : [];
  const shotLines = shots.map((sh, i) => {
    const o = (sh && typeof sh === 'object' ? sh : {}) as Record<string, unknown>;
    const body = [str(o.scene), str(o.camera)].filter((x) => x && !FILLER.test(x)).join(' ');
    return body ? `[Shot ${i + 1}] ${body}` : '';
  }).filter(Boolean);
  s.detailed_description = shotLines.length ? shotLines.join('\n') : str(value.detailed_description);

  const storyN = norm(story);
  const lines = Array.isArray(value.dialogue) ? value.dialogue : [];
  const kept: string[] = [];
  for (const d of lines) {
    const o = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
    const line = str(o.line).replace(/^["«“]\s*|\s*["»”]$/g, '');
    if (!line) continue;
    if (!storyN.includes(norm(line))) { warnings.push(`Réplique écartée (absente de l'histoire) : « ${line.slice(0, 60)} »`); continue; }
    kept.push(`${str(o.speaker) || 'Personnage'} : « ${line} »`);
  }
  s.dialogue = kept.join('\n');

  for (const sec of H3_SECTIONS) {
    if (!s[sec.key] && sec.key !== 'dialogue') warnings.push(`« ${sec.label} » : l'histoire ne donne rien, case laissée vide.`);
  }
  return { sections: s, warnings };
}

export type H3Llm = (a: { model: string; system: string; user: string; signal?: AbortSignal }) => Promise<string>;

/** Essaie chaque modèle dans l'ordre (gratuits d'abord) ; premier JSON valide gagne. */
export async function prefillH3FromStory(o: { llm: H3Llm; models: string[]; story: string; language?: string; signal?: AbortSignal }): Promise<H3PrefillResult> {
  if (!o.story.trim()) throw new Error('Écris ou génère d’abord l’histoire.');
  const errors: string[] = [];
  for (const model of o.models) {
    if (o.signal?.aborted) throw new Error('Remplissage annulé.');
    try {
      const raw = await o.llm({ model, system: H3_PREFILL_SYSTEM, user: buildH3PrefillUser(o.story, o.language), signal: o.signal });
      return { ...parseH3Prefill(raw, o.story), model };
    } catch (e) { errors.push(`${model} : ${e instanceof Error ? e.message : String(e)}`); }
  }
  throw new Error(`Aucun modèle n'a pu remplir les cases. ${errors.join(' · ')}`);
}

export const H3_STORY_SYSTEM = `Tu es scénariste de clips vidéo courts (5 à 15 s) pour MiniMax Hailuo H3. À partir d'une idée, écris une courte histoire claire : personnages (apparence et tenue), lieu, déroulé en 1 à 3 plans, répliques exactes entre guillemets avec le nom du locuteur, sons, et musique s'il y en a. Texte simple, sans titre ni Markdown.`;

/** Les cases dans l'ordre de l'éditeur Hailuo, prêtes à copier d'un bloc. */
export function formatH3Sections(s: H3Sections): string {
  return H3_SECTIONS.filter((x) => s[x.key].trim()).map((x) => `${x.key}:\n${s[x.key].trim()}`).join('\n\n');
}
