import type { Attachment, ApiKeyRecord, ChatTeamMember, Message } from '../types';
import { executeOrchestratedChat, runOnServer, ServerRunError, type OrchestratorResult } from './orchestratorEngine';
import { applyTeamEvent, createTeamProgress, finishTeamProgress, type TeamProgressSnapshot } from './teamProgress';
import {
  formatTeamProgressLine,
  planAndRunTeam,
  TeamProviderError,
  type TeamAvailableProvider,
  type TeamProgressEvent,
  type TeamRunResult,
} from './heavyTeamEngine';

export const DEFAULT_TEAM_MODELS: Record<string, string> = {
  ifm: 'IFM/K2-Horizon-375B-A23B',
  zai: 'glm-4.7-flash',
  meta: 'muse-wonder-1.0',
  cloudflare: '@cf/meta/llama-3.1-8b-instruct-fp8-fast',
  groq: 'groq/openai/gpt-oss-120b',
  gemini: 'gemini-3.5-flash-lite',
  openrouter: 'openrouter/free',
  qwen: 'qwen3.8-flash',
  agnes: 'agnes-2.5-flash',
};

const VISION_PROVIDERS = new Set(['zai', 'gemini', 'anthropic', 'openai', 'openrouter']);

export interface HeavyTeamChatOptions {
  messages: Message[];
  teamMembers?: ChatTeamMember[];
  apiKeys?: ApiKeyRecord[];
  attachments?: Attachment[];
  signal?: AbortSignal;
  userEmail?: string;
  allowPaid?: boolean;
  onProgress?: (statusMsg: Message) => void;
}

export function providersFromVault(apiKeys: ApiKeyRecord[] | undefined): TeamAvailableProvider[] {
  const seen = new Set<string>();
  const out: TeamAvailableProvider[] = [];
  for (const key of apiKeys || []) {
    const provider = String(key.provider || '').trim();
    if (!provider || !String(key.key || '').trim() || seen.has(provider)) continue;
    seen.add(provider);
    const free = !['anthropic', 'openai', 'deepseek', 'mistral', 'huggingface', 'meta', 'krea', 'minimax', 'fal', 'venice'].includes(provider);
    out.push({
      provider,
      model: DEFAULT_TEAM_MODELS[provider],
      supportsVision: VISION_PROVIDERS.has(provider) || provider === 'zai',
      free,
    });
  }
  return out;
}

function statusBody(brief: string, events: Map<string, TeamProgressEvent>, titles: Map<string, string>): string {
  const lines = [...events.values()].map((e) => formatTeamProgressLine(e, titles.get(e.taskId)));
  return `Équipe — projet lourd\n${brief ? `Demande : ${brief}\n` : ''}${lines.join('\n') || '• préparation…'}`;
}

const SHORT_TEAM_PROVIDER: Record<string, string> = {
  gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', zai: 'Z.ai', ifm: 'IFM', meta: 'Meta Muse', cloudflare: 'Cloudflare',
  qwen: 'Qwen', agnes: 'Agnes', mistral: 'Mistral', openai: 'OpenAI', anthropic: 'Claude', deepseek: 'DeepSeek',
};

/** En-tête du message d'équipe : « Équipe », suivi des fournisseurs RÉELLEMENT sollicités (jamais un modèle seul). */
export function teamHeaderLabel(progress?: TeamProgressSnapshot): string {
  const providers = [...new Set((progress?.tasks || []).map((t) => t.provider).filter((p): p is string => Boolean(p)))];
  const names = providers.map((p) => SHORT_TEAM_PROVIDER[p] || p).slice(0, 4);
  return names.length ? `Équipe · ${names.join(', ')}` : 'Équipe';
}

function buildMessage(id: string, content: string, extra?: Partial<Message>): Message {
  return {
    id,
    role: 'assistant',
    content,
    time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    teamRole: 'Projet lourd',
    modelEmoji: '🛠️',
    ...extra,
  };
}

/**
 * Accroche Chat : planifie le brief, lance `runTeam`, affiche une ligne de statut réel par membre.
 */
export async function executeChatHeavyTeam(opts: HeavyTeamChatOptions): Promise<Message> {
  const { messages, apiKeys, attachments, signal, userEmail, allowPaid = false, onProgress, teamMembers } = opts;
  const brief = ([...messages].reverse().find((m) => m.role === 'user')?.content || '')
    .replace(/@(?:projet-lourd|projetlourd|lourd|equipe-parallele|équipe-parallèle)(?![\p{L}\p{N}_-])/giu, '')
    .trim();
  const availableProviders = providersFromVault(apiKeys);
  const memberOverrides = (teamMembers || []).filter((m) => m.provider && m.modelId);
  if (memberOverrides.length) {
    for (const member of memberOverrides) {
      const provider = String(member.provider);
      const existing = availableProviders.find((p) => p.provider === provider);
      if (existing) existing.model = member.modelId;
      else if (apiKeys?.some((k) => k.provider === provider && k.key?.trim())) {
        availableProviders.push({ provider, model: member.modelId, free: true, supportsVision: VISION_PROVIDERS.has(provider) });
      }
    }
  }

  const statusId = `msg_heavy_team_${Date.now()}`;
  const events = new Map<string, TeamProgressEvent>();
  const titles = new Map<string, string>([
    ['plan', 'Coordinateur'],
    ['review', 'Relecteur'],
    ['assemble', 'Assembleur'],
  ]);
  let progress: TeamProgressSnapshot = createTeamProgress();
  let statusMsg = buildMessage(statusId, statusBody(brief, events, titles), { provider: 'équipe', model: teamHeaderLabel(progress), teamProgress: progress });
  onProgress?.(statusMsg);

  const memberMessages = (prompt: string, provider: string): Message[] => [
    ...messages.slice(0, -1),
    { id: `heavy_req_${provider}_${Date.now()}`, role: 'user', content: prompt, time: '', attachments } as Message,
  ];
  // Chaque membre reste sur SON fournisseur, palier gratuit uniquement : la concurrence par fournisseur de runTeam
  // est donc réelle, et un 429 remonte tel quel pour que l'équipe réaffecte la tâche (visible dans la progression).
  const runMember = async (input: { prompt: string; provider: string; model?: string; signal?: AbortSignal }) => {
    const model = input.model || DEFAULT_TEAM_MODELS[input.provider] || input.provider;
    try {
      const result: OrchestratorResult = await runOnServer({
        messages: memberMessages(input.prompt, input.provider),
        attachments,
        apiKeys,
        provider: input.provider,
        model,
        pinnedOnly: true,
        freeOnly: true,
        signal: input.signal || signal,
        userEmail,
      });
      const text = (result.text || '').trim();
      if (!text) throw new TeamProviderError(input.provider, 'Réponse vide', { code: 'empty' });
      return { text, provider: result.provider || input.provider, model: result.model || model };
    } catch (err) {
      if (err instanceof ServerRunError) throw new TeamProviderError(input.provider, err.message, { status: err.status, code: err.code });
      throw err;
    }
  };
  // Dernier recours, APRÈS le travail en parallèle et une tâche à la fois : la cascade normale (gratuit d'abord,
  // payant proposé à la fin avec accord). Une seule alerte de coût à la fois (costGuardClient).
  const lastResort = async (input: { prompt: string; signal?: AbortSignal }) => {
    const result = await executeOrchestratedChat({
      messages: memberMessages(input.prompt, 'cascade'),
      selectedModel: 'auto',
      apiKeys,
      attachments,
      signal: input.signal || signal,
      suppressMcpTools: true,
      userEmail,
    });
    const text = (result.text || '').trim();
    if (!text) throw new Error('Réponse vide');
    return { text, provider: String(result.provider || 'cascade'), model: result.model };
  };

  const started = Date.now();
  let outcome: TeamRunResult;
  try {
    outcome = await planAndRunTeam({
      brief,
      runMember,
      lastResort,
      availableProviders,
      allowPaid,
      signal,
      onProgress: (event) => {
        if (event.taskId && event.title) titles.set(event.taskId, event.title);
        events.set(`${event.taskId}:${event.roleId || event.provider || ''}`, event);
        progress = applyTeamEvent(progress, event);
        statusMsg = buildMessage(statusId, statusBody(brief, events, titles), {
          provider: 'équipe',
          model: teamHeaderLabel(progress),
          teamProgress: progress,
        });
        onProgress?.(statusMsg);
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue';
    const fail = buildMessage(statusId, `Équipe — projet lourd\nÉchec : ${message}`, {
      provider: 'équipe',
      model: teamHeaderLabel(progress),
      teamProgress: finishTeamProgress(progress, signal?.aborted ? 'stopped' : 'failed'),
    });
    onProgress?.(fail);
    return fail;
  }

  const done = outcome.results.filter((r) => r.status === 'done' && r.text);
  const failed = outcome.results.filter((r) => r.status === 'error');
  const parts: string[] = [];
  if (outcome.assembled) parts.push(outcome.assembled);
  else if (done.length) parts.push(done.map((r) => `### ${r.title}\n${r.text}`).join('\n\n'));
  if (outcome.review && outcome.assembled) parts.push(`\n---\nRelecture :\n${outcome.review}`);
  if (failed.length) {
    parts.push(
      `\n---\nTâches non rendues (aucun résultat inventé) :\n${failed.map((f) => `• ${f.title} : ${f.error || 'échec'}`).join('\n')}`,
    );
  }
  if (outcome.cancelled && !parts.length) parts.push('Équipe — projet lourd\nAnnulé.');
  if (!parts.length) parts.push('Équipe — projet lourd\nAucune tâche n’a abouti. Aucun résultat n’a été inventé.');

  const finalMsg = buildMessage(statusId, parts.join('\n').trim(), {
    // Message d'équipe : l'en-tête dit « Équipe » + fournisseurs réellement servis (détail par tâche dans le panneau).
    provider: 'équipe',
    model: teamHeaderLabel(progress),
    latency: Date.now() - started,
    modelEmoji: '🛠️',
    teamProgress: finishTeamProgress(progress, outcome.cancelled ? 'stopped' : done.length ? 'done' : 'failed'),
  });
  onProgress?.(finalMsg);
  return finalMsg;
}
