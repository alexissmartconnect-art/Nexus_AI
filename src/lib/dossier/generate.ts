/**
 * Dossier Renseignement — génération structurée via le moteur d'orchestration existant.
 *
 * Aucune clé API n'est manipulée ici : on passe par executeOrchestratedChat,
 * qui résout les clés du Coffre / du navigateur / du serveur, la cascade
 * fournisseur et les plafonds. La réponse est un JSON strict, normalisé ici
 * (clamp des scores, tri des catégories, comptage de mots) pour ne jamais
 * casser l'UI même si le modèle dérape.
 */

import { executeOrchestratedChat } from '../orchestratorEngine';
import type { ApiKeyRecord } from '../../types';
import { buildDossierSystemInstruction, buildDossierUserPrompt, VOICEOFF_MAX_WORDS, VOICEOFF_MIN_WORDS } from './constants';
import type { ControversyEntry, DossierApiSlots, DossierData, LegalPartition, SkillGauge } from './types';

/** Compte les mots d'un texte (français, apostrophes incluses). */
export function countWords(text: string): number {
  const t = (text || '').trim();
  if (!t) return 0;
  return t.split(/\s+/).filter(Boolean).length;
}

/** Extrait le premier bloc JSON équilibré d'un texte (tolère backticks et préambule). */
export function extractJsonObject(raw: string): string | null {
  if (!raw) return null;
  let s = raw.trim();
  // Retire les fences markdown éventuelles.
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const start = s.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inString) {
      if (escape) { escape = false; continue; }
      if (ch === '\\') { escape = true; continue; }
      if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

const asString = (v: unknown, fallback = ''): string =>
  typeof v === 'string' && v.trim() ? v.trim() : fallback;

const asStringArray = (v: unknown, max: number, fallback: string[] = []): string[] =>
  Array.isArray(v) ? v.map((x) => asString(x)).filter(Boolean).slice(0, max) : fallback;

const asNumberOrNull = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v.replace(',', '.')) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

const clampScore = (v: unknown): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
  if (!Number.isFinite(n)) return 50;
  return Math.max(1, Math.min(100, Math.round(n)));
};

const asEntry = (v: unknown): ControversyEntry | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const title = asString(o.title);
  if (!title) return null;
  return {
    title,
    detail: asString(o.detail, 'Détail non précisé publiquement.'),
    nuance: asString(o.nuance) || undefined,
  };
};

const asEntryArray = (v: unknown): ControversyEntry[] =>
  Array.isArray(v) ? v.map(asEntry).filter((e): e is ControversyEntry => Boolean(e)) : [];

const asSkill = (v: unknown): SkillGauge | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const name = asString(o.name);
  if (!name) return null;
  return { name, score: clampScore(o.score), impact: asString(o.impact, 'Impact non documenté.') };
};

/** Normalise le JSON brut du modèle en DossierData sûr pour l'UI. */
export function normalizeDossierJson(raw: unknown, personName: string): DossierData {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const bio = (o.biometrics ?? {}) as Record<string, any>;
  const psy = (o.psychology ?? {}) as Record<string, any>;
  const legal = (o.legal ?? {}) as Partial<LegalPartition>;
  const vo = (o.voiceOff ?? {}) as Record<string, any>;
  const beats = (vo.beats ?? {}) as Record<string, any>;

  const entityTypeRaw = asString(o.entityType, 'real').toLowerCase();
  const entityType: DossierData['entityType'] = entityTypeRaw.startsWith('fic') ? 'fictional' : 'real';
  const fictional = entityType === 'fictional';

  const weightKindRaw = asString(bio.weightKind, 'inconnu').toLowerCase();
  const weightKind: DossierData['biometrics']['weightKind'] =
    weightKindRaw.startsWith('offi') ? 'officiel' : weightKindRaw.startsWith('est') ? 'estimé' : 'inconnu';

  const skills = Array.isArray(o.skills)
    ? o.skills.map(asSkill).filter((s): s is SkillGauge => Boolean(s)).slice(0, 4)
    : [];
  while (skills.length < 4) {
    skills.push({ name: `Compétence ${skills.length + 1}`, score: 50, impact: 'Donnée non documentée.' });
  }

  const script = asString(vo.script);
  let beatFace = asString(beats.face);
  let beatProfile = asString(beats.profile);
  let beatBack = asString(beats.back);
  let beatTop = asString(beats.top);
  // Découpe de secours : si les beats sont absents, on segmente le script en 4 parts égales.
  if (!beatFace || !beatProfile || !beatBack || !beatTop) {
    const words = script.split(/\s+/).filter(Boolean);
    const quarter = Math.max(1, Math.floor(words.length / 4));
    const part = (i: number) => words.slice(i * quarter, i === 3 ? undefined : (i + 1) * quarter).join(' ');
    beatFace = beatFace || part(0);
    beatProfile = beatProfile || part(1);
    beatBack = beatBack || part(2);
    beatTop = beatTop || part(3);
  }

  return {
    entityType,
    fullName: asString(o.fullName, personName.trim()),
    title: asString(o.title, 'Personnalité analysée'),
    identityLine: asString(o.identityLine, `${asString(o.era, 'Époque inconnue')} · ${asString(o.nationality, 'Nationalité inconnue')} · ${asString(o.domain, 'Domaine inconnu')}`),
    era: asString(o.era, 'Époque inconnue'),
    nationality: asString(o.nationality, 'Nationalité inconnue'),
    domain: asString(o.domain, 'Domaine inconnu'),
    summary: asString(o.summary, 'Résumé indisponible — relancez la génération avec un moteur plus robuste (Configuration API).'),
    objectivityNote: asString(o.objectivityNote, 'Synthèse de sources publiques (biographies, archives, décisions de justice). Vérifiez les points sensibles auprès des sources primaires.'),
    biometrics: {
      heightCm: asNumberOrNull(bio.heightCm),
      weightKg: asNumberOrNull(bio.weightKg),
      weightKind,
      build: asString(bio.build, 'Non mesurée publiquement'),
      posture: asString(bio.posture, 'Non observée publiquement'),
      distinctiveSigns: asString(bio.distinctiveSigns, 'Aucun connu publiquement'),
      measurementContext: asString(bio.measurementContext, 'Contexte de mensuration non précisé'),
    },
    psychology: {
      dominantProfile: asString(psy.dominantProfile, 'Profil indéterminé'),
      philosophicalCurrent: asString(psy.philosophicalCurrent, '—'),
      translationInActs: asString(psy.translationInActs, 'Traduction dans les actes non documentée.'),
      temperament: asStringArray(psy.temperament, 5),
      motivators: asStringArray(psy.motivators, 4),
    },
    skills,
    strengths: asStringArray(o.strengths, 3, ['Données insuffisantes']),
    weaknesses: asStringArray(o.weaknesses, 3, ['Données insuffisantes']),
    accomplishments: Array.isArray(o.accomplishments)
      ? o.accomplishments
          .map((a: unknown) => {
            if (!a || typeof a !== 'object') return null;
            const ao = a as Record<string, unknown>;
            const label = asString(ao.label);
            if (!label) return null;
            return { label, metric: asString(ao.metric) || undefined, year: asString(ao.year) || undefined };
          })
          .filter((a): a is NonNullable<typeof a> => Boolean(a))
          .slice(0, 6)
      : [],
    legal: fictional
      ? { proven: [], ongoing: [], unproven: [] } // personnage fictif : pas d'allégations juridiques
      : {
          proven: asEntryArray(legal.proven),
          ongoing: asEntryArray(legal.ongoing),
          unproven: asEntryArray(legal.unproven),
        },
    voiceOff: {
      script,
      beats: { face: beatFace, profile: beatProfile, back: beatBack, top: beatTop },
    },
    generatedAt: new Date().toISOString(),
    generatedBy: 'auto',
  };
}

/** Résout le modèle effectif selon le slot (préfixe fournisseur si nécessaire). */
export function resolveTextModel(slots: DossierApiSlots): string {
  const m = (slots.text.model || '').trim();
  if (!m) return 'agnes/agnes-3.0-flash';
  if (slots.text.engine === 'agnes' && !m.startsWith('agnes/')) return `agnes/${m}`;
  if (slots.text.engine === 'groq' && !m.startsWith('groq/')) return `groq/${m}`;
  return m; // gemini: identifiant brut ; openrouter: préfixe fournisseur tel que saisi
}

export interface GenerateDossierResult {
  dossier: DossierData;
  modelUsed: string;
  truncatedWarning: string | null;
}

/**
 * Génère le dossier. Lève une Error lisible si le moteur échoue — l'UI affiche
 * alors l'erreur réelle (clé, quota, réseau), jamais un faux dossier.
 */
export async function generateDossier(
  personName: string,
  slots: DossierApiSlots,
  apiKeys: ApiKeyRecord[],
  signal?: AbortSignal,
): Promise<GenerateDossierResult> {
  const name = personName.trim();
  if (!name) throw new Error("Entrez un nom de personnalité (ex : Alan Turing, Marie Curie, Winston Churchill).");

  const selectedModel = resolveTextModel(slots);

  const result = await executeOrchestratedChat({
    messages: [
      { id: 'dossier-gen', role: 'user', content: buildDossierUserPrompt(name), timestamp: new Date().toISOString() },
    ],
    selectedModel,
    apiKeys,
    systemInstruction: buildDossierSystemInstruction(),
    webSearch: slots.text.webSearch || undefined,
    suppressMcpTools: true,
    signal,
  });

  const rawText = result?.text ?? '';
  const jsonText = extractJsonObject(rawText);
  if (!jsonText) {
    throw new Error("Le modèle n'a pas renvoyé de JSON exploitable. Réessayez ou changez de moteur dans Configuration API.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('JSON du modèle invalide (parse impossible). Réessayez ou changez de moteur dans Configuration API.');
  }

  const dossier = normalizeDossierJson(parsed, name);
  dossier.generatedBy = result.model || selectedModel;

  const words = countWords(dossier.voiceOff.script);
  const truncatedWarning =
    words > 0 && (words < VOICEOFF_MIN_WORDS || words > VOICEOFF_MAX_WORDS)
      ? `Script voix off : ${words} mots (cible ${VOICEOFF_MIN_WORDS}–${VOICEOFF_MAX_WORDS}).`
      : null;

  return { dossier, modelUsed: dossier.generatedBy, truncatedWarning };
}
