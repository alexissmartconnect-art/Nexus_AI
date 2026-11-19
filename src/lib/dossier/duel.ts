/**
 * Dossier Renseignement — format « Duel » (deux fiches côte à côte, AUCUN gagnant désigné).
 *
 * Le Duel est une mise en parallèle documentée : deux analyses complètes, un script
 * voix off 50 s alterné, des badges (réel / fiction) — jamais un verdict. La neutralité
 * du protocole d'objectivité s'applique des deux côtés.
 */

import { executeOrchestratedChat } from '../orchestratorEngine';
import type { ApiKeyRecord } from '../../types';
import { countWords, resolveTextModel } from './generate';
import type { DossierApiSlots, DossierData } from './types';

export const legalEntryCount = (d: DossierData): number =>
  d.legal.proven.length + d.legal.ongoing.length + d.legal.unproven.length;

export const avgSkillScore = (d: DossierData): number =>
  d.skills.length ? Math.round(d.skills.reduce((acc, s) => acc + s.score, 0) / d.skills.length) : 0;

const entityBadge = (d: DossierData): string => (d.entityType === 'fictional' ? 'PERSONNAGE DE FICTION' : 'PERSONNE RÉELLE');

/** Markdown complet du Duel (2 fiches + script alterné). */
export function duelToMarkdown(a: DossierData, b: DossierData, script: string | null): string {
  const words = script ? countWords(script) : 0;
  const skillBlock = (d: DossierData) => d.skills.map((s) => `- **${s.name}** — ${s.score}/100`).join('\n');
  const legalBlock = (label: string, d: DossierData) =>
    `- PROUVÉ : ${d.legal.proven.length} · EN COURS : ${d.legal.ongoing.length} · NON PROUVÉ : ${d.legal.unproven.length} (pertinent : ${legalEntryCount(d)} entrée(s))`;

  return `# ⚔️ DUEL — ${a.fullName} vs ${b.fullName}

> ${a.title}
> contre
> ${b.title}

**${entityBadge(a)}** · vs · **${entityBadge(b)}**
⚠️ SYNTHÈSE IA — Aucun gagnant désigné ; vérifiez les sources primaires.

---

## 1 vs 1 — IDENTITÉ

| | ${a.fullName} | ${b.fullName} |
|---|---|---|
| Titre | ${a.title} | ${b.title} |
| Ligne d'identité | ${a.identityLine} | ${b.identityLine} |
| Profil dominant | ${a.psychology.dominantProfile} | ${b.psychology.dominantProfile} |
| Courant philosophique | ${a.psychology.philosophicalCurrent} | ${b.psychology.philosophicalCurrent} |
| Compétences moyennes | ${avgSkillScore(a)}/100 | ${avgSkillScore(b)}/100 |

## COMPÉTENCES /100

### ${a.fullName}
${skillBlock(a)}

### ${b.fullName}
${skillBlock(b)}

## ACCOMPLISSEMENTS

### ${a.fullName}
${a.accomplishments.map((x) => `- ${x.label}${x.metric ? ` — ${x.metric}` : ''}${x.year ? ` (${x.year})` : ''}`).join('\n')}

### ${b.fullName}
${b.accomplishments.map((x) => `- ${x.label}${x.metric ? ` — ${x.metric}` : ''}${x.year ? ` (${x.year})` : ''}`).join('\n')}

## CLOISONNEMENT JURIDIQUE

${a.fullName}
${legalBlock('A', a)}

${b.fullName}
${legalBlock('B', b)}

## SCRIPT VOIX OFF DUEL (≈ 50 s)

${script ?? '_Script non généré (échec du moteur texte — relancez ou changez de moteur dans Configuration API)._'}
${script ? `\n_${words} mots — cible 115–130._` : ''}

---

_Duelo Renseignement · Studio Nexus — comparaison documentaire, jamais un verdict._
`;
}

/** Texte brut du Duel (presse-papier / collage rapide). */
export function duelToPlainText(a: DossierData, b: DossierData, script: string | null): string {
  const L: string[] = [];
  const sep = '----------------------------------------';
  L.push(`DUEL — ${a.fullName} vs ${b.fullName}`);
  L.push(`${a.title}  ·  vs  ·  ${b.title}`);
  L.push(sep);
  L.push(`Identité : ${a.identityLine}  |  ${b.identityLine}`);
  L.push(`Profils : ${a.psychology.dominantProfile} / ${b.psychology.philosophicalCurrent}  |  ${b.psychology.dominantProfile} / ${b.psychology.philosophicalCurrent}`);
  L.push(`Compétences moyennes : ${avgSkillScore(a)}/100 — ${avgSkillScore(b)}/100`);
  L.push('');
  L.push(`${a.fullName.toUpperCase()}`);
  a.skills.forEach((s) => L.push(`- ${s.name} : ${s.score}/100`));
  L.push(`Forces : ${a.strengths.join(' · ')}`);
  L.push(`Failles : ${a.weaknesses.join(' · ')}`);
  L.push(`Juridique — Prouvé ${a.legal.proven.length} · En cours ${a.legal.ongoing.length} · Non prouvé ${a.legal.unproven.length}`);
  L.push('');
  L.push(`${b.fullName.toUpperCase()}`);
  b.skills.forEach((s) => L.push(`- ${s.name} : ${s.score}/100`));
  L.push(`Forces : ${b.strengths.join(' · ')}`);
  L.push(`Failles : ${b.weaknesses.join(' · ')}`);
  L.push(`Juridique — Prouvé ${b.legal.proven.length} · En cours ${b.legal.ongoing.length} · Non prouvé ${b.legal.unproven.length}`);
  L.push(sep);
  L.push('SCRIPT DUEL 50 s (rotation Face → Profil → Arrière → Dessus)');
  L.push(script ?? '(script non généré)');
  L.push('');
  L.push("Aucun gagnant désigné — comparaison documentaire. Synthèse IA ; vérifiez les sources primaires. Dossier Renseignement · Studio Nexus.");
  return L.join('\n');
}

const DUEL_SYSTEM = [
  "Tu écris la narration voix off d'une vidéo verticale de 50 secondes comparant DEUX personnalités pour un compte d'analyse culturelle.",
  'RÈGLES ABSOLUES :',
  '1. Aucun gagnant, aucun classement final — tu exposes, tu ne tranches pas.',
  '2. 115 à 130 mots, français, oral, phrases courtes, ton documentaire.',
  '3. Alternance stricte : accroche « Duel : X contre Y » → 2-3 faits marquants de X → 2-3 faits marquants de Y → ce que chacun révèle de la nature humaine (une zone d’ombre partagée) → question ouverte finale pour les commentaires.',
  '4. Cloisonnement juridique identique aux fiches : conditionnel (« aurait », « selon », « est accusé de ») pour tout le non prouvé.',
  '5. Zéro emoji, zéro didascalie, aucun préfixe « Script : ».',
  '',
  'Réponds UNIQUEMENT avec le texte du script (pas de JSON, pas de fences).',
].join('\n');

export interface DuelScriptResult {
  script: string;
  words: number;
  model: string;
}

/** Génère le script Duel 50 s via le moteur texte configuré. Lève une erreur honnête sinon. */
export async function generateDuelScript(
  a: DossierData,
  b: DossierData,
  slots: DossierApiSlots,
  apiKeys: ApiKeyRecord[],
  signal?: AbortSignal,
): Promise<DuelScriptResult> {
  const selectedModel = resolveTextModel(slots);
  const prompt = [
    `Fiche A — ${a.fullName} (${a.title}) :`,
    `Identité : ${a.identityLine}. Profil : ${a.psychology.dominantProfile} (${a.psychology.philosophicalCurrent}).`,
    `Compétences : ${a.skills.map((s) => `${s.name} ${s.score}`).join(', ')}.`,
    `Forces : ${a.strengths.join(' ; ')}. Failles : ${a.weaknesses.join(' ; ')}.`,
    `Accomplissements : ${a.accomplishments.map((x) => `${x.label}${x.metric ? ` (${x.metric})` : ''}`).join(' ; ')}.`,
    `Juridique : ${a.legal.proven.length} prouvé(s), ${a.legal.ongoing.length} en cours, ${a.legal.unproven.length} non prouvé(s).`,
    '',
    `Fiche B — ${b.fullName} (${b.title}) :`,
    `Identité : ${b.identityLine}. Profil : ${b.psychology.dominantProfile} (${b.psychology.philosophicalCurrent}).`,
    `Compétences : ${b.skills.map((s) => `${s.name} ${s.score}`).join(', ')}.`,
    `Forces : ${b.strengths.join(' ; ')}. Failles : ${b.weaknesses.join(' ; ')}.`,
    `Accomplissements : ${b.accomplishments.map((x) => `${x.label}${x.metric ? ` (${x.metric})` : ''}`).join(' ; ')}.`,
    `Juridique : ${b.legal.proven.length} prouvé(s), ${b.legal.ongoing.length} en cours, ${b.legal.unproven.length} non prouvé(s).`,
    '',
    'Rédige le script Duel 50 secondes selon les règles.',
  ].join('\n');

  const result = await executeOrchestratedChat({
    messages: [{ id: 'duel-script', role: 'user', content: prompt, timestamp: new Date().toISOString() }],
    selectedModel,
    apiKeys,
    systemInstruction: DUEL_SYSTEM,
    webSearch: false,
    suppressMcpTools: true,
    signal,
  });

  const rawText = (result?.text ?? '').trim();
  if (!rawText || rawText.length < 60) {
    throw new Error('Le moteur n’a pas produit de script Duel. Réessayez ou changez de moteur dans Configuration API.');
  }
  // Tolère des fences éventuels autour du texte brut.
  const script = rawText.replace(/^```(?:\w+)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const words = countWords(script);
  return { script, words, model: result.model || selectedModel };
}

