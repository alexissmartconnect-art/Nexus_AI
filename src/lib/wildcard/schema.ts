import {
  NOT_FOUND,
  STAT_KEYS,
  type AssessedValue,
  type CardPalette,
  type CharacterCandidate,
  type CharacterMode,
  type CompetencyAxis,
  type CompetencyRadar,
  type PhotoFocus,
  type PsychologicalProfile,
  type VoiceoverScript,
  IA_EVAL_LABEL,
  type Contradiction,
  type FinalityStatus,
  type LegalKind,
  type LegalRecord,
  type Reliability,
  type SourcedValue,
  type StatAssessment,
  type StatKey,
  type VerificationStatus,
  type WildCardBackground,
  type WildCardIdentity,
  type WildCardPersonality,
  type WildCardPhysical,
  type WildCardProfile,
  type WildCardSource,
} from './types';
import { emptyCompetencies, todayAnalysisDate } from './analytics';

const MAX_TEXT = 8000;
const MAX_LIST = 16;
const MAX_SOURCES = 40;

const MODES: CharacterMode[] = ['real', 'historical', 'fictional'];
const LEGAL_KINDS: LegalKind[] = ['allegation', 'proceeding', 'conviction', 'decision', 'acquittal', 'none_found'];
const VERIFY: VerificationStatus[] = ['verified', 'reported', 'alleged', 'unknown', 'fictional'];
const FINALITY: FinalityStatus[] = ['final', 'ongoing', 'appealed', 'unknown'];
const RELIABILITY: Reliability[] = ['high', 'medium', 'low', 'unknown'];

export function extractJsonObject(text: string): unknown {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Réponse vide : aucun JSON à lire.');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = (fenced ? fenced[1] : text).trim();
  try {
    return JSON.parse(raw);
  } catch {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    throw new Error('La réponse de l’IA n’est pas un JSON valide.');
  }
}

function asString(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') return value.trim().slice(0, MAX_TEXT);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).slice(0, MAX_TEXT);
  return fallback;
}

function asStringList(value: unknown): string[] {
  if (typeof value === 'string' && value.trim()) {
    return value.split(/[;\n]/).map((s) => s.trim()).filter(Boolean).slice(0, MAX_LIST);
  }
  if (!Array.isArray(value)) return [];
  return value.map((item) => asString(item)).filter(Boolean).slice(0, MAX_LIST);
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function clampConfidence(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < 0) return 0;
  if (value > 1) return value > 100 ? 1 : value / 100;
  return value;
}

function isBlank(value: string): boolean {
  return !value || /^[—–\-?]+$/.test(value) || /^(n\/?a|none|null|unknown|inconnu|inconnue|non renseigné)$/i.test(value);
}

export function normalizeSourced(raw: unknown, fictional: boolean): SourcedValue {
  if (typeof raw === 'string' || typeof raw === 'number') {
    const value = asString(raw);
    return {
      value: isBlank(value) ? NOT_FOUND : value,
      sourceIds: [],
      verificationStatus: fictional ? 'fictional' : 'unknown',
      confidence: null,
    };
  }
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const value = asString(o.value ?? o.text ?? o.name);
  const sourceIds = asStringList(o.sourceIds ?? o.sources)
    .map((id) => id.slice(0, 64))
    .filter(Boolean);
  return {
    value: isBlank(value) ? NOT_FOUND : value,
    sourceIds,
    verificationStatus: fictional ? 'fictional' : pick(o.verificationStatus, VERIFY, sourceIds.length ? 'reported' : 'unknown'),
    confidence: clampConfidence(o.confidence),
  };
}

function normalizeSource(raw: unknown, index: number, retrievedAt: string): WildCardSource | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const url = asString(o.url).slice(0, 2000);
  const title = asString(o.title) || asString(o.documentTitle);
  if (!url && !title) return null;
  if (url && !/^https?:\/\//i.test(url) && url !== '') return null;
  const id = asString(o.id) || `s${index + 1}`;
  return {
    id: id.slice(0, 64),
    url,
    publisher: asString(o.publisher) || NOT_FOUND,
    title: title || url || NOT_FOUND,
    publicationDate: asString(o.publicationDate) || null,
    retrievedAt: asString(o.retrievedAt) || retrievedAt,
    supports: asString(o.supports ?? o.supportedInformation),
    reliability: pick(o.reliability, RELIABILITY, 'unknown'),
  };
}

function normalizeLegal(raw: unknown, fictional: boolean): LegalRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const kind = pick(o.kind ?? o.type, LEGAL_KINDS, fictional ? 'allegation' : 'allegation');
  const summary = asString(o.summary ?? o.description);
  if (!summary && kind !== 'none_found') return null;
  return {
    kind,
    summary: summary || NOT_FOUND,
    jurisdiction: asString(o.jurisdiction) || NOT_FOUND,
    decisionDate: asString(o.decisionDate) || NOT_FOUND,
    finality: pick(o.finality ?? o.finalityStatus, FINALITY, 'unknown'),
    verificationDate: asString(o.verificationDate ?? o.latestVerificationDate) || NOT_FOUND,
    sourceIds: asStringList(o.sourceIds ?? o.sources).map((id) => id.slice(0, 64)),
  };
}

function normalizeStat(raw: unknown, key: StatKey, fictional: boolean): StatAssessment {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  let score: number | null = null;
  const rawScore = o.score ?? o.value;
  if (typeof rawScore === 'number' && Number.isFinite(rawScore)) {
    score = Math.max(0, Math.min(100, Math.round(rawScore)));
  }
  const evidence = asString(o.evidence ?? o.basis);
  if (!fictional && !evidence) score = null;
  return {
    key,
    score,
    explanation: asString(o.explanation) || (score === null ? NOT_FOUND : ''),
    evidence: evidence || (fictional ? 'Fiction' : NOT_FOUND),
    confidence: clampConfidence(o.confidence),
    sourceIds: asStringList(o.sourceIds).map((id) => id.slice(0, 64)),
  };
}

function identityFrom(raw: unknown, fictional: boolean): WildCardIdentity {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    fullName: normalizeSourced(o.fullName ?? o.name, fictional),
    aliases: normalizeSourced(o.aliases, fictional),
    characterType: normalizeSourced(o.characterType ?? o.type, fictional),
    dateOfBirth: normalizeSourced(o.dateOfBirth ?? o.birthDate, fictional),
    age: normalizeSourced(o.age, fictional),
    nationality: normalizeSourced(o.nationality, fictional),
    occupation: normalizeSourced(o.occupation, fictional),
    currentFunction: normalizeSourced(o.currentFunction ?? o.role, fictional),
  };
}

function isAllowedPortrait(value: string): boolean {
  if (/^https?:\/\//i.test(value)) return true;
  return /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(value) || value === 'local';
}

function paletteFrom(raw: unknown): CardPalette | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const hex = (v: unknown, fb: string) => typeof v === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v) ? v : fb;
  return {
    accent: hex(o.accent, '#5ce1ff'),
    glow: hex(o.glow, '#7ad7ff'),
    mid: hex(o.mid, '#0b1020'),
    ink: hex(o.ink, '#ffffff'),
    panel: typeof o.panel === 'string' && o.panel ? o.panel : 'rgba(4,8,18,0.88)',
  };
}

function focusFrom(raw: unknown): PhotoFocus | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const num = (v: unknown, fb: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fb;
  return { x: num(o.x, 0.5), y: num(o.y, 0.4) };
}

function physicalFrom(raw: unknown, fictional: boolean): WildCardPhysical {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const portrait = asString(o.portraitUrl ?? o.portrait);
  return {
    height: normalizeSourced(o.height, fictional),
    weight: normalizeSourced(o.weight, fictional),
    description: normalizeSourced(o.description ?? o.physicalDescription, fictional),
    posture: normalizeSourced(o.posture ?? o.bodyPosture, fictional),
    portraitUrl: portrait && isAllowedPortrait(portrait) ? portrait : null,
    cardPalette: paletteFrom(o.cardPalette),
    photoFocus: focusFrom(o.photoFocus),
    photoSource: o.photoSource === 'user' || (portrait && portrait.startsWith('data:')) ? 'user' : 'none',
  };
}

function backgroundFrom(raw: unknown, fictional: boolean): WildCardBackground {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    biography: normalizeSourced(o.biography, fictional),
    education: normalizeSourced(o.education, fictional),
    career: normalizeSourced(o.career, fictional),
    majorEvents: normalizeSourced(o.majorEvents ?? o.events, fictional),
    achievements: normalizeSourced(o.achievements, fictional),
  };
}

function personalityFrom(raw: unknown, fictional: boolean): WildCardPersonality {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    dominantTraits: asStringList(o.dominantTraits ?? o.traits),
    tendencies: asStringList(o.tendencies ?? o.behavioralTendencies),
    strengths: asStringList(o.strengths),
    weaknesses: asStringList(o.weaknesses),
    communicationStyle: asString(o.communicationStyle) || (fictional ? '' : NOT_FOUND),
    leadershipStyle: asString(o.leadershipStyle) || (fictional ? '' : NOT_FOUND),
    caveats: asStringList(o.caveats),
  };
}

export function parseCandidates(raw: unknown): CharacterCandidate[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as { candidates?: unknown }).candidates)
    ? (raw as { candidates: unknown[] }).candidates
    : [];
  return list
    .map((item, i) => {
      if (!item || typeof item !== 'object') return null;
      const o = item as Record<string, unknown>;
      const fullName = asString(o.fullName ?? o.name);
      if (!fullName) return null;
      return {
        id: asString(o.id) || `c${i + 1}`,
        fullName,
        disambiguation: asString(o.disambiguation ?? o.hint ?? o.context),
        nationality: asString(o.nationality),
        occupation: asString(o.occupation),
        lifespan: asString(o.lifespan ?? o.dates),
      } satisfies CharacterCandidate;
    })
    .filter((c): c is CharacterCandidate => Boolean(c))
    .slice(0, 8);
}


function clampScore(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.min(100, Math.round(value)));
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
    return Math.max(0, Math.min(100, Math.round(Number(value))));
  }
  return null;
}

function assessedFrom(raw: unknown, fictional: boolean): AssessedValue {
  if (typeof raw === 'string') {
    return { value: asString(raw), justification: fictional ? 'Évaluation IA d’après le canon fictionnel.' : '', sourceIds: [], label: IA_EVAL_LABEL };
  }
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    value: asString(o.value ?? o.text ?? o.name),
    justification: asString(o.justification ?? o.explanation ?? o.evidence),
    sourceIds: asStringList(o.sourceIds),
    label: IA_EVAL_LABEL,
  };
}

function psychologyFrom(raw: unknown, fictional: boolean): PsychologicalProfile {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    archetype: assessedFrom(o.archetype ?? o.characterArchetype, fictional),
    philosophy: assessedFrom(o.philosophy ?? o.dominantPhilosophy, fictional),
    philosophyTranslation: assessedFrom(o.philosophyTranslation, fictional),
  };
}

function axisFrom(raw: unknown, key: CompetencyAxis['key'], fallbackName: string, scoreRaw: unknown, fictional: boolean): CompetencyAxis {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const name = asString(o.name ?? o.skillName) || fallbackName;
  const score = clampScore(o.score ?? scoreRaw);
  return {
    key,
    name,
    score,
    justification: asString(o.justification ?? o.explanation ?? o.evidence),
    sourceIds: asStringList(o.sourceIds),
    label: IA_EVAL_LABEL,
  };
}

function competenciesFrom(raw: unknown, fictional: boolean): CompetencyRadar {
  const empty = emptyCompetencies();
  if (!raw || typeof raw !== 'object') return empty;
  const o = raw as Record<string, unknown>;
  return {
    skill1: axisFrom(o.skill1, 'skill1', asString(o.skill1Name) || empty.skill1.name, o.skill1Score ?? (o.skill1 && typeof o.skill1 === 'object' ? (o.skill1 as { score?: unknown }).score : undefined), fictional),
    skill2: axisFrom(o.skill2, 'skill2', asString(o.skill2Name) || empty.skill2.name, o.skill2Score ?? (o.skill2 && typeof o.skill2 === 'object' ? (o.skill2 as { score?: unknown }).score : undefined), fictional),
    influenceNetwork: axisFrom(o.influenceNetwork, 'influence', asString(o.influenceNetworkName) || empty.influenceNetwork.name, o.influenceNetworkScore, fictional),
    crisisResilience: axisFrom(o.crisisResilience, 'resilience', asString(o.crisisResilienceName) || empty.crisisResilience.name, o.crisisResilienceScore, fictional),
  };
}

function voiceoverFrom(raw: unknown): VoiceoverScript {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    phase1_faceBio: asString(o.phase1_faceBio ?? o.phase1),
    phase2_skillsProfile: asString(o.phase2_skillsProfile ?? o.phase2),
    phase3_achievements: asString(o.phase3_achievements ?? o.phase3),
    phase4_controversies: asString(o.phase4_controversies ?? o.phase4),
    text: asString(o.text),
    totalWords: 0,
    estimatedSeconds: 0,
  };
}

export function parseProfileDraft(
  raw: unknown,
  ctx: { mode: CharacterMode; query: string; now?: string; id?: string; webSearchApplied?: boolean; servedProvider?: string | null; servedModel?: string | null },
): WildCardProfile {
  if (!raw || typeof raw !== 'object') throw new Error('Profil JSON manquant.');
  const o = raw as Record<string, unknown>;
  const mode = pick(o.mode, MODES, ctx.mode);
  const fictional = mode === 'fictional' || o.isFiction === true;
  const now = ctx.now || new Date().toISOString();
  const retrievedAt = now.slice(0, 10);
  const sources = (Array.isArray(o.sources) ? o.sources : [])
    .map((s, i) => normalizeSource(s, i, retrievedAt))
    .filter((s): s is WildCardSource => Boolean(s))
    .slice(0, MAX_SOURCES);

  const statisticsRaw = Array.isArray(o.statistics) ? o.statistics : [];
  const byKey = new Map<string, unknown>();
  for (const item of statisticsRaw) {
    if (item && typeof item === 'object' && typeof (item as { key?: unknown }).key === 'string') {
      byKey.set((item as { key: string }).key, item);
    }
  }

  const contradictions: Contradiction[] = (Array.isArray(o.contradictions) ? o.contradictions : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const c = item as Record<string, unknown>;
      const topic = asString(c.topic);
      if (!topic) return null;
      return { topic, statements: asStringList(c.statements), note: asString(c.note) };
    })
    .filter((c): c is Contradiction => Boolean(c))
    .slice(0, 12);

  return {
    id: ctx.id || asString(o.id) || `wc_${Date.now().toString(36)}`,
    mode,
    isFiction: fictional,
    createdAt: asString(o.createdAt) || now,
    updatedAt: now,
    query: asString(o.query) || ctx.query,
    identity: identityFrom(o.identity, fictional),
    physical: physicalFrom(o.physical, fictional),
    background: backgroundFrom(o.background, fictional),
    personality: personalityFrom(o.personality, fictional),
    psychology: psychologyFrom(o.psychology, fictional),
    competencies: competenciesFrom(o.competencies, fictional),
    voiceover: voiceoverFrom(o.voiceover),
    classificationCode: asString(o.classificationCode),
    securityClearance: asString(o.securityClearance),
    analysisDate: asString(o.analysisDate) || todayAnalysisDate(new Date(now)),
    statistics: STAT_KEYS.map((key) => normalizeStat(byKey.get(key), key, fictional)),
    legal: (Array.isArray(o.legal) ? o.legal : []).map((item) => normalizeLegal(item, fictional)).filter((x): x is LegalRecord => Boolean(x)),
    legalDisclaimer: asString(o.legalDisclaimer),
    contradictions,
    sources,
    synthesis: asString(o.synthesis),
    missingFields: asStringList(o.missingFields),
    webSearchApplied: ctx.webSearchApplied === true || o.webSearchApplied === true,
    staleWarning: o.staleWarning === true,
    servedProvider: ctx.servedProvider ?? (typeof o.servedProvider === 'string' ? o.servedProvider : null),
    servedModel: ctx.servedModel ?? (typeof o.servedModel === 'string' ? o.servedModel : null),
  };
}

export { asString, asStringList };
