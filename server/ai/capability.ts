/**
 * Déclaration des capacités par fournisseur : gratuit/payant, rétention, streaming, outils,
 * taille de contexte. La rétention vient de la table unique de policy.ts (pas de duplication).
 * Valeurs « null » = non déclaré (inconnu) : jamais supposé.
 */
import { PROVIDER_RETENTION, type RetentionClass } from './policy';
import type { ProviderId } from './types';

export type Modality = 'text' | 'image' | 'video';

export interface ProviderCapability {
  id: ProviderId;
  label: string;
  /** Un palier gratuit existe. Un modèle gratuit reste gratuit : aucun quota gratuit n'est traité comme payant. */
  freeTier: boolean;
  retention: RetentionClass;
  modalities: Modality[];
  /** Le serveur relaie du streaming token par token. Non implémenté : false partout pour l'instant. */
  streaming: boolean;
  /** Le serveur envoie des outils (function calling). Non implémenté : false partout pour l'instant. */
  tools: boolean;
  contextTokens: number | null;
  /** Variable d'environnement contenant la clé serveur de repli. */
  keyEnv: string;
}

export const CAPABILITIES: Record<ProviderId, ProviderCapability> = {
  openrouter: {
    id: 'openrouter', label: 'OpenRouter', freeTier: true, retention: PROVIDER_RETENTION.openrouter,
    modalities: ['text'], streaming: false, tools: false, contextTokens: null, keyEnv: 'OPENROUTER_API_KEY',
  },
  gemini: {
    id: 'gemini', label: 'Google Gemini', freeTier: true, retention: PROVIDER_RETENTION.gemini,
    modalities: ['text'], streaming: false, tools: false, contextTokens: 1_048_576, keyEnv: 'GEMINI_API_KEY',
  },
  groq: {
    id: 'groq', label: 'Groq', freeTier: true, retention: PROVIDER_RETENTION.groq,
    modalities: ['text'], streaming: false, tools: false, contextTokens: 131_072, keyEnv: 'GROQ_API_KEY',
  },
  mistral: {
    id: 'mistral', label: 'Mistral', freeTier: false, retention: PROVIDER_RETENTION.mistral,
    modalities: ['text'], streaming: false, tools: false, contextTokens: 131_072, keyEnv: 'MISTRAL_API_KEY',
  },
  openai: {
    id: 'openai', label: 'OpenAI', freeTier: false, retention: PROVIDER_RETENTION.openai,
    modalities: ['text'], streaming: false, tools: false, contextTokens: 128_000, keyEnv: 'OPENAI_API_KEY',
  },
  anthropic: {
    id: 'anthropic', label: 'Anthropic Claude', freeTier: false, retention: PROVIDER_RETENTION.anthropic,
    modalities: ['text'], streaming: false, tools: false, contextTokens: 200_000, keyEnv: 'ANTHROPIC_API_KEY',
  },
  deepseek: {
    id: 'deepseek', label: 'DeepSeek', freeTier: false, retention: PROVIDER_RETENTION.deepseek,
    modalities: ['text'], streaming: false, tools: false, contextTokens: 128_000, keyEnv: 'DEEPSEEK_API_KEY',
  },
  qwen: {
    id: 'qwen', label: 'Qwen / DashScope', freeTier: false, retention: PROVIDER_RETENTION.qwen,
    modalities: ['text'], streaming: false, tools: false, contextTokens: 131_072, keyEnv: 'QWEN_API_KEY',
  },
  agnes: {
    id: 'agnes', label: 'Agnes AI', freeTier: false, retention: PROVIDER_RETENTION.agnes,
    modalities: ['text'], streaming: false, tools: false, contextTokens: 512_000, keyEnv: 'AGNES_API_KEY',
  },
  pollinations: {
    id: 'pollinations', label: 'Pollinations (images avec clé et accord)', freeTier: false, retention: PROVIDER_RETENTION.pollinations,
    modalities: ['image'], streaming: false, tools: false, contextTokens: null, keyEnv: '',
  },
  cloudflare: {
    id: 'cloudflare', label: 'Cloudflare Workers AI', freeTier: true, retention: PROVIDER_RETENTION.cloudflare,
    modalities: ['text', 'image'], streaming: false, tools: false, contextTokens: null, keyEnv: 'CLOUDFLARE_API_TOKEN',
  },
  huggingface: {
    // Pas de palier gratuit pour un compte HF gratuit (0 crédit/mois) ; 2 $/mois de crédits pour PRO.
    // Le palier réel est décidé par tierOf (AI_HF_TIER) — jamais supposé gratuit.
    id: 'huggingface', label: 'Hugging Face (Inference Providers)', freeTier: false, retention: PROVIDER_RETENTION.huggingface,
    modalities: ['text'], streaming: false, tools: false, contextTokens: null, keyEnv: 'HF_TOKEN',
  },
  fal: {
    id: 'fal', label: 'fal.ai', freeTier: false, retention: PROVIDER_RETENTION.fal,
    modalities: ['video'], streaming: false, tools: false, contextTokens: null, keyEnv: 'FAL_KEY',
  },
  ifm: {
    id: 'ifm', label: 'IFM K2 Horizon', freeTier: true, retention: PROVIDER_RETENTION.ifm,
    modalities: ['text'], streaming: false, tools: false, contextTokens: 524_288, keyEnv: 'IFM_API_KEY',
  },
  zai: {
    id: 'zai', label: 'Z.ai GLM', freeTier: true, retention: PROVIDER_RETENTION.zai,
    modalities: ['text', 'image'], streaming: false, tools: false, contextTokens: 200_000, keyEnv: 'ZAI_API_KEY',
  },
  meta: {
    // Payant à l'usage, aucun palier gratuit permanent (dev.meta.ai/docs/pricing-rate-limits). Contexte 1 M (muse-wonder-1.0).
    id: 'meta', label: 'Meta Muse', freeTier: false, retention: PROVIDER_RETENTION.meta,
    modalities: ['text'], streaming: false, tools: false, contextTokens: 1_000_000, keyEnv: 'META_API_KEY',
  },
};

export function providersFor(modality: Modality): ProviderId[] {
  return (Object.keys(CAPABILITIES) as ProviderId[]).filter((p) => CAPABILITIES[p].modalities.includes(modality));
}
