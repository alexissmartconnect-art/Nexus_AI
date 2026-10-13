import React, { useState, useEffect } from 'react';
import {
  Columns2,
  Sparkles,
  Zap,
  Clock,
  Coins,
  Trophy,
  Check,
  Send,
  RefreshCw,
  Award,
  Eye,
  EyeOff,
  Flame,
  Star,
  Layers,
  Code2,
  MessageSquare,
  Bot,
  Image as ImageIcon,
  Video as VideoIcon,
  TrendingUp,
  Filter,
  BrainCircuit,
  CheckCircle2,
  AlertTriangle,
  Scale,
  Search,
  Swords,
  ChevronDown,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { MASTER_MODELS_CATALOG, calculateCostEur } from '../lib/pricing';
import { ArenaComparison, ApiKeyRecord, ModelSpec } from '../types';
import { executeOrchestratedChat, executeSecondOpinionChat, SecondOpinionResult } from '../lib/orchestratorEngine';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ModelSelectorModal } from './ModelSelectorModal';
import { useTaskTracker } from '../context/TaskActivityContext';

interface ArenaViewProps {
  apiKeys?: ApiKeyRecord[];
  onLogExpense: (amount: number, desc: string, model: string, tokens: number) => void;
  userEmail?: string;
}

type LeaderboardCategory = 'all' | 'agent' | 'chat' | 'code' | 'image' | 'video';

interface LeaderboardEntry {
  id: string;
  name: string;
  provider: string;
  elo: number;
  winRate: number;
  avgLatencyMs: number;
  categoryScores: {
    agent: number;
    chat: number;
    code: number;
    image: number;
    video: number;
  };
  contextWindow: string;
  costTier: string;
  badge?: string;
}

const DEFAULT_LEADERBOARD: LeaderboardEntry[] = [
  {
    id: 'gemini-3.7-flash',
    name: 'Gemini 3.7 Flash',
    provider: 'Google',
    elo: 1342,
    winRate: 74.2,
    avgLatencyMs: 420,
    categoryScores: { agent: 96, chat: 94, code: 95, image: 93, video: 97 },
    contextWindow: '1M',
    costTier: 'Économique',
    badge: '🏆 #1 Vitesse & Multimodal',
  },
  {
    id: 'gemini-3.1-pro-preview',
    name: 'Gemini 3.1 Pro Preview',
    provider: 'Google',
    elo: 1338,
    winRate: 73.8,
    avgLatencyMs: 1100,
    categoryScores: { agent: 98, chat: 97, code: 97, image: 96, video: 98 },
    contextWindow: '2M',
    costTier: 'Pro',
    badge: '⚡ Raisonnement Avancé',
  },
  {
    id: 'claude-3-7-sonnet',
    name: 'Claude 3.7 Sonnet (Hybrid)',
    provider: 'Anthropic',
    elo: 1335,
    winRate: 72.9,
    avgLatencyMs: 980,
    categoryScores: { agent: 97, chat: 98, code: 99, image: 91, video: 85 },
    contextWindow: '200K',
    costTier: 'Pro',
    badge: '💻 #1 Coding & Nuance',
  },
  {
    id: 'gpt-4o',
    name: 'GPT-4o Omnimodel',
    provider: 'OpenAI',
    elo: 1310,
    winRate: 69.4,
    avgLatencyMs: 680,
    categoryScores: { agent: 93, chat: 95, code: 93, image: 94, video: 90 },
    contextWindow: '128K',
    costTier: 'Pro',
  },
  {
    id: 'deepseek-r1',
    name: 'DeepSeek R1 Reasoning',
    provider: 'DeepSeek',
    elo: 1318,
    winRate: 71.1,
    avgLatencyMs: 2200,
    categoryScores: { agent: 95, chat: 91, code: 98, image: 70, video: 65 },
    contextWindow: '64K',
    costTier: 'Ultra-Bas',
    badge: '🧠 Open Source Leader',
  },
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    provider: 'Google',
    elo: 1290,
    winRate: 66.8,
    avgLatencyMs: 380,
    categoryScores: { agent: 91, chat: 91, code: 90, image: 90, video: 92 },
    contextWindow: '1M',
    costTier: 'Gratuit / Bas',
  },
];

// Group catalog models by provider category for crystal-clear readability
function getGroupedCatalog(catalog: ModelSpec[]) {
  const groups: { label: string; models: ModelSpec[] }[] = [
    {
      label: '⭐ Modèles Phares & Recommandés',
      models: catalog.filter((m) =>
        ['gemini-3.7-flash', 'claude-3-7-sonnet', 'gpt-4o', 'deepseek-r1', 'gemini-3.1-pro-preview', 'mistral-large-latest'].includes(m.id)
      ),
    },
    {
      label: '🔵 Google Gemini (Multimodal)',
      models: catalog.filter((m) => (m.provider || '').toLowerCase() === 'google' || m.id.startsWith('gemini')),
    },
    {
      label: '🟣 Anthropic Claude',
      models: catalog.filter((m) => (m.provider || '').toLowerCase() === 'anthropic' || m.id.startsWith('claude')),
    },
    {
      label: '🟢 OpenAI (GPT & o-series)',
      models: catalog.filter((m) => (m.provider || '').toLowerCase() === 'openai' || m.id.startsWith('gpt') || m.id.startsWith('o1') || m.id.startsWith('o3')),
    },
    {
      label: '⚡ DeepSeek AI',
      models: catalog.filter((m) => (m.provider || '').toLowerCase() === 'deepseek' || m.id.startsWith('deepseek')),
    },
    {
      label: '🟠 Mistral AI',
      models: catalog.filter((m) => (m.provider || '').toLowerCase() === 'mistral' || m.id.startsWith('mistral') || m.id.startsWith('codestral')),
    },
    {
      label: '🚀 Groq LPU (Ultra-Rapide)',
      models: catalog.filter((m) => (m.provider || '').toLowerCase() === 'groq' || m.id.startsWith('groq')),
    },
    {
      label: '🔓 Venice AI (Sans Censure)',
      models: catalog.filter((m) => (m.provider || '').toLowerCase() === 'venice' || m.id.startsWith('venice')),
    },
    {
      label: '🆓 100% Gratuits & Open Source (OpenRouter)',
      models: catalog.filter((m) => m.cost === 'free' || m.id.includes(':free')),
    },
    {
      label: '🖥️ Ollama Local',
      models: catalog.filter((m) => (m.provider || '').toLowerCase() === 'ollama'),
    },
  ];

  // Return groups with unique models
  return groups.filter((g) => g.models.length > 0);
}

export const ArenaView: React.FC<ArenaViewProps> = ({ apiKeys = [], onLogExpense, userEmail }) => {
  const [activeTab, setActiveTab] = useState<'arena' | 'second_opinion' | 'leaderboard'>('arena');
  const [leaderboardCategory, setLeaderboardCategory] = useState<LeaderboardCategory>('all');
  
  // Arena Matchup State (2 or 3 models)
  const [numFighters, setNumFighters] = useState<2 | 3>(3);
  const [modelA, setModelA] = useState('gemini-3.7-flash');
  const [modelB, setModelB] = useState('claude-3-7-sonnet');
  const [modelC, setModelC] = useState('openrouter/qwen/qwen3.8-27b:free');
  
  const [prompt, setPrompt] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isBlindMode, setIsBlindMode] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [history, setHistory] = useState<ArenaComparison[]>([]);
  const [currentRound, setCurrentRound] = useState<ArenaComparison | null>(null);

  // Modal Catalog Picker State
  const [pickingForFighter, setPickingForFighter] = useState<'A' | 'B' | 'C' | null>(null);

  // Second Opinion State
  const [secondOpinionResult, setSecondOpinionResult] = useState<SecondOpinionResult | null>(null);
  const [secondOpinionLoading, setSecondOpinionLoading] = useState(false);

  // Synchronisation avec l'indicateur d'activité de navigation
  const isArenaBusy = isLoading || secondOpinionLoading;
  const arenaLabel = secondOpinionLoading ? 'Multi-IA : Arbitrage d’arbitre IA...' : 'Multi-IA : Comparatif en direct...';
  useTaskTracker('arena-task', isArenaBusy, {
    label: arenaLabel,
    tabId: 'arena',
    type: 'ai',
  });

  const specA = MASTER_MODELS_CATALOG.find((m) => m.id === modelA) || MASTER_MODELS_CATALOG[0];
  const specB = MASTER_MODELS_CATALOG.find((m) => m.id === modelB) || MASTER_MODELS_CATALOG[1];
  const specC = MASTER_MODELS_CATALOG.find((m) => m.id === modelC) || MASTER_MODELS_CATALOG[2] || MASTER_MODELS_CATALOG[0];

  const groupedCatalog = getGroupedCatalog(MASTER_MODELS_CATALOG);

  const handleRunSecondOpinion = async () => {
    if (!prompt.trim() || secondOpinionLoading) return;
    setSecondOpinionLoading(true);
    setSecondOpinionResult(null);

    try {
      const res = await executeSecondOpinionChat({
        messages: [{ id: 'so_1', role: 'user', content: prompt.trim() }],
        selectedModel: modelA,
        secondaryModels: [
          'openrouter/nvidia/nemotron-3-ultra:free',
          'openrouter/qwen/qwen3.8-27b:free',
        ],
        apiKeys,
      });
      setSecondOpinionResult(res);
    } catch (err: any) {
      console.error('Erreur Mode Seconde Opinion:', err);
    } finally {
      setSecondOpinionLoading(false);
    }
  };

  const handleRunArena = async () => {
    if (!prompt.trim() || isLoading) return;

    const userPrompt = prompt.trim();
    setIsLoading(true);
    setRevealed(!isBlindMode);

    const roundId = `arena_${Date.now()}`;
    const initialModels = [
      {
        modelId: modelA,
        modelLabel: specA.label,
        response: '',
        latency: 0,
      },
      {
        modelId: modelB,
        modelLabel: specB.label,
        response: '',
        latency: 0,
      },
    ];

    if (numFighters === 3) {
      initialModels.push({
        modelId: modelC,
        modelLabel: specC.label,
        response: '',
        latency: 0,
      });
    }

    const round: ArenaComparison = {
      id: roundId,
      prompt: userPrompt,
      timestamp: new Date().toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      models: initialModels,
    };
    setCurrentRound(round);

    // Run model calls concurrently
    const runModel = async (modelId: string, spec: typeof specA, _index: number) => {
      const t0 = Date.now();
      try {
        const result = await executeOrchestratedChat({
          messages: [{ id: 'm_arena', role: 'user', content: userPrompt }],
          selectedModel: modelId,
          apiKeys,
          userEmail,
        });
        const latency = result.latency || (Date.now() - t0);
        const tokens =
          (result.usage?.promptTokens || 0) + (result.usage?.candidatesTokens || 0);
        const costEur = calculateCostEur(
          result.model || modelId,
          result.usage?.promptTokens || 0,
          result.usage?.candidatesTokens || 0
        );

        if (costEur > 0) {
          onLogExpense(costEur, `Arène ${result.model || modelId}`, result.model || modelId, tokens);
        }

        return {
          modelId: result.model || modelId,
          modelLabel: spec.label,
          response: result.text || 'Aucune réponse générée.',
          latency,
          tokens,
          costEur,
        };
      } catch (err: unknown) {
        return {
          modelId,
          modelLabel: spec.label,
          response: '',
          latency: Date.now() - t0,
          error: err instanceof Error ? err.message : 'Erreur inconnue',
        };
      }
    };

    const promises = [
      runModel(modelA, specA, 0),
      runModel(modelB, specB, 1),
      ...(numFighters === 3 ? [runModel(modelC, specC, 2)] : []),
    ];

    const results = await Promise.all(promises);

    const completedRound: ArenaComparison = {
      ...round,
      models: results,
    };

    setCurrentRound(completedRound);
    setHistory((prev) => [completedRound, ...prev]);
    setIsLoading(false);
  };

  const handleVoteWinner = (winnerModelId: string) => {
    if (!currentRound) return;
    setRevealed(true);
    setCurrentRound({ ...currentRound, winnerModelId });
    setHistory((prev) =>
      prev.map((r) =>
        r.id === currentRound.id ? { ...r, winnerModelId } : r
      )
    );

    // Burst celebration confetti
    try {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#8b5cf6', '#06b6d4', '#f59e0b', '#10b981'],
      });
    } catch {
      // ignore
    }
  };

  // Filter and sort leaderboard based on category
  const filteredLeaderboard = [...DEFAULT_LEADERBOARD].sort((a, b) => {
    if (leaderboardCategory === 'all') return b.elo - a.elo;
    return b.categoryScores[leaderboardCategory] - a.categoryScores[leaderboardCategory];
  });

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 space-y-6" id="arenaContainer">
      {/* View Switcher & Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2.5 text-xl font-bold text-white font-['Plus_Jakarta_Sans']">
            <Swords className="h-6 w-6 text-violet-400" />
            <span>Arène Multi-IA (Duel & Tournoi 3 Modèles)</span>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Comparez jusqu'à 3 modèles d'IA en simultané sur le même prompt, ou analysez le classement benchmark temps réel.
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center rounded-xl bg-white/5 p-1 border border-white/10 flex-wrap gap-1">
          <button
            onClick={() => setActiveTab('arena')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              activeTab === 'arena'
                ? 'bg-violet-600 text-white shadow-lg'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>Arène ({numFighters} Modèles)</span>
          </button>
          <button
            onClick={() => setActiveTab('second_opinion')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              activeTab === 'second_opinion'
                ? 'bg-indigo-600 text-white shadow-lg'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            <span>Seconde Opinion</span>
          </button>
          <button
            onClick={() => setActiveTab('leaderboard')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              activeTab === 'leaderboard'
                ? 'bg-cyan-600 text-white shadow-lg'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            <span>Classement ELO</span>
          </button>
        </div>
      </div>

      {activeTab === 'arena' && (
        <>
          {/* Arena Mode Selection (2 vs 3 models toggle + Blind mode) */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0f111c]/80 p-4 rounded-2xl border border-white/10">
            {/* 2 vs 3 fighters switcher */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Format :</span>
              <div className="flex rounded-xl bg-black/40 p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => setNumFighters(2)}
                  className={`rounded-lg px-3 py-1 text-xs font-bold transition-all ${
                    numFighters === 2
                      ? 'bg-violet-600 text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  ⚔️ Duel (2 Modèles)
                </button>
                <button
                  type="button"
                  onClick={() => setNumFighters(3)}
                  className={`rounded-lg px-3 py-1 text-xs font-bold transition-all ${
                    numFighters === 3
                      ? 'bg-gradient-to-r from-violet-600 via-indigo-600 to-amber-500 text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  ⚡ Tournoi (3 Modèles)
                </button>
              </div>
            </div>

            {/* Blind Mode Toggle */}
            <button
              onClick={() => setIsBlindMode(!isBlindMode)}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                isBlindMode
                  ? 'border-purple-500/50 bg-purple-500/20 text-purple-200'
                  : 'border-white/10 bg-white/5 text-zinc-400 hover:text-white'
              }`}
            >
              {isBlindMode ? <EyeOff className="h-3.5 w-3.5 text-purple-400" /> : <Eye className="h-3.5 w-3.5" />}
              <span>Mode Aveugle (Blind Test) : {isBlindMode ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          {/* Fighters Selection Cards (Full visibility with Categories + Modal browser) */}
          <div className={`grid grid-cols-1 md:grid-cols-2 ${numFighters === 3 ? 'lg:grid-cols-3' : ''} gap-3`}>
            {/* Fighter A */}
            <div className="rounded-2xl border border-violet-500/30 bg-[#121422]/90 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-violet-600 text-[11px] font-extrabold text-white">
                    A
                  </span>
                  <span className="text-xs font-bold text-violet-300">Combattant A</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPickingForFighter('A')}
                  className="flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/10 px-2 py-1 text-[11px] font-semibold text-violet-200 hover:bg-violet-500/20 transition-all"
                  title="Parcourir tous les modèles du catalogue avec recherche et filtres"
                >
                  <Search className="h-3 w-3" />
                  <span>Catalogue ({MASTER_MODELS_CATALOG.length})</span>
                </button>
              </div>

              <select
                value={modelA}
                onChange={(e) => setModelA(e.target.value)}
                disabled={isLoading}
                className="w-full rounded-xl border border-violet-500/30 bg-black/60 px-3 py-2 text-xs font-medium text-violet-100 focus:border-violet-400 focus:outline-none"
                id="arenaModelASelect"
              >
                {groupedCatalog.map((grp) => (
                  <optgroup key={grp.label} label={grp.label} className="bg-[#121422] text-zinc-300 font-semibold">
                    {grp.models.map((m) => (
                      <option key={`a_${m.id}`} value={m.id} className="bg-black text-white font-normal">
                        {m.label} ({m.cost === 'free' ? 'Gratuit' : m.cost})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              <div className="flex items-center justify-between text-[11px] text-zinc-400 px-1">
                <span>Fournisseur : <strong className="text-violet-300">{specA.provider}</strong></span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${specA.cost === 'free' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-zinc-300'}`}>
                  {specA.cost === 'free' ? 'Gratuit' : specA.cost}
                </span>
              </div>
            </div>

            {/* Fighter B */}
            <div className="rounded-2xl border border-cyan-500/30 bg-[#121422]/90 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-cyan-600 text-[11px] font-extrabold text-white">
                    B
                  </span>
                  <span className="text-xs font-bold text-cyan-300">Combattant B</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPickingForFighter('B')}
                  className="flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/20 transition-all"
                  title="Parcourir tous les modèles du catalogue avec recherche et filtres"
                >
                  <Search className="h-3 w-3" />
                  <span>Catalogue ({MASTER_MODELS_CATALOG.length})</span>
                </button>
              </div>

              <select
                value={modelB}
                onChange={(e) => setModelB(e.target.value)}
                disabled={isLoading}
                className="w-full rounded-xl border border-cyan-500/30 bg-black/60 px-3 py-2 text-xs font-medium text-cyan-100 focus:border-cyan-400 focus:outline-none"
                id="arenaModelBSelect"
              >
                {groupedCatalog.map((grp) => (
                  <optgroup key={grp.label} label={grp.label} className="bg-[#121422] text-zinc-300 font-semibold">
                    {grp.models.map((m) => (
                      <option key={`b_${m.id}`} value={m.id} className="bg-black text-white font-normal">
                        {m.label} ({m.cost === 'free' ? 'Gratuit' : m.cost})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              <div className="flex items-center justify-between text-[11px] text-zinc-400 px-1">
                <span>Fournisseur : <strong className="text-cyan-300">{specB.provider}</strong></span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${specB.cost === 'free' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-zinc-300'}`}>
                  {specB.cost === 'free' ? 'Gratuit' : specB.cost}
                </span>
              </div>
            </div>

            {/* Fighter C (When in 3-model tournament mode) */}
            {numFighters === 3 && (
              <div className="rounded-2xl border border-amber-500/30 bg-[#121422]/90 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-600 text-[11px] font-extrabold text-white">
                      C
                    </span>
                    <span className="text-xs font-bold text-amber-300">Combattant C</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPickingForFighter('C')}
                    className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20 transition-all"
                    title="Parcourir tous les modèles du catalogue avec recherche et filtres"
                  >
                    <Search className="h-3 w-3" />
                    <span>Catalogue ({MASTER_MODELS_CATALOG.length})</span>
                  </button>
                </div>

                <select
                  value={modelC}
                  onChange={(e) => setModelC(e.target.value)}
                  disabled={isLoading}
                  className="w-full rounded-xl border border-amber-500/30 bg-black/60 px-3 py-2 text-xs font-medium text-amber-100 focus:border-amber-400 focus:outline-none"
                  id="arenaModelCSelect"
                >
                  {groupedCatalog.map((grp) => (
                    <optgroup key={grp.label} label={grp.label} className="bg-[#121422] text-zinc-300 font-semibold">
                      {grp.models.map((m) => (
                        <option key={`c_${m.id}`} value={m.id} className="bg-black text-white font-normal">
                          {m.label} ({m.cost === 'free' ? 'Gratuit' : m.cost})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>

                <div className="flex items-center justify-between text-[11px] text-zinc-400 px-1">
                  <span>Fournisseur : <strong className="text-amber-300">{specC.provider}</strong></span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${specC.cost === 'free' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-zinc-300'}`}>
                    {specC.cost === 'free' ? 'Gratuit' : specC.cost}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Prompt Input Box */}
          <div className="rounded-2xl border border-white/10 bg-[#0f111c]/90 p-4 shadow-xl backdrop-blur-xl space-y-3">
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Entrez le prompt à tester en parallèle (ex: Résous ce problème algorithmique / Rédige une analyse stratégique / Compare deux architectures)..."
              rows={3}
              className="w-full resize-none rounded-xl border border-white/10 bg-black/40 p-3 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
              id="arenaPromptTextarea"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Quick presets */}
              <div className="flex flex-wrap gap-1.5 text-xs text-zinc-400">
                <span className="self-center mr-1 text-[11px] text-zinc-500">
                  Suggestions :
                </span>
                {[
                  'Compare les avantages de Rust vs Go pour un serveur haute performance',
                  'Écris une fonction TypeScript de debounce avec typage générique strict',
                  'Rédige une accroche marketing percutante pour un produit B2B',
                ].map((p, i) => (
                  <button
                    key={i}
                    onClick={() => setPrompt(p)}
                    className="rounded-lg border border-white/10 bg-white/[0.02] px-2 py-1 text-[11px] hover:border-violet-500/40 hover:text-white"
                  >
                    {p.slice(0, 35)}...
                  </button>
                ))}
              </div>

              <button
                onClick={handleRunArena}
                disabled={!prompt.trim() || isLoading}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-amber-500 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:opacity-90 disabled:opacity-40 transition-all"
                id="runArenaBtn"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>Exécution de {numFighters} modèles...</span>
                  </>
                ) : (
                  <>
                    <Zap className="h-4 w-4" />
                    <span>Lancer le Tournoi ({numFighters} Modèles)</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Comparison Grid Results */}
          {currentRound && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
                <span>
                  Prompt testé : <strong>"{currentRound.prompt}"</strong>
                </span>
                <span>{currentRound.timestamp}</span>
              </div>

              <div className={`grid grid-cols-1 md:grid-cols-2 ${currentRound.models.length >= 3 ? 'lg:grid-cols-3' : ''} gap-4`}>
                {currentRound.models.map((mod, i) => {
                  const isWinner = currentRound.winnerModelId === mod.modelId;
                  const fighterLetter = i === 0 ? 'A' : i === 1 ? 'B' : 'C';
                  const fighterColor =
                    i === 0
                      ? 'border-violet-500/30 ring-violet-500/20'
                      : i === 1
                      ? 'border-cyan-500/30 ring-cyan-500/20'
                      : 'border-amber-500/30 ring-amber-500/20';
                  const badgeBg =
                    i === 0
                      ? 'bg-violet-600'
                      : i === 1
                      ? 'bg-cyan-600'
                      : 'bg-amber-600';

                  const displayName =
                    isBlindMode && !revealed ? `Modèle Mystère ${fighterLetter}` : mod.modelLabel;

                  return (
                    <div
                      key={mod.modelId + i}
                      className={`flex flex-col rounded-2xl border bg-[#0d0e17] p-5 shadow-2xl backdrop-blur-xl transition-all ${
                        isWinner
                          ? 'border-amber-500/60 ring-2 ring-amber-500/40 bg-[#121424]'
                          : fighterColor
                      }`}
                    >
                      {/* Card Header */}
                      <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3">
                        <div className="flex items-center gap-2">
                          <span className={`flex h-5 w-5 items-center justify-center rounded-md ${badgeBg} text-[10px] font-extrabold text-white`}>
                            {fighterLetter}
                          </span>
                          <span className="font-bold text-white text-sm">
                            {displayName}
                          </span>
                        </div>

                        {/* Performance Chips */}
                        <div className="flex items-center gap-2 text-xs">
                          {mod.latency > 0 && (
                            <span className="flex items-center gap-1 text-cyan-400 font-mono">
                              <Clock className="h-3.5 w-3.5" />
                              {mod.latency}ms
                            </span>
                          )}
                          {mod.costEur !== undefined && (!isBlindMode || revealed) && (
                            <span className="flex items-center gap-1 text-emerald-400 font-mono">
                              <Coins className="h-3.5 w-3.5" />
                              {mod.costEur === 0 ? 'Gratuit' : `${mod.costEur}€`}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Body Content */}
                      <div className="flex-1 min-h-[240px] max-h-[500px] overflow-y-auto pr-1 text-xs sm:text-sm leading-relaxed text-zinc-200">
                        {isLoading && !mod.response && !mod.error ? (
                          <div className="flex h-full min-h-[160px] items-center justify-center text-zinc-500 gap-2">
                            <RefreshCw className="h-4 w-4 animate-spin text-violet-400" />
                            <span>Génération de la réponse...</span>
                          </div>
                        ) : mod.error ? (
                          <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-3 text-red-300">
                            ⚠️ {mod.error}
                          </div>
                        ) : (
                          <MarkdownRenderer content={mod.response} />
                        )}
                      </div>

                      {/* Vote button */}
                      {!isLoading && mod.response && (
                        <div className="border-t border-white/10 pt-3 mt-4 flex justify-end">
                          <button
                            onClick={() => handleVoteWinner(mod.modelId)}
                            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                              isWinner
                                ? 'bg-amber-500 text-black shadow-lg shadow-amber-500/30 font-extrabold'
                                : 'border border-white/15 bg-white/5 text-zinc-300 hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-300'
                            }`}
                          >
                            <Trophy className="h-3.5 w-3.5" />
                            <span>
                              {isWinner
                                ? '★ Vainqueur Élu !'
                                : 'Élire comme Meilleure Réponse'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* Second Opinion Mode */}
      {activeTab === 'second_opinion' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-indigo-500/20 bg-[#0f111c]/90 p-5 space-y-4">
            <div className="flex items-center gap-2 text-indigo-300 font-bold text-sm">
              <Scale className="h-5 w-5" />
              <span>Validation Croisée / Double Vérification IA</span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Le mode <strong>Seconde Opinion</strong> soumet votre prompt à un modèle principal (ex: Gemini 3.7 Flash) ainsi qu'à deux modèles critiques indépendants (ex: Nvidia Nemotron & Qwen 2.5 Coder) pour détecter d'éventuelles hallucinations, erreurs factuelles ou biais dans le raisonnement.
            </p>

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Entrez une question critique, un diagnostic technique ou un code complexe pour audit croisé..."
              rows={3}
              className="w-full resize-none rounded-xl border border-white/10 bg-black/40 p-3 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
            />

            <div className="flex justify-end">
              <button
                onClick={handleRunSecondOpinion}
                disabled={!prompt.trim() || secondOpinionLoading}
                className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-600/30 hover:bg-indigo-500 disabled:opacity-40 transition-all"
              >
                {secondOpinionLoading ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>Audit croisé en cours...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Obtenir la Seconde Opinion</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {secondOpinionResult && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Primary Opinion */}
              <div className="md:col-span-2 rounded-2xl border border-white/10 bg-[#0d0e17] p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="font-bold text-white text-sm">Réponse Principale ({secondOpinionResult.primaryModel})</span>
                  <span className="text-xs font-mono text-indigo-400">{secondOpinionResult.primaryLatency}ms</span>
                </div>
                <div className="text-xs sm:text-sm text-zinc-200">
                  <MarkdownRenderer content={secondOpinionResult.primaryText} />
                </div>
              </div>

              {/* Consensus & Divergence Critique */}
              <div className="rounded-2xl border border-indigo-500/30 bg-[#0f111c] p-5 space-y-4">
                <div className="flex items-center gap-2 text-indigo-300 font-bold text-sm border-b border-white/10 pb-2">
                  <BrainCircuit className="h-4 w-4" />
                  <span>Consensus & Analyse</span>
                </div>

                <div className="space-y-3">
                  <div className="rounded-xl border border-white/10 bg-black/40 p-3 space-y-1">
                    <span className="text-[11px] font-bold text-zinc-400 uppercase">Indice de Consensus</span>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            secondOpinionResult.consensusScore >= 80
                              ? 'bg-emerald-500'
                              : secondOpinionResult.consensusScore >= 50
                              ? 'bg-amber-500'
                              : 'bg-red-500'
                          }`}
                          style={{ width: `${secondOpinionResult.consensusScore}%` }}
                        />
                      </div>
                      <span className="text-xs font-mono font-bold text-white">
                        {secondOpinionResult.consensusScore}%
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-black/40 p-3 space-y-2 text-xs text-zinc-300">
                    <span className="font-bold text-zinc-400 uppercase text-[10px] block">Avis des Experts Secondaires :</span>
                    {secondOpinionResult.critiques.map((c, idx) => (
                      <div key={idx} className="border-t border-white/10 pt-2 space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <strong className="text-white">{c.model}</strong>
                          <span className="text-emerald-400">{c.verdict}</span>
                        </div>
                        <p className="text-[11px] text-zinc-400 italic">{c.notes}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Leaderboard Tab */}
      {activeTab === 'leaderboard' && (
        <div className="space-y-4">
          {/* Category Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-zinc-400 mr-1">Filtrer par domaine :</span>
            {(
              [
                { id: 'all', label: 'Global (Général)', icon: Trophy },
                { id: 'agent', label: 'Agent Autonome & Outils', icon: Bot },
                { id: 'chat', label: 'Chat & Nuance', icon: MessageSquare },
                { id: 'code', label: 'Programmation & Algorithmique', icon: Code2 },
                { id: 'image', label: 'Vision & Multimodal', icon: ImageIcon },
                { id: 'video', label: 'Compréhension Vidéo', icon: VideoIcon },
              ] as const
            ).map((cat) => {
              const Icon = cat.icon;
              const isActive = leaderboardCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => setLeaderboardCategory(cat.id)}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                    isActive
                      ? 'border-cyan-500/50 bg-cyan-500/20 text-cyan-200 shadow-lg shadow-cyan-500/10'
                      : 'border-white/10 bg-white/5 text-zinc-400 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          {/* Leaderboard Table */}
          <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0d0e17] shadow-xl">
            <table className="w-full text-left text-xs text-zinc-300">
              <thead className="border-b border-white/10 bg-white/[0.02] text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                <tr>
                  <th className="px-4 py-3">Rang</th>
                  <th className="px-4 py-3">Modèle IA</th>
                  <th className="px-4 py-3">Score ELO</th>
                  <th className="px-4 py-3">Taux Victoire</th>
                  <th className="px-4 py-3">Latence Moy.</th>
                  <th className="px-4 py-3">Contexte</th>
                  <th className="px-4 py-3">Tarif</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-medium">
                {filteredLeaderboard.map((item, index) => {
                  const isTop3 = index < 3;
                  return (
                    <tr key={item.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3 font-mono font-bold">
                        {index === 0 ? '🥇 #1' : index === 1 ? '🥈 #2' : index === 2 ? '🥉 #3' : `#${index + 1}`}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white">{item.name}</span>
                          {item.badge && (
                            <span className="rounded-full bg-violet-500/20 border border-violet-500/30 px-2 py-0.5 text-[10px] font-bold text-violet-300">
                              {item.badge}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-zinc-500">{item.provider}</span>
                      </td>
                      <td className="px-4 py-3 font-mono text-cyan-300 font-bold text-sm">
                        {item.elo}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-400">
                          {item.winRate}%
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-400">
                        {item.avgLatencyMs}ms
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-400">
                        {item.contextWindow}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-zinc-400">{item.costTier}</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => {
                            setModelA(item.id);
                            setActiveTab('arena');
                          }}
                          className="rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-[11px] font-bold text-violet-300 hover:bg-violet-500/20 transition-all"
                        >
                          Choisir en Arène
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Model Selector Modal for Fighter Selection */}
      <ModelSelectorModal
        isOpen={pickingForFighter !== null}
        onClose={() => setPickingForFighter(null)}
        selectedModelId={
          pickingForFighter === 'A'
            ? modelA
            : pickingForFighter === 'B'
            ? modelB
            : modelC
        }
        onSelectModel={(modelId) => {
          if (pickingForFighter === 'A') setModelA(modelId);
          if (pickingForFighter === 'B') setModelB(modelId);
          if (pickingForFighter === 'C') setModelC(modelId);
          setPickingForFighter(null);
        }}
        catalog={MASTER_MODELS_CATALOG}
        apiKeys={apiKeys}
      />
    </div>
  );
};
