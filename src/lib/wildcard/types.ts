/** Schéma JSON de dossier Wild Card 3D — indépendant des fournisseurs IA. */

export const NOT_FOUND = 'Non trouvé dans les sources';

export type CharacterMode = 'real' | 'historical' | 'fictional';

export type LegalKind =
  | 'allegation'
  | 'proceeding'
  | 'conviction'
  | 'decision'
  | 'acquittal'
  | 'none_found';

export type VerificationStatus = 'verified' | 'reported' | 'alleged' | 'unknown' | 'fictional';

export type FinalityStatus = 'final' | 'ongoing' | 'appealed' | 'unknown';

export type Reliability = 'high' | 'medium' | 'low' | 'unknown';

export type StatKey =
  | 'leadership'
  | 'intelligence'
  | 'communication'
  | 'adaptability'
  | 'resilience'
  | 'creativity'
  | 'empathy'
  | 'decisionMaking';

export const STAT_KEYS: readonly StatKey[] = [
  'leadership',
  'intelligence',
  'communication',
  'adaptability',
  'resilience',
  'creativity',
  'empathy',
  'decisionMaking',
];

export const STAT_LABELS: Record<StatKey, string> = {
  leadership: 'Leadership',
  intelligence: 'Intelligence',
  communication: 'Communication',
  adaptability: 'Adaptabilité',
  resilience: 'Résilience',
  creativity: 'Créativité',
  empathy: 'Empathie',
  decisionMaking: 'Décision',
};

export interface WildCardSource {
  id: string;
  url: string;
  publisher: string;
  title: string;
  publicationDate: string | null;
  retrievedAt: string;
  supports: string;
  reliability: Reliability;
}

export interface SourcedValue {
  value: string;
  sourceIds: string[];
  verificationStatus: VerificationStatus;
  confidence: number | null;
}

export interface StatAssessment {
  key: StatKey;
  score: number | null;
  explanation: string;
  evidence: string;
  confidence: number | null;
  sourceIds: string[];
}

export interface LegalRecord {
  kind: LegalKind;
  summary: string;
  jurisdiction: string;
  decisionDate: string;
  finality: FinalityStatus;
  verificationDate: string;
  sourceIds: string[];
}

export interface Contradiction {
  topic: string;
  statements: string[];
  note: string;
}

export interface CharacterCandidate {
  id: string;
  fullName: string;
  disambiguation: string;
  nationality: string;
  occupation: string;
  lifespan: string;
}

export interface WildCardIdentity {
  fullName: SourcedValue;
  aliases: SourcedValue;
  characterType: SourcedValue;
  dateOfBirth: SourcedValue;
  age: SourcedValue;
  nationality: SourcedValue;
  occupation: SourcedValue;
  currentFunction: SourcedValue;
}

export interface CardPalette {
  accent: string;
  glow: string;
  mid: string;
  ink: string;
  panel: string;
}

export interface PhotoFocus {
  x: number;
  y: number;
}

export const IA_EVAL_LABEL = 'Évaluation IA';

export interface AssessedValue {
  value: string;
  justification: string;
  sourceIds: string[];
  label: typeof IA_EVAL_LABEL;
}

export interface CompetencyAxis {
  key: 'skill1' | 'skill2' | 'influence' | 'resilience';
  name: string;
  score: number | null;
  justification: string;
  sourceIds: string[];
  label: typeof IA_EVAL_LABEL;
}

export interface CompetencyRadar {
  skill1: CompetencyAxis;
  skill2: CompetencyAxis;
  influenceNetwork: CompetencyAxis;
  crisisResilience: CompetencyAxis;
}

export interface PsychologicalProfile {
  archetype: AssessedValue;
  philosophy: AssessedValue;
  philosophyTranslation: AssessedValue;
}

export interface VoiceoverScript {
  totalWords: number;
  estimatedSeconds: number;
  text: string;
  phase1_faceBio: string;
  phase2_skillsProfile: string;
  phase3_achievements: string;
  phase4_controversies: string;
}

export interface WildCardPhysical {
  height: SourcedValue;
  weight: SourcedValue;
  description: SourcedValue;
  posture: SourcedValue;
  portraitUrl: string | null;
  cardPalette: CardPalette | null;
  photoFocus: PhotoFocus | null;
  photoSource: 'user' | 'none';
}

export interface WildCardBackground {
  biography: SourcedValue;
  education: SourcedValue;
  career: SourcedValue;
  majorEvents: SourcedValue;
  achievements: SourcedValue;
}

export interface WildCardPersonality {
  dominantTraits: string[];
  tendencies: string[];
  strengths: string[];
  weaknesses: string[];
  communicationStyle: string;
  leadershipStyle: string;
  caveats: string[];
}

export interface WildCardProfile {
  id: string;
  mode: CharacterMode;
  isFiction: boolean;
  createdAt: string;
  updatedAt: string;
  query: string;
  identity: WildCardIdentity;
  physical: WildCardPhysical;
  background: WildCardBackground;
  personality: WildCardPersonality;
  statistics: StatAssessment[];
  legal: LegalRecord[];
  legalDisclaimer: string;
  contradictions: Contradiction[];
  sources: WildCardSource[];
  psychology: PsychologicalProfile;
  competencies: CompetencyRadar;
  voiceover: VoiceoverScript;
  classificationCode: string;
  securityClearance: string;
  analysisDate: string;
  synthesis: string;
  missingFields: string[];
  webSearchApplied: boolean;
  staleWarning: boolean;
  servedProvider: string | null;
  servedModel: string | null;
}

export interface WildCardLibraryEntry {
  id: string;
  mode: CharacterMode;
  isFiction: boolean;
  name: string;
  occupation: string;
  createdAt: string;
  updatedAt: string;
  profile: WildCardProfile;
}

export type WildCardStepId =
  | 'identify'
  | 'research'
  | 'extract'
  | 'legal'
  | 'personality'
  | 'synthesis';

export const WILD_CARD_STEPS: Array<{ id: WildCardStepId; label: string }> = [
  { id: 'identify', label: 'Identification' },
  { id: 'research', label: 'Recherche documentaire' },
  { id: 'extract', label: 'Extraction et validation des faits' },
  { id: 'legal', label: 'Qualification judiciaire' },
  { id: 'personality', label: 'Personnalité et forces / faiblesses' },
  { id: 'synthesis', label: 'Synthèse du dossier' },
];

export type WildCardStepStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped';

export interface WildCardStepState {
  id: WildCardStepId;
  label: string;
  status: WildCardStepStatus;
  detail?: string;
}

export const REAL_PERSON_BANNER =
  'Dossier établi à partir de sources publiques. Une accusation n’est pas une condamnation. L’absence d’information n’est pas une preuve. Vérifiez les sources avant tout usage.';

export const FICTION_BANNER = 'Contenu fictionnel — personnage imaginaire.';

export const LEGAL_NONE_FOUND_NOTE =
  'Aucun historique judiciaire n’a été trouvé dans les sources consultées. L’absence de preuve n’est pas une preuve d’absence.';
