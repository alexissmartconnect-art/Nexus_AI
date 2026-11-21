import { NOT_FOUND, STAT_KEYS, STAT_LABELS, type StatKey, type WildCardProfile } from './types';

export interface CompareRow {
  key: string;
  label: string;
  left: string;
  right: string;
  differ: boolean;
}

export interface CompareStatRow {
  key: StatKey;
  label: string;
  left: number | null;
  right: number | null;
}

function val(value: string): string {
  return value && value !== NOT_FOUND ? value : NOT_FOUND;
}

export function compareProfiles(left: WildCardProfile, right: WildCardProfile): {
  identity: CompareRow[];
  background: CompareRow[];
  personality: CompareRow[];
  statistics: CompareStatRow[];
  legalLeft: string;
  legalRight: string;
} {
  const row = (key: string, label: string, a: string, b: string): CompareRow => ({
    key,
    label,
    left: val(a),
    right: val(b),
    differ: val(a) !== val(b),
  });
  return {
    identity: [
      row('name', 'Nom', left.identity.fullName.value, right.identity.fullName.value),
      row('birth', 'Naissance', left.identity.dateOfBirth.value, right.identity.dateOfBirth.value),
      row('nation', 'Nationalité', left.identity.nationality.value, right.identity.nationality.value),
      row('job', 'Occupation', left.identity.occupation.value, right.identity.occupation.value),
      row('role', 'Fonction', left.identity.currentFunction.value, right.identity.currentFunction.value),
    ],
    background: [
      row('bio', 'Biographie', left.background.biography.value, right.background.biography.value),
      row('edu', 'Formation', left.background.education.value, right.background.education.value),
      row('career', 'Parcours', left.background.career.value, right.background.career.value),
      row('ach', 'Accomplissements', left.background.achievements.value, right.background.achievements.value),
    ],
    personality: [
      row('traits', 'Traits', left.personality.dominantTraits.join(', '), right.personality.dominantTraits.join(', ')),
      row('str', 'Forces', left.personality.strengths.join(', '), right.personality.strengths.join(', ')),
      row('weak', 'Faiblesses', left.personality.weaknesses.join(', '), right.personality.weaknesses.join(', ')),
    ],
    statistics: STAT_KEYS.map((key) => ({
      key,
      label: STAT_LABELS[key],
      left: left.statistics.find((s) => s.key === key)?.score ?? null,
      right: right.statistics.find((s) => s.key === key)?.score ?? null,
    })),
    legalLeft: left.legal.map((l) => `${l.kind} : ${l.summary}`).join('\n') || NOT_FOUND,
    legalRight: right.legal.map((l) => `${l.kind} : ${l.summary}`).join('\n') || NOT_FOUND,
  };
}
