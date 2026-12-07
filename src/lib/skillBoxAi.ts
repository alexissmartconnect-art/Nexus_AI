/**
 * Génération de la consigne d'un skill : cascade gratuite d'abord (choix automatique, jamais un modèle payant imposé).
 * Les secrets sont masqués AVANT l'envoi et APRÈS la réponse. Sans IA disponible (ou réponse inutilisable),
 * on garde le brouillon brut : la demande d'origine, éditable.
 */
import type { ApiKeyRecord } from '../types';
import { parseLooseJson } from './looseJson';
import { buildFallbackDraft, buildSkillGenerationPrompt, parseGeneratedSkill, type SkillDraft, type SkillDraftInput } from './skillBoxCore';

export type RunText = (args: { system: string; user: string; signal?: AbortSignal }) => Promise<string>;

export async function defaultRunText(apiKeys: ApiKeyRecord[], args: { system: string; user: string; signal?: AbortSignal }): Promise<string> {
  const { executeOrchestratedChat } = await import('./orchestratorEngine');
  const result = await executeOrchestratedChat({
    messages: [{ id: 'skill-draft', role: 'user', content: args.user, timestamp: new Date().toISOString() }],
    selectedModel: 'auto',
    explicitChoice: false,
    apiKeys,
    systemInstruction: args.system,
    signal: args.signal,
    suppressMcpTools: true,
  });
  return String(result.text ?? '');
}

export interface SkillDraftResult { draft: SkillDraft; usedAi: boolean; note?: string }

export async function generateSkillDraft(input: SkillDraftInput, run: RunText, signal?: AbortSignal): Promise<SkillDraftResult> {
  const fallback = buildFallbackDraft(input);
  const prompt = buildSkillGenerationPrompt(input);
  try {
    const text = await run({ system: prompt.system, user: prompt.user, signal });
    const parsed = parseGeneratedSkill(parseLooseJson(text), fallback);
    if (parsed) return { draft: parsed, usedAi: true };
    return { draft: fallback, usedAi: false, note: 'Réponse de l’IA inutilisable : la fiche reprend ta demande.' };
  } catch (err) {
    if (signal?.aborted) return { draft: fallback, usedAi: false };
    return { draft: fallback, usedAi: false, note: 'Aucune IA disponible pour le moment : la fiche reprend ta demande, tu peux la modifier.' };
  }
}
