/**
 * MULTI-PROVIDER AI ROUTER — CAPABILITY REGISTRY
 * 
 * Authoritative registry of model capabilities, context limits,
 * and pricing metrics.
 */

import { ModelCapability, ModelMetadata } from './types';

export const VERIFIED_MODELS_REGISTRY: Record<string, ModelMetadata> = {
  // Google Gemini Native Models
  'gemini-3.7-flash': {
    id: 'gemini-3.7-flash',
    name: 'Gemini 3.7 Flash',
    provider: 'gemini',
    capabilities: ['TEXT', 'FAST', 'FREE', 'CODE', 'REASONING', 'LONG_CONTEXT', 'VISION', 'MULTIMODAL', 'AUDIO', 'TOOLS', 'STRUCTURED_OUTPUT', 'WEB'],
    contextWindow: 1048576,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 0.14,
      completionPerMillionEur: 0.55,
      isVerifiedFree: true,
    },
    latencyScoreMs: 380,
    tokensPerSec: 140,
    status: 'active',
  },
  'gemini-3.8-flash': {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    provider: 'gemini',
    capabilities: ['TEXT', 'FAST', 'FREE', 'CODE', 'LONG_CONTEXT', 'VISION', 'MULTIMODAL', 'AUDIO', 'TOOLS', 'STRUCTURED_OUTPUT', 'WEB'],
    contextWindow: 1048576,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 0.14,
      completionPerMillionEur: 0.55,
      isVerifiedFree: true,
    },
    latencyScoreMs: 310,
    tokensPerSec: 165,
    status: 'active',
  },
  'gemini-3.1-pro-preview': {
    id: 'gemini-3.1-pro-preview',
    name: 'Gemini 3.1 Pro (Preview)',
    provider: 'gemini',
    capabilities: ['TEXT', 'CODE', 'REASONING', 'LONG_CONTEXT', 'VISION', 'MULTIMODAL', 'TOOLS', 'STRUCTURED_OUTPUT', 'WEB'],
    contextWindow: 2097152,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 1.15,
      completionPerMillionEur: 4.60,
      isVerifiedFree: false,
    },
    latencyScoreMs: 750,
    tokensPerSec: 75,
    status: 'active',
  },
  'gemini-2.5-flash': {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    provider: 'gemini',
    capabilities: ['TEXT', 'FAST', 'FREE', 'CODE', 'LONG_CONTEXT', 'VISION', 'MULTIMODAL', 'TOOLS', 'STRUCTURED_OUTPUT', 'WEB'],
    contextWindow: 1048576,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 0.07,
      completionPerMillionEur: 0.28,
      isVerifiedFree: true,
    },
    latencyScoreMs: 290,
    tokensPerSec: 160,
    status: 'active',
  },

  // OpenRouter Free Models
  'openrouter/meta-llama/llama-3.3-70b-instruct:free': {
    id: 'openrouter/meta-llama/llama-3.3-70b-instruct:free',
    name: 'Llama 3.3 70B (Free OpenRouter)',
    provider: 'openrouter',
    capabilities: ['TEXT', 'FAST', 'FREE', 'CODE', 'REASONING', 'LONG_CONTEXT', 'STRUCTURED_OUTPUT'],
    contextWindow: 131072,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 0,
      completionPerMillionEur: 0,
      isVerifiedFree: true,
    },
    latencyScoreMs: 420,
    tokensPerSec: 120,
    status: 'active',
  },
  'openrouter/google/gemma-4-31b-it:free': {
    id: 'openrouter/google/gemma-4-31b-it:free',
    name: 'Gemma 4 31B (Free OpenRouter)',
    provider: 'openrouter',
    capabilities: ['TEXT', 'FAST', 'FREE', 'CODE', 'LONG_CONTEXT', 'STRUCTURED_OUTPUT'],
    contextWindow: 131072,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 0,
      completionPerMillionEur: 0,
      isVerifiedFree: true,
    },
    latencyScoreMs: 360,
    tokensPerSec: 135,
    status: 'active',
  },
  'openrouter/mistralai/mistral-small-24b-instruct-2501:free': {
    id: 'openrouter/mistralai/mistral-small-24b-instruct-2501:free',
    name: 'Mistral Small 24B (Free OpenRouter)',
    provider: 'openrouter',
    capabilities: ['TEXT', 'FAST', 'FREE', 'CODE', 'REASONING', 'STRUCTURED_OUTPUT'],
    contextWindow: 32768,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 0,
      completionPerMillionEur: 0,
      isVerifiedFree: true,
    },
    latencyScoreMs: 340,
    tokensPerSec: 145,
    status: 'active',
  },

  // OpenRouter High-Performance Models
  'openrouter/anthropic/claude-3.7-sonnet': {
    id: 'openrouter/anthropic/claude-3.7-sonnet',
    name: 'Claude 3.7 Sonnet',
    provider: 'openrouter',
    capabilities: ['TEXT', 'CODE', 'REASONING', 'LONG_CONTEXT', 'VISION', 'MULTIMODAL', 'TOOLS', 'STRUCTURED_OUTPUT'],
    contextWindow: 200000,
    maxOutputTokens: 16384,
    pricing: {
      promptPerMillionEur: 2.76,
      completionPerMillionEur: 13.80,
      isVerifiedFree: false,
    },
    latencyScoreMs: 650,
    tokensPerSec: 85,
    status: 'active',
  },
  'openrouter/deepseek/deepseek-r1': {
    id: 'openrouter/deepseek/deepseek-r1',
    name: 'DeepSeek R1',
    provider: 'openrouter',
    capabilities: ['TEXT', 'CHEAP', 'CODE', 'REASONING', 'LONG_CONTEXT'],
    contextWindow: 131072,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 0.50,
      completionPerMillionEur: 2.02,
      isVerifiedFree: false,
    },
    latencyScoreMs: 820,
    tokensPerSec: 65,
    status: 'active',
  },
  'openrouter/deepseek/deepseek-chat': {
    id: 'openrouter/deepseek/deepseek-chat',
    name: 'DeepSeek V3',
    provider: 'openrouter',
    capabilities: ['TEXT', 'FAST', 'CHEAP', 'CODE', 'LONG_CONTEXT', 'STRUCTURED_OUTPUT'],
    contextWindow: 65536,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 0.13,
      completionPerMillionEur: 0.26,
      isVerifiedFree: false,
    },
    latencyScoreMs: 380,
    tokensPerSec: 130,
    status: 'active',
  },
  'openrouter/qwen/qwen-2.5-coder-32b-instruct': {
    id: 'openrouter/qwen/qwen-2.5-coder-32b-instruct',
    name: 'Qwen 2.5 Coder 32B',
    provider: 'openrouter',
    capabilities: ['TEXT', 'FAST', 'CHEAP', 'CODE', 'LONG_CONTEXT', 'STRUCTURED_OUTPUT'],
    contextWindow: 131072,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 0.14,
      completionPerMillionEur: 0.41,
      isVerifiedFree: false,
    },
    latencyScoreMs: 370,
    tokensPerSec: 130,
    status: 'active',
  },

  // Groq Ultra-Fast Models
  'groq/llama-3.3-70b-versatile': {
    id: 'groq/llama-3.3-70b-versatile',
    name: 'Llama 3.3 70B (Groq)',
    provider: 'groq',
    capabilities: ['TEXT', 'FAST', 'CODE', 'REASONING', 'LONG_CONTEXT', 'STRUCTURED_OUTPUT', 'TOOLS'],
    contextWindow: 131072,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 0.55,
      completionPerMillionEur: 0.73,
      isVerifiedFree: false,
    },
    latencyScoreMs: 140,
    tokensPerSec: 280,
    status: 'active',
  },

  // Mistral Native Models
  'mistral/codestral-2501': {
    id: 'mistral/codestral-2501',
    name: 'Codestral 2501',
    provider: 'mistral',
    capabilities: ['TEXT', 'FAST', 'CODE', 'LONG_CONTEXT', 'TOOLS', 'STRUCTURED_OUTPUT'],
    contextWindow: 262144,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 0.28,
      completionPerMillionEur: 0.83,
      isVerifiedFree: false,
    },
    latencyScoreMs: 320,
    tokensPerSec: 140,
    status: 'active',
  },

  // Agnes AI Intelligent Agent Models
  'agnes/agnes-2.5-flash': {
    id: 'agnes/agnes-2.5-flash',
    name: 'Agnes 2.5 Flash',
    provider: 'agnes',
    capabilities: ['TEXT', 'FAST', 'CODE', 'REASONING', 'LONG_CONTEXT', 'VISION', 'MULTIMODAL', 'STRUCTURED_OUTPUT'],
    contextWindow: 524288,
    maxOutputTokens: 8192,
    pricing: {
      promptPerMillionEur: 0.14,
      completionPerMillionEur: 0.55,
      isVerifiedFree: true,
    },
    latencyScoreMs: 310,
    tokensPerSec: 160,
    status: 'active',
  },
};

/**
 * Validates if a model satisfies all required capabilities.
 * If any capability is missing, returns false.
 */
export function modelMatchesCapabilities(
  model: ModelMetadata,
  requiredCaps: ModelCapability[]
): boolean {
  return requiredCaps.every((reqCap) => model.capabilities.includes(reqCap));
}
