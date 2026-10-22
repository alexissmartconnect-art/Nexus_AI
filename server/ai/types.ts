/**
 * Contrat commun des adaptateurs fournisseurs.
 * Un adaptateur reçoit une DÉCISION de confidentialité (PrivacyDecision) : il ne lit
 * jamais req.body.zeroRetention ni le localStorage.
 */
import type { PrivacyDecision } from './policy';

export type ProviderId =
  | 'openrouter'
  | 'gemini'
  | 'groq'
  | 'mistral'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'qwen'
  | 'agnes'
  | 'cloudflare'
  | 'fal';
export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface AiRunRequest {
  provider: ProviderId;
  model: string;
  messages: ChatMessage[];
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  /** Recherche web temps réel demandée par l'utilisateur (bascule « Web Actif »). */
  webSearch?: boolean;
}

export interface AiAdapterContext {
  decision: PrivacyDecision;
  apiKey: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  /** Requis uniquement par Cloudflare Workers AI. */
  cloudflareAccountId?: string;
}

/** Usage tel que renvoyé par le fournisseur. measured=false ⇒ aucun chiffre réel fourni. */
export interface AiUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  measured: boolean;
}

export interface AiProviderResult {
  text: string;
  provider: ProviderId;
  model: string;
  usage: AiUsage;
  /** Informations de quota renvoyées par le fournisseur (en-têtes), si présentes. */
  rateLimit?: { remaining?: number; retryAfterSec?: number };
  /** Vrai si l'outil de recherche web natif du fournisseur a réellement été activé. */
  webSearchApplied?: boolean;
  /** Sources web réellement retournées par le fournisseur (grounding/citations). */
  sources?: Array<{ title: string; url: string }>;
}

export type AiErrorKind =
  | 'timeout'
  | 'network'
  | 'rate_limit'
  | 'auth'
  | 'policy'
  | 'empty'
  | 'http'
  | 'unsupported'
  | 'config';

export class AiProviderError extends Error {
  readonly kind: AiErrorKind;
  readonly provider: ProviderId;
  readonly status?: number;
  readonly retryAfterSec?: number;
  readonly remaining?: number;

  constructor(
    provider: ProviderId,
    kind: AiErrorKind,
    message: string,
    extra: { status?: number; retryAfterSec?: number; remaining?: number } = {}
  ) {
    super(message);
    this.name = 'AiProviderError';
    this.provider = provider;
    this.kind = kind;
    this.status = extra.status;
    this.retryAfterSec = extra.retryAfterSec;
    this.remaining = extra.remaining;
  }
}
