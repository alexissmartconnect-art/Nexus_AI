import {
  Message,
  Attachment,
  ApiKeyRecord,
  ChatTeamMember,
  ChatExecutionMode,
  MessageMultiResponse,
} from '../types';
import { executeOrchestratedChat, OrchestratorResult, resolveRequestedRoute, runOnServer } from './orchestratorEngine';
import { isFreeReliableModel } from './freeModelPolicy';
import { PROVIDER_METADATA } from './pricing';
import { estimateLexicalAgreement } from './textAgreement';

export interface ChatTeamExecutionOptions {
  messages: Message[];
  teamMembers: ChatTeamMember[];
  apiKeys?: ApiKeyRecord[];
  attachments?: Attachment[];
  signal?: AbortSignal;
  userEmail?: string;
  onStepProgress?: (stepMsg: Message) => void;
}

export interface MentionParsingResult {
  hasMentions: boolean;
  targetMode?: ChatExecutionMode;
  targetModels?: string[];
  cleanPrompt: string;
}

type MemberRunOptions = Parameters<typeof executeOrchestratedChat>[0];

/** Modèle payant (Claude, GPT-4o, Codestral, DeepSeek…) : jamais appelé avant d'avoir essayé les gratuits. */
export function isPaidTeamModel(modelId: string): boolean {
  try {
    const route = resolveRequestedRoute(modelId);
    if (!route.provider || !route.model) return false;
    return !isFreeReliableModel(route.provider, route.model) && route.provider !== 'agnes';
  } catch {
    return false;
  }
}

/**
 * Membre d'équipe « gratuit d'abord » : un membre gratuit est appelé tel quel. Un membre payant (@claude, @gpt…)
 * passe d'abord par la cascade GRATUITE du serveur ; le modèle payant n'est proposé qu'à la fin, avec l'alerte
 * de coût (accord explicite, une alerte à la fois), même sur la clé de l'utilisateur.
 */
export async function runTeamMemberFreeFirst(opts: MemberRunOptions): Promise<OrchestratorResult> {
  const modelId = String(opts.selectedModel || '');
  if (!isPaidTeamModel(modelId)) return executeOrchestratedChat(opts);
  const base = {
    messages: opts.messages,
    systemInstruction: opts.systemInstruction,
    attachments: opts.attachments,
    apiKeys: opts.apiKeys,
    webSearch: Boolean(opts.webSearch || opts.enableWebSearch),
    signal: opts.signal,
    userEmail: opts.userEmail,
  };
  try {
    return await runOnServer({ ...base, freeOnly: true });
  } catch (err) {
    if (opts.signal?.aborted) throw err;
  }
  const route = resolveRequestedRoute(modelId);
  return runOnServer({ ...base, provider: route.provider, model: route.model, pinnedOnly: true, askBeforePaid: true, requireChosenKey: true });
}

/**
 * Detects mentions like @equipe, @avengers, @consensus, @gemini, @claude, @deepseek, @mistral, @groq in user prompt.
 */
export function parseChatMentions(text: string): MentionParsingResult {
  const lower = text.toLowerCase();
  let hasMentions = false;
  let targetMode: ChatExecutionMode | undefined;
  const targetModels: string[] = [];

  // @equipe-parallele / @lourd avant @equipe, sinon includes('@equipe') les capturerait.
  if (
    /@(?:projet-lourd|projetlourd|lourd|equipe-parallele|équipe-parallèle)(?![\p{L}\p{N}_-])/u.test(lower)
  ) {
    hasMentions = true;
    targetMode = 'heavy_team';
  } else if (lower.includes('@equipe') || lower.includes('@avengers') || lower.includes('@squad') || lower.includes('@relais')) {
    hasMentions = true;
    targetMode = 'squad_relay';
  } else if (lower.includes('@consensus') || lower.includes('@debat') || lower.includes('@conseil')) {
    hasMentions = true;
    targetMode = 'consensus';
  } else if (lower.includes('@arene') || lower.includes('@compare') || lower.includes('@versus')) {
    hasMentions = true;
    targetMode = 'arena_compare';
  }

  // Model-specific mentions
  if (lower.includes('@gemini')) targetModels.push('gemini-3.5-flash');
  if (lower.includes('@claude')) targetModels.push('openrouter/anthropic/claude-sonnet-4.5');
  if (lower.includes('@deepseek')) targetModels.push('openrouter/deepseek/deepseek-chat');
  if (lower.includes('@mistral') || lower.includes('@codestral')) targetModels.push('mistral/codestral-latest');
  if (lower.includes('@groq') || lower.includes('@llama')) targetModels.push('groq/openai/gpt-oss-120b');
  if (lower.includes('@openai') || lower.includes('@gpt')) targetModels.push('openrouter/openai/gpt-4o-mini');

  if (targetModels.length >= 2 && !targetMode) {
    hasMentions = true;
    targetMode = 'consensus';
  } else if (targetModels.length === 1 && !targetMode) {
    hasMentions = true;
  }

  // Clean prompt by removing leading/isolated @mentions if needed, or keep for context
  const cleanPrompt = text
    .replace(/@(?:projet-lourd|projetlourd|lourd|equipe-parallele|équipe-parallèle|equipe|avengers|squad|relais|consensus|debat|conseil|arene|compare|versus|gemini|claude|deepseek|mistral|codestral|groq|llama|openai|gpt)(?![\p{L}\p{N}_])/giu, '')
    .trim();

  return {
    hasMentions,
    targetMode,
    targetModels,
    cleanPrompt: cleanPrompt || text,
  };
}

/**
 * 1. SQUAD RELAY EXECUTION (Avengers Pipeline in Main Chat)
 * Each agent builds on the contributions of preceding agents sequentially.
 */
export async function executeChatTeamSquad(
  opts: ChatTeamExecutionOptions
): Promise<Message[]> {
  const { messages, teamMembers, apiKeys, attachments, signal, userEmail, onStepProgress } = opts;
  const lastUserPrompt = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const stepMessages: Message[] = [];
  let accumulatedContext = '';

  for (let i = 0; i < teamMembers.length; i++) {
    if (signal?.aborted) break;
    const member = teamMembers[i];
    const stepNumber = i + 1;
    const totalSteps = teamMembers.length;

    let contextualPrompt = `Voici la demande de l'utilisateur :
"${lastUserPrompt}"`;

    if (accumulatedContext) {
      contextualPrompt += `\n\n--- CONTRIBUTIONS DES PRÉCÉDENTES IA DE L'ÉQUIPE ---
${accumulatedContext}
---------------------------------------------------------
En tant que ${member.roleName}, prends le relais, enrichis ou perfectionne ce travail avec ta spécialité.`;
    }

    const memberMessages: Message[] = [
      ...messages.slice(0, -1),
      {
        id: `team_step_req_${stepNumber}`,
        role: 'user',
        content: contextualPrompt,
        attachments,
      },
    ];

    const t0 = Date.now();
    const result: OrchestratorResult = await runTeamMemberFreeFirst({
      messages: memberMessages,
      selectedModel: member.modelId,
      apiKeys,
      systemInstruction: member.systemInstruction || undefined,
      webSearch: Boolean(member.enableWebSearch),
      attachments,
      signal,
      userEmail,
    });

    const latency = result.latency || (Date.now() - t0);
    const provMeta = PROVIDER_METADATA[result.provider as keyof typeof PROVIDER_METADATA] ||
      PROVIDER_METADATA[member.provider as keyof typeof PROVIDER_METADATA];

    const stepMsg: Message = {
      id: `msg_team_step_${Date.now()}_${stepNumber}`,
      role: 'assistant',
      content: result.text,
      model: result.model || member.modelId,
      provider: result.provider || (member.provider as string),
      modelEmoji: provMeta?.emoji || member.emoji || '🤖',
      time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      latency,
      sources: result.sources,
      teamRole: member.roleName,
      teamStep: {
        current: stepNumber,
        total: totalSteps,
        title: member.roleName,
      },
      usage: result.usage,
    };

    stepMessages.push(stepMsg);
    accumulatedContext += `\n[${member.roleName} - ${result.model}]:\n${result.text}\n`;

    if (onStepProgress) {
      onStepProgress(stepMsg);
    }
  }

  return stepMessages;
}

/**
 * 2. CONSENSUS & ARBITRATION (Council Mode in Main Chat)
 * Runs all models in parallel and synthesizes agreement + divergences.
 */
export async function executeChatTeamConsensus(
  opts: ChatTeamExecutionOptions
): Promise<Message> {
  const { messages, teamMembers, apiKeys, attachments, signal, userEmail } = opts;
  const lastUserPrompt = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const t0 = Date.now();

  // Run all models in parallel
  const modelPromises = teamMembers.map(async (member) => {
    const tStart = Date.now();
    try {
      const res = await runTeamMemberFreeFirst({
        messages,
        selectedModel: member.modelId,
        apiKeys,
        systemInstruction: member.systemInstruction,
        webSearch: Boolean(member.enableWebSearch),
        attachments,
        signal,
        suppressMcpTools: true,
        userEmail,
      });
      return {
        member,
        result: res,
        latency: Date.now() - tStart,
      };
    } catch (err: any) {
      return {
        member,
        error: err?.message || 'Erreur d’appel',
        latency: Date.now() - tStart,
      };
    }
  });

  const executedResults = await Promise.all(modelPromises);

  const multiResponses: MessageMultiResponse[] = executedResults.map((item) => {
    const provMeta = PROVIDER_METADATA[item.member.provider as keyof typeof PROVIDER_METADATA];
    return {
      model: item.member.modelId,
      modelEmoji: provMeta?.emoji || item.member.emoji || '🤖',
      provider: item.member.provider as string,
      roleName: item.member.roleName,
      content: item.result?.text || `⚠️ Erreur: ${item.error}`,
      latency: item.latency,
      sources: item.result?.sources,
    };
  });

  // Synthesize only when at least one real panel response exists.
  const successfulTexts = executedResults.flatMap((item) => item.result?.text?.trim() ? [item.result.text] : []);
  let combinedResponsesText = '';
  executedResults.forEach((item, idx) => {
    if (item.result?.text) {
      combinedResponsesText += `=== RÉPONSE IA #${idx + 1} : ${item.member.roleName} (${item.member.modelId}) ===\n${item.result.text}\n\n`;
    }
  });

  const refereePrompt = `Tu es l'Arbitre Suprême du Conseil Multi-IA.
Voici la question initiale posée par l'utilisateur :
"${lastUserPrompt}"

Voici les différentes réponses générées indépendamment par les IA de l'équipe :
${combinedResponsesText}

Fournis une synthèse d'arbitrage de très haut niveau en français structurée ainsi :
1. **POINTS DE RECOUPEMENT** : Les éléments explicitement présents dans plusieurs réponses. Ne les présente pas comme des faits vérifiés sans source.
2. **POINTS DE DIVERGENCE OU NUANCES** : Ce qui distingue les analyses, ou points d'attention soulevés.
3. **RÉPONSE FINALE UNIFIÉE** : Consolide les éléments utiles sans ajouter de faits absents des réponses.
4. **LIMITES & VÉRIFICATION** : Indique les faits non vérifiés, les éventuelles sources manquantes et les points qui nécessitent une validation humaine. Ne présente pas de pourcentage de confiance.`;

  let finalArbitrationText = '';
  let arbiterUsed = false;
  let arbiterError: string | undefined;
  if (successfulTexts.length === 0) {
    arbiterError = 'Aucun modèle du panel n’a produit de réponse.';
    finalArbitrationText = '⚠️ Aucun modèle du panel n’a produit de réponse ; aucune synthèse n’a été générée.';
  } else {
    try {
      const synthRes = await executeOrchestratedChat({
        messages: [{ id: 'referee_prompt', role: 'user', content: refereePrompt }],
        selectedModel: 'gemini-3.5-flash',
        apiKeys,
        signal,
        suppressMcpTools: true,
        userEmail,
      });
      if (!synthRes.text?.trim()) throw new Error('L’arbitre a renvoyé une réponse vide.');
      finalArbitrationText = synthRes.text;
      arbiterUsed = true;
    } catch (err) {
      arbiterError = err instanceof Error ? err.message : 'Erreur inconnue';
      finalArbitrationText = `⚠️ **Arbitre indisponible — aucune synthèse automatique n’a été produite.**\n\n${combinedResponsesText}`;
    }
  }

  // Parse agreement / divergence points
  const agreements: string[] = [];
  const divergences: string[] = [];

  if (arbiterUsed) {
    const agreeMatch = finalArbitrationText.match(/(?:Points de recoupement|Consensus)[^:]*:([\s\S]*?)(?=Points de divergence|Divergence|Réponse finale|$)/i);
    if (agreeMatch && agreeMatch[1]) {
      agreeMatch[1].split('\n').forEach((line) => {
        const clean = line.replace(/^[-*•\d.]+\s*/, '').trim();
        if (clean.length > 5 && !clean.toLowerCase().includes('information')) agreements.push(clean);
      });
    }

    const divMatch = finalArbitrationText.match(/Divergence[^:]*:([\s\S]*?)(?=Réponse finale|Synthèse|$)/i);
    if (divMatch && divMatch[1]) {
      divMatch[1].split('\n').forEach((line) => {
        const clean = line.replace(/^[-*•\d.]+\s*/, '').trim();
        if (clean.length > 5 && !clean.toLowerCase().includes('point')) divergences.push(clean);
      });
    }
  }

  const agreementRate = estimateLexicalAgreement(successfulTexts);
  const totalLatency = Date.now() - t0;

  return {
    id: `msg_consensus_${Date.now()}`,
    role: 'assistant',
    content: finalArbitrationText,
    model: 'Conseil & Consensus (3 IA)',
    modelEmoji: '⚖️',
    provider: 'multi-provider',
    time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    latency: totalLatency,
    multiResponses,
    consensusData: {
      agreements: agreements.slice(0, 4),
      divergences: divergences.slice(0, 3),
      confidence: 'Non évaluée',
      agreementRate,
      agreementMethod: 'lexical_overlap',
      arbiterUsed,
      arbiterError,
    },
  };
}

/**
 * 3. ARENA COMPARE (Direct Multi-Model Comparison in Main Chat)
 */
export async function executeChatTeamArenaCompare(
  opts: ChatTeamExecutionOptions
): Promise<Message> {
  const { messages, teamMembers, apiKeys, attachments, signal, userEmail } = opts;
  const t0 = Date.now();

  const modelPromises = teamMembers.map(async (member) => {
    const tStart = Date.now();
    try {
      const res = await runTeamMemberFreeFirst({
        messages,
        selectedModel: member.modelId,
        apiKeys,
        systemInstruction: member.systemInstruction,
        webSearch: Boolean(member.enableWebSearch),
        attachments,
        signal,
        suppressMcpTools: true,
        userEmail,
      });
      return {
        member,
        result: res,
        latency: Date.now() - tStart,
      };
    } catch (err: any) {
      return {
        member,
        error: err?.message || 'Erreur d’appel',
        latency: Date.now() - tStart,
      };
    }
  });

  const executedResults = await Promise.all(modelPromises);

  const multiResponses: MessageMultiResponse[] = executedResults.map((item) => {
    const provMeta = PROVIDER_METADATA[item.member.provider as keyof typeof PROVIDER_METADATA];
    return {
      model: item.member.modelId,
      modelEmoji: provMeta?.emoji || item.member.emoji || '🤖',
      provider: item.member.provider as string,
      roleName: item.member.roleName,
      content: item.result?.text || `⚠️ Erreur: ${item.error}`,
      latency: item.latency,
      sources: item.result?.sources,
    };
  });

  const totalLatency = Date.now() - t0;
  const primaryText = multiResponses[0]?.content || 'Comparaison terminée.';

  return {
    id: `msg_arena_${Date.now()}`,
    role: 'assistant',
    content: `🥊 **Comparaison Multi-IA réalisée sur ${multiResponses.length} modèles en simultané** :\n\nUtilisez les onglets ci-dessous pour examiner et comparer les réponses directes de chaque IA :`,
    model: `Arène Multi-IA (${multiResponses.length} Modèles)`,
    modelEmoji: '🥊',
    provider: 'multi-provider',
    time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    latency: totalLatency,
    multiResponses,
  };
}
