import {
  FICTION_BANNER,
  LEGAL_NONE_FOUND_NOTE,
  NOT_FOUND,
  REAL_PERSON_BANNER,
  type SourcedValue,
  type StatAssessment,
  type WildCardPersonality,
  type WildCardProfile,
} from './types';

/** Diagnostics médicaux ou psy non sourcés : interdits sur les personnes réelles / historiques. */
export const MEDICAL_DIAGNOSIS_RE =
  /\b(schizophr\w*|bipolaire|autiste|autism\w*|dépressi\w*|depressi\w*|psychopat\w*|sociopat\w*|parano[iï]\w*|troubl[eé]s?\s+(de|mentaux?|psychiatr)|maladie mentale|diagnostic|syndrome de|TDAH|ADHD|borderline|narcissique pathologique)\b/i;

function knownSourceIds(profile: WildCardProfile): Set<string> {
  return new Set(profile.sources.map((s) => s.id).filter(Boolean));
}

function dropUnknownIds(ids: string[], known: Set<string>): string[] {
  return ids.filter((id) => known.has(id));
}

function enforceSourced(
  field: SourcedValue,
  path: string,
  fictional: boolean,
  known: Set<string>,
  missing: string[],
): SourcedValue {
  const sourceIds = dropUnknownIds(field.sourceIds, known);
  if (fictional) {
    return { ...field, sourceIds, verificationStatus: 'fictional' };
  }
  if (field.value === NOT_FOUND) {
    missing.push(path);
    return { ...field, sourceIds, verificationStatus: field.verificationStatus === 'fictional' ? 'unknown' : field.verificationStatus };
  }
  if (sourceIds.length === 0) {
    missing.push(path);
    return { value: NOT_FOUND, sourceIds: [], verificationStatus: 'unknown', confidence: null };
  }
  return {
    ...field,
    sourceIds,
    verificationStatus: field.verificationStatus === 'fictional' ? 'reported' : field.verificationStatus,
  };
}

function scrubMedical(list: string[], caveats: string[]): string[] {
  const kept: string[] = [];
  for (const item of list) {
    if (MEDICAL_DIAGNOSIS_RE.test(item)) {
      caveats.push(`Mention médicale ou psychologique écartée (non sourcée, non diagnostique) : « ${item.slice(0, 120)} ».`);
    } else {
      kept.push(item);
    }
  }
  return kept;
}

function scrubPersonality(p: WildCardPersonality, fictional: boolean): WildCardPersonality {
  if (fictional) return p;
  const caveats = [...p.caveats];
  const next: WildCardPersonality = {
    ...p,
    dominantTraits: scrubMedical(p.dominantTraits, caveats),
    tendencies: scrubMedical(p.tendencies, caveats),
    strengths: scrubMedical(p.strengths, caveats),
    weaknesses: scrubMedical(p.weaknesses, caveats),
    communicationStyle: MEDICAL_DIAGNOSIS_RE.test(p.communicationStyle) ? NOT_FOUND : p.communicationStyle,
    leadershipStyle: MEDICAL_DIAGNOSIS_RE.test(p.leadershipStyle) ? NOT_FOUND : p.leadershipStyle,
    caveats,
  };
  return next;
}

function enforceStats(stats: StatAssessment[], fictional: boolean, known: Set<string>, missing: string[]): StatAssessment[] {
  return stats.map((s) => {
    const sourceIds = dropUnknownIds(s.sourceIds, known);
    if (fictional) {
      return { ...s, sourceIds, evidence: s.evidence || 'Fiction' };
    }
    const evidenceOk = Boolean(s.evidence && s.evidence !== NOT_FOUND) && sourceIds.length > 0;
    if (!evidenceOk) {
      missing.push(`statistics.${s.key}`);
      return {
        ...s,
        score: null,
        explanation: s.explanation && s.explanation !== NOT_FOUND ? s.explanation : NOT_FOUND,
        evidence: NOT_FOUND,
        confidence: null,
        sourceIds,
      };
    }
    return { ...s, sourceIds };
  });
}

/**
 * Applique les règles anti-invention : sources obligatoires en mode réel / historique,
 * historique judiciaire jamais inventé, pas de diagnostic médical, champs manquants explicites.
 */
export function applyAntiInventionGuards(profile: WildCardProfile): WildCardProfile {
  const fictional = profile.mode === 'fictional' || profile.isFiction;
  const known = knownSourceIds(profile);
  const missing: string[] = [];

  const identity = {
    fullName: enforceSourced(profile.identity.fullName, 'identity.fullName', fictional, known, missing),
    aliases: enforceSourced(profile.identity.aliases, 'identity.aliases', fictional, known, missing),
    characterType: enforceSourced(profile.identity.characterType, 'identity.characterType', fictional, known, missing),
    dateOfBirth: enforceSourced(profile.identity.dateOfBirth, 'identity.dateOfBirth', fictional, known, missing),
    age: enforceSourced(profile.identity.age, 'identity.age', fictional, known, missing),
    nationality: enforceSourced(profile.identity.nationality, 'identity.nationality', fictional, known, missing),
    occupation: enforceSourced(profile.identity.occupation, 'identity.occupation', fictional, known, missing),
    currentFunction: enforceSourced(profile.identity.currentFunction, 'identity.currentFunction', fictional, known, missing),
  };

  // Le nom saisi par l'utilisateur peut être conservé même sans URL, s'il a été confirmé.
  if (!fictional && identity.fullName.value === NOT_FOUND && profile.query.trim()) {
    identity.fullName = {
      value: profile.query.trim().slice(0, 200),
      sourceIds: [],
      verificationStatus: 'unknown',
      confidence: null,
    };
    if (!missing.includes('identity.fullName')) missing.push('identity.fullName (nom saisi, non sourcé)');
  }

  const physical = {
    height: enforceSourced(profile.physical.height, 'physical.height', fictional, known, missing),
    weight: enforceSourced(profile.physical.weight, 'physical.weight', fictional, known, missing),
    description: enforceSourced(profile.physical.description, 'physical.description', fictional, known, missing),
    portraitUrl: profile.physical.portraitUrl,
    cardPalette: profile.physical.cardPalette,
    photoFocus: profile.physical.photoFocus,
    photoSource: profile.physical.photoSource || 'none',
  };

  const background = {
    biography: enforceSourced(profile.background.biography, 'background.biography', fictional, known, missing),
    education: enforceSourced(profile.background.education, 'background.education', fictional, known, missing),
    career: enforceSourced(profile.background.career, 'background.career', fictional, known, missing),
    majorEvents: enforceSourced(profile.background.majorEvents, 'background.majorEvents', fictional, known, missing),
    achievements: enforceSourced(profile.background.achievements, 'background.achievements', fictional, known, missing),
  };

  let legal = (profile.legal || []).map((item) => ({
    ...item,
    sourceIds: dropUnknownIds(item.sourceIds, known),
  }));

  if (fictional) {
    legal = legal.map((item) => ({
      ...item,
      summary: item.summary.startsWith('[Fiction]') ? item.summary : `[Fiction] ${item.summary}`,
    }));
  } else {
    legal = legal.filter((item) => item.kind === 'none_found' || item.sourceIds.length > 0);
    if (legal.length === 0) {
      legal = [
        {
          kind: 'none_found',
          summary: LEGAL_NONE_FOUND_NOTE,
          jurisdiction: NOT_FOUND,
          decisionDate: NOT_FOUND,
          finality: 'unknown',
          verificationDate: new Date().toISOString().slice(0, 10),
          sourceIds: [],
        },
      ];
    }
    // Une condamnation sans source a déjà été retirée ; on le note.
    if (!legal.some((item) => item.kind === 'conviction' || item.kind === 'allegation' || item.kind === 'proceeding' || item.kind === 'decision' || item.kind === 'acquittal')) {
      if (!legal.some((item) => item.kind === 'none_found')) {
        legal.push({
          kind: 'none_found',
          summary: LEGAL_NONE_FOUND_NOTE,
          jurisdiction: NOT_FOUND,
          decisionDate: NOT_FOUND,
          finality: 'unknown',
          verificationDate: new Date().toISOString().slice(0, 10),
          sourceIds: [],
        });
      }
    }
  }

  const statistics = enforceStats(profile.statistics, fictional, known, missing);
  const personality = scrubPersonality(profile.personality, fictional);

  const uniqueMissing = [...new Set([...profile.missingFields, ...missing])];
  const staleWarning = !fictional && !profile.webSearchApplied ? true : profile.staleWarning;

  return {
    ...profile,
    isFiction: fictional,
    identity,
    physical,
    background,
    personality,
    statistics,
    legal,
    legalDisclaimer: fictional ? FICTION_BANNER : profile.legalDisclaimer || REAL_PERSON_BANNER,
    missingFields: uniqueMissing,
    staleWarning,
    synthesis: profile.synthesis.trim() ? profile.synthesis : (fictional ? 'Synthèse non fournie.' : NOT_FOUND),
  };
}

export function assertNoInventedConviction(profile: WildCardProfile): void {
  if (profile.mode === 'fictional' || profile.isFiction) return;
  const invented = profile.legal.filter((item) => item.kind === 'conviction' && item.sourceIds.length === 0);
  if (invented.length > 0) {
    throw new Error('Une condamnation sans source a été rejetée.');
  }
}
