import {
  IA_EVAL_LABEL,
  NOT_FOUND,
  type CharacterMode,
  type CompetencyAxis,
  type CompetencyRadar,
  type LegalKind,
  type LegalRecord,
  type VoiceoverScript,
  type WildCardProfile,
} from './types';

const WORDS_PER_SECOND = 2.45;

export function countWords(text: string): number {
  return (text || '')
    .trim()
    .split(/[\s\u00a0]+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export function estimateSpeechSeconds(wordCount: number): number {
  if (wordCount <= 0) return 0;
  return Math.max(1, Math.round(wordCount / WORDS_PER_SECOND));
}

export function looksLikeEstimate(value: string): boolean {
  return /(?:^|[^\p{L}\p{N}_])(estim[ée]e?s?|environ|approx(?:imatif(?:ve)?)?|ordre de grandeur|non officielle?s?)(?=$|[^\p{L}\p{N}_])/iu.test(value || '');
}

export function todayAnalysisDate(now = new Date(), timeZone = 'Europe/Paris'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    /* fuseau inconnu : repli UTC */
  }
  return now.toISOString().slice(0, 10);
}

export function formatAnalysisDateFr(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return iso || '';
  const months = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`;
}

export function decorativeClassification(mode: CharacterMode, id: string): string {
  const tag = mode === 'fictional' ? 'FIC' : mode === 'historical' ? 'HIST' : 'REEL';
  const short = (id || 'x').replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'X';
  return `WC-${tag}-${short}`;
}

export function decorativeClearance(isFiction: boolean): string {
  return isFiction
    ? 'ARCHIVE FICTION / DOCUMENT DE TRAVAIL — SANS VALEUR OFFICIELLE'
    : 'DOCUMENT DE TRAVAIL / ÉVALUATION IA — SANS VALEUR OFFICIELLE';
}

export type ControversyColumn = 'proven' | 'ongoing' | 'unproven';

export function controversyColumn(kind: LegalKind): ControversyColumn | null {
  if (kind === 'conviction' || kind === 'decision' || kind === 'acquittal') return 'proven';
  if (kind === 'proceeding') return 'ongoing';
  if (kind === 'allegation') return 'unproven';
  return null;
}

export function groupControversies(legal: LegalRecord[]): {
  proven: LegalRecord[];
  ongoing: LegalRecord[];
  unproven: LegalRecord[];
  noneFound: boolean;
} {
  const proven: LegalRecord[] = [];
  const ongoing: LegalRecord[] = [];
  const unproven: LegalRecord[] = [];
  let noneFound = false;
  for (const item of legal || []) {
    if (item.kind === 'none_found') {
      noneFound = true;
      continue;
    }
    const col = controversyColumn(item.kind);
    if (col === 'proven') proven.push(item);
    else if (col === 'ongoing') ongoing.push(item);
    else if (col === 'unproven') unproven.push(item);
  }
  if (!proven.length && !ongoing.length && !unproven.length) noneFound = true;
  return { proven, ongoing, unproven, noneFound };
}

const EMPTY_AXIS = (key: CompetencyAxis['key'], name: string): CompetencyAxis => ({
  key,
  name,
  score: null,
  justification: '',
  sourceIds: [],
  label: IA_EVAL_LABEL,
});

export function emptyCompetencies(): CompetencyRadar {
  return {
    skill1: EMPTY_AXIS('skill1', 'Compétence 1'),
    skill2: EMPTY_AXIS('skill2', 'Compétence 2'),
    influenceNetwork: EMPTY_AXIS('influence', 'Réseau d’influence'),
    crisisResilience: EMPTY_AXIS('resilience', 'Résilience face aux crises'),
  };
}

/** Sommets du polygone radar (ordre : skill1, skill2, influence, résilience). Score null = 0 pour le tracé. */
export function radarPolygonPoints(
  scores: Array<number | null>,
  cx: number,
  cy: number,
  radius: number,
): string {
  const n = scores.length || 1;
  return scores
    .map((raw, i) => {
      const t = raw == null ? 0 : Math.max(0, Math.min(100, raw)) / 100;
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      const x = cx + Math.cos(angle) * radius * t;
      const y = cy + Math.sin(angle) * radius * t;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
}

export function radarAxisPoints(cx: number, cy: number, radius: number, axes = 4): Array<{ x: number; y: number; angle: number }> {
  return Array.from({ length: axes }, (_, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / axes;
    return { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius, angle };
  });
}

function present(value: string): boolean {
  const v = (value || '').trim();
  return !!v && v !== NOT_FOUND;
}

export function composeVoiceoverText(script: Omit<VoiceoverScript, 'text' | 'totalWords' | 'estimatedSeconds'>): VoiceoverScript {
  const text = [script.phase1_faceBio, script.phase2_skillsProfile, script.phase3_achievements, script.phase4_controversies]
    .map((p) => p.trim())
    .filter(Boolean)
    .join(' ');
  const totalWords = countWords(text);
  return { ...script, text, totalWords, estimatedSeconds: estimateSpeechSeconds(totalWords) };
}

export function buildVoiceoverScript(profile: WildCardProfile): VoiceoverScript {
  const existing = profile.voiceover;
  if (existing && [existing.phase1_faceBio, existing.phase2_skillsProfile, existing.phase3_achievements, existing.phase4_controversies].some((p) => present(p))) {
    return composeVoiceoverText({
      phase1_faceBio: existing.phase1_faceBio,
      phase2_skillsProfile: existing.phase2_skillsProfile,
      phase3_achievements: existing.phase3_achievements,
      phase4_controversies: existing.phase4_controversies,
    });
  }

  const name = profile.identity.fullName.value;
  const role = profile.identity.occupation.value;
  const bio = present(profile.background.biography.value) ? profile.background.biography.value : '';
  const born = present(profile.identity.dateOfBirth.value) ? profile.identity.dateOfBirth.value : '';
  const phase1 = `Face holographique : ${name}${present(role) ? `, ${role}` : ''}${born ? `, ${born}` : ''}. ${bio}`.trim();

  const axes = [profile.competencies.skill1, profile.competencies.skill2, profile.competencies.influenceNetwork, profile.competencies.crisisResilience]
    .filter((a) => a && (a.score != null || present(a.justification)))
    .map((a) => (a.score == null ? a.name : `${a.name} ${a.score}/100`));
  const psy = present(profile.psychology.archetype.value) ? `Archétype (évaluation IA) : ${profile.psychology.archetype.value}.` : '';
  const phase2 = `Rotation profil : ${axes.join(', ') || 'Compétences non chiffrées dans les sources.'} ${psy}`.trim();

  const ach = present(profile.background.achievements.value) ? profile.background.achievements.value : (profile.personality.strengths[0] || '');
  const phase3 = `Vue dorsale : ${ach || 'Accomplissements non trouvés dans les sources.'}`.trim();

  const groups = groupControversies(profile.legal);
  let legalLine = 'Aucun élément judiciaire sourcé.';
  if (!profile.isFiction && groups.noneFound && !groups.proven.length && !groups.ongoing.length && !groups.unproven.length) {
    legalLine = 'Aucun historique judiciaire n’a été trouvé dans les sources consultées. L’absence de preuve n’est pas une preuve d’absence.';
  } else {
    const bits: string[] = [];
    if (groups.proven.length) bits.push(`faits tranchés : ${groups.proven.map((l) => l.summary).join(' ; ')}`);
    if (groups.ongoing.length) bits.push(`affaires en cours : ${groups.ongoing.map((l) => l.summary).join(' ; ')}`);
    if (groups.unproven.length) bits.push(`soupçons non prouvés : ${groups.unproven.map((l) => l.summary).join(' ; ')}`);
    if (bits.length) legalLine = bits.join('. ');
  }
  if (profile.isFiction) legalLine = `[Fiction] ${legalLine}`;
  const phase4 = `Vue zénithale : ${legalLine}`.trim();

  return composeVoiceoverText({
    phase1_faceBio: phase1,
    phase2_skillsProfile: phase2,
    phase3_achievements: phase3,
    phase4_controversies: phase4,
  });
}

export function videoPromptFromProfile(profile: WildCardProfile, format: '9:16' | '16:9'): string {
  const script = profile.voiceover?.text || buildVoiceoverScript(profile).text;
  return [
    `Vidéo ${format} de présentation d’une fiche d’identité virtuelle, style holographique bleu, fond sombre type plan de travail, six cartes d’analyse autour du portrait.`,
    `Sujet : ${profile.identity.fullName.value}${profile.isFiction ? ' (personnage de fiction)' : ''}.`,
    `Le clip doit suivre le script voix off en français, sans inventer de faits :`,
    script,
    'Cartes à l’écran : identité et biométrie, profil psychologique (évaluation IA), radar de compétences, forces, accomplissements, statut du dossier.',
    'Ne pas présenter une accusation comme une condamnation. Ne pas inventer de mensurations ni d’historique judiciaire.',
  ].join('\n');
}

/** Coupe un libellé de radar en lignes complètes, sans points de suspension. */
export function splitRadarLabel(name: string, maxChars = 16): string[] {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const trial = current ? `${current} ${word}` : word;
    if (current && trial.length > maxChars) {
      lines.push(current);
      current = word;
    } else current = trial;
  }
  if (current) lines.push(current);
  return lines;
}

export function controversySourceLine(item: { jurisdiction?: string; decisionDate?: string; sourceIds?: string[] }): string | null {
  const ok = (v?: string) => {
    const s = (v || '').trim();
    return !!s && s !== NOT_FOUND;
  };
  const bits = [ok(item.jurisdiction) ? item.jurisdiction!.trim() : '', ok(item.decisionDate) ? item.decisionDate!.trim() : ''].filter(Boolean);
  if (bits.length) return bits.join(' · ');
  if (item.sourceIds && item.sourceIds.length) return null;
  return 'Source : non trouvée';
}
