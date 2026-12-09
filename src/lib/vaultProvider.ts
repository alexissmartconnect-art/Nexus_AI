import type { AIProviderId } from '../types';

export const normalizeVaultProviderId = (provOrService?: string, keyVal: string = ''): AIProviderId => {
    const p = (provOrService || '').toLowerCase().trim();
    const k = (keyVal || '').trim();

    if (p === 'openrouter' || p.includes('openrouter')) return 'openrouter';
    // Les fournisseurs explicitement nommés ne doivent jamais être redirigés vers une autre API.
    if (p === 'ifm' || p === 'k2' || p.includes('ifm') || p.includes('k2 horizon')) return 'ifm';
    if (p === 'meta' || p === 'meta ai' || p === 'meta muse' || p === 'muse' || p.includes('meta muse') || p.includes('meta model api')) return 'meta';
    if (p === 'zai' || p === 'z.ai' || p === 'z-ai' || p.includes('zhipu') || p.includes('glm')) return 'zai';
    if (p === 'cloudflare' || p.includes('cloudflare') || p.includes('workers-ai') || p.includes('workers ai')) return 'cloudflare';
    if (p === 'huggingface' || p.includes('hugging face') || p.includes('huggingface')) return 'huggingface';
    if (p === 'pollinations' || p.includes('pollinations')) return 'pollinations';
    if (p === 'fal' || p.startsWith('fal.') || p.startsWith('fal ') || p.includes('fal.ai')) return 'fal';

    // 1. Key patterns (highest priority for unambiguous tokens)
    if (/^sk-or-/i.test(k)) return 'openrouter';
    if (/^sk-ant-/i.test(k)) return 'anthropic';
    if (/^sk-proj-/i.test(k)) return 'openai';
    if (/^gsk_/i.test(k)) return 'groq';
    if (/^(AIza|AQ\.)/i.test(k)) return 'gemini';
    if (/^ZNC/i.test(k)) return 'mistral';
    if (/^agn_/i.test(k)) return 'agnes';

    // 2. Service & provider keyword matching
    if (p === 'openrouter' || p.includes('openrouter')) return 'openrouter';
    if (p === 'gemini' || p === 'google' || p.includes('gemini') || p.includes('google')) return 'gemini';
    if (p === 'anthropic' || p.includes('anthropic') || (p.includes('claude') && !p.includes('openrouter'))) return 'anthropic';
    if (p === 'openai' || p.includes('openai') || (p.includes('chatgpt') && !p.includes('openrouter'))) return 'openai';
    if (p === 'deepseek' || (p.includes('deepseek') && !p.includes('openrouter'))) return 'deepseek';
    if (p === 'qwen' || p.includes('qwen') || p.includes('dashscope') || p.includes('alibaba')) return 'qwen';
    if (p === 'agnes' || p.includes('agnes')) return 'agnes';
    if (p === 'groq' || p.includes('groq')) return 'groq';
    if (p === 'mistral' || p.includes('mistral') || p.includes('codestral')) return 'mistral';
    if (p === 'venice' || p.includes('venice')) return 'venice';
    if (p === 'krea' || p.includes('krea')) return 'krea';
    if (p === 'minimax' || p.includes('minimax')) return 'minimax';

    return 'other';
  };

