import { ChatTeamMember, ChatTeamPreset } from '../types';

export const DEFAULT_CHAT_TEAM_PRESETS: ChatTeamPreset[] = [
  {
    // Équipe par défaut : uniquement des modèles GRATUITS (clés gratuites Gemini, Groq, OpenRouter).
    // Les modèles payants (escouade Avengers) restent disponibles en option, jamais par défaut.
    id: 'squad-free-relay',
    name: 'Escouade gratuite (Relais)',
    icon: '🆓',
    description: '4 IA gratuites à la suite : Architecte (Gemini Flash) ➔ Frontend (Qwen via Groq) ➔ Backend (GPT-OSS via Groq) ➔ Relecture sécurité (OpenRouter Free). Aucun coût.',
    mode: 'squad_relay',
    members: [
      {
        id: 'free-architect',
        roleName: 'Architecte (Cadrage, Spécifications & Modèle de données)',
        modelId: 'gemini-3.5-flash',
        provider: 'gemini',
        emoji: '🧠',
        systemInstruction: 'Tu es l’Architecte Logiciel. Analyse le besoin, dégage les contraintes, puis définis l’architecture : arborescence, parcours utilisateur, schémas de données TypeScript, composants requis et feuille de route précise.',
      },
      {
        id: 'free-frontend',
        roleName: 'Designer Frontend (React & Tailwind)',
        modelId: 'groq/qwen/qwen3.8-27b',
        provider: 'groq',
        emoji: '🎨',
        systemInstruction: 'Tu es le Développeur Frontend. En t’appuyant sur l’architecture, rédige les composants React complets avec Tailwind CSS : interactifs, accessibles, mobile-first, sans raccourci.',
      },
      {
        id: 'free-backend',
        roleName: 'Développeur Backend (API & Intégrations)',
        modelId: 'groq/openai/gpt-oss-120b',
        provider: 'groq',
        emoji: '⚡',
        systemInstruction: 'Tu es le Développeur Backend. En t’appuyant sur les étapes précédentes, rédige le code serveur complet et prêt pour la production (API Node/Express, authentification si demandée), sans omission.',
      },
      {
        id: 'free-qa',
        roleName: 'Relecture (Sécurité, Tests & Déploiement)',
        modelId: 'openrouter/free',
        provider: 'openrouter',
        emoji: '🛡️',
        systemInstruction: 'Tu es l’Auditeur Qualité et Sécurité (OWASP). Passe la solution au crible : validation des entrées, XSS/SSRF, tests unitaires, puis donne la checklist finale et les instructions de déploiement.',
      },
    ],
  },
  {
    id: 'squad-avengers-fullstack',
    name: 'Escouade Avengers Multi-IA (Relais, payante)',
    icon: '⚡',
    description: '4 IA spécialisées collaborant à la suite pour concevoir, coder et sécuriser une solution complète (ex. site web full-stack) : Architecte (Claude) ➔ Frontend (GPT-4o) ➔ Backend (Codestral) ➔ Auditeur SecOps (Groq GPT-OSS).',
    mode: 'squad_relay',
    members: [
      {
        id: 'member-architect',
        roleName: 'Iron Architect (Cadrage, Spécifications & Modèle de données)',
        modelId: 'openrouter/anthropic/claude-sonnet-4.5',
        provider: 'openrouter',
        emoji: '🧠',
        systemInstruction: 'Tu es l’Architecte Logiciel et Stratège en Chef. Analyse en profondeur le besoin, dégage les contraintes, puis définis l’architecture : arborescence, parcours utilisateur, schémas de données TypeScript, composants requis et feuille de route précise.',
      },
      {
        id: 'member-frontend',
        roleName: 'Vision Designer (Frontend React & Tailwind)',
        modelId: 'openrouter/openai/gpt-4o-mini',
        provider: 'openrouter',
        emoji: '🎨',
        systemInstruction: 'Tu es le Lead Développeur Frontend. En t’appuyant sur l’architecture, rédige les composants React complets avec Tailwind CSS moderne : interactifs, accessibles, mobile-first, animations soignées, sans raccourci.',
      },
      {
        id: 'member-dev',
        roleName: 'Thor Developer (Backend, API & Intégrations)',
        modelId: 'mistral/codestral-latest',
        provider: 'mistral',
        emoji: '⚡',
        systemInstruction: 'Tu es le Développeur Lead Backend. En t’appuyant sur les étapes précédentes, rédige le code serveur complet, prêt pour la production (API REST Node/Express, chatbot IA, authentification OAuth si demandée), sans raccourci ni omission.',
      },
      {
        id: 'member-qa',
        roleName: 'Hulk SecOps (Audit, Tests & Déploiement)',
        modelId: 'groq/openai/gpt-oss-120b',
        provider: 'groq',
        emoji: '🛡️',
        systemInstruction: 'Tu es l’Auditeur Qualité, Sécurité (OWASP) et Performance impitoyable. Passe au crible la solution : validation des inputs, protection SSRF/XSS, optimisations de complexité, tests unitaires, puis fournis la checklist finale et les instructions de déploiement (Cloud Run / Vercel).',
      },
    ],
  },
  {
    id: 'consensus-council',
    name: 'Conseil & Consensus des 3 IA (Arbitrage)',
    icon: '⚖️',
    description: 'Gemini, DeepSeek/Claude et Mistral/Groq répondent simultanément, puis un arbitre extrait le consensus et les divergences.',
    mode: 'consensus',
    members: [
      {
        id: 'council-gemini',
        roleName: 'Google Gemini 3.5 Flash (Vision & 1M Contexte)',
        modelId: 'gemini-3.5-flash',
        provider: 'gemini',
        emoji: '🌐',
        enableWebSearch: true,
      },
      {
        id: 'council-deepseek',
        roleName: 'DeepSeek V4 Pro / Claude Sonnet 5.5 (OpenRouter)',
        modelId: 'openrouter/deepseek/deepseek-chat',
        provider: 'openrouter',
        emoji: '🀄',
      },
      {
        id: 'council-mistral',
        roleName: 'Mistral Large / Codestral',
        modelId: 'mistral/mistral-small-latest',
        provider: 'mistral',
        emoji: '🌪️',
      },
    ],
  },
  {
    id: 'compare-arena-chat',
    name: 'Arène Multi-IA (Comparaison directe)',
    icon: '🥊',
    description: 'Lance la même question sur 3 modèles de fournisseurs différents et compare leurs réponses dans des onglets interactifs.',
    mode: 'arena_compare',
    members: [
      {
        id: 'arena-claude',
        roleName: 'Claude Sonnet 5.5',
        modelId: 'openrouter/anthropic/claude-sonnet-4.5',
        provider: 'openrouter',
        emoji: '🧠',
      },
      {
        id: 'arena-gemini',
        roleName: 'Gemini 3.5 Flash',
        modelId: 'gemini-3.5-flash',
        provider: 'gemini',
        emoji: '🌐',
      },
      {
        id: 'arena-groq',
        roleName: 'Groq GPT-OSS 120B',
        modelId: 'groq/openai/gpt-oss-120b',
        provider: 'groq',
        emoji: '🚀',
      },
    ],
  },
  {
    id: 'research-squad',
    name: 'Veille & Analyse Stratégique 360°',
    icon: '🔍',
    description: 'Une IA explore le web en direct (Grounding), une 2e la passe au crible (SWOT, risques, biais), puis une 3e en tire une feuille de route actionnable.',
    mode: 'squad_relay',
    members: [
      {
        id: 'researcher-web',
        roleName: 'Grounding Researcher (Faits & Données Web Live)',
        modelId: 'gemini-3.5-flash',
        provider: 'gemini',
        emoji: '🌐',
        enableWebSearch: true,
        systemInstruction: 'Tu es un analyste de données et chercheur chevronné, en direct sur le web. Collecte les faits marquants récents, chiffres clés du marché et signaux faibles : une analyse factuelle, chiffrée, sourcée et objective, sans parti pris.',
      },
      {
        id: 'critic-swot',
        roleName: 'Devil’s Advocate (SWOT, Risques & Biais)',
        modelId: 'openrouter/anthropic/claude-sonnet-4.5',
        provider: 'openrouter',
        emoji: '⚖️',
        systemInstruction: 'Tu es un auditeur stratégique impitoyable et contradicteur. Sur la base des faits collectés, établis un SWOT et évalue les risques opérationnels, limites techniques, impacts éthiques/légaux, dépendances et points aveugles.',
      },
      {
        id: 'synthesizer-strategy',
        roleName: 'Strategic Advisor (Synthèse & Feuille de route)',
        modelId: 'openrouter/deepseek/deepseek-chat',
        provider: 'openrouter',
        emoji: '📊',
        systemInstruction: 'Tu es un conseiller stratégique de direction. Synthétise les étapes précédentes en opportunités, risques et un plan d’action exécutif chronologique (par trimestre) avec jalons, KPIs mesurables et matrice de priorisation ROI vs Effort.',
      },
    ],
  },
];

/** Ids des membres des anciennes versions des presets fusionnés (avant ajout des rôles Frontend / Critique). */
const LEGACY_PRESET_MEMBER_IDS: Record<string, string[]> = {
  'squad-avengers-fullstack': ['member-architect', 'member-dev', 'member-qa'],
  'research-squad': ['researcher-web', 'synthesizer-strategy'],
};

/**
 * Équipe de chat sauvegardée : si elle est exactement un ancien preset par défaut (mêmes membres, non modifiés
 * par l'utilisateur hormis l'ordre), elle passe à la version fusionnée. Une équipe personnalisée reste intacte.
 */
export function migrateChatTeamMembers(saved: ChatTeamMember[]): ChatTeamMember[] {
  if (!Array.isArray(saved)) return saved;
  const ids = saved.map((m) => m?.id).sort().join('|');
  for (const [presetId, legacy] of Object.entries(LEGACY_PRESET_MEMBER_IDS)) {
    if ([...legacy].sort().join('|') === ids) {
      const preset = DEFAULT_CHAT_TEAM_PRESETS.find((p) => p.id === presetId);
      if (preset) return preset.members.map((m) => ({ ...m }));
    }
  }
  return saved;
}
