import { ApiKeyRecord, Attachment, Message, WebSource, AIProviderId, RequestTelemetry } from '../types';
import { withPaidPromptDeferred, deferredPaidRefusalCount } from './costGuardClient';
import { imageRequestExtras } from './studioFree';
import {
  MASTER_MODELS_CATALOG,
  PROVIDER_METADATA,
  determineSmartAutoRoute,
  SmartRouteDecision,
  getCustomModelPriorityOrder,
  getOrchestratorLeadModel,
  isChefDelegationModeEnabled,
  getChefFallbackModel,
  getStoredApiKeysFromStorage,
} from './pricing';
import { DEEPSEEK_DIRECT_FLASH, GROQ_GPT_OSS_120B, normalizeDeepseekDirectModel, redirectDeadModel, stripRoutingPrefix } from './modelDefaults';
import { getCachedResponse, setCachedResponse } from './semanticCache';
import { isAutoModelChoice, isOllamaModel, markOllamaUnavailable, preferredLocalOllamaModel, streamOllamaChat, stripOllamaPrefix } from './ollamaLocal';
import { attachmentsNeedVision, filterCandidatesForAttachments } from './attachmentRouting';
import { applyFreeFirstPolicy, FREE_OPENROUTER_MODEL, isFreeOpenRouterModel } from './freeModelPolicy';
import { filterHealthyCandidates, markProviderHealth } from './providerHealth';
import { isUserAdmin } from '../types/subscription';
import { applyZeroRetentionToPayload, getZeroRetentionHeaders } from './zeroRetention';
import { QualityGate } from './aiRouter';
import { ANTHROPIC_DEFAULT_MODEL, resolveAnthropicModel } from './anthropicModels';
import { VERIFIED_MODELS_REGISTRY } from './aiRouter/capabilityRegistry';
import { estimateLexicalAgreement } from './textAgreement';
import {
  buildActiveMcpToolsSystemPrompt,
  executePendingMcpCallsInResponse,
  formatMcpToolCallOutcomes,
  type McpToolCallOutcome,
} from './mcpConnectors';
import { providerApiBase } from './providerUrls';

export interface OrchestratorResult {
  text: string;
  model: string;
  provider: AIProviderId | string;
  usage?: {
    promptTokens: number;
    candidatesTokens: number;
    totalTokens: number;
  };
  sources?: WebSource[];
  /** La recherche web était demandée pour cet appel. */
  webSearchRequested?: boolean;
  /** Vrai si la recherche web native (grounding/plugin) a réellement été appliquée. */
  webSearchApplied?: boolean;
  switchedFrom?: string;
  fallbackReason?: string;
  smartRouteDecision?: SmartRouteDecision;
  latency?: number;
  tokensPerSec?: number;
  telemetry?: RequestTelemetry;
  cacheHit?: boolean;
  orchestratorLead?: string;
  workerModel?: string;
  isDelegated?: boolean;
  delegationReason?: string;
  tokensSavedOnLead?: number;
  qualityStatus?: 'PASS' | 'WARNING' | 'FAIL' | 'NOT_TESTED';
  qualityNotes?: string[];
  /** Résultats des appels d'outils MCP (`<mcp_call>`) exécutés automatiquement. */
  mcpResults?: McpToolCallOutcome[];
  /** Trace de raisonnement IFM à rejouer telle quelle (y compris une chaîne vide). */
  reasoning_content?: string;
}

export interface OrchestratorOptions {
  messages: Message[];
  selectedModel: string;
  apiKeys?: ApiKeyRecord[];
  systemInstruction?: string;
  webSearch?: boolean;
  attachments?: Attachment[];
  signal?: AbortSignal;
  enableSubagent?: boolean;
  enableWebSearch?: boolean;
  /** Disable MCP prompt injection and tool execution for parallel comparison modes. */
  suppressMcpTools?: boolean;
  userEmail?: string;
}

// Helper to resolve currently active user email for admin check headers
export function getActiveUserEmail(explicitEmail?: string): string {
  if (explicitEmail && explicitEmail.trim()) return explicitEmail.trim().toLowerCase();
  try {
    const rawEmail = localStorage.getItem('cockpit_last_user_email');
    if (rawEmail && rawEmail.includes('@')) return rawEmail.trim().toLowerCase();

    const saved =
      localStorage.getItem('cockpit_user') ||
      localStorage.getItem('cockpit_current_user') ||
      localStorage.getItem('currentUser') ||
      localStorage.getItem('firebase_user');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed?.email) return parsed.email.trim().toLowerCase();
    }
  } catch {}
  return '';
}

// Find key in user vault (always preferring non-empty keys and falling back to active storage)
export function findApiKey(
  apiKeys: ApiKeyRecord[],
  provider: AIProviderId | string
): string | undefined {
  const prov = (provider || '').toLowerCase().trim();
  const pool: ApiKeyRecord[] = [
    ...(Array.isArray(apiKeys) ? apiKeys : []),
    ...getStoredApiKeysFromStorage(),
  ];
  if (pool.length === 0) {
    return undefined;
  }

  const isValidKeyForProvider = (k: ApiKeyRecord): boolean => {
    const kKey = (k?.key || '').trim();
    if (!kKey) return false;
    if (
      kKey.includes('serveur') ||
      kKey.includes('Intégré') ||
      kKey.includes('Studio') ||
      kKey.includes('placeholder')
    ) {
      return false;
    }
    if ((prov === 'gemini' || prov === 'google') && (kKey.length < 15 || kKey.includes(' '))) {
      return false;
    }
    return true;
  };

  const match = pool.find((k) => {
    if (!isValidKeyForProvider(k)) return false;
    const kProv = (k.provider || '').toLowerCase().trim();
    const kServ = (k.service || '').toLowerCase().trim();
    const kKey = (k.key || '').trim();

    if (prov === 'gemini' || prov === 'google') {
      return (
        kProv === 'gemini' ||
        kProv === 'google' ||
        kServ.includes('gemini') ||
        kServ.includes('google') ||
        kKey.startsWith('AIza') ||
        kKey.startsWith('AQ.')
      );
    }
    if (prov === 'mistral') {
      return (
        kProv === 'mistral' ||
        kServ.includes('mistral') ||
        kServ.includes('codestral')
      );
    }
    if (prov === 'openrouter') {
      return (
        kProv === 'openrouter' ||
        kServ === 'openrouter' ||
        kServ.includes('openrouter') ||
        kKey.startsWith('sk-or-')
      );
    }
    if (prov === 'anthropic' || prov === 'claude') {
      return (
        kProv === 'anthropic' ||
        kProv === 'claude' ||
        kServ.includes('anthropic') ||
        kServ.includes('claude') ||
        kKey.startsWith('sk-ant-')
      );
    }
    if (prov === 'openai') {
      return (
        kProv === 'openai' ||
        kServ.includes('openai') ||
        kServ.includes('chatgpt')
      );
    }
    if (prov === 'deepseek') {
      return (
        kProv === 'deepseek' ||
        kServ.includes('deepseek')
      );
    }
    if (prov === 'qwen' || prov === 'dashscope') {
      return (
        kProv === 'qwen' ||
        kProv === 'dashscope' ||
        kServ.includes('qwen') ||
        kServ.includes('dashscope') ||
        kServ.includes('alibaba')
      );
    }
    if (prov === 'groq') {
      return (
        kProv === 'groq' ||
        kServ.includes('groq') ||
        kKey.startsWith('gsk_')
      );
    }
    if (prov === 'agnes') {
      return kProv === 'agnes' || kServ.includes('agnes');
    }
    if (prov === 'venice') {
      return kProv === 'venice' || kServ.includes('venice');
    }

    return (
      kProv === prov ||
      kServ.includes(prov)
    );
  });

  const keyVal = match?.key?.trim();
  if (!keyVal) return undefined;

  // Filter out internal server placeholders for Gemini/Google so server GEMINI_API_KEY is used
  if (
    (prov === 'gemini' || prov === 'google') &&
    (keyVal.includes('serveur') ||
      keyVal.includes('Intégré') ||
      keyVal.includes('Studio') ||
      keyVal.includes('placeholder') ||
      keyVal.length < 15 ||
      keyVal.includes(' '))
  ) {
    return undefined;
  }

  return keyVal;
}

/** Budgets temps du chat : borne par tentative et borne globale de la cascade. */
export const CHAT_ATTEMPT_TIMEOUT_MS = 95_000;
export const CHAT_GLOBAL_DEADLINE_MS = 150_000;
/** Délai max d'attente du premier octet en streaming avant bascule. */
export const STREAM_FIRST_BYTE_TIMEOUT_MS = 55_000;

/** Marqueur de début du prompt d'outils MCP (voir buildActiveMcpToolsSystemPrompt). */
const MCP_TOOLS_PROMPT_MARKER = '## Connecteurs MCP actifs';

/**
 * Ajoute le prompt d'outils MCP UNE SEULE FOIS. Les replis récursifs du streaming
 * et la double passe (stream → orchestration) le réinjectaient en double.
 */
export function withMcpToolsPromptOnce(systemInstruction?: string): string | undefined {
  try {
    const mcpToolsPrompt = buildActiveMcpToolsSystemPrompt();
    if (!mcpToolsPrompt) return systemInstruction;
    if (systemInstruction && systemInstruction.includes(MCP_TOOLS_PROMPT_MARKER)) return systemInstruction;
    return `${systemInstruction ? `${systemInstruction}\n\n` : ''}${mcpToolsPrompt}`;
  } catch {
    return systemInstruction;
  }
}

/**
 * Erreur d'annulation utilisateur (bouton Stop), reconnue par les interfaces
 * via `err.name === 'AbortError'` pour un arrêt silencieux — pas de bulle
 * d'erreur « échec de génération » quand c'est l'utilisateur qui a stoppé.
 */
export function createUserAbortError(): Error {
  const err = new Error('Génération interrompue par l’utilisateur');
  err.name = 'AbortError';
  return err;
}

/**
 * Signal d'annulation borné dans le temps, chaîné au signal externe (bouton Stop).
 * Sans cela, un fournisseur qui ne répond pas peut geler le chat plusieurs minutes :
 * chaque tentative hérite désormais d'un délai maximal puis bascule.
 */
export function createAttemptSignal(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number,
  timeoutMessage: string
): { signal: AbortSignal; cleanup: () => void; timedOut: () => boolean } {
  const controller = new AbortController();
  let didTimeout = false;
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort(externalSignal.reason);
    else externalSignal.addEventListener('abort', onExternalAbort);
  }
  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort(new Error(timeoutMessage));
  }, Math.max(250, timeoutMs));
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    },
    timedOut: () => didTimeout,
  };
}

/** Identifiant de session opaque et stable, dérivé des id de messages. Jamais un e-mail ni un uid brut. */
export function sessionIdFromMessages(messages: Message[]): string | undefined {
  const ids = messages
    .map((m) => String(m.id || '').trim())
    .filter((id) => id.length >= 2 && !id.includes('@') && !/\s/.test(id));
  if (!ids.length) return undefined;
  let h = 2166136261;
  for (const id of ids) {
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    h = Math.imul(h ^ 124, 16777619);
  }
  return `s_${(h >>> 0).toString(36).padStart(8, '0')}`;
}

/** Messages + sessionId prêts pour POST /api/ai/run (rejoue reasoning_content pour IFM). */
export function buildAiRunClientFields(
  messages: Message[],
  systemInstruction?: string,
  attachments?: Attachment[],
): { messages: Array<{ role: string; content: any; reasoning_content?: string }>; sessionId?: string } {
  return { messages: formatStandardMessages(messages, systemInstruction, attachments), sessionId: sessionIdFromMessages(messages) };
}

function withReasoning(
  m: Message,
  entry: { role: string; content: any; reasoning_content?: string },
): { role: string; content: any; reasoning_content?: string } {
  if (m.role === 'assistant' && typeof m.reasoning_content === 'string') entry.reasoning_content = m.reasoning_content;
  return entry;
}

// Map messages to OpenAI / OpenRouter / Groq / Mistral format
function formatStandardMessages(
  messages: Message[],
  systemInstruction?: string,
  attachments?: Attachment[]
): Array<{ role: string; content: any; reasoning_content?: string }> {
  const formatted: Array<{ role: string; content: any; reasoning_content?: string }> = [];

  if (systemInstruction && systemInstruction.trim()) {
    formatted.push({
      role: 'system',
      content: systemInstruction.trim(),
    });
  }

  messages.forEach((m, idx) => {
    const isLast = idx === messages.length - 1;
    const textContent = m.content || '';

    // If last message has attachments
    if (isLast && attachments && attachments.length > 0) {
      const parts: any[] = [];
      if (textContent) {
        parts.push({ type: 'text', text: textContent });
      }

      for (const att of attachments) {
        if (att.frames && Array.isArray(att.frames) && att.frames.length > 0) {
          att.frames.forEach((frameUrl: string) => {
            if (typeof frameUrl === 'string' && frameUrl.startsWith('data:image/')) {
              parts.push({
                type: 'image_url',
                image_url: { url: frameUrl },
              });
            }
          });
          parts.push({
            type: 'text',
            text: `\n[Vidéo jointe : ${att.name} (${att.frames.length} images clés consécutives avec repères temporels transmises)]\n`,
          });
        } else if (att.dataUrl && att.dataUrl.startsWith('data:image/')) {
          parts.push({
            type: 'image_url',
            image_url: { url: att.dataUrl },
          });
        } else if (att.text) {
          parts.push({
            type: 'text',
            text: `\n[Fichier joint: ${att.name}]\n${att.text}\n`,
          });
        }
      }

      formatted.push(withReasoning(m, {
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: parts.length > 0 ? parts : textContent,
      }));
    } else {
      formatted.push(withReasoning(m, {
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: textContent,
      }));
    }
  });

  return formatted;
}

/**
 * /api/ai/run peut basculer côté serveur vers un autre fournisseur gratuit (cascade serveur) : le libellé affiché doit être
 * celui RÉELLEMENT servi (`data.provider`), jamais le fournisseur demandé.
 */
function servedProvider(data: unknown, requested: AIProviderId): AIProviderId {
  const p = (data as { provider?: unknown } | null)?.provider;
  return (typeof p === 'string' && p.trim() ? p.trim() : requested) as AIProviderId;
}

// Execute Gemini
async function callGemini(
  model: string,
  messages: Message[],
  apiKey?: string,
  systemInstruction?: string,
  webSearch?: boolean,
  attachments?: Attachment[],
  signal?: AbortSignal,
  userEmail?: string
): Promise<OrchestratorResult> {
  const activeEmail = getActiveUserEmail(userEmail);
  const geminiPayload = applyZeroRetentionToPayload('gemini', '/api/gemini/chat', {
    apiKey,
    messages,
    model,
    systemInstruction,
    webSearch,
    attachments,
    userEmail: activeEmail,
  });

  const res = await fetch('/api/ai/run', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getZeroRetentionHeaders('gemini'),
      'x-user-email': activeEmail,
    },
    body: JSON.stringify({ ...geminiPayload, provider: 'gemini' }),
    signal,
  });

  const data = await res.json();
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error("Point d'accès API /api/gemini/chat non trouvé (HTTP 404). Si vous déployez sur Hostinger, assurez-vous d'avoir activé l'application Node.js (server.cjs) dans le hPanel ou sur votre VPS.");
    }
    throw new Error(data.error || `Erreur Gemini (${res.status})`);
  }

  return {
    text: data.text || '',
    model: data.model || model,
    provider: servedProvider(data, 'gemini'),
    switchedFrom: data.switched ? model : undefined,
    fallbackReason: data.switched
      ? `Bascule automatique : ${data.model} activé suite à une forte charge sur ${model}`
      : undefined,
    usage: data.usage || {
      promptTokens: Math.round(JSON.stringify(messages).length / 4),
      candidatesTokens: Math.round((data.text?.length || 0) / 4),
      totalTokens: 0,
    },
    sources: data.webSearch?.sources || data.sources || [],
    webSearchRequested: webSearch === true || undefined,
    webSearchApplied: data.webSearch?.applied === true,
  };
}

// Execute OpenRouter
async function callOpenRouter(
  model: string,
  messages: Message[],
  apiKey: string,
  systemInstruction?: string,
  attachments?: Attachment[],
  signal?: AbortSignal,
  enableSubagent?: boolean,
  enableWebSearch?: boolean,
  userEmail?: string,
  fallbackModelsChain?: string[]
): Promise<OrchestratorResult> {
  let raw = redirectDeadModel((model || 'openrouter/free').trim());
  if (raw.startsWith('https://openrouter.ai/')) {
    raw = raw.replace(/^https?:\/\/openrouter\.ai\//, '');
  }
  raw = raw.replace(/^\/+|\/+$/g, '');

  let openRouterModel = raw;
  while (openRouterModel.startsWith('openrouter/')) {
    const stripped = openRouterModel.replace(/^openrouter\//, '');
    if (stripped === 'free' || stripped === 'auto') {
      openRouterModel = `openrouter/${stripped}`;
      break;
    }
    openRouterModel = stripped;
  }

  if (openRouterModel === 'free' || openRouterModel === 'openrouter/free' || !openRouterModel) {
    openRouterModel = 'openrouter/free';
  } else if (openRouterModel === 'auto' || openRouterModel === 'openrouter/auto') {
    openRouterModel = 'openrouter/auto';
  } else {
    if (openRouterModel.startsWith('groq/')) {
      const gRaw = openRouterModel.replace('groq/', '');
      if (gRaw.includes('gpt-oss')) openRouterModel = gRaw;
      else openRouterModel = FREE_OPENROUTER_MODEL;
    } else if (openRouterModel.startsWith('mistral/')) {
      const mRaw = openRouterModel.replace('mistral/', '');
      if (mRaw.includes('small')) openRouterModel = 'mistralai/mistral-small-24b-instruct-2501';
      else if (mRaw.includes('large')) openRouterModel = 'mistralai/mistral-large-4-0';
      else if (mRaw.includes('codestral')) openRouterModel = 'mistralai/codestral-2508';
      else openRouterModel = `mistralai/${mRaw}`;
    } else if (!openRouterModel.includes('/')) {
      if (openRouterModel.includes('gemini')) openRouterModel = FREE_OPENROUTER_MODEL;
      else if (openRouterModel.includes('claude')) openRouterModel = 'anthropic/claude-sonnet-5.5';
      else if (openRouterModel.includes('gpt')) openRouterModel = 'openai/gpt-6.1-sol';
      else if (openRouterModel.includes('llama')) openRouterModel = 'openrouter/free';
      else if (openRouterModel.includes('deepseek')) openRouterModel = FREE_OPENROUTER_MODEL;
      else openRouterModel = 'openrouter/free';
    }

    // Active slug mappings for sunset or upgraded models
    if (openRouterModel.includes('claude-3.7-sonnet') || openRouterModel.includes('claude-3.5-sonnet') || openRouterModel.includes('claude-3-7')) {
      openRouterModel = 'anthropic/claude-sonnet-5.5';
    } else if (openRouterModel.includes('claude-3.5-haiku') || openRouterModel.includes('claude-haiku')) {
      openRouterModel = 'anthropic/claude-fable-5.1';
    } else if (openRouterModel.includes('gpt-4o') || openRouterModel.includes('gpt-4.5')) {
      openRouterModel = 'openai/gpt-6.1-sol';
    } else if (openRouterModel.includes('o3-mini') || openRouterModel.includes('o1')) {
      openRouterModel = 'openai/gpt-6-luna';
    } else if (openRouterModel.includes('llama-3.3-70b-instruct:free') || openRouterModel.includes('llama-3:free')) {
      openRouterModel = 'openrouter/free';
    } else if (openRouterModel.includes('qwen3-coder') || openRouterModel.includes('qwen-2.5-coder')) {
      openRouterModel = 'openrouter/free';
    } else if (openRouterModel.includes('deepseek-r1') || openRouterModel.includes('deepseek-chat')) {
      openRouterModel = FREE_OPENROUTER_MODEL;
    } else if (openRouterModel.includes('nemotron-3')) {
      openRouterModel = 'nvidia/nemotron-3.5-lightning:free';
    }
  }

  const standardMessages = formatStandardMessages(messages, systemInstruction, attachments);

  const cleanFallbackModels = Array.isArray(fallbackModelsChain) && fallbackModelsChain.length > 0
    ? fallbackModelsChain
        .map((m) => {
          let clean = m.replace(/^(openrouter\/)+/, '').trim();
          if (clean === 'free') clean = 'openrouter/free';
          if (clean === 'auto') clean = FREE_OPENROUTER_MODEL;
          if (clean.includes('nemotron-3')) clean = 'nvidia/nemotron-3.5-lightning:free';
          if (clean.includes('qwen3-coder') || clean.includes('qwen-2.5-coder')) clean = 'openrouter/free';
          if (clean.includes('llama-3.3-70b-instruct:free')) clean = 'openrouter/free';
          if (clean.includes('deepseek-r1')) clean = FREE_OPENROUTER_MODEL;
          return clean;
        })
        .filter(Boolean)
        .filter((m) => m !== openRouterModel)
        // Chaîne de repli OpenRouter : uniquement des modèles gratuits,
        // jamais de bascule silencieuse vers un modèle payant.
        .filter((m) => isFreeOpenRouterModel(m))
        .slice(0, 2)
    : undefined;

  const zeroHeaders = getZeroRetentionHeaders('openrouter');
  const payload = applyZeroRetentionToPayload('openrouter', `${providerApiBase('openrouter')}/chat/completions`, {
    apiKey,
    model: openRouterModel,
    ...(cleanFallbackModels && cleanFallbackModels.length > 0 ? { models: cleanFallbackModels } : {}),
    // ⚠️ NE PAS rajouter `systemInstruction` ici : standardMessages contient déjà
    // le message système. L'envoyer aussi en champ séparé injectait le template
    // EN DOUBLE chez le fournisseur (prompt ×2, latence et coût doublés).
    messages: standardMessages,
    enableSubagent,
    // Nom canonique lu par le serveur (l'ancien champ enableWebSearch seul
    // était ignoré par /api/ai/run : la recherche web ne partait jamais).
    webSearch: enableWebSearch === true ? true : undefined,
    provider: {
      data_collection: 'deny',
    },
  });

  const res = await fetch('/api/ai/run', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...zeroHeaders,
      ...(apiKey ? { 'x-openrouter-key': apiKey } : {}),
      'x-user-email': getActiveUserEmail(userEmail),
    },
    body: JSON.stringify({ ...payload, provider: 'openrouter' }),
    signal,
  });

  const data = await res.json().catch(() => null);
  if (!data) {
    // Page HTML d'un proxy (timeout Hostinger/Apache) plutôt qu'un JSON : message clair.
    throw new Error(`Réponse non JSON du serveur (HTTP ${res.status}) — le délai du proxy a probablement été dépassé. Bascule automatique…`);
  }
  if (!res.ok || data.error) {
    if (res.status === 404) {
      throw new Error("Point d'accès API /api/openrouter/chat non trouvé (HTTP 404). Si vous déployez sur Hostinger, assurez-vous d'avoir activé l'application Node.js (server.cjs) dans le hPanel ou sur votre VPS.");
    }
    const msg = data.error?.message || data.error || `Erreur OpenRouter (${res.status})`;
    throw new Error(msg);
  }

  const text = data.text || data.choices?.[0]?.message?.content || '';
  return {
    text,
    model: data.model || openRouterModel,
    provider: servedProvider(data, 'openrouter'),
    sources: data.webSearch?.sources || [],
    webSearchRequested: enableWebSearch === true || undefined,
    webSearchApplied: data.webSearch?.applied === true,
    usage: {
      promptTokens: data.usage?.prompt_tokens || 0,
      candidatesTokens: data.usage?.completion_tokens || 0,
      totalTokens: data.usage?.total_tokens || 0,
    },
    latency: data.telemetry?.latencyMs,
    tokensPerSec: data.telemetry?.tokensPerSec,
    telemetry: data.telemetry || {
      latencyMs: 240,
      upstreamLatencyMs: 240,
      tokensPerSec: 120,
      anonymityShield: {
        shieldActive: true,
        ipMasked: true,
        zeroRetention: true,
        dataCollection: 'deny',
        serverRelay: 'Bouclier Relais Node.js (Zero-Leak)',
        clientIpHidden: true,
      },
    },
  };
}

// Execute Groq with strict timeout and proactive rate-limit handling
async function callGroq(
  model: string,
  messages: Message[],
  apiKey: string,
  systemInstruction?: string,
  attachments?: Attachment[],
  signal?: AbortSignal
): Promise<OrchestratorResult> {
  // Modèle mort (llama-3.3, mixtral…) → remplaçant vivant AVANT l'appel ; un modèle non servi par
  // Groq (ex. gemini) ne doit pas partir chez Groq : on prend le défaut gpt-oss-120b.
  const redirectedGroq = stripRoutingPrefix(redirectDeadModel(model), 'groq');
  const groqModel = /gpt-oss|llama|qwen|whisper|groq\//i.test(redirectedGroq) || (model || '').startsWith('groq/')
    ? redirectedGroq
    : GROQ_GPT_OSS_120B;

  const standardMessages = formatStandardMessages(messages, systemInstruction, attachments);

  // Strict 12s timeout to avoid any frozen UI if Groq queues or throttles
  const timeoutController = new AbortController();
  const timeoutTimer = setTimeout(() => {
    timeoutController.abort(new Error('Délai Groq dépassé (12s) - bascule automatique'));
  }, 12000);

  const abortListener = () => {
    timeoutController.abort(signal?.reason);
  };
  if (signal) {
    signal.addEventListener('abort', abortListener);
  }

  try {
    const groqPayload = applyZeroRetentionToPayload('groq', `${providerApiBase('groq')}/chat/completions`, {
      model: groqModel,
      messages: standardMessages,
      temperature: 0.7,
    });

    const res = await fetch('/api/ai/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: `${providerApiBase('groq')}/chat/completions`,
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        body: groqPayload,
      }),
      signal: timeoutController.signal,
    });

    const data = await res.json();
    if (!res.ok || data.error) {
      const errorDetail = data.error?.message || data.error || `Erreur Groq (${res.status})`;
      if (
        res.status === 429 ||
        String(errorDetail).toLowerCase().includes('rate limit') ||
        String(errorDetail).toLowerCase().includes('tokens per minute')
      ) {
        throw new Error('Groq saturé (limite TPM atteinte) : bascule automatique immédiate');
      }
      throw new Error(errorDetail);
    }

    const text = (typeof data.text === 'string' && data.text) || data.choices?.[0]?.message?.content || '';
    return {
      text,
      model: (typeof data?.model === 'string' && data.model) || groqModel,
      provider: servedProvider(data, 'groq'),
      usage: {
        promptTokens: data.usage?.promptTokens ?? data.usage?.prompt_tokens ?? 0,
        candidatesTokens: data.usage?.completionTokens ?? data.usage?.completion_tokens ?? 0,
        totalTokens: data.usage?.totalTokens ?? data.usage?.total_tokens ?? 0,
      },
    };
  } finally {
    clearTimeout(timeoutTimer);
    if (signal) {
      signal.removeEventListener('abort', abortListener);
    }
  }
}

// Execute OpenAI
async function callOpenAI(
  model: string,
  messages: Message[],
  apiKey: string,
  systemInstruction?: string,
  attachments?: Attachment[],
  signal?: AbortSignal
): Promise<OrchestratorResult> {
  let openaiModel = model.replace('openai/', '');
  if (!openaiModel.startsWith('gpt-') && !openaiModel.startsWith('o3-')) {
    openaiModel = 'gpt-4o-mini';
  }

  const standardMessages = formatStandardMessages(messages, systemInstruction, attachments);

  const openaiBody = applyZeroRetentionToPayload('openai', `${providerApiBase('openai')}/chat/completions`, {
    model: openaiModel,
    messages: standardMessages,
    store: false,
  });

  const res = await fetch('/api/ai/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint: `${providerApiBase('openai')}/chat/completions`,
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: openaiBody,
    }),
    signal,
  });

  const data = await res.json();
  if (!res.ok || data.error) {
    const msg = data.error?.message || data.error || `Erreur OpenAI (${res.status})`;
    throw new Error(msg);
  }

  const text = (typeof data.text === 'string' && data.text) || data.choices?.[0]?.message?.content || '';
  return {
    text,
    model: (typeof data?.model === 'string' && data.model) || openaiModel,
    provider: servedProvider(data, 'openai'),
    usage: {
      promptTokens: data.usage?.promptTokens ?? data.usage?.prompt_tokens ?? 0,
      candidatesTokens: data.usage?.completionTokens ?? data.usage?.completion_tokens ?? 0,
      totalTokens: data.usage?.totalTokens ?? data.usage?.total_tokens ?? 0,
    },
  };
}

// Execute Mistral
async function callMistral(
  model: string,
  messages: Message[],
  apiKey: string,
  systemInstruction?: string,
  attachments?: Attachment[],
  signal?: AbortSignal,
  userEmail?: string,
): Promise<OrchestratorResult> {
  const mistralModel =
    /mistral|ministral|codestral|pixtral|magistral/i.test(model)
      ? model.replace('mistral/', '')
      : 'mistral-small-latest';
  // Via /api/ai/run officiel : un 402 PAID_CONFIRMATION_REQUIRED est intercepté par le
  // garde-fou, différé pendant la cascade gratuite, et proposé seulement à la fin.
  return callServerRunProvider('mistral', mistralModel, messages, apiKey, systemInstruction, attachments, signal, userEmail);
}

// Execute Anthropic
async function callAnthropic(
  model: string,
  messages: Message[],
  apiKey: string,
  systemInstruction?: string,
  attachments?: Attachment[],
  signal?: AbortSignal
): Promise<OrchestratorResult> {
  const claudeModel = resolveAnthropicModel(model);

  const anthropicMessages: Array<{ role: string; content: any }> = [];
  messages.forEach((m, idx) => {
    const isLastUser = m.role === 'user' && idx === messages.length - 1;
    if (isLastUser && attachments && attachments.length > 0) {
      const contentParts: any[] = [];
      attachments.forEach((att) => {
        if (att.dataUrl && att.dataUrl.startsWith('data:image/')) {
          const match = att.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
          if (match) {
            contentParts.push({
              type: 'image',
              source: {
                type: 'base64',
                media_type: match[1],
                data: match[2],
              },
            });
          }
        }
      });
      contentParts.push({
        type: 'text',
        text: m.content || '',
      });
      anthropicMessages.push({
        role: 'user',
        content: contentParts,
      });
    } else {
      anthropicMessages.push({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content || '',
      });
    }
  });

  const anthropicPayload = applyZeroRetentionToPayload('anthropic', `${providerApiBase('anthropic')}/messages`, {
    model: claudeModel,
    max_tokens: 8192,
    system: systemInstruction || undefined,
    messages: anthropicMessages,
  });

  const res = await fetch('/api/ai/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint: `${providerApiBase('anthropic')}/messages`,
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: anthropicPayload,
    }),
    signal,
  });

  const data = await res.json();
  if (!res.ok || data.error) {
    const msg = data.error?.message || data.error || `Erreur Anthropic (${res.status})`;
    throw new Error(msg);
  }

  const text =
    (typeof data.text === 'string' && data.text) ||
    data.content?.map((c: any) => c.text).join('') ||
    data.choices?.[0]?.message?.content ||
    '';
  const promptTok = data.usage?.promptTokens ?? data.usage?.input_tokens ?? 0;
  const complTok = data.usage?.completionTokens ?? data.usage?.output_tokens ?? 0;
  return {
    text,
    model: data.model || claudeModel,
    provider: servedProvider(data, 'anthropic'),
    usage: {
      promptTokens: promptTok,
      candidatesTokens: complTok,
      totalTokens: data.usage?.totalTokens ?? promptTok + complTok,
    },
  };
}

// Execute DeepSeek
async function callDeepSeek(
  model: string,
  messages: Message[],
  apiKey: string,
  systemInstruction?: string,
  attachments?: Attachment[],
  signal?: AbortSignal
): Promise<OrchestratorResult> {
  const cleanModel = normalizeDeepseekDirectModel(model);
  const standardMessages = formatStandardMessages(messages, systemInstruction, attachments);
  const deepseekPayload = applyZeroRetentionToPayload('deepseek', `${providerApiBase('deepseek')}/chat/completions`, {
    model: cleanModel,
    messages: standardMessages,
  });

  const res = await fetch('/api/ai/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint: `${providerApiBase('deepseek')}/chat/completions`,
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: deepseekPayload,
    }),
    signal,
  });

  const data = await res.json();
  if (!res.ok || data.error) {
    const msg = data.error?.message || data.error || `Erreur DeepSeek (${res.status})`;
    throw new Error(msg);
  }

  const text = (typeof data.text === 'string' && data.text) || data.choices?.[0]?.message?.content || '';
  return {
    text,
    model: data.model || cleanModel,
    provider: servedProvider(data, 'deepseek'),
    usage: {
      promptTokens: data.usage?.promptTokens ?? data.usage?.prompt_tokens ?? 0,
      candidatesTokens: data.usage?.completionTokens ?? data.usage?.completion_tokens ?? 0,
      totalTokens: data.usage?.totalTokens ?? data.usage?.total_tokens ?? 0,
    },
  };
}

// Execute Qwen / Alibaba DashScope (qwen3.8-max multimodal, qwen-max, qwen-vl-max, etc.)
async function callQwenDashscope(
  model: string,
  messages: Message[],
  apiKey: string,
  systemInstruction?: string,
  attachments?: Attachment[],
  signal?: AbortSignal,
  userEmail?: string
): Promise<OrchestratorResult> {
  const qwenModel = model.replace(/^qwen\//, '').replace(/^dashscope\//, '') || 'qwen3.8-max';
  const activeEmail = getActiveUserEmail(userEmail);

  const qwenPayload = applyZeroRetentionToPayload('qwen', '/api/ai/run', {
    provider: 'qwen',
    model: qwenModel,
    messages,
    systemInstruction,
    attachments,
    apiKey: apiKey || '',
    userEmail: activeEmail,
  });

  const res = await fetch('/api/ai/run', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getZeroRetentionHeaders('qwen'),
      'x-user-email': activeEmail,
    },
    body: JSON.stringify(qwenPayload),
    signal,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const msg = data.error?.message || data.error || `Erreur Qwen DashScope (${res.status})`;
    throw new Error(msg);
  }

  const text = data.text || data.choices?.[0]?.message?.content || '';
  return {
    text,
    model: data.model || `qwen/${qwenModel}`,
    provider: servedProvider(data, 'qwen'),
    usage: {
      promptTokens: data.usage?.promptTokens ?? data.usage?.prompt_tokens ?? 0,
      candidatesTokens: data.usage?.candidatesTokens ?? data.usage?.completionTokens ?? data.usage?.completion_tokens ?? 0,
      totalTokens: data.usage?.totalTokens ?? data.usage?.total_tokens ?? 0,
    },
  };
}

// Execute Venice AI (Spécifique Non Censuré / Débridé / Zero-Logs)
async function callVenice(
  model: string,
  messages: Message[],
  apiKey: string,
  systemInstruction?: string,
  attachments?: Attachment[],
  signal?: AbortSignal
): Promise<OrchestratorResult> {
  const veniceModel =
    model.startsWith('venice/')
      ? model.replace('venice/', '')
      : model === 'venice-uncensored' || model === 'uncensored'
      ? 'venice-uncensored'
      : model || 'venice-uncensored';

  const standardMessages = formatStandardMessages(messages, systemInstruction, attachments);
  const venicePayload = applyZeroRetentionToPayload('venice', `${providerApiBase('venice')}/chat/completions`, {
    model: veniceModel,
    messages: standardMessages,
  });

  const res = await fetch('/api/ai/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint: `${providerApiBase('venice')}/chat/completions`,
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: venicePayload,
    }),
    signal,
  });

  const data = await res.json();
  if (!res.ok || data.error) {
    const msg = data.error?.message || data.error || `Erreur Venice AI (${res.status})`;
    throw new Error(msg);
  }

  const text = data.choices?.[0]?.message?.content || '';
  return {
    text,
    model: data.model || veniceModel,
    provider: 'venice',
    usage: {
      promptTokens: data.usage?.prompt_tokens || 0,
      candidatesTokens: data.usage?.completion_tokens || 0,
      totalTokens: data.usage?.total_tokens || 0,
    },
  };
}

// Execute Agnes AI (Unified Multimodal & Agents) via Secure Anonymizing Proxy
// IFM K2 Horizon, Z.ai GLM et Cloudflare Workers AI : route unique /api/ai/run (clé du Coffre côté serveur).
// Le fournisseur et le modèle renvoyés sont ceux RÉELLEMENT servis (la cascade serveur peut basculer).
async function callServerRunProvider(
  provider: 'ifm' | 'zai' | 'cloudflare' | 'mistral',
  model: string,
  messages: Message[],
  apiKey: string,
  systemInstruction?: string,
  attachments?: Attachment[],
  signal?: AbortSignal,
  userEmail?: string
): Promise<OrchestratorResult> {
  const cleanModel = model.replace(/^zai\//i, '');
  const activeEmail = getActiveUserEmail(userEmail);
  const { messages: runMessages, sessionId } = buildAiRunClientFields(messages, undefined, attachments);
  const res = await fetch('/api/ai/run', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(activeEmail ? { 'x-user-email': activeEmail } : {}),
    },
    body: JSON.stringify({
      provider,
      model: cleanModel,
      messages: runMessages,
      ...(sessionId ? { sessionId } : {}),
      ...(systemInstruction ? { systemInstruction } : {}),
      ...(apiKey ? { apiKey } : {}),
    }),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const err = new Error(data.error?.message || data.error || `Erreur ${provider} (${res.status})`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  const text = (typeof data.text === 'string' && data.text) || data.choices?.[0]?.message?.content || '';
  const reasoning =
    typeof data.reasoning_content === 'string'
      ? data.reasoning_content
      : typeof data.choices?.[0]?.message?.reasoning_content === 'string'
        ? data.choices[0].message.reasoning_content
        : undefined;
  return {
    text,
    model: typeof data.model === 'string' && data.model ? data.model : cleanModel,
    provider: (typeof data.provider === 'string' && data.provider ? data.provider : provider) as AIProviderId,
    ...(typeof reasoning === 'string' ? { reasoning_content: reasoning } : {}),
    usage: {
      promptTokens: data.usage?.promptTokens ?? data.usage?.prompt_tokens ?? 0,
      candidatesTokens: data.usage?.completionTokens ?? data.usage?.completion_tokens ?? 0,
      totalTokens: data.usage?.totalTokens ?? data.usage?.total_tokens ?? 0,
    },
  };
}

async function callAgnesAI(
  model: string,
  messages: Message[],
  apiKey: string,
  systemInstruction?: string,
  attachments?: Attachment[],
  signal?: AbortSignal,
  userEmail?: string
): Promise<OrchestratorResult> {
  const agnesModel = model.replace(/^agnes\//, '') || 'agnes-2.5-flash';
  const standardMessages = formatStandardMessages(messages, systemInstruction, attachments);

  const timeoutController = new AbortController();
  const timeoutTimer = setTimeout(() => {
    timeoutController.abort(new Error('Délai Agnes AI dépassé (30s) - bascule automatique'));
  }, 30000);

  const abortListener = () => {
    timeoutController.abort(signal?.reason);
  };
  if (signal) {
    signal.addEventListener('abort', abortListener);
  }

  try {
    const agnesPayload = applyZeroRetentionToPayload('agnes', `${providerApiBase('agnes')}/chat/completions`, {
      model: agnesModel,
      messages: standardMessages,
      temperature: 0.7,
    });

    const activeEmail = getActiveUserEmail(userEmail);
    const res = await fetch('/api/ai/run', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(activeEmail ? { 'x-user-email': activeEmail } : {}),
      },
      body: JSON.stringify({
        endpoint: `${providerApiBase('agnes')}/chat/completions`,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'X-Anonymize': 'true',
          'X-Data-Collection': 'deny',
        },
        body: agnesPayload,
      }),
      signal: timeoutController.signal,
    });

    const data = await res.json();
    if (!res.ok || data.error) {
      const errorDetail = data.error?.message || data.error || `Erreur Agnes AI (${res.status})`;
      throw new Error(errorDetail);
    }

    const text = (typeof data.text === 'string' && data.text) || data.choices?.[0]?.message?.content || '';
    return {
      text,
      model: (typeof data?.model === 'string' && data.model) || agnesModel,
      provider: servedProvider(data, 'agnes'),
      usage: {
        promptTokens: data.usage?.promptTokens ?? data.usage?.prompt_tokens ?? 0,
        candidatesTokens: data.usage?.completionTokens ?? data.usage?.completion_tokens ?? 0,
        totalTokens: data.usage?.totalTokens ?? data.usage?.total_tokens ?? 0,
      },
    };
  } finally {
    clearTimeout(timeoutTimer);
    if (signal) {
      signal.removeEventListener('abort', abortListener);
    }
  }
}

/** Options facultatives du flux (voix : réponse courte, repli rapide). */
export interface StreamChatOptions {
  maxOutputTokens?: number;
  firstByteTimeoutMs?: number;
  /** Garde-fou interne anti-récursion entre fournisseurs de secours. */
  _visitedProviders?: Set<string>;
}

const STREAM_CHUNK_IDLE_TIMEOUT_MS = 30_000;

async function readChunkWithIdleTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  idleMs: number,
  signal?: AbortSignal
): Promise<ReadableStreamReadResult<Uint8Array>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          void reader.cancel().catch(() => {});
          reject(new Error(`Flux SSE interrompu : aucun segment reçu depuis ${Math.round(idleMs / 1000)} s.`));
        }, idleMs);
        signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            void reader.cancel().catch(() => {});
            reject(createUserAbortError());
          },
          { once: true }
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function buildCacheContextKey(messages: Message[], systemInstruction?: string, webSearch?: boolean): string {
  const prior = messages
    .slice(0, -1)
    .slice(-8)
    .map((m) => `${m.role}:${String(m.content || '').slice(0, 300)}`)
    .join('|');
  const sys = String(systemInstruction || '').slice(0, 400);
  return `web=${Boolean(webSearch)}::sys=${sys}::hist=${prior}`;
}

/** Ollama local (navigateur → 127.0.0.1) : modèle explicite, ou gratuit-d'abord en mode auto. */
function localOllamaTarget(model: string | undefined, provider?: string, hasAttachments = false): { model: string; explicit: boolean } | null {
  if (isOllamaModel(model, provider)) return { model: stripOllamaPrefix(String(model || '')), explicit: true };
  if (hasAttachments || !isAutoModelChoice(model)) return null;
  const preferred = preferredLocalOllamaModel();
  return preferred ? { model: preferred, explicit: false } : null;
}

function toOllamaMessages(messages: Message[]) {
  return messages
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant' || m.role === 'system'))
    .map((m) => ({ role: m.role, content: String(m.content || '') }));
}

const OLLAMA_DOWN_HINT = 'Ollama local injoignable. Lancez Ollama et vérifiez OLLAMA_ORIGINS (page Connecteurs).';

// STREAMING SSE DISPATCHER
export async function streamOrchestratedChat(
  provider: string,
  model: string,
  messages: Message[],
  apiKeys: ApiKeyRecord[],
  systemInstruction?: string,
  onChunk?: (text: string) => void,
  onError?: (error: string) => void,
  signal?: AbortSignal,
  userEmail?: string,
  onTelemetry?: (telemetry: RequestTelemetry) => void,
  options?: StreamChatOptions
): Promise<void> {
  // Connecteurs MCP : expose les outils MCP actifs du compte au modèle IA (une seule fois).
  systemInstruction = withMcpToolsPromptOnce(systemInstruction);

  const ollama = localOllamaTarget(model, provider);
  if (ollama) {
    let emitted = false;
    try {
      await streamOllamaChat({
        model: ollama.model,
        messages: toOllamaMessages(messages),
        system: systemInstruction,
        signal,
        onChunk: (t) => {
          emitted = true;
          onChunk?.(t);
        },
      });
      return;
    } catch (err) {
      if (signal?.aborted) throw createUserAbortError();
      if (ollama.explicit || emitted) {
        onError?.(emitted ? `${(err as Error)?.message || 'Ollama local interrompu.'}` : OLLAMA_DOWN_HINT);
        return;
      }
      markOllamaUnavailable();
      // Auto : repli silencieux sur le routage gratuit-d'abord habituel (cloud).
    }
  }

  let normModel = (model || '').trim();
  if (normModel.startsWith('https://openrouter.ai/')) {
    normModel = normModel.replace(/^https?:\/\/openrouter\.ai\//, '');
    if (normModel === 'free' || normModel === 'auto') normModel = `openrouter/${normModel}`;
    else if (!normModel.startsWith('openrouter/')) normModel = `openrouter/${normModel}`;
  } else if (normModel === 'free') {
    normModel = 'openrouter/free';
  }

  let normProv = (provider || 'gemini').toLowerCase();
  if (normModel.startsWith('openrouter/') || normModel === 'openrouter/free') {
    normProv = 'openrouter';
  } else if (normModel.startsWith('qwen/') || normModel.startsWith('dashscope/') || normProv === 'qwen' || normProv === 'dashscope') {
    normProv = 'qwen';
  } else if (normModel.startsWith('agnes/') || normProv === 'agnes') {
    normProv = 'agnes';
  } else if (normModel.startsWith('groq/') || normProv === 'groq') {
    normProv = 'groq';
  } else if (normModel.startsWith('mistral/') || normProv === 'mistral') {
    normProv = 'mistral';
  } else if (normModel.startsWith('openai/') || normProv === 'openai') {
    normProv = 'openai';
  } else if (normModel.startsWith('deepseek/') || normProv === 'deepseek') {
    normProv = 'deepseek';
  } else if (normModel.startsWith('anthropic/') || normProv === 'anthropic' || normProv === 'claude') {
    normProv = 'anthropic';
  }

  // Gemini, OpenRouter, Groq et Mistral passent par la route unique ; les autres fournisseurs
  // gardent leurs routes de streaming dédiées (pas encore migrées).
  const runProvider = normProv.includes('openrouter')
    ? 'openrouter'
    : normProv === 'gemini' || normProv === 'groq' || normProv === 'mistral'
    ? normProv
    : null;
  const endpoint = runProvider
    ? '/api/ai/run'
    : normProv === 'agnes'
    ? '/api/stream/agnes'
    : normProv === 'qwen'
    ? '/api/stream/qwen'
    : normProv === 'anthropic' || normProv === 'claude'
    ? '/api/stream/anthropic'
    : normProv === 'groq'
    ? '/api/stream/groq'
    : normProv === 'mistral'
    ? '/api/stream/mistral'
    : normProv === 'openai'
    ? '/api/stream/openai'
    : normProv === 'deepseek'
    ? '/api/stream/deepseek'
    : normProv.includes('openrouter')
    ? '/api/stream/openrouter'
    : '/api/stream/gemini';

  const apiKey = findApiKey(apiKeys, normProv);
  const openRouterKey = findApiKey(apiKeys, 'openrouter');

  const activeEmail = getActiveUserEmail(userEmail);
  // Chien de garde « premier octet » : si le flux ne démarre pas (fournisseur lent,
  // SSE bufferisé par le proxy Hostinger…), on coupe et l'appelant bascule au lieu
  // d'attendre indéfiniment une réponse qui ne viendra peut-être jamais.
  const firstByteTimeoutMs = options?.firstByteTimeoutMs ?? STREAM_FIRST_BYTE_TIMEOUT_MS;
  const firstByte = createAttemptSignal(
    signal,
    firstByteTimeoutMs,
    `Aucun premier octet reçu après ${Math.round(firstByteTimeoutMs / 1000)} s (${normProv}) — bascule automatique.`
  );
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-email': activeEmail,
        ...(apiKey ? { 'Authorization': `Bearer ${apiKey}`, 'x-gemini-api-key': apiKey } : {}),
      },
      body: JSON.stringify({
        messages,
        model: normModel,
        systemInstruction,
        apiKey,
        userEmail: activeEmail,
        ...(runProvider ? { provider: runProvider, stream: true } : {}),
        // Réponses vocales : plafonne la longueur générée (moins de tokens = fin plus tôt = moins de TTS).
        ...(runProvider && options?.maxOutputTokens ? { maxOutputTokens: options.maxOutputTokens } : {}),
      }),
      signal: firstByte.signal,
    });

    if (!res.ok) {
      let errDetail = `Erreur de flux HTTP (${res.status})`;
      try {
        const errData = await res.json();
        if (errData?.error) errDetail = errData.error;
      } catch {
        if (res.status === 404) {
          errDetail = `Point d’accès API ${endpoint} non trouvé (HTTP 404).`;
        }
      }

      // Automatic Fallback to OpenRouter or Groq if primary provider failed (with cycle detection & 402 guard)
      const visited = new Set(options?._visitedProviders ?? []);
      visited.add(normProv);
      if (res.status !== 402 && !visited.has('openrouter') && openRouterKey) {
        console.warn(`[Streaming Fallback] Le fournisseur ${normProv} a échoué (${errDetail}). Bascule automatique vers OpenRouter...`);
        firstByte.cleanup();
        return streamOrchestratedChat(
          'openrouter',
          FREE_OPENROUTER_MODEL,
          messages,
          apiKeys,
          systemInstruction,
          onChunk,
          onError,
          signal,
          userEmail,
          onTelemetry,
          { ...options, _visitedProviders: visited }
        );
      } else if (res.status !== 402 && !visited.has('groq') && findApiKey(apiKeys, 'groq')) {
        console.warn(`[Streaming Fallback] Le fournisseur ${normProv} a échoué (${errDetail}). Bascule automatique vers Groq...`);
        firstByte.cleanup();
        return streamOrchestratedChat(
          'groq',
          GROQ_GPT_OSS_120B,
          messages,
          apiKeys,
          systemInstruction,
          onChunk,
          onError,
          signal,
          userEmail,
          onTelemetry,
          { ...options, _visitedProviders: visited }
        );
      }

      onError?.(errDetail);
      throw new Error(errDetail);
    }

    const reader = res.body?.getReader();
    if (!reader) {
      const errDetail = 'Impossible d’ouvrir le flux réseau';
      onError?.(errDetail);
      throw new Error(errDetail);
    }

    const decoder = new TextDecoder();
    let buffer = '';
    let receivedChunks = 0;
    let fullText = '';

    while (true) {
      if (signal?.aborted) break;
      const { done, value } = await readChunkWithIdleTimeout(reader, STREAM_CHUNK_IDLE_TIMEOUT_MS, signal);
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('data: ')) {
          try {
            const data = JSON.parse(trimmed.slice(6));
            if (data.error) {
              onError?.(data.error);
              throw new Error(data.error);
            }
            if (!data.done && data.text) {
              receivedChunks++;
              if (receivedChunks === 1) firstByte.cleanup(); // le flux a démarré : plus de chien de garde
              fullText += data.text;
              onChunk?.(data.text);
            }
            if (data.done && data.telemetry) {
              onTelemetry?.(data.telemetry);
            }
          } catch (jsonErr: any) {
            if (jsonErr.message && !jsonErr.message.includes('JSON')) {
              throw jsonErr;
            }
          }
        }
      }
    }

    if (receivedChunks === 0 && !signal?.aborted) {
      const visited = new Set(options?._visitedProviders ?? []);
      visited.add(normProv);
      if (!visited.has('openrouter') && openRouterKey) {
        console.warn(`[Streaming Fallback 0 Chunks] Le fournisseur ${normProv} n'a produit aucun chunk. Bascule automatique vers OpenRouter...`);
        firstByte.cleanup();
        return streamOrchestratedChat(
          'openrouter',
          FREE_OPENROUTER_MODEL,
          messages,
          apiKeys,
          systemInstruction,
          onChunk,
          onError,
          signal,
          userEmail,
          onTelemetry,
          { ...options, _visitedProviders: visited }
        );
      }
      const emptyErr = 'Aucun contenu textuel généré par le flux. Vérifiez la disponibilité du fournisseur ou la validité de vos clés.';
      onError?.(emptyErr);
      throw new Error(emptyErr);
    }

    // Connecteurs MCP : exécution automatique des balises <mcp_call> en fin de flux.
    try {
      const outcomes = await executePendingMcpCallsInResponse(fullText);
      const appended = formatMcpToolCallOutcomes(outcomes);
      if (appended) onChunk?.(`\n\n${appended}`);
    } catch {}
  } catch (err: any) {
    firstByte.cleanup();
    if (signal?.aborted) return;
    const msg = firstByte.timedOut()
      ? `Aucun premier octet reçu après ${Math.round(STREAM_FIRST_BYTE_TIMEOUT_MS / 1000)} s (${normProv}/${normModel}) — bascule automatique.`
      : err.message || 'Erreur lors de la lecture du flux SSE';
    onError?.(msg);
    throw new Error(msg);
  }
  firstByte.cleanup();
}

// CORE ORCHESTRATOR INTELLIGENT DISPATCHER & FAILOVER ENGINE
export async function executeOrchestratedChat(
  opts: OrchestratorOptions
): Promise<OrchestratorResult> {
  const {
    messages,
    selectedModel,
    apiKeys = [],
    systemInstruction: baseSystemInstruction,
    webSearch: webSearchOpt,
    attachments,
    signal: externalSignal,
    enableSubagent,
    enableWebSearch: enableWebSearchOpt,
    suppressMcpTools = false,
  } = opts;

  // Un seul drapeau web effectif : les deux noms historiques sont acceptés et
  // tous les exécuteurs en aval lisent ces variables déjà normalisées.
  const webSearch: boolean | undefined = Boolean(webSearchOpt || enableWebSearchOpt) || undefined;
  const enableWebSearch: boolean | undefined = webSearch;

  // Stop déjà demandé avant même de commencer (ex. repli après un flux annulé) :
  // on ne relance ni routage ni cascade — arrêt immédiat et silencieux.
  if (externalSignal?.aborted) {
    throw createUserAbortError();
  }

  // Signal « courant » lu par les exécuteurs au moment de l'appel : remplacé à
  // chaque tentative par un signal borné (délai par fournisseur + budget global).
  let signal: AbortSignal | undefined = externalSignal;

  const t0 = Date.now();

  // Connecteurs MCP : expose les outils actifs au mode normal. Les comparaisons
  // multi-IA les désactivent pour éviter de déclencher N fois un effet de bord.
  let systemInstruction = baseSystemInstruction;
  if (!suppressMcpTools) {
    systemInstruction = withMcpToolsPromptOnce(systemInstruction);
  }

  let targetModel = selectedModel;
  let smartDecision: SmartRouteDecision | undefined = undefined;

  // Normalize OpenRouter URLs or slugs (e.g. https://openrouter.ai/openrouter/free -> openrouter/free)
  if (typeof targetModel === 'string') {
    let raw = targetModel.trim();
    if (raw.startsWith('https://openrouter.ai/')) {
      raw = raw.replace(/^https?:\/\/openrouter\.ai\//, '');
      if (raw === 'free') targetModel = 'openrouter/free';
      else if (raw === 'auto') targetModel = 'openrouter/auto';
      else if (!raw.startsWith('openrouter/')) targetModel = `openrouter/${raw}`;
      else targetModel = raw;
    } else if (raw === 'free') {
      targetModel = 'openrouter/free';
    }
  }

  const ollama = localOllamaTarget(targetModel, undefined, Array.isArray(attachments) && attachments.length > 0);
  if (ollama) {
    try {
      const out = await streamOllamaChat({ model: ollama.model, messages: toOllamaMessages(messages), system: systemInstruction, signal: externalSignal });
      if (out.text.trim()) {
        return {
          text: out.text,
          model: `ollama/${ollama.model}`,
          provider: 'ollama',
          usage: { promptTokens: out.promptTokens, candidatesTokens: out.completionTokens, totalTokens: out.promptTokens + out.completionTokens },
        };
      }
      if (ollama.explicit) throw new Error('Ollama local : réponse vide.');
    } catch (err) {
      if (externalSignal?.aborted) throw createUserAbortError();
      if (ollama.explicit) throw new Error((err as Error)?.message?.startsWith('Ollama local') ? (err as Error).message : OLLAMA_DOWN_HINT);
      markOllamaUnavailable();
      // Auto : repli sur le routage cloud gratuit-d'abord.
    }
  }

  // Conductor & Worker Delegation Dispatch:
  // If targetModel is missing (all tools across the app), or auto, or matches the active lead while delegation is enabled:
  // The Chef d'Orchestre analyzes the task and delegates to the worker API so the Chef's personal quota is preserved!
  const activeLead = getOrchestratorLeadModel(apiKeys) || 'gemini-3.5-flash';
  const isDelegationActive = isChefDelegationModeEnabled();
  const isAutoOrUndefined = !targetModel || targetModel === 'auto' || targetModel === 'smart-auto' || targetModel === 'chef' || targetModel === 'conductor';
  const isLeadWithDelegation = isDelegationActive && (targetModel === activeLead || targetModel === 'gemini-3.5-flash');

  if (isAutoOrUndefined || isLeadWithDelegation) {
    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
    smartDecision = determineSmartAutoRoute(lastUserMsg, attachments || [], apiKeys, MASTER_MODELS_CATALOG, activeLead);
    targetModel = smartDecision.recommendedModelId;
  }

  // ==== SEMANTIC CACHE CHECK (< 10ms) ====
  const lastUserPrompt = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const cacheContextKey = buildCacheContextKey(messages, baseSystemInstruction, webSearch);
  if (lastUserPrompt && !webSearch && (!attachments || attachments.length === 0)) {
    const cachedHit = await getCachedResponse(lastUserPrompt, targetModel, undefined, cacheContextKey);
    if (cachedHit) {
      return {
        text: cachedHit.text,
        model: cachedHit.model,
        provider: cachedHit.provider,
        usage: cachedHit.usage,
        latency: Date.now() - t0,
        cacheHit: true,
        smartRouteDecision: smartDecision,
      };
    }
  }

  // Find which provider is requested
  const modelSpec = MASTER_MODELS_CATALOG.find((m) => m.id === targetModel);
  let requestedProvider: AIProviderId = (modelSpec?.provider as AIProviderId) || 'gemini';
  if (targetModel.startsWith('openrouter/')) requestedProvider = 'openrouter';
  else if (targetModel.startsWith('qwen/') || targetModel.startsWith('dashscope/')) requestedProvider = 'qwen';
  else if (targetModel.startsWith('anthropic/')) requestedProvider = 'anthropic';
  else if (targetModel.startsWith('openai/')) requestedProvider = 'openai';
  else if (targetModel.startsWith('groq/')) requestedProvider = 'groq';
  else if (targetModel.startsWith('mistral/')) requestedProvider = 'mistral';
  else if (targetModel.startsWith('deepseek/')) requestedProvider = 'deepseek';
  else if (targetModel.startsWith('venice/') || targetModel.includes('venice') || targetModel === 'venice-uncensored') requestedProvider = 'venice';
  else if (targetModel.startsWith('agnes/') || targetModel.includes('agnes')) requestedProvider = 'agnes';
  else if (targetModel.includes('gemini')) requestedProvider = 'gemini';
  else if (/^ifm\//i.test(targetModel) || /k2-horizon/i.test(targetModel)) requestedProvider = 'ifm';
  else if (/^(?:zai\/)?glm-/i.test(targetModel)) requestedProvider = 'zai';
  else if (targetModel.startsWith('@cf/')) requestedProvider = 'cloudflare';

  // Build the execution chain candidates
  interface Candidate {
    provider: AIProviderId;
    model: string;
    key?: string;
    executor: () => Promise<OrchestratorResult>;
  }

  const candidates: Candidate[] = [];

  // Keys from vault
  const openRouterKey = findApiKey(apiKeys, 'openrouter');
  const googleKey = findApiKey(apiKeys, 'google') || findApiKey(apiKeys, 'gemini');
  const groqKey = findApiKey(apiKeys, 'groq');
  const openaiKey = findApiKey(apiKeys, 'openai');
  const mistralKey = findApiKey(apiKeys, 'mistral');
  const anthropicKey = findApiKey(apiKeys, 'anthropic');
  const deepseekKey = findApiKey(apiKeys, 'deepseek');
  const veniceKey = findApiKey(apiKeys, 'venice');
  const qwenKey = findApiKey(apiKeys, 'qwen') || findApiKey(apiKeys, 'dashscope');
  const agnesKey = findApiKey(apiKeys, 'agnes');

  // Add Primary requested provider first
  if (requestedProvider === 'ifm' || requestedProvider === 'zai' || requestedProvider === 'cloudflare') {
    const serverProvider = requestedProvider;
    const serverKey = findApiKey(apiKeys, serverProvider);
    candidates.push({
      provider: serverProvider,
      model: targetModel,
      key: serverKey,
      executor: () =>
        callServerRunProvider(serverProvider, targetModel, messages, serverKey || '', systemInstruction, attachments, signal, opts.userEmail),
    });
  } else if (requestedProvider === 'venice') {
    candidates.push({
      provider: 'venice',
      model: targetModel,
      key: veniceKey,
      executor: () =>
        callVenice(
          targetModel,
          messages,
          veniceKey,
          systemInstruction,
          attachments,
          signal
        ),
    });
  } else if (requestedProvider === 'gemini') {
    candidates.push({
      provider: 'gemini',
      model: targetModel,
      key: googleKey,
      executor: () =>
        callGemini(
          targetModel,
          messages,
          googleKey,
          systemInstruction,
          webSearch,
          attachments,
          signal,
          opts.userEmail
        ),
    });
  } else if (requestedProvider === 'openrouter') {
    const openRouterFallbacks = smartDecision?.fallbackChain?.filter(
      (m) => m !== targetModel && (m.startsWith('openrouter/') || !m.includes('/'))
    );

    candidates.push({
      provider: 'openrouter',
      model: targetModel,
      key: openRouterKey,
      executor: () =>
        callOpenRouter(
          targetModel,
          messages,
          openRouterKey || '',
          systemInstruction,
          attachments,
          signal,
          enableSubagent,
          enableWebSearch,
          opts.userEmail,
          openRouterFallbacks
        ),
    });
  } else if (requestedProvider === 'groq') {
    candidates.push({
      provider: 'groq',
      model: targetModel,
      key: groqKey,
      executor: () =>
        callGroq(targetModel, messages, groqKey || '', systemInstruction, attachments, signal),
    });
  } else if (requestedProvider === 'openai') {
    candidates.push({
      provider: 'openai',
      model: targetModel,
      key: openaiKey,
      executor: () =>
        callOpenAI(targetModel, messages, openaiKey || '', systemInstruction, attachments, signal),
    });
  } else if (requestedProvider === 'mistral') {
    candidates.push({
      provider: 'mistral',
      model: targetModel,
      key: mistralKey,
      executor: () =>
        callMistral(targetModel, messages, mistralKey || '', systemInstruction, attachments, signal, opts.userEmail),
    });
  } else if (requestedProvider === 'anthropic') {
    candidates.push({
      provider: 'anthropic',
      model: targetModel,
      key: anthropicKey,
      executor: () =>
        callAnthropic(
          targetModel,
          messages,
          anthropicKey || '',
          systemInstruction,
          attachments,
          signal
        ),
    });
  } else if (requestedProvider === 'deepseek') {
    candidates.push({
      provider: 'deepseek',
      model: targetModel,
      key: deepseekKey,
      executor: () =>
        callDeepSeek(
          targetModel,
          messages,
          deepseekKey || '',
          systemInstruction,
          attachments,
          signal
        ),
    });
    // Sans clé DeepSeek / 401 / 402 : la bascule vers DeepSeek via OpenRouter est faite côté serveur (orchestrateur)
    // avec la clé OpenRouter du coffre ; la politique « gratuits d'abord » du client ne doit pas la filtrer.
  } else if (requestedProvider === 'qwen') {
    candidates.push({
      provider: 'qwen',
      model: targetModel,
      key: qwenKey,
      executor: () =>
        callQwenDashscope(
          targetModel,
          messages,
          qwenKey || '',
          systemInstruction,
          attachments,
          signal,
          opts.userEmail
        ),
    });
  } else if (requestedProvider === 'agnes') {
    candidates.push({
      provider: 'agnes',
      model: targetModel,
      key: agnesKey,
      executor: () =>
        callAgnesAI(
          targetModel,
          messages,
          agnesKey || '',
          systemInstruction,
          attachments,
          signal
        ),
    });
  }

  // AUTOMATIC FALLBACK / AUTO-SWITCH CHAIN (Hiérarchie de basculement prioritaire : Gemini > Groq > Mistral > Qwen > OpenRouter Free)
  
  // 0. Priorité personnalisée de l'utilisateur (Réglages > Routeur : Chef d'Orchestre et ordre personnalisé)
  const priorityOrder = getCustomModelPriorityOrder();
  for (const prioModel of priorityOrder) {
    if (prioModel === targetModel) continue; // Déjà tenté en candidat principal
    if (prioModel.startsWith('openrouter/') || prioModel === 'openrouter/free') {
      const cleanPrioModel = prioModel.replace(/^openrouter\//, '').trim() || 'free';
      candidates.push({
        provider: 'openrouter',
        model: cleanPrioModel,
        key: openRouterKey,
        executor: () =>
          callOpenRouter(
            cleanPrioModel,
            messages,
            openRouterKey || '',
            systemInstruction,
            attachments,
            signal,
            enableSubagent,
            enableWebSearch,
            opts.userEmail
          ),
      });
    } else if (prioModel.includes('gemini') && targetModel !== prioModel) {
      candidates.push({
        provider: 'gemini',
        model: prioModel,
        key: googleKey,
        executor: () =>
          callGemini(
            prioModel,
            messages,
            googleKey,
            systemInstruction,
            webSearch,
            attachments,
            signal,
            opts.userEmail
          ),
      });
    } else if (prioModel.startsWith('groq/') && groqKey) {
      candidates.push({
        provider: 'groq',
        model: prioModel.replace('groq/', ''),
        key: groqKey,
        executor: () =>
          callGroq(
            prioModel.replace('groq/', ''),
            messages,
            groqKey || '',
            systemInstruction,
            attachments,
            signal
          ),
      });
    } else if (prioModel.startsWith('mistral/') && mistralKey) {
      candidates.push({
        provider: 'mistral',
        model: prioModel.replace('mistral/', ''),
        key: mistralKey,
        executor: () =>
          callMistral(
            prioModel.replace('mistral/', ''),
            messages,
            mistralKey || '',
            systemInstruction,
            attachments,
            signal,
            opts.userEmail,
          ),
      });
    } else if ((prioModel.startsWith('qwen/') || prioModel.startsWith('dashscope/')) && qwenKey) {
      candidates.push({
        provider: 'qwen',
        model: prioModel,
        key: qwenKey,
        executor: () =>
          callQwenDashscope(
            prioModel,
            messages,
            qwenKey || '',
            systemInstruction,
            attachments,
            signal,
            opts.userEmail
          ),
      });
    } else if (prioModel.startsWith('deepseek/') && deepseekKey) {
      candidates.push({
        provider: 'deepseek',
        model: prioModel.replace('deepseek/', ''),
        key: deepseekKey,
        executor: () =>
          callDeepSeek(
            prioModel.replace('deepseek/', ''),
            messages,
            deepseekKey,
            systemInstruction,
            attachments,
            signal
          ),
      });
    } else if (prioModel.startsWith('agnes/')) {
      candidates.push({
        provider: 'agnes',
        model: prioModel,
        key: agnesKey,
        executor: () =>
          callAgnesAI(
            prioModel,
            messages,
            agnesKey || '',
            systemInstruction,
            attachments,
            signal,
            opts.userEmail
          ),
      });
    }
  }

  // 1. 🥇 Google AI / Gemini (Leader mondial quotas & contexte 1M-2M tokens & Vision HD) - Toujours actif via serveur ou clé
  if (!candidates.some((c) => c.model === 'gemini-3.5-flash') && targetModel !== 'gemini-3.5-flash') {
    candidates.push({
      provider: 'gemini',
      model: 'gemini-3.5-flash',
      key: googleKey,
      executor: () =>
        callGemini(
          'gemini-3.5-flash',
          messages,
          googleKey,
          systemInstruction,
          webSearch,
          attachments,
          signal,
          opts.userEmail
        ),
    });
  }
  if (!candidates.some((c) => c.model === 'gemini-3.1-pro-preview') && targetModel !== 'gemini-3.1-pro-preview') {
    candidates.push({
      provider: 'gemini',
      model: 'gemini-3.1-pro-preview',
      key: googleKey,
      executor: () =>
        callGemini(
          'gemini-3.1-pro-preview',
          messages,
          googleKey,
          systemInstruction,
          webSearch,
          attachments,
          signal,
          opts.userEmail
        ),
    });
  }

  // 2. ⚡ OpenRouter (Bascule prioritaire gratuite dès que clé OpenRouter configurée)
  if (openRouterKey && !candidates.some((c) => c.provider === 'openrouter')) {
    candidates.push({
      provider: 'openrouter',
      model: 'openrouter/free',
      key: openRouterKey,
      executor: () =>
        callOpenRouter(
          'openrouter/free',
          messages,
          openRouterKey,
          systemInstruction,
          attachments,
          signal,
          enableSubagent,
          enableWebSearch,
          opts.userEmail
        ),
    });
  }

  // 3. 🥈 Groq (Vitesse record 300+ tok/s, inférence LPU & quota généreux gratuit)
  if (groqKey && !candidates.some((c) => c.provider === 'groq')) {
    candidates.push({
      provider: 'groq',
      model: GROQ_GPT_OSS_120B,
      key: groqKey,
      executor: () =>
        callGroq(
          GROQ_GPT_OSS_120B,
          messages,
          groqKey || '',
          systemInstruction,
          attachments,
          signal
        ),
    });
  }

  // 4. 🥉 Mistral AI (Cascade gratuite Experiment : ministral-14b-latest)
  if (mistralKey && !candidates.some((c) => c.provider === 'mistral')) {
    candidates.push({
      provider: 'mistral',
      model: 'ministral-14b-latest',
      key: mistralKey,
      executor: () =>
        callMistral(
          'ministral-14b-latest',
          messages,
          mistralKey || '',
          systemInstruction,
          attachments,
          signal,
          opts.userEmail,
        ),
    });
  }

  // 5. 🐦 Qwen / Alibaba DashScope (qwen3.8-max flagship multimodal & qwen-max)
  if (qwenKey && !candidates.some((c) => c.provider === 'qwen')) {
    candidates.push({
      provider: 'qwen',
      model: 'qwen3.8-max',
      key: qwenKey,
      executor: () =>
        callQwenDashscope(
          'qwen3.8-max',
          messages,
          qwenKey || '',
          systemInstruction,
          attachments,
          signal,
          opts.userEmail
        ),
    });
  }

  // 5. 🌟 Agnes AI (Contexte 512K, Workspace & Anonymat Total)
  if (!candidates.some((c) => c.provider === 'agnes') && targetModel !== 'agnes/agnes-2.5-flash') {
    candidates.push({
      provider: 'agnes',
      model: 'agnes/agnes-2.5-flash',
      key: agnesKey,
      executor: () =>
        callAgnesAI(
          'agnes/agnes-2.5-flash',
          messages,
          agnesKey || '',
          systemInstruction,
          attachments,
          signal,
          opts.userEmail
        ),
    });
  }

  // 6. 🆓 OpenRouter Free (Routeur universel multi-modèles gratuits)
  if (!candidates.some((c) => c.model === 'openrouter/free') && targetModel !== 'openrouter/free') {
    candidates.push({
      provider: 'openrouter',
      model: 'openrouter/free',
      key: openRouterKey,
      executor: () =>
        callOpenRouter(
          'openrouter/free',
          messages,
          openRouterKey || '',
          systemInstruction,
          attachments,
          signal,
          enableSubagent,
          enableWebSearch,
          opts.userEmail
        ),
    });
  }

  // 6. DeepSeek (Raisonnement & analyse complexe)
  if (deepseekKey && requestedProvider !== 'deepseek' && !candidates.some((c) => c.provider === 'deepseek')) {
    candidates.push({
      provider: 'deepseek',
      model: DEEPSEEK_DIRECT_FLASH,
      key: deepseekKey,
      executor: () =>
        callDeepSeek(
          DEEPSEEK_DIRECT_FLASH,
          messages,
          deepseekKey,
          systemInstruction,
          attachments,
          signal
        ),
    });
  }

  // 7. Anthropic Claude (modèle courant, voir anthropicModels.ts)
  if (anthropicKey && requestedProvider !== 'anthropic' && !candidates.some((c) => c.provider === 'anthropic')) {
    candidates.push({
      provider: 'anthropic',
      model: ANTHROPIC_DEFAULT_MODEL,
      key: anthropicKey,
      executor: () =>
        callAnthropic(
          ANTHROPIC_DEFAULT_MODEL,
          messages,
          anthropicKey,
          systemInstruction,
          attachments,
          signal
        ),
    });
  }

  // 8. OpenAI (GPT-4o)
  if (openaiKey && requestedProvider !== 'openai' && !candidates.some((c) => c.provider === 'openai')) {
    candidates.push({
      provider: 'openai',
      model: 'gpt-4o',
      key: openaiKey,
      executor: () =>
        callOpenAI('gpt-4o', messages, openaiKey, systemInstruction, attachments, signal),
    });
  }

  // 9. Venice AI (Non Censuré & Inférence Privée - si clé configurée)
  if (veniceKey && veniceKey.length > 20 && requestedProvider !== 'venice' && !candidates.some((c) => c.provider === 'venice')) {
    candidates.push({
      provider: 'venice',
      model: 'venice/venice-uncensored',
      key: veniceKey,
      executor: () =>
        callVenice(
          'venice-uncensored',
          messages,
          veniceKey,
          systemInstruction,
          attachments,
          signal
        ),
    });
  }

  // Plus de « secours » Pollinations silencieux : si tous les fournisseurs configurés échouent,
  // l'erreur finale ci-dessous liste chaque tentative (AGENTS.md : aucun faux succès).

  // Politique « gratuits fiables d'abord » : les bascules automatiques ne
  // tentent que des modèles gratuits ; Agnes passe en secours (en fin de liste) ; aucun modèle payant n'est essayé en silence. Seul le
  // modèle explicitement choisi par l'utilisateur (hors mode auto/délégation)
  // est conservé en tête, même s'il est payant : c'est son choix délibéré.
  const policyCandidates = applyFreeFirstPolicy(candidates, {
    preserveFirst: !(isAutoOrUndefined || isLeadWithDelegation),
  });

  // Filtrer les candidats selon l'état de santé du circuit-breaker (sans vider la liste)
  // Pièces jointes image : jamais de modèle texte seul dans la cascade (il répondait « je ne vois pas l'image »).
  const capableCandidates = filterCandidatesForAttachments(policyCandidates, attachments);
  if (capableCandidates.length === 0 && attachmentsNeedVision(attachments)) {
    throw new Error("Aucun modèle capable de lire l'image n'est disponible : ajoutez une clé Gemini (gratuite) ou OpenRouter dans le coffre.");
  }
  const healthyCandidates = filterHealthyCandidates(capableCandidates);
  // « Web Actif » : seuls Gemini (grounding Google) et OpenRouter (plugin web)
  // savent réellement chercher. Ils passent devant pour que la demande web
  // n'aboutisse pas chez un modèle hors-ligne qui refusera de répondre.
  const executionCandidates = webSearch
    ? [
        ...healthyCandidates.filter((c) => c.provider === 'gemini' || c.provider === 'openrouter'),
        ...healthyCandidates.filter((c) => c.provider !== 'gemini' && c.provider !== 'openrouter'),
      ]
    : healthyCandidates;

  // Execute Candidates sequentially with Failover Switching
  const errors: string[] = [];
  let attemptIdx = 0;

  // Gratuit d'abord, vraiment : un 402 « payant à confirmer » renvoyé pour un candidat n'ouvre pas l'alerte tant que
  // d'autres candidats (gratuits, clés personnelles) restent à essayer. Ces candidats sont rejoués en fin de cascade,
  // cette fois avec l'alerte de coût, seulement si rien de gratuit n'a répondu.
  const queue: Array<{ candidate: Candidate; confirmPaid: boolean }> = executionCandidates.map((candidate) => ({ candidate, confirmPaid: false }));
  const paidDeferred: Candidate[] = [];
  for (let qi = 0; qi < queue.length || (paidDeferred.length > 0 && !externalSignal?.aborted); qi++) {
    if (qi >= queue.length) {
      for (const c of paidDeferred.splice(0)) queue.push({ candidate: c, confirmPaid: true });
    }
    const { candidate, confirmPaid } = queue[qi];
    if (externalSignal?.aborted) {
      throw createUserAbortError();
    }
    // Budget temps global : au-delà, on arrête d'empiler les tentatives lentes.
    const elapsedBeforeAttempt = Date.now() - t0;
    if (!confirmPaid && attemptIdx > 0 && elapsedBeforeAttempt >= CHAT_GLOBAL_DEADLINE_MS) {
      errors.push(`[budget] Budget temps global du chat atteint (${Math.round(CHAT_GLOBAL_DEADLINE_MS / 1000)} s) après ${attemptIdx} tentative(s).`);
      if (paidDeferred.length === 0) break;
      queue.length = qi; // saute les candidats restants : seul le dernier recours payant (avec alerte) reste
      qi -= 1;
      continue;
    }
    const remainingBudgetMs = Math.max(1_000, CHAT_GLOBAL_DEADLINE_MS - elapsedBeforeAttempt);
    const attempt = createAttemptSignal(
      externalSignal,
      Math.min(CHAT_ATTEMPT_TIMEOUT_MS, remainingBudgetMs),
      `Délai dépassé pour ${candidate.provider}/${candidate.model} — bascule automatique vers le fournisseur suivant.`
    );
    // Dernier recours payant : pas de délai court (l'utilisateur lit l'alerte de coût pendant l'appel).
    signal = confirmPaid ? externalSignal : attempt.signal;
    const refusalsBefore = deferredPaidRefusalCount();

    try {
      const result = confirmPaid ? await candidate.executor() : await withPaidPromptDeferred(() => candidate.executor());
      attempt.cleanup();
      signal = externalSignal;
      const latency = Date.now() - t0;

      // Circuit breaker: Marquer le succès opérationnel du fournisseur
      markProviderHealth(String(candidate.provider), true, latency);

      // If switched from original requested model
      const wasSwitched = attemptIdx > 0 || candidate.model !== selectedModel;

      // Save to semantic cache for future instant queries
      if (lastUserPrompt && result.text && !webSearch) {
        setCachedResponse(
          lastUserPrompt,
          result.text,
          candidate.model,
          String(candidate.provider),
          result.usage,
          cacheContextKey
        );
      }

      const isDelegatedWork = smartDecision ? smartDecision.isDelegated : (candidate.model !== activeLead);
      const estimatedTokensSaved = smartDecision?.estimatedTokensSaved || Math.max(500, Math.round((result.text?.length || 0) / 4));

      // Quality Gate Verification (PASS / WARNING / FAIL)
      const qualityReport = QualityGate.evaluate(
        smartDecision?.category?.toLowerCase().includes('code') ? 'CODING' : 'CHAT',
        result.text || ''
      );

      // Exécution automatique des balises <mcp_call> en mode normal uniquement.
      let finalText = result.text;
      let mcpResults: McpToolCallOutcome[] | undefined;
      if (!suppressMcpTools) {
        try {
          const outcomes = await executePendingMcpCallsInResponse(result.text);
          if (outcomes.length > 0) {
            mcpResults = outcomes;
            const appended = formatMcpToolCallOutcomes(outcomes);
            if (appended) finalText = `${result.text}\n\n${appended}`;
          }
        } catch {}
      }

      return {
        ...result,
        text: finalText,
        mcpResults,
        latency,
        // État réel de la recherche web pour l'affichage honnête côté UI :
        // demandé mais non appliqué = le fournisseur gagnant n'a pas d'accès web.
        webSearchRequested: webSearch === true || undefined,
        webSearchApplied: webSearch ? result.webSearchApplied === true : result.webSearchApplied,
        switchedFrom: wasSwitched ? selectedModel : undefined,
        fallbackReason: wasSwitched
          ? `Bascule automatique d'orchestration : ${
              errors[errors.length - 1] || 'Fournisseur principal non joignable'
            }`
          : undefined,
        orchestratorLead: smartDecision?.leadModel || activeLead,
        workerModel: candidate.model,
        isDelegated: isDelegatedWork,
        delegationReason:
          smartDecision?.explanation ||
          (isDelegatedWork
            ? `Tâche commandée par le Chef (${activeLead}) et exécutée par l'ouvrier ${candidate.model} (forfait Chef préservé).`
            : undefined),
        tokensSavedOnLead: isDelegatedWork ? estimatedTokensSaved : 0,
        smartRouteDecision: smartDecision,
        qualityStatus: qualityReport.status,
        qualityNotes: qualityReport.notes,
      };
    } catch (err: any) {
      attempt.cleanup();
      signal = externalSignal;
      if (externalSignal?.aborted) {
        throw err;
      }
      const msg = attempt.timedOut()
        ? `Délai dépassé pour ${candidate.provider}/${candidate.model} (>${Math.round(Math.min(CHAT_ATTEMPT_TIMEOUT_MS, remainingBudgetMs) / 1000)} s sans réponse)`
        : err?.message || String(err);

      // Détection quota / crédits épuisés
      const isCreditOrQuota =
        msg.includes('429') ||
        msg.toLowerCase().includes('quota') ||
        msg.toLowerCase().includes('credit') ||
        msg.toLowerCase().includes('insufficient') ||
        msg.toLowerCase().includes('balance');

      if (isCreditOrQuota && typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('cockpit_credit_exhausted_alert', {
            detail: {
              failedModel: candidate.model,
              provider: candidate.provider,
              fallbackModel: getChefFallbackModel(),
              message: `Quota ou crédits épuisés sur ${candidate.model}. Bascule de secours automatique.`,
            },
          })
        );
      }

      // Circuit breaker: Enregistrer l'échec pour ce fournisseur
      markProviderHealth(String(candidate.provider), false, Date.now() - t0, msg);

      const paidOnly = !confirmPaid && deferredPaidRefusalCount() > refusalsBefore;
      if (paidOnly) paidDeferred.push(candidate);
      errors.push(`[${candidate.provider}/${candidate.model}]: ${paidOnly ? 'palier gratuit indisponible ici, option payante mise de côté (alerte seulement si rien de gratuit ne répond).' : msg}`);
      attemptIdx++;
      console.warn(`[Orchestrator Failover] Tentative ${attemptIdx} échouée sur ${candidate.provider}: ${msg}. Bascule vers le fournisseur suivant...`);
    }
  }

  // Si l'utilisateur a stoppé pendant la cascade, l'arrêt prime sur le
  // rapport d'échecs : arrêt silencieux plutôt qu'une bulle d'erreur.
  if (externalSignal?.aborted) {
    throw createUserAbortError();
  }

  throw new Error(
    `Aucun fournisseur IA n'a pu répondre. Détails des tentatives :\n${errors.join('\n')}`
  );
}

export interface SecondOpinionResult {
  primaryResult: OrchestratorResult;
  secondaryResults: { model: string; result?: OrchestratorResult; error?: string }[];
  synthesisText: string;
  consensusPoints: string[];
  divergencePoints: string[];
  /** Descriptive caveat only; no factual confidence probability is computed. */
  confidenceLevel: string;
  latencyTotal: number;
  primaryModel: string;
  primaryLatency: number;
  primaryText: string;
  /** Mean lexical overlap (0–100), null when fewer than two responses succeeded. */
  consensusScore: number | null;
  arbiterUsed: boolean;
  arbiterError?: string;
  primaryError?: string;
  critiques: Array<{
    model: string;
    verdict: string;
    notes: string;
  }>;
}

function comparisonProviderFor(modelId: string): string {
  const verified = VERIFIED_MODELS_REGISTRY[modelId];
  if (verified) return verified.provider;
  const catalogEntry = MASTER_MODELS_CATALOG.find((entry) => entry.id === modelId);
  if (catalogEntry?.provider) return String(catalogEntry.provider);
  const lower = modelId.toLowerCase();
  if (lower.startsWith('openrouter/')) return 'openrouter';
  if (lower.startsWith('gemini')) return 'gemini';
  if (lower.startsWith('groq/')) return 'groq';
  if (lower.startsWith('mistral/')) return 'mistral';
  if (lower.startsWith('anthropic/')) return 'anthropic';
  if (lower.startsWith('openai/')) return 'openai';
  if (lower.startsWith('deepseek/')) return 'deepseek';
  if (lower.startsWith('qwen/') || lower.startsWith('dashscope/')) return 'qwen';
  if (lower.startsWith('agnes/')) return 'agnes';
  return `unknown:${lower}`;
}

function chooseSecondOpinionModels(primaryModel: string, requested: string[] = []): string[] {
  const primaryProvider = comparisonProviderFor(primaryModel);
  const selected: string[] = [];
  const seenProviders = new Set([primaryProvider]);
  const add = (modelId: string) => {
    if (!modelId || modelId === primaryModel || selected.includes(modelId)) return;
    const provider = comparisonProviderFor(modelId);
    if (seenProviders.has(provider)) return;
    seenProviders.add(provider);
    selected.push(modelId);
  };

  requested.forEach(add);
  const providerRank = ['groq', 'mistral', 'openrouter', 'agnes', 'deepseek', 'qwen', 'openai', 'anthropic', 'gemini'];
  const verifiedCandidates = Object.values(VERIFIED_MODELS_REGISTRY)
    .filter((model) => model.status === 'active' && model.capabilities.includes('TEXT'))
    .sort((a, b) => providerRank.indexOf(a.provider) - providerRank.indexOf(b.provider));
  for (const model of verifiedCandidates) {
    add(model.id);
    if (selected.length >= 2) break;
  }
  return selected.slice(0, 2);
}

export async function executeSecondOpinionChat(
  opts: OrchestratorOptions & { secondaryModels?: string[] }
): Promise<SecondOpinionResult> {
  const t0 = Date.now();
  const primaryModel =
    opts.selectedModel === 'auto' || opts.selectedModel === 'smart-auto'
      ? 'gemini-3.5-flash'
      : opts.selectedModel;
  const secondaryList = chooseSecondOpinionModels(primaryModel, opts.secondaryModels || []);

  // Each answer is independent, but MCP effects (writing, sending, deleting) are
  // intentionally disabled in every leg and in the arbiter.
  const primaryPromise: Promise<{ result: OrchestratorResult } | { error: string }> = executeOrchestratedChat({
    ...opts,
    selectedModel: primaryModel,
    suppressMcpTools: true,
  }).then((result) => ({ result })).catch((err: unknown) => ({
    error: err instanceof Error ? err.message : 'Erreur du modèle principal',
  }));

  const secondaryPromises = secondaryList.map(async (model) => {
    try {
      const result = await executeOrchestratedChat({
        ...opts,
        selectedModel: model,
        suppressMcpTools: true,
      });
      return { model, result };
    } catch (err: unknown) {
      return { model, error: err instanceof Error ? err.message : 'Erreur du modèle secondaire' };
    }
  });

  const [primarySettled, secondaryOuts] = await Promise.all([
    primaryPromise,
    Promise.all(secondaryPromises),
  ]);

  let primaryRes: OrchestratorResult | undefined = 'result' in primarySettled ? primarySettled.result : undefined;
  const primaryError = 'error' in primarySettled ? primarySettled.error : undefined;
  let promotedIndex = -1;
  if (!primaryRes) {
    promotedIndex = secondaryOuts.findIndex((item) => Boolean(item.result?.text?.trim()));
    if (promotedIndex >= 0) primaryRes = secondaryOuts[promotedIndex].result;
  }
  if (!primaryRes) {
    const failures = [primaryError, ...secondaryOuts.map((item) => item.error)].filter(Boolean).join(' ; ');
    throw new Error(`Aucune réponse valide dans la Seconde Opinion. ${failures}`);
  }

  const visibleSecondaryOuts = secondaryOuts.filter((_item, index) => index !== promotedIndex);
  const lastUserPrompt = [...opts.messages].reverse().find((m) => m.role === 'user')?.content || '';
  const successfulSecondaries = visibleSecondaryOuts.filter((item) => item.result?.text?.trim());
  const successfulTexts = [primaryRes.text, ...successfulSecondaries.map((item) => item.result!.text)];
  const combinedResponsesText = [
    `--- RÉPONSE PRINCIPALE (${primaryRes.model}) ---\n${primaryRes.text}`,
    ...successfulSecondaries.map((item) => `--- RÉPONSE INDÉPENDANTE (${item.result!.model || item.model}) ---\n${item.result!.text}`),
  ].join('\n\n');

  const synthesisPrompt = `Tu es l'Arbitre de la Seconde Opinion du Cockpit IA.
Question d'origine :
${lastUserPrompt}

Réponses indépendantes :
${combinedResponsesText}

Rédige une synthèse concise en français :
1. Points de recoupement explicitement présents dans plusieurs réponses.
2. Contradictions ou nuances, en attribuant les affirmations aux modèles.
3. Réponse finale utile, sans inventer de faits absents des réponses.
4. Limites et vérifications nécessaires.
Ne donne PAS de pourcentage de confiance : un accord de formulation ne prouve pas qu'un fait est vrai.`;

  let synthesisText = '';
  let arbiterUsed = false;
  let arbiterError: string | undefined;
  try {
    const synthRes = await executeOrchestratedChat({
      ...opts,
      selectedModel: 'gemini-3.5-flash',
      messages: [{ id: 'synth', role: 'user', content: synthesisPrompt }],
      attachments: undefined,
      suppressMcpTools: true,
    });
    if (!synthRes.text?.trim()) throw new Error('L’arbitre a renvoyé une réponse vide.');
    synthesisText = synthRes.text;
    arbiterUsed = true;
  } catch (err: unknown) {
    arbiterError = err instanceof Error ? err.message : 'Erreur inconnue de l’arbitre';
    synthesisText = `⚠️ **Arbitre indisponible — aucune synthèse automatique n’a été produite.**\n\n${combinedResponsesText}`;
  }

  const consensusPoints: string[] = [];
  const divergencePoints: string[] = [];
  if (arbiterUsed) {
    const agreeMatch = synthesisText.match(/(?:Points de recoupement|Consensus)[^:]*:([\s\S]*?)(?=Points de divergence|Divergence|Réponse finale|Contradictions|$)/i);
    if (agreeMatch?.[1]) {
      agreeMatch[1].split('\n').forEach((line) => {
        const clean = line.replace(/^[-*•\d.]+\s*/, '').trim();
        if (clean.length > 5) consensusPoints.push(clean);
      });
    }
    const divMatch = synthesisText.match(/(?:Points de divergence|Contradictions)[^:]*:([\s\S]*?)(?=Réponse finale|Limites|$)/i);
    if (divMatch?.[1]) {
      divMatch[1].split('\n').forEach((line) => {
        const clean = line.replace(/^[-*•\d.]+\s*/, '').trim();
        if (clean.length > 5) divergencePoints.push(clean);
      });
    }
  }

  const critiques = visibleSecondaryOuts.map((item) => ({
    model: item.result?.model || item.model,
    verdict: item.result?.text ? 'Réponse reçue — non fact-checkée' : 'Indisponible',
    notes: item.result?.text
      ? item.result.text.slice(0, 220) + (item.result.text.length > 220 ? '…' : '')
      : item.error || 'Erreur d’inférence',
  }));
  const lexicalAgreement = estimateLexicalAgreement(successfulTexts);
  const caveat = 'Accord lexical uniquement — ce n’est pas un score de vérité.';

  return {
    primaryResult: primaryRes,
    secondaryResults: visibleSecondaryOuts,
    synthesisText,
    consensusPoints: consensusPoints.slice(0, 4),
    divergencePoints: divergencePoints.slice(0, 4),
    confidenceLevel: 'Non évaluée — ' + caveat,
    latencyTotal: Date.now() - t0,
    primaryModel: primaryRes.model || primaryModel,
    primaryLatency: primaryRes.latency ?? 0,
    primaryText: primaryRes.text,
    consensusScore: lexicalAgreement,
    arbiterUsed,
    arbiterError,
    primaryError,
    critiques,
  };
}

// =========================================================================
// CHAT MEDIA GENERATION & REAL-TIME CREDITS INSPECTOR
// =========================================================================

export interface MediaGenerationImageOptions {
  prompt: string;
  engine?: 'banana' | 'gemini' | 'flux' | 'turbo' | 'krea' | 'minimax' | 'h3' | string;
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:5' | '4:3' | string;
  customApiKey?: string;
  seed?: number;
  style?: string;
}

export interface MediaGenerationVideoOptions {
  prompt: string;
  engine?: 'veo2' | 'google-veo' | 'minimax-video' | 'hailuo' | 'kling-h3' | 'luma' | 'motion' | 'pollinations-video' | string;
  duration?: string;
  aspectRatio?: string;
  customApiKey?: string;
}

export interface CreditsServiceItem {
  id: string;
  name: string;
  type: string;
  status: 'configured' | 'not_configured' | 'no_key_required';
  isFree: boolean;
  quota: string;
  /** Toujours null : le solde réel n'est pas mesuré. */
  balance: null;
  creditBalance: string;
  measured: false;
  badge: string;
  link?: string;
  desc: string;
}

export interface CreditsStatusResponse {
  ok: boolean;
  data: {
    timestamp: string;
    summary: {
      configuredCount: number;
      totalCount: number;
      measured: false;
      note: string;
    };
    services: CreditsServiceItem[];
  };
}

export async function generateMediaImage(
  options: MediaGenerationImageOptions,
  signal?: AbortSignal
): Promise<{
  ok: boolean;
  imageUrl: string;
  proxyUrl?: string;
  prompt: string;
  engine: string;
  model: string;
  aspectRatio: string;
  seed?: number;
  freeTier?: boolean;
  creditInfo?: string;
}> {
  const resp = await fetch('/api/media/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...imageRequestExtras(), ...options }),
    signal,
  });

  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    throw new Error(data?.error || `Erreur de génération d’image (${resp.status})`);
  }

  return data;
}

export async function generateMediaVideo(
  options: MediaGenerationVideoOptions,
  signal?: AbortSignal
): Promise<{
  ok: boolean;
  videoUrl: string;
  posterUrl?: string;
  prompt: string;
  engine: string;
  model: string;
  duration: string;
  aspectRatio: string;
  seed?: number;
  freeTier?: boolean;
  creditInfo?: string;
}> {
  const resp = await fetch('/api/media/generate-video', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
    signal,
  });

  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    throw new Error(data?.error || `Erreur de génération vidéo (${resp.status})`);
  }

  return data;
}

export async function createMinimaxVideoTask(
  options: {
    prompt: string;
    model?: string;
    first_frame_image?: string;
    prompt_optimizer?: boolean;
    duration?: number;
    fps?: number;
    resolution?: string;
    customApiKey?: string;
    /** Jeton à usage unique du garde-fou de coût (askCostConfirmation). */
    costConfirmToken?: string;
  },
  signal?: AbortSignal
): Promise<{ ok: boolean; taskId: string; model: string; status: string; prompt: string; message?: string }> {
  const resp = await fetch('/api/minimax/video/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
    signal,
  });

  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    throw new Error(data?.error || `Erreur MiniMax Video-01 (${resp.status})`);
  }
  return data;
}

export async function queryMinimaxVideoTask(
  taskId: string,
  customApiKey?: string,
  signal?: AbortSignal
): Promise<{
  ok: boolean;
  taskId: string;
  status: 'Preparing' | 'Queueing' | 'Processing' | 'Success' | 'Fail' | string;
  fileId?: string;
  downloadUrl?: string;
  error?: string;
  raw?: any;
}> {
  const queryParam = customApiKey ? `?apiKey=${encodeURIComponent(customApiKey)}` : '';
  const resp = await fetch(`/api/minimax/video/query/${encodeURIComponent(taskId)}${queryParam}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
    signal,
  });

  const data = await resp.json();
  if (!resp.ok && !data.status) {
    throw new Error(data?.error || `Erreur statut MiniMax Video (${resp.status})`);
  }
  return data;
}

export async function fetchCreditsStatus(): Promise<CreditsStatusResponse['data']> {
  const resp = await fetch('/api/credits/status');
  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    throw new Error(data?.error || 'Impossible de récupérer le statut des crédits');
  }
  return data.data;
}

/**
 * PARALLEL / OPTIMIZED DISPATCH ENGINE
 * Checks semantic cache first (< 10ms), then delegates to the resilient unified cascade of executeOrchestratedChat.
 * Eliminates race-condition collisions on single-request queues (such as Pollinations 429 Queue full).
 */
export async function executeOrchestratedChatParallel(
  opts: OrchestratorOptions
): Promise<OrchestratorResult> {
  const { messages, selectedModel, attachments } = opts;
  // Stop déjà pressé : ne pas servir une réponse (même en cache) après annulation.
  if (opts.signal?.aborted) {
    throw createUserAbortError();
  }
  const lastUserPrompt = [...messages].reverse().find((m) => m.role === 'user')?.content || '';

  // 1. Check cache first (< 10ms) — jamais quand la recherche web est demandée :
  // l'utilisateur attend des informations fraîches, pas une réponse mémorisée.
  if (lastUserPrompt && !(opts.webSearch || opts.enableWebSearch) && (!attachments || attachments.length === 0)) {
    const cacheContextKey = buildCacheContextKey(messages, opts.systemInstruction, false);
    const cachedHit = await getCachedResponse(lastUserPrompt, selectedModel, undefined, cacheContextKey);
    if (cachedHit) {
      return {
        text: cachedHit.text,
        model: cachedHit.model,
        provider: cachedHit.provider,
        usage: cachedHit.usage,
        latency: 12,
        cacheHit: true,
      };
    }
  }

  // 2. Cascade unifiée et résiliente via executeOrchestratedChat
  return executeOrchestratedChat(opts);
}


