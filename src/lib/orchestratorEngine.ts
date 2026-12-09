import { clientTimeZone, isTimeSensitivePrompt } from './liveFreshness';
import { ApiKeyRecord, Attachment, Message, WebSource, AIProviderId, RequestTelemetry } from '../types';
import { isCostPromptOpen } from './costGuardClient';
import { imageRequestExtras } from './studioFree';
import {
  MASTER_MODELS_CATALOG,
  determineSmartAutoRoute,
  SmartRouteDecision,
  getCustomModelPriorityOrder,
  getOrchestratorLeadModel,
  isChefDelegationModeEnabled,
  getStoredApiKeysFromStorage,
} from './pricing';
import { inferProviderFromModelId } from './modelDefaults';
import { getCachedResponse, setCachedResponse } from './semanticCache';
import { isAutoModelChoice, isOllamaModel, markOllamaUnavailable, preferredLocalOllamaModel, streamOllamaChat, stripOllamaPrefix } from './ollamaLocal';
import { isFreeReliableModel } from './freeModelPolicy';
import { applyZeroRetentionToPayload, getZeroRetentionHeaders } from './zeroRetention';
import { QualityGate } from './aiRouter';
import { VERIFIED_MODELS_REGISTRY } from './aiRouter/capabilityRegistry';
import { estimateLexicalAgreement } from './textAgreement';
import {
  buildActiveMcpToolsSystemPrompt,
  executePendingMcpCallsInResponse,
  formatMcpToolCallOutcomes,
  type McpToolCallOutcome,
} from './mcpConnectors';

export interface OrchestratorResult {
  text: string;
  model: string;
  provider: AIProviderId | string;
  usage?: {
    promptTokens: number;
    candidatesTokens: number;
    totalTokens: number;
    /** false : le fournisseur n'a renvoyé aucun décompte (les zéros ne sont pas des mesures). */
    measured?: boolean;
    /** Jetons de réflexion (inclus dans candidatesTokens), si communiqués. */
    thoughtsTokens?: number;
  };
  sources?: WebSource[];
  /** La recherche web était demandée pour cet appel. */
  webSearchRequested?: boolean;
  /** Vrai si la recherche web native (grounding/plugin) a réellement été appliquée. */
  webSearchApplied?: boolean;
  /** Recherche web déclenchée automatiquement (question d'actualité). */
  webSearchAuto?: boolean;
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
  /** Chat/ORB : recherche web automatique côté serveur pour les questions d'actualité. */
  autoWebSearch?: boolean;
  attachments?: Attachment[];
  signal?: AbortSignal;
  enableSubagent?: boolean;
  enableWebSearch?: boolean;
  /** Disable MCP prompt injection and tool execution for parallel comparison modes. */
  suppressMcpTools?: boolean;
  /**
   * true = fiche choisie par l'utilisateur (clé absente → message clair, pas de bascule) ;
   * false = choix automatique (seul un gratuit est proposé au serveur) ; absent = comportement historique.
   */
  explicitChoice?: boolean;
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
  timeoutMessage: string,
  /** Tant que ce prédicat est vrai (alerte de coût ouverte), le délai est suspendu puis repart à zéro. */
  holdWhile?: () => boolean
): { signal: AbortSignal; cleanup: () => void; timedOut: () => boolean } {
  const controller = new AbortController();
  let didTimeout = false;
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort(externalSignal.reason);
    else externalSignal.addEventListener('abort', onExternalAbort);
  }
  let held = false;
  let timer: ReturnType<typeof setTimeout>;
  const fire = () => {
    if (holdWhile?.()) {
      held = true;
      timer = setTimeout(fire, 500);
      return;
    }
    if (held) {
      // L'utilisateur vient de répondre à l'alerte : la requête rejouée reçoit un budget complet.
      held = false;
      timer = setTimeout(fire, Math.max(250, timeoutMs));
      return;
    }
    didTimeout = true;
    controller.abort(new Error(timeoutMessage));
  };
  timer = setTimeout(fire, Math.max(250, timeoutMs));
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

// ROUTE UNIQUE /api/ai/run : le SERVEUR choisit le fournisseur et bascule (gratuit d'abord, payant en dernier
// avec accord). Le client n'a plus de cascade : un message = une requête, un seul délai, aucune nouvelle tentative.

/** Fournisseurs texte servis par l'orchestrateur serveur. */
const SERVER_TEXT_PROVIDERS: ReadonlySet<string> = new Set([
  'openrouter', 'gemini', 'groq', 'mistral', 'openai', 'anthropic', 'deepseek', 'qwen', 'agnes', 'cloudflare', 'huggingface', 'ifm', 'zai', 'meta',
]);
const KEY_ALIASES: Record<string, string[]> = { gemini: ['gemini', 'google'], qwen: ['qwen', 'dashscope'] };
const AUTO_CHOICES = new Set(['', 'auto', 'smart-auto', 'chef', 'conductor']);

/** Délai client unique d'un appel : budget global de la cascade serveur (90 s) + marge réseau. */
export const SERVER_RUN_TIMEOUT_MS = 100_000;
/**
 * Délai de l'appel JSON /api/ai/run (non-streaming, ex. créateur d'applis) : aligné au-dessus du
 * plafond dur serveur (deadline 90 s + grâce 60 s = 150 s) pour laisser la cascade essayer TOUS
 * les candidats avant de déclarer l'échec. Le streaming garde son propre timeout (premier octet).
 */
export const SERVER_RUN_JSON_TIMEOUT_MS = 170_000;

/** Échec rendu par le serveur. `cascadeDone` : le serveur a déjà tout tenté (ou attend un accord) — ne rien relancer. */
export class ServerRunError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly cascadeDone: boolean;
  constructor(message: string, status: number, opts: { code?: string; cascadeDone: boolean }) {
    super(message);
    this.name = 'ServerRunError';
    this.status = status;
    this.code = opts.code;
    this.cascadeDone = opts.cascadeDone;
  }
}

/** Après un flux en échec, faut-il UNE tentative orchestrée ? Non si le serveur a déjà tranché (cascade faite, refus payant). */
export function streamFailureNeedsFallback(err: unknown): boolean {
  if (err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError') return false;
  return !(err instanceof ServerRunError && err.cascadeDone);
}

function normalizeModelId(selected: string | undefined): string {
  let raw = String(selected || '').trim();
  if (raw.startsWith('https://openrouter.ai/')) {
    raw = raw.replace(/^https?:\/\/openrouter\.ai\//, '');
    if (raw === 'free' || raw === 'auto') return `openrouter/${raw}`;
    return raw.startsWith('openrouter/') ? raw : `openrouter/${raw}`;
  }
  return raw === 'free' ? 'openrouter/free' : raw;
}

function normalizeProviderId(p: string | undefined): string {
  const v = String(p || '').trim().toLowerCase();
  if (v === 'google') return 'gemini';
  if (v === 'dashscope') return 'qwen';
  if (v === 'claude') return 'anthropic';
  if (v.includes('openrouter')) return 'openrouter';
  return v;
}

/** Fournisseur + modèle demandés, tels que le serveur les comprend (il redirige lui-même les modèles retirés). */
export function resolveRequestedRoute(selected: string | undefined, providerHint?: string): { provider?: string; model?: string } {
  const model = normalizeModelId(selected);
  if (AUTO_CHOICES.has(model)) return {};
  const spec = MASTER_MODELS_CATALOG.find((m) => m.id === model);
  const provider = normalizeProviderId((spec?.provider as string) || inferProviderFromModelId(model) || providerHint);
  if (provider === 'venice') throw new ServerRunError("Venice AI n'est pas servi par la route IA unifiée : choisissez un autre modèle.", 400, { cascadeDone: true });
  return SERVER_TEXT_PROVIDERS.has(provider) ? { provider, model } : { model };
}

/** Clés présentes côté client (partition du compte actif uniquement), pour les fournisseurs servis par le serveur. */
function clientKeysFor(apiKeys: ApiKeyRecord[] | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of SERVER_TEXT_PROVIDERS) {
    for (const alias of KEY_ALIASES[p] ?? [p]) {
      const k = findApiKey(apiKeys || [], alias);
      if (k) {
        out[p] = k;
        break;
      }
    }
  }
  return out;
}

/** Priorité personnelle (Réglages > Routeur) transmise au serveur seulement si l'utilisateur l'a réellement définie. */
function customPriority(): string[] | undefined {
  try {
    if (!localStorage.getItem('cockpit_model_priority_order')) return undefined;
  } catch {
    return undefined;
  }
  const list = getCustomModelPriorityOrder().filter((m) => typeof m === 'string' && m.trim()).slice(0, 8);
  return list.length ? list : undefined;
}

export interface ServerRunRequest {
  messages: Message[];
  systemInstruction?: string;
  attachments?: Attachment[];
  apiKeys?: ApiKeyRecord[];
  provider?: string;
  model?: string;
  webSearch?: boolean;
  /** Chat/ORB : le serveur lance la recherche web (Gemini gratuit) si la question porte sur l'actualité. */
  autoWebSearch?: boolean;
  signal?: AbortSignal;
  userEmail?: string;
  /** Mode Équipe : seul ce fournisseur est tenté (aucune bascule serveur). */
  pinnedOnly?: boolean;
  /** Palier gratuit uniquement (aucune alerte de coût possible). */
  freeOnly?: boolean;
  /** Fiche choisie par l'utilisateur : clé absente = message clair, jamais une bascule silencieuse. */
  requireChosenKey?: boolean;
  /** Payant proposé en dernier : alerte de coût exigée même sur la clé de l'utilisateur. */
  askBeforePaid?: boolean;
  maxOutputTokens?: number;
}

function serverRunBody(req: ServerRunRequest, stream: boolean): Record<string, unknown> {
  const fields = buildAiRunClientFields(req.messages, undefined, req.attachments);
  // Nettoyage DLP local (si actif) avant envoi ; la confidentialité (rétention zéro) reste décidée par le serveur.
  const scrubbed = applyZeroRetentionToPayload('nexus', '/api/ai/run', { messages: fields.messages }).messages;
  const priority = req.pinnedOnly ? undefined : customPriority();
  return {
    messages: scrubbed,
    ...(fields.sessionId ? { sessionId: fields.sessionId } : {}),
    ...(req.systemInstruction ? { systemInstruction: req.systemInstruction } : {}),
    ...(req.provider ? { provider: req.provider } : {}),
    ...(req.model ? { model: req.model } : {}),
    apiKeys: clientKeysFor(req.apiKeys),
    ...(req.webSearch ? { webSearch: true } : {}),
    ...(req.autoWebSearch && !req.webSearch ? { autoWebSearch: true } : {}),
    // Fuseau de l'utilisateur : le serveur injecte la date et l'heure du moment dans chaque appel.
    timeZone: clientTimeZone(),
    ...(req.pinnedOnly ? { pinnedOnly: true } : {}),
    ...(req.requireChosenKey && req.model ? { requireChosenKey: true } : {}),
    ...(req.askBeforePaid ? { askBeforePaid: true } : {}),
    ...(req.freeOnly ? { freeOnly: true } : {}),
    ...(req.maxOutputTokens ? { maxOutputTokens: req.maxOutputTokens } : {}),
    ...(priority ? { preferredModels: priority } : {}),
    ...(stream ? { stream: true } : {}),
  };
}

function serverRunHeaders(provider: string | undefined, userEmail?: string, stream = false): Record<string, string> {
  const email = getActiveUserEmail(userEmail);
  return {
    'Content-Type': 'application/json',
    ...getZeroRetentionHeaders(provider),
    ...(email ? { 'x-user-email': email } : {}),
    ...(stream ? { Accept: 'text/event-stream' } : {}),
  };
}

function errorFromServer(status: number, data: any, fallbackMsg: string): ServerRunError {
  const message = (typeof data?.error === 'string' && data.error) || data?.error?.message || fallbackMsg;
  // Un JSON d'erreur = décision du serveur (cascade terminée, refus payant, requête invalide). Sans JSON (page de
  // proxy, coupure réseau), le serveur n'a peut-être rien tranché.
  return new ServerRunError(message, Number(data?.status) || status, { code: data?.code, cascadeDone: Boolean(data) });
}

function resultFromServer(data: any, req: ServerRunRequest): OrchestratorResult {
  const usage = data.usage || {};
  const promptTokens = usage.promptTokens ?? usage.prompt_tokens ?? 0;
  const completionTokens = usage.completionTokens ?? usage.completion_tokens ?? 0;
  const provider = (typeof data.provider === 'string' && data.provider) || req.provider || '';
  const model = (typeof data.model === 'string' && data.model) || req.model || '';
  const fallbacks: Array<{ reason?: string }> = Array.isArray(data.fallbacks) ? data.fallbacks : [];
  const switched = Boolean(req.model) && provider !== req.provider;
  return {
    text: (typeof data.text === 'string' && data.text) || data.choices?.[0]?.message?.content || '',
    model,
    provider,
    usage: {
      promptTokens,
      candidatesTokens: completionTokens,
      totalTokens: usage.totalTokens ?? promptTokens + completionTokens,
      ...(typeof usage.measured === 'boolean' ? { measured: usage.measured } : {}),
      ...(typeof usage.thoughtsTokens === 'number' ? { thoughtsTokens: usage.thoughtsTokens } : {}),
    },
    sources: data.webSearch?.sources || [],
    webSearchRequested: req.webSearch === true || data.webSearch?.requested === true || undefined,
    webSearchApplied: data.webSearch?.applied === true,
    ...(data.webSearch?.auto === true ? { webSearchAuto: true } : {}),
    ...(switched ? { switchedFrom: req.model, fallbackReason: `Bascule serveur : ${fallbacks[fallbacks.length - 1]?.reason || `${req.provider} indisponible`}` } : {}),
    ...(typeof data.reasoning_content === 'string' ? { reasoning_content: data.reasoning_content } : {}),
  };
}

/** Statuts transitoires du proxy/gateway : la cascade serveur tourne encore, un nouvel essai peut aboutir. */
const TRANSIENT_GATEWAY_STATUSES = new Set([502, 503, 504]);
/** Délais avant chaque nouvel essai (ms). Au-delà, l'erreur remonte à la chaîne de modèles. */
const TRANSIENT_RETRY_DELAYS_MS = [1200, 2500];

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(createUserAbortError()); return; }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(createUserAbortError()); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * UN appel à /api/ai/run (JSON). Le serveur fait la cascade ; le 402 « payant » est géré par l'intercepteur d'accord.
 * Une réponse 502/503/504 SANS JSON = coupure du proxy en cours de cascade (le serveur n'a rien tranché) :
 * on réessaie avec un court délai au lieu d'échouer aussitôt. Un JSON d'erreur = décision serveur, jamais réessayé ici.
 */
export async function runOnServer(req: ServerRunRequest): Promise<OrchestratorResult> {
  let lastError: unknown;
  for (let attemptIdx = 0; attemptIdx <= TRANSIENT_RETRY_DELAYS_MS.length; attemptIdx++) {
    if (req.signal?.aborted) throw createUserAbortError();
    const attempt = createAttemptSignal(req.signal, SERVER_RUN_JSON_TIMEOUT_MS, 'Délai dépassé : le serveur IA ne répond pas.', isCostPromptOpen);
    try {
      const res = await fetch('/api/ai/run', {
        method: 'POST',
        headers: serverRunHeaders(req.provider, req.userEmail),
        body: JSON.stringify(serverRunBody(req, false)),
        signal: attempt.signal,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.error) {
        const err = errorFromServer(res.status, data, `Réponse invalide du serveur IA (HTTP ${res.status}).`);
        if (data === null && TRANSIENT_GATEWAY_STATUSES.has(res.status) && attemptIdx < TRANSIENT_RETRY_DELAYS_MS.length) {
          lastError = err;
          await sleepAbortable(TRANSIENT_RETRY_DELAYS_MS[attemptIdx], req.signal);
          continue;
        }
        throw err;
      }
      return resultFromServer(data, req);
    } catch (err) {
      if (req.signal?.aborted) throw createUserAbortError();
      if (attempt.timedOut()) throw new ServerRunError(`Délai dépassé (${Math.round(SERVER_RUN_JSON_TIMEOUT_MS / 1000)} s) : le serveur IA n'a pas répondu.`, 504, { cascadeDone: false });
      if (err instanceof ServerRunError) throw err;
      // Coupure réseau brève (fetch rejeté sans réponse) : même traitement que le proxy.
      if (attemptIdx < TRANSIENT_RETRY_DELAYS_MS.length && err instanceof TypeError) {
        lastError = err;
        await sleepAbortable(TRANSIENT_RETRY_DELAYS_MS[attemptIdx], req.signal);
        continue;
      }
      throw err;
    } finally {
      attempt.cleanup();
    }
  }
  throw lastError ?? new ServerRunError('Réponse invalide du serveur IA.', 504, { cascadeDone: false });
}

/** Options facultatives du flux (voix : réponse courte, repli rapide). */
export interface StreamChatOptions {
  maxOutputTokens?: number;
  firstByteTimeoutMs?: number;
  /** La fiche vient d'un choix de l'utilisateur (pas de l'automatique) : clé absente = erreur claire. */
  explicitChoice?: boolean;
  /** Chat/ORB : recherche web automatique côté serveur pour les questions d'actualité. */
  autoWebSearch?: boolean;
}

const STREAM_CHUNK_IDLE_TIMEOUT_MS = 30_000;

async function readChunkWithIdleTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  idleMs: number,
  signal?: AbortSignal
): Promise<ReadableStreamReadResult<Uint8Array>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    return await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          void reader.cancel().catch(() => {});
          reject(new Error(`Flux SSE interrompu : aucun segment reçu depuis ${Math.round(idleMs / 1000)} s.`));
        }, idleMs);
        onAbort = () => {
          clearTimeout(timer);
          void reader.cancel().catch(() => {});
          reject(createUserAbortError());
        };
        signal?.addEventListener('abort', onAbort, { once: true });
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    // Sans ce retrait, chaque segment lu laissait un écouteur « abort » de plus sur le signal du Stop.
    if (onAbort) signal?.removeEventListener('abort', onAbort);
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

/** Fournisseur et modèle RÉELLEMENT servis par un flux (le libellé affiché doit être celui-là). */
export interface StreamServed {
  provider: string;
  model: string;
  /** Recherche web (explicite ou automatique) : demandée, réellement faite, sources renvoyées. */
  webSearch?: { requested: boolean; applied: boolean; auto?: boolean; sources: Array<{ title: string; url: string }> };
}

/**
 * Flux du Chat et de l'ORB : UNE requête vers /api/ai/run (cascade serveur unique, jetons au fur et à mesure).
 * Ollama local reste en direct. Si le flux n'émet rien, le bloc final `done: true` sert de repli.
 */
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
): Promise<StreamServed | undefined> {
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
      return { provider: 'ollama', model: `ollama/${ollama.model}` };
    } catch (err) {
      if (signal?.aborted) throw createUserAbortError();
      if (ollama.explicit || emitted) {
        onError?.(emitted ? `${(err as Error)?.message || 'Ollama local interrompu.'}` : OLLAMA_DOWN_HINT);
        return undefined;
      }
      markOllamaUnavailable();
      // Auto : repli silencieux sur le routage gratuit-d'abord habituel (cloud).
    }
  }

  const fail = (err: ServerRunError): never => {
    onError?.(err.message);
    throw err;
  };

  let route: { provider?: string; model?: string };
  try {
    route = resolveRequestedRoute(model, provider);
  } catch (err) {
    return fail(err as ServerRunError);
  }
  // Choix AUTOMATIQUE (explicitChoice === false) : seul un modèle gratuit fiable (ou Agnes) est proposé ; sinon le
  // serveur choisit lui-même, gratuit d'abord. Un payant décidé par l'automatique passerait pour un choix de l'utilisateur.
  if (options?.explicitChoice === false && route.provider && route.model && !isFreeReliableModel(route.provider, route.model) && route.provider !== 'agnes') {
    route = {};
  }
  const endpoint = '/api/ai/run';
  const body = serverRunBody({ messages, systemInstruction, apiKeys, ...route, maxOutputTokens: options?.maxOutputTokens, requireChosenKey: options?.explicitChoice, autoWebSearch: options?.autoWebSearch }, true);

  // Premier octet : le serveur n'ouvre le SSE qu'au premier jeton (ou au repli bloc). On laisse le budget complet
  // de la cascade (sinon on couperait une cascade légitime pour en relancer une seconde).
  const firstByteTimeoutMs = options?.firstByteTimeoutMs ?? SERVER_RUN_TIMEOUT_MS;
  const firstByte = createAttemptSignal(signal, firstByteTimeoutMs, `Aucun premier octet reçu après ${Math.round(firstByteTimeoutMs / 1000)} s.`, isCostPromptOpen);
  let served: StreamServed = { provider: route.provider || provider, model: route.model || model };
  let fullText = '';
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: serverRunHeaders(route.provider, userEmail, true),
      body: JSON.stringify(body),
      signal: firstByte.signal,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      return fail(errorFromServer(res.status, data, `Erreur de flux HTTP (${res.status}).`));
    }
    const reader = res.body?.getReader();
    if (!reader) return fail(new ServerRunError('Impossible d’ouvrir le flux réseau.', 502, { cascadeDone: false }));

    const decoder = new TextDecoder();
    let buffer = '';
    let receivedChunks = 0;
    while (!signal?.aborted) {
      const { done, value } = await readChunkWithIdleTimeout(reader, STREAM_CHUNK_IDLE_TIMEOUT_MS, signal);
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data: ') || trimmed === 'data: [DONE]') continue;
        let data: any;
        try {
          data = JSON.parse(trimmed.slice(6));
        } catch {
          continue;
        }
        if (data.error) {
          // Erreur DANS le flux : /api/ai/run a déjà fait sa cascade ; un flux direct, non (une tentative orchestrée reste permise).
          // Clé absente pour une fiche CHOISIE : on s'arrête là (message clair), sans bascule vers un autre fournisseur.
          const keyMissingForChoice = data.code === 'PROVIDER_KEY_MISSING' && options?.explicitChoice === true;
          return fail(new ServerRunError(String(data.error), Number(data.status) || 502, { code: data.code, cascadeDone: true || keyMissingForChoice }));
        }
        if (!data.done && data.text) {
          receivedChunks += 1;
          if (receivedChunks === 1) firstByte.cleanup(); // le flux a démarré : plus de chien de garde
          fullText += data.text;
          onChunk?.(data.text);
        }
        // Repli : aucun jeton n'est arrivé, le serveur envoie tout dans l'événement final.
        if (data.done && data.text && receivedChunks === 0) {
          receivedChunks += 1;
          firstByte.cleanup();
          fullText += data.text;
          onChunk?.(data.text);
        }
        if (typeof data.provider === 'string' && data.provider) served = { provider: data.provider, model: (typeof data.model === 'string' && data.model) || served.model };
        if (data.done && data.telemetry) onTelemetry?.(data.telemetry);
        if (data.done && data.webSearch && typeof data.webSearch === 'object') {
          served = {
            ...served,
            webSearch: {
              requested: data.webSearch.requested === true,
              applied: data.webSearch.applied === true,
              ...(data.webSearch.auto === true ? { auto: true } : {}),
              sources: Array.isArray(data.webSearch.sources) ? data.webSearch.sources : [],
            },
          };
        }
      }
    }
    if (receivedChunks === 0 && !signal?.aborted) {
      return fail(new ServerRunError('Aucun contenu textuel généré par le flux.', 502, { cascadeDone: true }));
    }
    // Connecteurs MCP : exécution automatique des balises <mcp_call> en fin de flux.
    try {
      const appended = formatMcpToolCallOutcomes(await executePendingMcpCallsInResponse(fullText));
      if (appended) onChunk?.(`\n\n${appended}`);
    } catch {}
    return served;
  } catch (err: any) {
    if (signal?.aborted) return undefined;
    if (err instanceof ServerRunError) throw err;
    const msg = firstByte.timedOut()
      ? `Aucun premier octet reçu après ${Math.round(firstByteTimeoutMs / 1000)} s (${served.provider}/${served.model}).`
      : err?.message || 'Erreur lors de la lecture du flux SSE';
    return fail(new ServerRunError(msg, 504, { cascadeDone: false }));
  } finally {
    firstByte.cleanup();
  }
}

// ORCHESTRATION (sans flux) : routage Chef/auto, cache sémantique, puis UN appel serveur.
export async function executeOrchestratedChat(opts: OrchestratorOptions): Promise<OrchestratorResult> {
  const {
    messages,
    selectedModel,
    apiKeys = [],
    systemInstruction: baseSystemInstruction,
    attachments,
    signal,
    suppressMcpTools = false,
  } = opts;
  // Un seul drapeau web effectif : les deux noms historiques sont acceptés.
  const webSearch: boolean | undefined = Boolean(opts.webSearch || opts.enableWebSearch) || undefined;
  // Stop déjà demandé : ni routage ni appel.
  if (signal?.aborted) throw createUserAbortError();
  const t0 = Date.now();
  // Connecteurs MCP : désactivés pour les comparaisons multi-IA (éviter N fois un effet de bord).
  const systemInstruction = suppressMcpTools ? baseSystemInstruction : withMcpToolsPromptOnce(baseSystemInstruction);
  let targetModel = normalizeModelId(selectedModel);

  const hasAttachments = Array.isArray(attachments) && attachments.length > 0;
  const ollama = localOllamaTarget(targetModel, undefined, hasAttachments);
  if (ollama) {
    try {
      const out = await streamOllamaChat({ model: ollama.model, messages: toOllamaMessages(messages), system: systemInstruction, signal });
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
      if (signal?.aborted) throw createUserAbortError();
      if (ollama.explicit) throw new Error((err as Error)?.message?.startsWith('Ollama local') ? (err as Error).message : OLLAMA_DOWN_HINT);
      markOllamaUnavailable();
    }
  }

  // Chef d'orchestre : en mode auto (ou délégation), le Chef choisit l'ouvrier ; sinon, le choix de l'utilisateur prime.
  const activeLead = getOrchestratorLeadModel(apiKeys) || 'gemini-3.5-flash';
  const isAuto = AUTO_CHOICES.has(targetModel);
  const isLeadWithDelegation = isChefDelegationModeEnabled() && (targetModel === activeLead || targetModel === 'gemini-3.5-flash');
  let smartDecision: SmartRouteDecision | undefined;
  if (isAuto || isLeadWithDelegation) {
    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
    smartDecision = determineSmartAutoRoute(lastUserMsg, attachments || [], apiKeys, MASTER_MODELS_CATALOG, activeLead);
    targetModel = smartDecision.recommendedModelId;
  }

  // Cache sémantique (< 10 ms) — jamais pour le web ni les pièces jointes.
  const lastUserPrompt = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const cacheContextKey = buildCacheContextKey(messages, baseSystemInstruction, webSearch);
  // Jamais de cache pour une question dont la réponse dépend du moment (date, météo, actualité…).
  const cacheable = Boolean(lastUserPrompt) && !webSearch && !hasAttachments && !isTimeSensitivePrompt(lastUserPrompt);
  if (cacheable) {
    const cachedHit = await getCachedResponse(lastUserPrompt, targetModel, undefined, cacheContextKey);
    if (cachedHit) {
      return { text: cachedHit.text, model: cachedHit.model, provider: cachedHit.provider, usage: cachedHit.usage, latency: Date.now() - t0, cacheHit: true, smartRouteDecision: smartDecision };
    }
  }

  // Mode auto : seul un modèle GRATUIT est proposé au serveur ; sinon le serveur choisit lui-même (gratuit d'abord).
  // Jamais de modèle payant décidé par l'automatique : il serait traité comme un choix de l'utilisateur.
  const route = resolveRequestedRoute(targetModel);
  const autoPicked = isAuto || isLeadWithDelegation || opts.explicitChoice === false;
  const ask = autoPicked && route.provider && route.model && !isFreeReliableModel(route.provider, route.model) && route.provider !== 'agnes' ? {} : route;

  const result = await runOnServer({ messages, systemInstruction, attachments, apiKeys, ...ask, requireChosenKey: opts.explicitChoice === true && !autoPicked, webSearch, autoWebSearch: opts.autoWebSearch, signal, userEmail: opts.userEmail });
  const latency = Date.now() - t0;
  if (cacheable && result.text) {
    setCachedResponse(lastUserPrompt, result.text, result.model, String(result.provider), result.usage, cacheContextKey);
  }
  const isDelegatedWork = smartDecision ? smartDecision.isDelegated : result.model !== activeLead;
  const qualityReport = QualityGate.evaluate(smartDecision?.category?.toLowerCase().includes('code') ? 'CODING' : 'CHAT', result.text || '');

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
    orchestratorLead: smartDecision?.leadModel || activeLead,
    workerModel: result.model,
    isDelegated: isDelegatedWork,
    delegationReason:
      smartDecision?.explanation ||
      (isDelegatedWork ? `Tâche commandée par le Chef (${activeLead}) et exécutée par ${result.model}.` : undefined),
    tokensSavedOnLead: isDelegatedWork ? smartDecision?.estimatedTokensSaved || Math.max(500, Math.round((result.text?.length || 0) / 4)) : 0,
    smartRouteDecision: smartDecision,
    qualityStatus: qualityReport.status,
    qualityNotes: qualityReport.notes,
  };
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

/** Alias historique : l'orchestration est désormais une seule requête serveur (le cache est vérifié dedans). */
export const executeOrchestratedChatParallel = executeOrchestratedChat;
