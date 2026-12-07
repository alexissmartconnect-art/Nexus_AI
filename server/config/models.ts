/**
 * Registre centralisé des modèles IA.
 * Tout modèle référencé doit être vérifié contre la documentation officielle.
 */

import { DEAD_MODEL_REDIRECTS, GEMINI_FLASH, GEMINI_FLASH_LITE, GROQ_GPT_OSS_120B, GROQ_GPT_OSS_20B, AGNES_FLASH, redirectDeadModel } from '../../src/lib/modelDefaults';
import { ANTHROPIC_DEFAULT_MODEL, ANTHROPIC_FAST_MODEL, ANTHROPIC_OPUS_MODEL } from '../../src/lib/anthropicModels';

/**
 * Modèles Gemini ARRÊTÉS (shutdown passé au 25/10/2026, source :
 * https://ai.google.dev/gemini-api/docs/deprecations) → remplaçant recommandé.
 * Ils ne doivent plus jamais être appelés : on redirige avant l'appel réseau.
 */
export const RETIRED_GEMINI_MODELS: Record<string, string> = {
  'gemini-2.0-flash': GEMINI_FLASH,
  'gemini-2.0-flash-001': GEMINI_FLASH,
  'gemini-2.0-flash-lite': GEMINI_FLASH_LITE,
  'gemini-2.0-flash-lite-001': GEMINI_FLASH_LITE,
  'gemini-2.0-flash-lite-preview': GEMINI_FLASH_LITE,
  'gemini-2.0-flash-lite-preview-02-05': GEMINI_FLASH_LITE,
  'gemini-2.0-flash-live-001': 'gemini-3.8-live',
  'gemini-live-2.5-flash-preview': 'gemini-3.8-live',
  'gemini-2.5-flash-preview-05-20': GEMINI_FLASH,
  'gemini-2.5-flash-preview-09-25': GEMINI_FLASH,
  'gemini-2.5-flash-lite-preview-09-2025': GEMINI_FLASH_LITE,
  'gemini-2.5-flash-image-preview': 'gemini-3.1-flash-lite-image',
  'gemini-2.0-flash-preview-image-generation': 'gemini-3.1-flash-lite-image',
  'imagen-4.0-generate-001': 'gemini-3.1-flash-lite-image',
  'imagen-4.0-fast-generate-001': 'gemini-3.1-flash-lite-image',
  'imagen-4.0-ultra-generate-001': 'gemini-3.1-flash-lite-image',
  'gemini-3-pro-preview': 'gemini-3.1-pro-preview',
  'gemini-3.1-flash-lite-preview': GEMINI_FLASH_LITE,
  // Veo 3.1 Preview arrêté dans l'API Gemini le 22/10/2026 (ai.google.dev/gemini-api/docs/video) → Gemini Omni Flash.
  'veo-3.1-generate-preview': 'gemini-omni-1.2-flash',
  'veo-3.1-fast-generate-preview': 'gemini-omni-1.2-flash',
  'veo-3.1-lite-generate-preview': 'gemini-omni-1.2-flash',
};

export const VERIFIED_MODELS = {
  gemini: {
    flash: GEMINI_FLASH,
    flashLite: GEMINI_FLASH_LITE,
    pro: 'gemini-3.1-pro-preview',
    // Vérifié par appel réel le 07/12/2026 (remplace gemini-3.8-live au même prix). Repli seulement si GET /models échoue.
    live: 'gemini-4-live',
    image: 'gemini-3.1-flash-lite-image',
    tts: 'gemini-3.8-flash-lite-tts',
    cascade: [
      GEMINI_FLASH,
      GEMINI_FLASH_LITE,
    ],
  },
  anthropic: {
    sonnet: ANTHROPIC_DEFAULT_MODEL,
    haiku: ANTHROPIC_FAST_MODEL,
    opus: ANTHROPIC_OPUS_MODEL,
  },
  openai: {
    gpt4o: 'gpt-4o',
    gpt4oMini: 'gpt-4o-mini',
    gpt41: 'gpt-4.1',
    gpt41Mini: 'gpt-4.1-mini',
    o3Mini: 'gpt-5-nano', // o3-mini absent de GET /models OpenAI (vérifié 01/12/2026)
    o4Mini: 'gpt-5-mini', // o4-mini absent de GET /models OpenAI (01/12/2026) ; o1-mini : 404 model_not_found (vérifié le 26/10/2026)
  },
  deepseek: {
    // Noms officiels actuels (GET /models + docs du 27/10/2026). `deepseek-chat` / `deepseek-reasoner` ne sont plus listés.
    chat: 'deepseek-flash',
    reasoner: 'deepseek-v4-pro',
  },
  mistral: {
    large: 'mistral-large-latest',
    codestral: 'codestral-latest',
    small: 'mistral-small-latest',
  },
  // Modèles Groq vérifiés le 25/10/2026 (llama-3.3-70b-versatile, llama-3.1-8b-instant → 404 ;
  // mixtral-8x7b-32768 → décommissionné).
  groq: {
    gptOss120b: GROQ_GPT_OSS_120B,
    gptOss20b: GROQ_GPT_OSS_20B,
    qwen3_27b: 'qwen/qwen3.8-27b',
    whisper: 'whisper-large-v3-turbo',
  },
  qwen: {
    max: 'qwen-max',
    plus: 'qwen-plus',
    flash: 'qwen-flash', // qwen-turbo : absent de GET /models (intl) au 29/10/2026, successeur officiel qwen-flash
    vl: 'qwen3-vl-plus', // qwen-vl-max : 404 model_not_found (vérifié le 26/10/2026)
  },
  openrouter: {
    free: 'openrouter/free',
    auto: 'openrouter/auto',
    aliases: {
      'claude-sonnet-4.5': 'anthropic/claude-sonnet-4.5',
      'claude-3.5-haiku': 'anthropic/claude-haiku-4.5',
      'gpt-4o': 'openai/gpt-4o',
      'gpt-4o-mini': 'openai/gpt-4o-mini',
      'o3-mini': 'openai/gpt-5-nano', // o3-mini retiré d'OpenRouter ; GPT-5 Nano = raisonnement léger le moins cher
      'deepseek-r1': 'deepseek/deepseek-chat',
      'deepseek-chat': 'deepseek/deepseek-chat',
      'qwen-2.5-coder-32b': 'qwen/qwen-2.5-coder-32b-instruct',
      'qwen-2.5-72b': 'qwen/qwen-2.5-72b-instruct',
      'mistral-large': 'mistralai/mistral-large-4-0',
    } as Record<string, string>,
  },
  agnes: {
    flash25: 'agnes-2.5-flash',
    flash30: AGNES_FLASH,
    image20: 'agnes-image-2.0-flash',
    image21: 'agnes-image-2.1-flash',
    video25: 'agnes-video-2.5',
  },
  minimax: {
    image01: 'image-01',
    video01: 'video-01',
  },
  krea: {
    krea1: 'krea-1',
    flux: 'flux',
  },
} as const;

export function resolveOpenRouterAlias(model: string): string {
  const clean = model.trim().replace(/^openrouter\//, '');
  const aliases = VERIFIED_MODELS.openrouter.aliases;
  if (aliases[clean]) return aliases[clean];
  if (clean.includes('/')) return clean;
  return `openrouter/${clean}`;
}

export function cleanOpenRouterModelName(model?: string): string {
  if (!model) return 'openrouter/free';
  let m = redirectDeadModel(model.trim()).replace(/^https?:\/\/openrouter\.ai\//, '').replace(/^\/+|\/+$/g, '');
  while (m.startsWith('openrouter/openrouter/')) m = m.replace(/^openrouter\//, '');
  if (m === 'openrouter/free' || m === 'free') return 'openrouter/free';
  if (m === 'openrouter/auto' || m === 'auto') return 'openrouter/auto';
  return resolveOpenRouterAlias(m);
}

export function normalizeGeminiModel(model?: string): string {
  if (!model) return VERIFIED_MODELS.gemini.flash;
  const requested = model.trim().replace(/^models\//i, '');
  const m = requested.toLowerCase();
  if (RETIRED_GEMINI_MODELS[m]) return RETIRED_GEMINI_MODELS[m];
  // Modèles Gemini arrêtés ou inutilisables constatés (DEAD_MODEL_REDIRECTS).
  if (m.startsWith('gemini') && DEAD_MODEL_REDIRECTS[m]) return redirectDeadModel(m);
  // Resolve generic UI aliases, but preserve explicit API model IDs so any model
  // returned by Google's compatible-model listing can be selected and called.
  if (m === 'gemini-flash' || m === 'gemini-flash-latest') return VERIFIED_MODELS.gemini.flash;
  if (m === 'gemini-pro' || m === 'gemini-pro-latest') return VERIFIED_MODELS.gemini.pro;
  if (m === 'gemini-lite' || m === 'gemini-flash-lite' || m === 'gemini-flash-lite-latest') {
    return VERIFIED_MODELS.gemini.flashLite;
  }
  return requested;
}

export function getGeminiModelCascade(requested: string): string[] {
  const normalized = normalizeGeminiModel(requested);
  const isPro = (requested || '').toLowerCase().includes('pro');
  const b = VERIFIED_MODELS.gemini;
  const cascade = isPro
    ? [normalized, b.pro, b.flash, b.flashLite]
    : [normalized, b.flash, b.flashLite];
  return Array.from(new Set(cascade.filter(Boolean)));
}
