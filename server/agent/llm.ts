/**
 * Pont entre le mini-agent et l'orchestrateur existant : UNIQUEMENT les clés personnelles de l'utilisateur
 * (serverKeys vide), UNIQUEMENT le palier gratuit (freeOnly), quota rattaché à l'uid.
 */
import { runOrchestrated, type OrchestratorDeps } from '../ai/orchestrator';
import type { ProviderId } from '../ai/types';
import type { AgentLlm } from './types';

export const TEXT_PROVIDERS = ['openrouter', 'gemini', 'groq', 'mistral', 'qwen', 'agnes'] as const;

export function hasTextKey(apiKeys: Record<string, string>): boolean {
  return TEXT_PROVIDERS.some((p) => typeof apiKeys[p] === 'string' && apiKeys[p].trim().length > 0);
}

export function createOrchestratorLlm(input: {
  uid: string;
  apiKeys: Record<string, string>;
  deps: Omit<OrchestratorDeps, 'serverKeys'>;
  cloudflareAccountId?: string;
}): AgentLlm {
  const deps: OrchestratorDeps = { ...input.deps, serverKeys: {}, cloudflareAccountId: input.cloudflareAccountId };
  return async (req) => {
    const out = await runOrchestrated(
      {
        messages: req.messages,
        systemInstruction: req.system,
        strategy: 'BALANCED',
        temperature: req.temperature ?? 0.2,
        maxOutputTokens: req.maxOutputTokens ?? 1800,
        apiKeys: input.apiKeys as Partial<Record<ProviderId, string>>,
        subject: `uid:${input.uid}`,
        // Gratuit par défaut. Un modèle payant n'est tenté que s'il est explicitement épinglé par le runner
        // (rôle de duo/trio, confirmation utilisateur + plafonds déjà validés) et alors SEUL ce modèle est essayé.
        freeOnly: !req.pin?.paid,
        ...(req.pin ? { provider: req.pin.provider as ProviderId, ...(req.pin.model ? { model: req.pin.model } : {}), ...(req.pin.paid ? { pinnedOnly: true } : {}) } : {}),
        excludeCandidates: req.exclude as Array<{ provider: ProviderId; model: string }> | undefined,
      },
      deps,
    );
    return { text: out.text, provider: out.provider, model: out.model, tier: out.tier, costEur: out.costEur ?? null };
  };
}
