import { AIProviderId } from '../../types';

export interface WorkflowProviderOption {
  id: AIProviderId | string;
  name: string;
  icon: string;
  badgeColor: string;
  models: { id: string; name: string; description?: string }[];
}

export const WORKFLOW_PROVIDERS_CATALOG: WorkflowProviderOption[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    icon: '✨',
    badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    models: [
      { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', description: 'Idéal synthèse, structuration & vitesse multimodale' },
      { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro', description: 'Architectures complexes, code & contexte XXL 2M tokens' },
      { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash', description: 'Inférence temps réel à très faible latence' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (Catalogue Multi-IA 300+)',
    icon: '🔀',
    badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
    models: [
      { id: 'openrouter/free', name: 'OpenRouter Free Cascade', description: 'Bascule auto gratuite et résiliente' },
      { id: 'openrouter/anthropic/claude-3.7-sonnet', name: 'Claude 3.7 Sonnet (via OpenRouter)', description: 'Raisonnement hybride & code expert' },
      { id: 'openrouter/deepseek/deepseek-r1', name: 'DeepSeek R1 (via OpenRouter)', description: 'Pensée en profondeur & math/algo' },
      { id: 'openrouter/deepseek/deepseek-chat', name: 'DeepSeek V3 (via OpenRouter)', description: 'Génération ultra-rapide 671B' },
      { id: 'openrouter/openai/gpt-4o', name: 'OpenAI GPT-4o (via OpenRouter)', description: 'Polyvalent de référence mondiale' },
      { id: 'openrouter/meta-llama/llama-3.3-70b-instruct:free', name: 'Llama 3.3 70B Free (via OpenRouter)', description: 'Open-weights de pointe gratuit' },
      { id: 'openrouter/qwen/qwen-2.5-coder-32b-instruct', name: 'Qwen 2.5 Coder 32B (via OpenRouter)', description: 'Spécialiste programmation & refacto' },
      { id: 'openrouter/mistralai/codestral-2501', name: 'Mistral Codestral 2501 (via OpenRouter)', description: 'Codeur d’élite Mistral 80+ langages' },
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral AI (Souveraineté & RGPD)',
    icon: '🌬️',
    badgeColor: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
    models: [
      { id: 'mistral/mistral-large-latest', name: 'Mistral Large 2', description: 'Flagship souverain bilingue & raisonnement' },
      { id: 'mistral/codestral-latest', name: 'Mistral Codestral', description: 'Spécialiste génération de code 256k' },
      { id: 'mistral/ministral-8b-latest', name: 'Ministral 8B', description: 'Modèle agile, rapide et compact' },
    ],
  },
  {
    id: 'groq',
    name: 'Groq Cloud (LPU Ultra-Rapide)',
    icon: '⚡',
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    models: [
      { id: 'groq/llama-3.3-70b-versatile', name: 'Llama 3.3 70B (Groq LPU)', description: '>500 tokens/sec temps réel' },
      { id: 'groq/mixtral-8x7b-32768', name: 'Mixtral 8x7B (Groq LPU)', description: 'MoE rapide pour routing & exécution' },
    ],
  },
  {
    id: 'agnes',
    name: 'Agnes AI (Agent & Zéro Rétention)',
    icon: '🌸',
    badgeColor: 'bg-pink-500/20 text-pink-300 border-pink-500/30',
    models: [
      { id: 'agnes/agnes-2.5-flash', name: 'Agnes 2.5 Flash (512k)', description: 'Multimodal rapide, codage & contexte 512k' },
      { id: 'agnes/agnes-2.0-flash', name: 'Agnes 2.0 Flash (Co-édition)', description: 'Optimisé pour le travail collaboratif et les agents' },
      { id: 'agnes/Agnes-3.0-Flash', name: 'Agnes 3.0 Flash (Multimodal)', description: 'Image-Text-to-Text avec raisonnement avancé' },
    ],
  },
];
