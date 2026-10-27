/**
 * Fraîcheur de l'information : détection déterministe des questions « évolutives » (actualité, prix, versions…)
 * pour lesquelles le modèle n'a PAS le droit de répondre de mémoire, et textes de repli/pied de réponse.
 * Pur et testable : aucune E/S.
 */
import type { AgentSource } from './types';

/** Motifs d'une information susceptible d'avoir changé depuis l'entraînement du modèle. */
const FRESH_PATTERNS: RegExp[] = [
  /\b(aujourd'?hui|aujourdhui|actuel(?:le|les|s)?|actuellement|en ce moment|maintenant|ce (?:soir|matin|week-?end)|demain|hier|cette (?:semaine|année)|ce mois)\b/i,
  /\b(actualit[ée]s?|infos?|nouvelles?|breaking|derni(?:er|ère|ers|ères)|récent(?:e|s|es)?|nouveau(?:té|tés|x)?|nouvelle?s? version)\b/i,
  /\b(prix|cours|tarifs?|co[uû]te?|combien (?:co[uû]te|vaut)|bourse|action|actions|bitcoin|btc|ethereum|crypto|taux|inflation|salaire minimum|smic)\b/i,
  /\b(m[ée]t[ée]o|temp[ée]rature|pr[ée]visions?|pluie|neige|canicule)\b/i,
  /\b(score|r[ée]sultats?|classement|match|ligue|championnat|coupe|tournoi|transfert|calendrier)\b/i,
  /\b([ée]lections?|sondages?|pr[ée]sident|premier ministre|ministre|gouvernement|d[ée]put[ée]|s[ée]nat|pdg|ceo|directeur|maire)\b/i,
  /\b(loi|lois|d[ée]cret|r[ée]glementation|l[ée]gislation|amende|imp[ôo]ts?|tva)\b/i,
  /\b(version|release|mise [àa] jour|changelog|sortie|api|sdk|framework|mod[èe]les? (?:d'?ia|de langage)|gpt[- ]?\d|claude|gemini|llama|deepseek|kimi|mistral|openai|anthropic)\b/i,
  /\b(horaires?|ouvert|ferm[ée]|disponible|disponibilit[ée]|stock|en vente|date de sortie)\b/i,
  /\b(latest|current|currently|today|news|price|weather|recent|up[- ]to[- ]date)\b/i,
];

/** L'année courante −1 ou plus récente dans la demande ⇒ sujet daté. */
function mentionsRecentYear(goal: string, now: Date): boolean {
  const years = goal.match(/\b20\d{2}\b/g) ?? [];
  const y = now.getUTCFullYear();
  return years.some((s) => Number(s) >= y - 1);
}

export function needsFreshness(goal: string, now: Date = new Date()): boolean {
  const g = String(goal ?? '');
  if (!g.trim()) return false;
  return FRESH_PATTERNS.some((re) => re.test(g)) || mentionsRecentYear(g, now);
}

/** Instruction ajoutée au prompt de l'agent (toujours) puis renforcée quand la demande est évolutive. */
export const FRESHNESS_RULES =
  "FRAÎCHEUR : ta mémoire est périmée et la date du jour est donnée plus haut. Pour toute information susceptible d'avoir changé (actualité, prix, cours, météo, sport, personnes et fonctions, versions de logiciels/modèles/API, lois, horaires…), appelle d'abord web_search, puis read_url sur 1 ou 2 sources récentes, AVANT de répondre. Préfère les sources datées et récentes. Dans le final, donne pour chaque fait sa source (nom du site + adresse) et sa date ; si la date d'une source est inconnue, dis-le. Si aucune source récente n'est trouvée, dis-le clairement au lieu d'inventer ou de répondre de mémoire.";

export const FRESHNESS_STRICT =
  "Cette demande porte sur une information ÉVOLUTIVE : la recherche web est OBLIGATOIRE avant le final (sans source consultée pendant cette exécution, ta réponse sera refusée).";

export function noSourceMessage(searchEnabled: boolean): string {
  return searchEnabled
    ? "Je n'ai pas réussi à consulter de source récente pour répondre (recherche web indisponible ou sans résultat exploitable). Cette question porte sur une information qui a pu changer : je préfère ne pas répondre de mémoire, au risque de vous donner une donnée périmée. Réessayez dans un instant, ou donnez-moi l'adresse d'une page à lire."
    : "La recherche web n'est pas activée pour cette tâche : je ne peux pas vérifier cette information récente. Je préfère ne pas répondre de mémoire, au risque de vous donner une donnée périmée.";
}

/** Avertissement quand la recherche est désactivée mais qu'une réponse est tout de même donnée. */
export const UNVERIFIED_DISCLAIMER = "⚠ Information non vérifiée : la recherche web est désactivée, cette réponse vient de la mémoire du modèle et peut être périmée.";

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url.slice(0, 40); }
}

function fmtDate(iso?: string): string {
  if (!iso) return 'date inconnue';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 32);
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
}

/** Sources de la run, pages lues d'abord, puis résultats de recherche, dédoublonnées. */
export function pickSources(sources: AgentSource[], max = 4): AgentSource[] {
  const seen = new Set<string>();
  const out: AgentSource[] = [];
  const ordered = [...sources.filter((s) => s.kind === 'page'), ...sources.filter((s) => s.kind !== 'page')];
  for (const s of ordered) {
    const key = s.url;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

export function sourcesFooter(sources: AgentSource[], nowText: string, max = 4): string {
  const picked = pickSources(sources, max);
  const lines = picked.map((s) => `- ${s.title ? s.title.slice(0, 90) + ' — ' : ''}${s.readable === false ? hostOf(s.url) === 'news.google.com' ? (s.site || 'source') : hostOf(s.url) : s.url} (${fmtDate(s.date)})`);
  return `\n\nSources consultées (réponse établie le ${nowText}) :\n${lines.join('\n')}`;
}

/** Vrai si le texte cite déjà au moins une source de la run (adresse ou nom de domaine) ET une date explicite. */
export function citesSources(text: string, sources: AgentSource[]): boolean {
  const t = text.toLowerCase();
  const cited = sources.some((s) => {
    const h = hostOf(s.url).toLowerCase();
    return (h && h !== 'news.google.com' && t.includes(h)) || (s.site ? t.includes(s.site.toLowerCase()) : false);
  });
  const dated = /\b(\d{1,2}(?:er)?\s+(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)(?:\s+20\d{2})?|20\d{2}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/(?:20)?\d{2})\b/i.test(text);
  return cited && dated;
}
