/**
 * « Mes méthodes » : création assistée par IA, import / export, tests.
 * Le stockage (par compte), la normalisation et le bloc ajouté au chat sont dans `skillsStorage.ts`.
 *
 * Tous les appels IA passent par `executeOrchestratedChat` : gratuit d'abord, et tout palier payant
 * déclenche l'alerte de coût existante (`costGuardClient`) — rien n'est dépensé sans accord explicite.
 */
import { liveModelLabel } from './liveModelLabels';
import type { SkillCategory, SkillItem, SkillLevel } from '../types/skills';
import type { ApiKeyRecord } from '../types';
import { executeOrchestratedChat } from './orchestratorEngine';
import { GEMINI_FLASH, GEMINI_FLASH_LITE, GROQ_GPT_OSS_120B, GROQ_GPT_OSS_20B, redirectDeadModel } from './modelDefaults';
import {
  DEFAULT_MAIN_INTERN_MODEL,
  buildSingleSkillText,
  normalizeSkill,
  normalizeSkills,
  readInternModel,
  readSkills,
  writeInternModel,
  writeSkills,
} from './skillsStorage';

export * from './skillsStorage';

// ───────────────────────── Modèles proposés (vrais identifiants du catalogue) ─────────────────────────

export interface InternModelOption {
  id: string;
  label: string;
  hint: string;
}

const MODEL_LABELS: Record<string, { label: string; hint: string }> = {
  [DEFAULT_MAIN_INTERN_MODEL]: { label: 'OpenRouter gratuit', hint: 'Choisit tout seul un modèle gratuit disponible.' },
  [GEMINI_FLASH]: { label: 'Gemini 3.8 Flash', hint: 'Google, quota gratuit (clé Gemini).' },
  [GEMINI_FLASH_LITE]: { label: 'Gemini 3.5 Flash Lite', hint: 'Google, plus léger, quota gratuit (clé Gemini).' },
  [`groq/${GROQ_GPT_OSS_120B}`]: { label: 'GPT-OSS 120B (Groq)', hint: 'Très rapide, quota gratuit (clé Groq).' },
  [`groq/${GROQ_GPT_OSS_20B}`]: { label: 'GPT-OSS 20B (Groq)', hint: 'Très rapide et léger, quota gratuit (clé Groq).' },
};

/** Liste du sélecteur : uniquement des modèles réels et gratuits, avec leur vrai nom. */
export function getInternModelOptions(): InternModelOption[] {
  return Object.entries(MODEL_LABELS).map(([id, v]) => ({ id, ...v, label: liveModelLabel(id, v.label) }));
}

/** Nom lisible d'un modèle ; un identifiant inconnu est affiché tel quel (jamais un faux nom). */
export function internModelLabel(modelId: string): string {
  const id = redirectDeadModel(modelId) || modelId;
  return liveModelLabel(id, MODEL_LABELS[id]?.label ?? MODEL_LABELS[modelId]?.label ?? modelId);
}

// ───────────────────────── API par compte (garde l'ancien vocabulaire pour les appelants) ─────────────────────────

export function getStoredSkills(uid: string | null | undefined): SkillItem[] {
  return readSkills(uid);
}

export function saveStoredSkills(uid: string | null | undefined, skills: SkillItem[]): boolean {
  return writeSkills(uid, skills);
}

export function getMainInternModel(uid: string | null | undefined): string {
  return readInternModel(uid);
}

export function setMainInternModel(uid: string | null | undefined, modelId: string): boolean {
  return writeInternModel(uid, modelId);
}

export function toggleSkillActive(uid: string | null | undefined, skillId: string): SkillItem[] {
  const updated = readSkills(uid).map((s) => (s.id === skillId ? { ...s, isActive: !s.isActive } : s));
  writeSkills(uid, updated);
  return updated;
}

export function deleteSkill(uid: string | null | undefined, skillId: string): SkillItem[] {
  const updated = readSkills(uid).filter((s) => s.id !== skillId);
  writeSkills(uid, updated);
  return updated;
}

export function upsertSkill(uid: string | null | undefined, skill: SkillItem): SkillItem[] {
  const clean = normalizeSkill(skill);
  const current = readSkills(uid);
  if (!clean) return current;
  const now = new Date().toISOString();
  const index = current.findIndex((s) => s.id === clean.id);
  let updated: SkillItem[];
  if (index >= 0) {
    updated = [...current];
    updated[index] = { ...clean, updatedAt: now };
  } else {
    updated = [{ ...clean, createdAt: now, updatedAt: now }, ...current];
  }
  writeSkills(uid, updated);
  return updated;
}

// ───────────────────────── Messages d'erreur clairs ─────────────────────────

export type AcademyErrorKind = 'aborted' | 'paid_refused' | 'zero_retention' | 'quota' | 'key' | 'network' | 'unusable' | 'unknown';

export interface ExplainedError {
  kind: AcademyErrorKind;
  message: string;
}

/**
 * Transforme l'erreur technique de la cascade (« Aucun fournisseur IA n'a pu répondre… [openrouter/free]: … »)
 * en phrase française avec la marche à suivre. Pas de détail technique brut, pas de « 502 ».
 */
export function explainAcademyError(err: unknown): ExplainedError {
  const raw = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? '');
  const text = raw.toLowerCase();
  if (err instanceof Error && err.name === 'AbortError') {
    return { kind: 'aborted', message: 'Opération interrompue.' };
  }
  if (/rien n.a été facturé|génération annulée|paid_confirmation|palier payant|costrefused/i.test(raw)) {
    return {
      kind: 'paid_refused',
      message: 'Aucun modèle gratuit n’a pu répondre, et le modèle payant a été refusé : rien n’a été facturé. Réessaie dans un instant, ou ajoute une clé gratuite (Gemini ou Groq) dans le coffre de clés.',
    };
  }
  if (/data policy|data_collection|zero.?retention|zdr|rétention|retention|no endpoints found/i.test(raw)) {
    return {
      kind: 'zero_retention',
      message: 'Sans clé personnelle, seuls des modèles gratuits sont disponibles, et ils ne garantissent pas la « rétention zéro » exigée pour protéger tes données : rien n’a été envoyé. Ajoute ta propre clé gratuite (Gemini ou Groq) dans le coffre de clés : elle est acceptée.',
    };
  }
  if (/429|quota|rate.?limit|saturé|limités? pour le moment|too many/i.test(text)) {
    return {
      kind: 'quota',
      message: 'Les modèles gratuits sont saturés pour le moment. Réessaie dans une minute, ou ajoute ta propre clé gratuite (Gemini ou Groq) dans le coffre de clés.',
    };
  }
  if (/401|403|api key|clé|unauthor|invalid.*key|non configur|missing.*key|forbidden/i.test(text)) {
    return {
      kind: 'key',
      message: 'Aucune clé valide n’a répondu. Vérifie tes clés dans le coffre de clés (une clé Gemini ou Groq gratuite suffit).',
    };
  }
  if (/failed to fetch|networkerror|réponse non json|unexpected end of json|délai|timeout|timed out|econn|fetch failed/i.test(text)) {
    return {
      kind: 'network',
      message: 'Le serveur n’a pas répondu. Vérifie ta connexion puis réessaie dans un instant. Rien n’a été facturé.',
    };
  }
  if (/pas exploitable/i.test(text) && !/aucun fournisseur/i.test(text)) {
    return { kind: 'unusable', message: err instanceof Error ? err.message : 'La réponse du modèle n’était pas exploitable.' };
  }
  return {
    kind: 'unknown',
    message: 'Aucun modèle n’a pu répondre pour le moment. Rien n’a été facturé. Réessaie dans un instant ; si ça continue, vérifie tes clés dans le coffre de clés.',
  };
}

// ───────────────────────── Création assistée (gratuit d'abord) ─────────────────────────

function extractJsonFromAiResponse(raw: string): Record<string, unknown> | null {
  const attempts: string[] = [];
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) attempts.push(fenced[1]);
  const braces = raw.match(/\{[\s\S]*\}/);
  if (braces) attempts.push(braces[0]);
  attempts.push(raw);
  for (const a of attempts) {
    try {
      const parsed = JSON.parse(a);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      /* essai suivant */
    }
  }
  return null;
}

const SCHEMA = `{
  "title": "Nom court et clair de la méthode",
  "category": "code" | "redaction" | "business" | "analyse" | "support" | "design" | "securite" | "general",
  "level": "junior" | "intermédiaire" | "senior" | "expert",
  "icon": "un emoji adapté",
  "description": "Résumé en 1 ou 2 phrases",
  "rules": ["Règle 1", "Règle 2", "Règle 3"],
  "workflow": ["Étape 1", "Étape 2", "Étape 3"],
  "pitfallsToAvoid": ["Piège 1", "Piège 2"],
  "tags": ["mot-clé 1", "mot-clé 2"]
}`;

function skillFromAi(parsed: Record<string, unknown> | null, fallbackModel: string, extra: Partial<SkillItem>): SkillItem {
  const now = new Date().toISOString();
  const candidate = {
    ...(parsed || {}),
    id: `skill-${extra.sourceContext ? 'extracted' : 'custom'}-${Date.now().toString(36)}`,
    learnedNaturally: true,
    suggestedInternModel: fallbackModel,
    isActive: false,
    createdAt: now,
    updatedAt: now,
    ...extra,
  };
  const skill = normalizeSkill(candidate, now);
  // Une réponse sans titre ou sans aucune règle ni étape n'est pas une méthode : on le dit au lieu d'en inventer une.
  if (!skill || (skill.rules.length === 0 && skill.workflow.length === 0)) {
    throw new Error('La réponse du modèle n’était pas exploitable (pas de règles ni d’étapes). Reformule ta demande ou réessaie.');
  }
  return skill;
}

/** Transforme une description libre en méthode structurée. Le modèle utilisé est celui choisi par l'utilisateur. */
export async function teachSkillNaturally(
  description: string,
  apiKeys: ApiKeyRecord[],
  userEmail?: string,
  modelId: string = DEFAULT_MAIN_INTERN_MODEL
): Promise<SkillItem> {
  const prompt = `Tu aides un utilisateur à écrire une « méthode » : une courte fiche de consignes qu'une IA suivra ensuite.

Ce que l'utilisateur veut obtenir :
"""
${description.slice(0, 4000)}
"""

Réponds UNIQUEMENT par un objet JSON strict, en français, de cette forme :
${SCHEMA}`;
  const res = await executeOrchestratedChat({
    messages: [{ id: `skill-teach-${Date.now()}`, role: 'user', content: prompt, timestamp: new Date().toISOString() }],
    selectedModel: modelId,
    apiKeys,
    userEmail,
  });
  const parsed = extractJsonFromAiResponse(res.text);
  if (parsed && typeof parsed.description !== 'string') parsed.description = description.slice(0, 300);
  return skillFromAi(parsed, modelId, {});
}

/** Extrait une méthode d'un échange collé par l'utilisateur. */
export async function extractSkillFromConversation(
  conversationSnippet: string,
  apiKeys: ApiKeyRecord[],
  userEmail?: string,
  modelId: string = DEFAULT_MAIN_INTERN_MODEL
): Promise<SkillItem> {
  const prompt = `Voici un échange entre un humain et une IA qui a bien fonctionné :

"""
${conversationSnippet.slice(0, 4000)}
"""

Extrais la méthode de travail qui a rendu cet échange réussi, pour qu'une IA puisse la reproduire.
Réponds UNIQUEMENT par un objet JSON strict, en français, de cette forme :
${SCHEMA}`;
  const res = await executeOrchestratedChat({
    messages: [{ id: `skill-extract-${Date.now()}`, role: 'user', content: prompt, timestamp: new Date().toISOString() }],
    selectedModel: modelId,
    apiKeys,
    userEmail,
  });
  return skillFromAi(extractJsonFromAiResponse(res.text), modelId, {
    sourceContext: `Extrait d'un échange : « ${conversationSnippet.slice(0, 160).replace(/\s+/g, ' ')}… »`,
  });
}

/** Test d'une méthode sur une tâche : la méthode est donnée en consigne, la réponse est celle du modèle choisi. */
export async function testSkill(
  skill: SkillItem,
  task: string,
  apiKeys: ApiKeyRecord[],
  userEmail?: string,
  modelId: string = DEFAULT_MAIN_INTERN_MODEL
): Promise<string> {
  const content = `Applique la méthode suivante.\n\n${buildSingleSkillText(skill)}\n\nTâche :\n${task.slice(0, 4000)}`;
  const res = await executeOrchestratedChat({
    messages: [{ id: `skill-test-${Date.now()}`, role: 'user', content, timestamp: new Date().toISOString() }],
    selectedModel: modelId,
    apiKeys,
    userEmail,
  });
  return res.text;
}

// ───────────────────────── Export / import ─────────────────────────

export function exportSkillsToJson(uid: string | null | undefined): string {
  return JSON.stringify({ version: '1.1', exportDate: new Date().toISOString(), skills: readSkills(uid) }, null, 2);
}

/** Import : tout est normalisé ; une méthode importée n'est JAMAIS active d'office (il faut l'activer soi-même). */
export function importSkillsFromJson(uid: string | null | undefined, jsonStr: string): { importedCount: number; errors: string[] } {
  if (!uid) return { importedCount: 0, errors: ['Connecte-toi pour importer des méthodes.'] };
  if (typeof jsonStr !== 'string' || jsonStr.length > 2_000_000) {
    return { importedCount: 0, errors: ['Fichier trop volumineux ou illisible.'] };
  }
  let data: unknown;
  try {
    data = JSON.parse(jsonStr);
  } catch {
    return { importedCount: 0, errors: ['Ce texte n’est pas un JSON valide.'] };
  }
  const imported = normalizeSkills(data).map((s) => ({ ...s, isActive: false, updatedAt: new Date().toISOString() }));
  if (imported.length === 0) {
    return { importedCount: 0, errors: ['Aucune méthode valide trouvée (chaque méthode doit avoir au moins un titre).'] };
  }
  const map = new Map<string, SkillItem>();
  readSkills(uid).forEach((s) => map.set(s.id, s));
  imported.forEach((s) => {
    const existing = map.get(s.id);
    map.set(s.id, existing ? { ...s, isActive: existing.isActive } : s);
  });
  if (!writeSkills(uid, Array.from(map.values()))) {
    return { importedCount: 0, errors: ['Enregistrement impossible (espace de stockage plein ou indisponible).'] };
  }
  return { importedCount: imported.length, errors: [] };
}

export type { SkillCategory, SkillLevel };
