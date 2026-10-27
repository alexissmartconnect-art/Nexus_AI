/**
 * Classifieur de complexité du mini-agent : déterministe, sans E/S, borné.
 *   niveau 1 : tâche simple (recherche, lecture de page, texte court, note…)  → UN modèle gratuit « à fond »
 *   niveau 2 : tâche moyenne/complexe                                          → duo de modèles
 *   niveau 3 : tâche très complexe (raisonnement long, synthèse multi-sources,
 *              présentation riche)                                             → trio de modèles
 * Toute erreur ou ambiguïté retombe sur le niveau 1 (gratuit, sans appel supplémentaire).
 */

export type Level = 1 | 2 | 3;

export interface Complexity {
  level: Level;
  score: number;
  reasons: string[];
  /** Score proche d'un seuil : un petit appel gratuit peut affiner (±1 niveau au plus). */
  ambiguous: boolean;
}

const TIER3 = /\b(pr[ée]sentation|diaporama|slides?|powerpoint|pitch ?deck|rapport|dossier|[ée]tude|synth[èe]se|analyse approfondie|benchmark|strat[ée]gie|plan d'action|business plan|livre blanc|cahier des charges|[ée]tat de l'art|comparatif d[ée]taill[ée])\b/i;
const MEDIUM = /\b(compar\w*|d[ée]taill\w*|r[ée]sum\w*|r[ée]dige\w*|[ée]cris un (?:article|mail|texte|rapport)|analys\w*|avantages et inconv[ée]nients|pour et contre|recommand\w*|argument\w*|explique\w* en d[ée]tail)\b/i;
const MULTI_SOURCE = /\b(plusieurs|diff[ée]rentes?|croise\w*|sources|versus|vs\.?|par rapport|multi-?sources?)\b/i;
const CONNECTORS = /\b(puis|ensuite|apr[èe]s (?:ça|cela)|et ensuite|d'abord|enfin|ainsi que|et aussi|en plus)\b/gi;

const TOOL_FAMILIES: Array<[string, RegExp]> = [
  ['web', /\b(cherche\w*|recherche\w*|trouve\w*|web|internet|actualit[ée]s?|news|sources?|lis la page|https?:\/\/)/i],
  ['note', /\b(note|m[ée]mo|rappel|rappelle)\b/i],
  ['mail', /\b(mail|e-?mail|message)\b/i],
  ['image', /\b(image|illustration|dessin|photo|logo)\b/i],
  ['deck', /\b(pr[ée]sentation|diaporama|slides?|powerpoint)\b/i],
  ['calc', /\b(calcule\w*|convertis|convertir|tableau)\b/i],
];

export const LEVEL2_MIN = 3;
export const LEVEL3_MIN = 6;

export function classifyComplexity(goal: string): Complexity {
  try {
    const g = String(goal ?? '').trim();
    const reasons: string[] = [];
    let score = 0;
    const add = (n: number, why: string) => { score += n; reasons.push(`${why} (+${n})`); };

    if (g.length >= 600) add(2, 'demande très longue');
    else if (g.length >= 250) add(1, 'demande longue');

    const connectors = (g.match(CONNECTORS) ?? []).length;
    const listLines = g.split(/\n/).filter((l) => /^\s*(?:\d+[.)]|[-*•])\s+\S/.test(l)).length;
    if (connectors >= 3 || listLines >= 3) add(2, 'nombreuses étapes');
    else if (connectors >= 1 || listLines >= 2) add(1, 'plusieurs étapes');

    if (TIER3.test(g)) add(4, 'livrable riche (synthèse, rapport, présentation…)');
    else if (MEDIUM.test(g)) add(2, 'analyse ou rédaction');

    if (MULTI_SOURCE.test(g)) add(1, 'plusieurs sources');

    const families = TOOL_FAMILIES.filter(([, re]) => re.test(g)).length;
    if (families >= 3) add(2, `${families} types d'outils probables`);
    else if (families === 2) add(1, '2 types d’outils probables');

    if (score > 0 && g.length < 80 && connectors === 0 && listLines === 0 && !TIER3.test(g)) { score = Math.max(0, score - 1); reasons.push('demande courte (−1)'); }

    const level: Level = score >= LEVEL3_MIN ? 3 : score >= LEVEL2_MIN ? 2 : 1;
    const ambiguous = score === LEVEL2_MIN - 1 || score === LEVEL2_MIN || score === LEVEL3_MIN - 1 || score === LEVEL3_MIN;
    return { level, score, reasons, ambiguous };
  } catch {
    return { level: 1, score: 0, reasons: ['classification impossible → niveau 1'], ambiguous: false };
  }
}

/**
 * Affinage optionnel par un petit appel de modèle GRATUIT. Ne peut déplacer le niveau que d'un cran,
 * uniquement quand le score est ambigu ; toute erreur/sortie invalide conserve le niveau heuristique.
 */
export async function refineComplexity(
  base: Complexity,
  goal: string,
  ask: (system: string, user: string) => Promise<string>,
): Promise<Complexity> {
  if (!base.ambiguous) return base;
  try {
    const raw = await ask(
      'Tu classes la difficulté d\'une tâche confiée à un assistant qui peut chercher sur le web, lire des pages et rédiger. Réponds UNIQUEMENT par un JSON {"level":1|2|3} : 1 = simple (une recherche, une lecture, un texte court, une note), 2 = moyenne (comparaison, plusieurs étapes, rédaction soignée), 3 = très complexe (synthèse multi-sources, raisonnement long, présentation riche).',
      goal.slice(0, 1200),
    );
    const m = raw.match(/"level"\s*:\s*([123])/);
    if (!m) return base;
    const asked = Number(m[1]) as Level;
    const level = (asked > base.level ? base.level + 1 : asked < base.level ? base.level - 1 : base.level) as Level;
    if (level === base.level) return base;
    return { ...base, level, reasons: [...base.reasons, `affinage gratuit : niveau ${level}`] };
  } catch {
    return base;
  }
}
