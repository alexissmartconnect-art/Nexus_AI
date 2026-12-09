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
  | 'pollinations'
  | 'fal'
  | 'huggingface'
  | 'ifm'
  | 'zai'
  | 'meta';
export type ChatRole = 'system' | 'user' | 'assistant';

/** Pièce jointe binaire (image, PDF) transmise au modèle — base64 sans préfixe data:. */
export interface MediaPart {
  mimeType: string;
  data: string;
  name?: string;
  /** PDF : texte extrait côté serveur et déjà recopié dans le message (lisible par un modèle texte). */
  textExtracted?: boolean;
}

export interface ChatMessage {
  role: ChatRole;
  content: string;
  /** Pièces jointes binaires du message (images, PDF). Absent = message texte pur. */
  media?: MediaPart[];
  /**
   * Trace de raisonnement IFM (K2 Horizon), à renvoyer telle quelle en multi-tours.
   * Une chaîne vide "" est une valeur valide : ne pas omettre le champ ni envoyer null.
   */
  reasoning_content?: string;
}

export interface AiRunRequest {
  /** Identifiant opaque de conversation (en-tête X-Session-ID IFM). */
  sessionId?: string;
  provider: ProviderId;
  model: string;
  messages: ChatMessage[];
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  /** Recherche web temps réel demandée par l'utilisateur (bascule « Web Actif »). */
  webSearch?: boolean;
  /** OpenRouter : modèles de repli côté serveur (champ `models`, 3 max au total, ordre = priorité). */
  fallbackModels?: string[];
}

export interface AiAdapterContext {
  decision: PrivacyDecision;
  apiKey: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  /** Nombre maximal de tentatives HTTP par appel (défaut 2) ; 1 = aucune nouvelle tentative. */
  maxAttempts?: number;
  /** Attente injectable (tests) ; défaut setTimeout. */
  sleep?: (ms: number) => Promise<void>;
  /** Requis uniquement par Cloudflare Workers AI. */
  cloudflareAccountId?: string;
  /** Région choisie par l'utilisateur pour les fournisseurs à clés régionales (Qwen…). */
  region?: { id?: string; workspaceId?: string };
  /**
   * Si fourni, l'adaptateur tente un flux (jetons au fur et à mesure).
   * N'est appelé qu'après le premier jeton réellement reçu — jamais sur une erreur d'ouverture.
   */
  onDelta?: (chunk: string) => void;
}

/** Usage tel que renvoyé par le fournisseur. measured=false ⇒ aucun chiffre réel fourni. */
export interface AiUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  measured: boolean;
  /** Jetons de réflexion (déjà inclus dans completionTokens, facturés au tarif de sortie), si le fournisseur les donne. */
  thoughtsTokens?: number;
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
  /** Trace de raisonnement (IFM) à rejouer dans l'historique. Peut être "". */
  reasoning_content?: string;
}

export type AiErrorKind =
  | 'timeout'
  | 'network'
  | 'rate_limit'
  | 'credit'
  | 'not_found'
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
  /** Secondes avant réinitialisation de la fenêtre de quota (en-têtes x-ratelimit-reset-*). */
  readonly resetSec?: number;

  constructor(
    provider: ProviderId,
    kind: AiErrorKind,
    message: string,
    extra: { status?: number; retryAfterSec?: number; remaining?: number; resetSec?: number } = {}
  ) {
    super(message);
    this.name = 'AiProviderError';
    this.provider = provider;
    this.kind = kind;
    this.status = extra.status;
    this.retryAfterSec = extra.retryAfterSec;
    this.remaining = extra.remaining;
    this.resetSec = extra.resetSec;
  }
}
