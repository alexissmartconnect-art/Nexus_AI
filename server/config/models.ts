/**
 * Registre centralisé des modèles IA.
 * Tout modèle référencé doit être vérifié contre la documentation officielle.
 */

export const VERIFIED_MODELS = {
  gemini: {
    flash: 'gemini-3.8-flash',
    flashLite: 'gemini-3.1-flash-lite',
    pro: 'gemini-3.1-pro-preview',
    flash2: 'gemini-2.0-flash',
    flash2Lite: 'gemini-2.0-flash-lite',
    live: 'gemini-live-2.5-flash-preview',
    image: 'gemini-2.5-flash-image-preview',
    imagen: 'imagen-4.0-generate-001',
    tts: 'gemini-2.5-flash-preview-tts',
    cascade: [
      'gemini-3.8-flash',
      'gemini-3.1-flash-lite',
      'gemini-2.0-flash',
      'gemini-2.0-flash-lite',
    ],
  },
  anthropic: {
    sonnet: 'claude-sonnet-4-5',
    haiku: 'claude-haiku-4-5',
    sonnet35: 'claude-3-5-sonnet-20241022',
    haiku35: 'claude-3-5-haiku-20241022',
    sonnet37: 'claude-3-7-sonnet-20250219',
  },
  openai: {
    gpt4o: 'gpt-4o',
    gpt4oMini: 'gpt-4o-mini',
    gpt41: 'gpt-4.1',
    gpt41Mini: 'gpt-4.1-mini',
    o3Mini: 'o3-mini',
    o1Mini: 'o1-mini',
  },
  deepseek: {
    chat: 'deepseek-chat',
    reasoner: 'deepseek-reasoner',
  },
  mistral: {
    large: 'mistral-large-latest',
    codestral: 'codestral-latest',
    small: 'mistral-small-latest',
  },
  groq: {
    llama33_70b: 'llama-3.3-70b-versatile',
    llama31_8b: 'llama-3.1-8b-instant',
    mixtral8x7b: 'mixtral-8x7b-32768',
  },
  qwen: {
    max: 'qwen-max',
    plus: 'qwen-plus',
    turbo: 'qwen-turbo',
    vlMax: 'qwen-vl-max',
  },
  openrouter: {
    free: 'openrouter/free',
    auto: 'openrouter/auto',
    aliases: {
      'claude-3.7-sonnet': 'anthropic/claude-3.7-sonnet',
      'claude-3.5-sonnet': 'anthropic/claude-3.5-sonnet',
      'claude-3.5-haiku': 'anthropic/claude-3.5-haiku',
      'gpt-4o': 'openai/gpt-4o',
      'gpt-4o-mini': 'openai/gpt-4o-mini',
      'o3-mini': 'openai/o3-mini',
      'deepseek-r1': 'deepseek/deepseek-r1',
      'deepseek-chat': 'deepseek/deepseek-chat',
      'llama-3.3-70b': 'meta-llama/llama-3.3-70b-instruct',
      'qwen-2.5-coder-32b': 'qwen/qwen-2.5-coder-32b-instruct',
      'qwen-2.5-72b': 'qwen/qwen-2.5-72b-instruct',
      'mistral-large': 'mistralai/mistral-large-2411',
    } as Record<string, string>,
  },
  agnes: {
    flash25: 'agnes-2.5-flash',
    flash20: 'agnes-2.0-flash',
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
  let m = model.trim().replace(/^https?:\/\/openrouter\.ai\//, '').replace(/^\/+|\/+$/g, '');
  while (m.startsWith('openrouter/openrouter/')) m = m.replace(/^openrouter\//, '');
  if (m === 'openrouter/free' || m === 'free') return 'openrouter/free';
  if (m === 'openrouter/auto' || m === 'auto') return 'openrouter/auto';
  return resolveOpenRouterAlias(m);
}

export function normalizeGeminiModel(model?: string): string {
  if (!model) return VERIFIED_MODELS.gemini.flash;
  const m = model.toLowerCase().trim().replace(/^models\//, '');
  if (m === 'gemini-flash' || m === 'gemini-flash-latest' || m === 'gemini-2.5-flash' || m === 'gemini-3.8-flash' || m === 'gemini-3.7-flash') {
    return VERIFIED_MODELS.gemini.flash;
  }
  if (m === 'gemini-pro' || m === 'gemini-2.5-pro' || m === 'gemini-3.1-pro' || m === 'gemini-3.1-pro-preview') {
    return VERIFIED_MODELS.gemini.pro;
  }
  if (m === 'gemini-lite' || m === 'gemini-flash-lite' || m === 'gemini-2.5-flash-lite' || m === 'gemini-3.1-flash-lite') {
    return VERIFIED_MODELS.gemini.flashLite;
  }
  if (m === 'gemini-2.0-flash') {
    return VERIFIED_MODELS.gemini.flash2;
  }
  if (m === 'gemini-2.0-flash-lite') {
    return VERIFIED_MODELS.gemini.flash2Lite;
  }
  return model;
}

export function getGeminiModelCascade(requested: string): string[] {
  const normalized = normalizeGeminiModel(requested);
  const isPro = (requested || '').toLowerCase().includes('pro');
  const b = VERIFIED_MODELS.gemini;
  const cascade = isPro
    ? [normalized, b.pro, b.flash, b.flashLite, b.flash2]
    : [normalized, b.flash, b.flashLite, b.flash2, b.flash2Lite];
  return Array.from(new Set(cascade.filter(Boolean)));
}
