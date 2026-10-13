import { SkillItem, SkillCategory, SkillLevel } from '../types/skills';
import { DEFAULT_AI_SKILLS } from '../data/defaultSkills';
import { ApiKeyRecord } from '../types';
import { executeOrchestratedChat } from './orchestratorEngine';

const SKILLS_STORAGE_KEY = 'cockpit_ai_skills_v1';
const MAIN_INTERN_MODEL_KEY = 'cockpit_main_intern_model_v1';

export const DEFAULT_MAIN_INTERN_MODEL = 'openrouter/free';

/**
 * Charge la liste des compétences stockées localement
 */
export function getStoredSkills(): SkillItem[] {
  try {
    const raw = localStorage.getItem(SKILLS_STORAGE_KEY);
    if (!raw) {
      saveStoredSkills(DEFAULT_AI_SKILLS);
      return DEFAULT_AI_SKILLS;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    return DEFAULT_AI_SKILLS;
  } catch (err) {
    console.warn('[SkillsEngine] Erreur chargement compétences locales, repli par défaut :', err);
    return DEFAULT_AI_SKILLS;
  }
}

/**
 * Enregistre les compétences et déclenche l'événement de mise à jour
 */
export function saveStoredSkills(skills: SkillItem[]): void {
  try {
    localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(skills));
    window.dispatchEvent(new CustomEvent('cockpit_skills_updated', { detail: { skills } }));
  } catch (err) {
    console.error('[SkillsEngine] Impossible de sauvegarder les compétences :', err);
  }
}

/**
 * Récupère le modèle stagiaire principal configuré
 */
export function getMainInternModel(): string {
  try {
    return localStorage.getItem(MAIN_INTERN_MODEL_KEY) || DEFAULT_MAIN_INTERN_MODEL;
  } catch {
    return DEFAULT_MAIN_INTERN_MODEL;
  }
}

/**
 * Configure le modèle stagiaire principal
 */
export function setMainInternModel(modelId: string): void {
  try {
    localStorage.setItem(MAIN_INTERN_MODEL_KEY, modelId);
    window.dispatchEvent(new CustomEvent('cockpit_intern_model_changed', { detail: { modelId } }));
  } catch (err) {
    console.error('[SkillsEngine] Erreur enregistrement stagiaire principal :', err);
  }
}

/**
 * Active ou désactive une compétence
 */
export function toggleSkillActive(skillId: string): SkillItem[] {
  const current = getStoredSkills();
  const updated = current.map((s) => (s.id === skillId ? { ...s, isActive: !s.isActive } : s));
  saveStoredSkills(updated);
  return updated;
}

/**
 * Supprime une compétence
 */
export function deleteSkill(skillId: string): SkillItem[] {
  const current = getStoredSkills();
  const updated = current.filter((s) => s.id !== skillId);
  saveStoredSkills(updated);
  return updated;
}

/**
 * Ajoute ou met à jour une compétence
 */
export function upsertSkill(skill: SkillItem): SkillItem[] {
  const current = getStoredSkills();
  const index = current.findIndex((s) => s.id === skill.id);
  let updated: SkillItem[];
  if (index >= 0) {
    updated = [...current];
    updated[index] = { ...skill, updatedAt: new Date().toISOString() };
  } else {
    updated = [{ ...skill, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, ...current];
  }
  saveStoredSkills(updated);
  return updated;
}

/**
 * Génère le bloc d'instructions de compétences à injecter dans le prompt système
 * pour que n'importe quel modèle stagiaire applique les compétences actives.
 */
export function getActiveSkillsPromptInstruction(skills?: SkillItem[]): string {
  const allSkills = skills || getStoredSkills();
  const activeSkills = allSkills.filter((s) => s.isActive);
  if (activeSkills.length === 0) return '';

  const skillsBlock = activeSkills
    .map((s, idx) => {
      const rulesList = s.rules.map((r) => `  - ${r}`).join('\n');
      const workflowList = s.workflow.map((w) => `  - ${w}`).join('\n');
      const pitfallsList = s.pitfallsToAvoid.map((p) => `  - ${p}`).join('\n');

      return `### Compétence ${idx + 1} : ${s.title} [Niveau: ${s.level.toUpperCase()} | Domaine: ${s.category}]
Description : ${s.description}
Règles d'or incontournables :
${rulesList}
Procédure pas-à-pas à respecter :
${workflowList}
Erreurs et pièges à bannir :
${pitfallsList}`;
    })
    .join('\n\n');

  return `\n\n════════════════════════════════════════════════════════════════════════
🎓 ACADÉMIE DES COMPÉTENCES IA — COMPÉTENCES OPÉRATIONNELLES EN VIGUEUR
════════════════════════════════════════════════════════════════════════
L'utilisateur a activé ${activeSkills.length} compétence(s) opérationnelle(s) pour cette tâche.
Tu DOIS rigoureusement appliquer ces compétences, leurs règles d'or et leurs procédures dans ta réponse :

${skillsBlock}
════════════════════════════════════════════════════════════════════════\n`;
}

/**
 * Apprentissage Naturel : Transforme une description en langage naturel en une compétence structurée
 */
export async function teachSkillNaturally(
  description: string,
  apiKeys: ApiKeyRecord[],
  userEmail?: string
): Promise<SkillItem> {
  const prompt = `Tu es le Directeur Pédagogique de l'Académie des Compétences IA.
Un utilisateur souhaite formaliser une compétence pour ses modèles IA (stagiaires) afin qu'elle soit facilement réutilisée et partagée dans toute son organisation.

Voici ce que l'utilisateur souhaite enseigner :
"""
${description}
"""

Génère une compétence opérationnelle complète au format JSON STRICT.
Le JSON doit OBLIGATOIREMENT respecter ce schéma exact :
{
  "title": "Nom clair et vendeur de la compétence (ex: 'Rédacteur Copywriting LinkedIn')",
  "category": "code" | "redaction" | "business" | "analyse" | "support" | "design" | "securite" | "general",
  "level": "junior" | "intermédiaire" | "senior" | "expert",
  "icon": "un emoji adapté (ex: ⚡, ✍️, 📈, 🛡️, 🎨, 🔍)",
  "description": "Résumé concis en 1 ou 2 phrases du savoir-faire",
  "rules": ["Règle d'or 1", "Règle d'or 2", "Règle d'or 3", "Règle d'or 4"],
  "workflow": ["Étape 1...", "Étape 2...", "Étape 3...", "Étape 4..."],
  "pitfallsToAvoid": ["Piège 1 à éviter", "Piège 2 à éviter"],
  "suggestedInternModel": "openrouter/free" ou "groq/llama-3.3-70b-versatile" ou "gemini-2.5-flash",
  "costEfficiency": "Estimation scannable de l'économie réalisée (ex: 'Économise 98% vs Claude')",
  "tags": ["tag1", "tag2", "tag3"]
}

RÉPONDS UNIQUEMENT PAR LE BLOC JSON SANS TEXTE AUTOUR.`;

  try {
    const res = await executeOrchestratedChat({
      messages: [{ id: `skill-teach-${Date.now()}`, role: 'user', content: prompt, timestamp: new Date().toISOString() }],
      selectedModel: 'openrouter/free',
      apiKeys,
      userEmail,
    });

    const parsed = extractJsonFromAiResponse(res.text);
    const now = new Date().toISOString();
    const id = `skill-custom-${Date.now()}`;
    const slug = (parsed.title || 'competence')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-');

    return {
      id,
      slug,
      title: parsed.title || 'Nouvelle Compétence IA',
      category: validateCategory(parsed.category),
      level: validateLevel(parsed.level),
      icon: parsed.icon || '🎓',
      description: parsed.description || description,
      learnedNaturally: true,
      sourceContext: `Apprentissage guidé à partir de la consigne : "${description.slice(0, 100)}..."`,
      rules: Array.isArray(parsed.rules) && parsed.rules.length > 0 ? parsed.rules : ['Fournir un résultat précis et concis.'],
      workflow: Array.isArray(parsed.workflow) && parsed.workflow.length > 0 ? parsed.workflow : ['Analyser la demande.', 'Produire la réponse conforme.'],
      pitfallsToAvoid: Array.isArray(parsed.pitfallsToAvoid) ? parsed.pitfallsToAvoid : ['Éviter le jargon inutile.'],
      suggestedInternModel: parsed.suggestedInternModel || 'openrouter/free',
      costEfficiency: parsed.costEfficiency || 'Délégué au stagiaire gratuit',
      isActive: true,
      createdAt: now,
      updatedAt: now,
      tags: Array.isArray(parsed.tags) ? parsed.tags : ['auto-appris'],
      usageCount: 0,
    };
  } catch (err: any) {
    console.warn('[SkillsEngine] Erreur formulation IA, repli heuristique local :', err);
    // Repli de sécurité 100% robuste sans crash
    const now = new Date().toISOString();
    return {
      id: `skill-custom-${Date.now()}`,
      slug: 'competence-apprise',
      title: description.slice(0, 40) || 'Compétence Apprise',
      category: 'general',
      level: 'intermédiaire',
      icon: '🎓',
      description: description,
      learnedNaturally: true,
      rules: ['Appliquer scrupuleusement la consigne utilisateur.', 'Vérifier la cohérence de chaque étape.'],
      workflow: ['Comprendre le contexte.', 'Formuler la solution opérationnelle.'],
      pitfallsToAvoid: ['Ne pas inventer d’informations factices.'],
      suggestedInternModel: 'openrouter/free',
      costEfficiency: 'Délégué au stagiaire OpenRouter Free',
      isActive: true,
      createdAt: now,
      updatedAt: now,
      tags: ['auto-appris'],
      usageCount: 0,
    };
  }
}

/**
 * Extraction Naturelle depuis une conversation : Détecte un savoir-faire réussi et en tire une compétence
 */
export async function extractSkillFromConversation(
  conversationSnippet: string,
  apiKeys: ApiKeyRecord[],
  userEmail?: string
): Promise<SkillItem> {
  const prompt = `Tu es un observateur d'excellence dans un atelier de travail collaboratif entre un humain et des IA.
L'extrait de conversation suivant a produit une excellente méthode, une procédure rigoureuse ou un résultat remarquable :

"""
${conversationSnippet.slice(0, 4000)}
"""

Ta mission : Extraire le savoir-faire implicite de cet échange sous forme d'une compétence formalisée que d'autres modèles IA (stagiaires économiques) pourront immédiatement répliquer à moindre coût.

RÉPONDS STRICTEMENT PAR UN OBJET JSON CONFORME :
{
  "title": "Nom évocateur de la compétence",
  "category": "code" | "redaction" | "business" | "analyse" | "support" | "design" | "securite" | "general",
  "level": "junior" | "intermédiaire" | "senior" | "expert",
  "icon": "emoji adapté",
  "description": "En quoi consiste ce savoir-faire extrait de l'échange",
  "rules": ["Règle clé 1", "Règle clé 2", "Règle clé 3"],
  "workflow": ["Étape 1...", "Étape 2...", "Étape 3..."],
  "pitfallsToAvoid": ["Erreur observée ou piège classique"],
  "suggestedInternModel": "openrouter/free" ou "groq/llama-3.3-70b-versatile",
  "costEfficiency": "ex: 'Permet à un stagiaire gratuit de répliquer ce travail senior'",
  "tags": ["tag1", "tag2"]
}`;

  const res = await executeOrchestratedChat({
    messages: [{ id: `skill-extract-${Date.now()}`, role: 'user', content: prompt, timestamp: new Date().toISOString() }],
    selectedModel: 'openrouter/free',
    apiKeys,
    userEmail,
  });

  const parsed = extractJsonFromAiResponse(res.text);
  const now = new Date().toISOString();
  return {
    id: `skill-extracted-${Date.now()}`,
    slug: (parsed.title || 'competence-extraite')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-'),
    title: parsed.title || 'Savoir-Faire Extrait de Conversation',
    category: validateCategory(parsed.category),
    level: validateLevel(parsed.level),
    icon: parsed.icon || '✨',
    description: parsed.description || 'Compétence extraite d’un échange réussi.',
    learnedNaturally: true,
    sourceContext: `Extrait de la conversation :\n"${conversationSnippet.slice(0, 200)}..."`,
    rules: Array.isArray(parsed.rules) && parsed.rules.length > 0 ? parsed.rules : ['Appliquer le pattern de réponse observé.'],
    workflow: Array.isArray(parsed.workflow) && parsed.workflow.length > 0 ? parsed.workflow : ['Étape 1', 'Étape 2'],
    pitfallsToAvoid: Array.isArray(parsed.pitfallsToAvoid) ? parsed.pitfallsToAvoid : [],
    suggestedInternModel: parsed.suggestedInternModel || 'openrouter/free',
    costEfficiency: parsed.costEfficiency || 'Exécuté par stagiaire gratuit',
    isActive: true,
    createdAt: now,
    updatedAt: now,
    tags: Array.isArray(parsed.tags) ? parsed.tags : ['extrait-chat'],
    usageCount: 0,
  };
}

/**
 * Export JSON pour partager les compétences avec d'autres stagiaires ou coéquipiers
 */
export function exportSkillsToJson(): string {
  const skills = getStoredSkills();
  return JSON.stringify({ version: '1.0', exportDate: new Date().toISOString(), skills }, null, 2);
}

/**
 * Import JSON pour intégrer de nouvelles compétences partagées
 */
export function importSkillsFromJson(jsonStr: string): { importedCount: number; errors: string[] } {
  try {
    const data = JSON.parse(jsonStr);
    const list: SkillItem[] = Array.isArray(data) ? data : Array.isArray(data.skills) ? data.skills : [];
    if (list.length === 0) {
      return { importedCount: 0, errors: ['Aucune compétence valide détectée dans le fichier JSON.'] };
    }

    const current = getStoredSkills();
    const map = new Map<string, SkillItem>();
    current.forEach((s) => map.set(s.id, s));

    let count = 0;
    list.forEach((item) => {
      if (item && item.title) {
        const id = item.id || `skill-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        map.set(id, { ...item, id, updatedAt: new Date().toISOString() });
        count++;
      }
    });

    const updated = Array.from(map.values());
    saveStoredSkills(updated);
    return { importedCount: count, errors: [] };
  } catch (err: any) {
    return { importedCount: 0, errors: [err.message || 'Format JSON invalide.'] };
  }
}

// Helpers internes
function extractJsonFromAiResponse(raw: string): any {
  try {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      return JSON.parse(match[0]);
    }
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function validateCategory(cat: string): SkillCategory {
  const allowed: SkillCategory[] = ['code', 'redaction', 'business', 'analyse', 'support', 'design', 'securite', 'general'];
  return allowed.includes(cat as SkillCategory) ? (cat as SkillCategory) : 'general';
}

function validateLevel(lvl: string): SkillLevel {
  const allowed: SkillLevel[] = ['junior', 'intermédiaire', 'senior', 'expert'];
  return allowed.includes(lvl as SkillLevel) ? (lvl as SkillLevel) : 'senior';
}
