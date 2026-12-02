import React, { useState, useEffect } from 'react';
import {
  X,
  Search,
  RefreshCw,
  Sparkles,
  Zap,
  SlidersHorizontal,
  Check,
  ExternalLink,
  ShieldCheck,
  Cpu,
  Layers,
  ArrowUpDown,
  FileText,
  Info,
  Crown,
} from 'lucide-react';
import { ModelSpec, ModelCapability, ModelSortOption, AIProviderId, ApiKeyRecord } from '../types';
import {
  CAPABILITY_METADATA,
  PROVIDER_METADATA,
  filterAndSortModels,
  getOrchestratorLeadModel,
  setOrchestratorLeadModel,
  syncLiveModelsCatalog,
} from '../lib/pricing';
import { listVoiceModels } from '../lib/voiceLatency';
import { FREE_TRAINING_LABEL } from '../lib/freeModelPolicy';

interface ModelSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedModelId: string;
  onSelectModel: (modelId: string, autoRoute?: boolean) => void;
  isAutoRouting?: boolean;
  onToggleAutoRouting?: (enabled: boolean) => void;
  catalog: ModelSpec[];
  onSyncLiveCatalog?: () => Promise<void>;
  isSyncing?: boolean;
  lastSyncTime?: string | null;
  apiKeys: ApiKeyRecord[];
  orchestratorLeadModel?: string;
  onSetOrchestratorLead?: (modelId: string) => void;
  /** ORB : n'affiche par défaut que les modèles compatibles voix (rapides, streaming, gratuits d'abord). */
  voiceMode?: boolean;
}

export type ThemeFilterOption =
  | 'recommended'
  | 'speed'
  | 'free'
  | 'context'
  | 'reasoning'
  | 'code'
  | 'vision'
  | 'web'
  | 'name';

interface ThemeDefinition {
  id: ThemeFilterOption;
  label: string;
  emoji: string;
  tagline: string;
  description: string;
  cap?: ModelCapability | 'all';
  sort: ModelSortOption;
  recommendedModelId: string;
}

const THEME_DEFINITIONS: ThemeDefinition[] = [
  {
    id: 'recommended',
    label: '⭐ Recommandés & Équilibrés',
    emoji: '⭐',
    tagline: 'Excellence globale',
    description: 'Les meilleurs modèles polyvalents combinant précision, vitesse et contexte étendu.',
    cap: 'all',
    sort: 'recommended',
    recommendedModelId: 'gemini-3.5-flash',
  },
  {
    id: 'speed',
    label: '🚀 Vitesse Max & Débit Élevé',
    emoji: '🚀',
    tagline: 'Inférence ultra-rapide (500+ TPS)',
    description: 'Modèles conçus pour répondre instantanément sans temps d’attente (Groq LPU, Gemini Flash).',
    cap: 'fast',
    sort: 'speed_desc',
    recommendedModelId: 'groq/openai/gpt-oss-120b',
  },
  {
    id: 'free',
    label: '💰 100% Gratuits & Économiques',
    emoji: '💰',
    tagline: 'Zéro coût ou tarif dérisoire',
    description: 'Modèles accessibles sans quota payant : Routeur Gratuit OpenRouter (openrouter/free), Gemini 3.5 Flash et Ollama.',
    cap: 'all',
    sort: 'price_asc',
    recommendedModelId: 'openrouter/free',
  },
  {
    id: 'context',
    label: '📚 Contexte XXL (1M - 2M tokens)',
    emoji: '📚',
    tagline: 'Livres entiers & gros documents',
    description: 'Capacité d’ingérer des milliers de pages, des bilans complets ou des bases de code massives.',
    cap: 'long',
    sort: 'context_desc',
    recommendedModelId: 'gemini-3.1-pro-preview',
  },
  {
    id: 'reasoning',
    label: '🧠 Raisonnement & Math/Logique (CoT)',
    emoji: '🧠',
    tagline: 'Réflexion profonde pas-à-pas',
    description: 'Modèles à chaîne de pensée (Deep Think) parfaits pour la stratégie, les maths et la logique complexe.',
    cap: 'reasoning',
    sort: 'recommended',
    recommendedModelId: 'openrouter/anthropic/claude-sonnet-4.5',
  },
  {
    id: 'code',
    label: '⚡ Code & Développement Full-Stack',
    emoji: '⚡',
    tagline: 'Architecture, dev & debugging',
    description: 'Experts en génération de code, revue d’erreurs, refactoring et requêtes SQL complexes.',
    cap: 'code',
    sort: 'recommended',
    recommendedModelId: 'mistral/codestral-latest',
  },
  {
    id: 'vision',
    label: '🖼️ Vision, Images & Documents PDF',
    emoji: '🖼️',
    tagline: 'Analyse multimodale fine',
    description: 'Lecture et compréhension avancée d’images, photos, diagrammes, PDF et captures.',
    cap: 'vision',
    sort: 'recommended',
    recommendedModelId: 'gemini-3.5-flash',
  },
  {
    id: 'web',
    label: '🌐 Recherche Web Grounding Temps Réel',
    emoji: '🌐',
    tagline: 'Données fraîches et vérifiées',
    description: 'Modèles connectés au Web pour des réponses actualisées avec citations de sources.',
    cap: 'web',
    sort: 'recommended',
    recommendedModelId: 'openrouter/free',
  },
  {
    id: 'name',
    label: '🔤 Nom alphabétique (A-Z)',
    emoji: '🔤',
    tagline: 'Ordre alphabétique',
    description: 'Tous les modèles classés de A à Z.',
    cap: 'all',
    sort: 'name',
    recommendedModelId: 'openrouter/free',
  },
];

export const ModelSelectorModal: React.FC<ModelSelectorModalProps> = ({
  isOpen,
  onClose,
  selectedModelId,
  onSelectModel,
  isAutoRouting = false,
  onToggleAutoRouting = () => {},
  catalog,
  onSyncLiveCatalog,
  isSyncing = false,
  lastSyncTime,
  apiKeys,
  orchestratorLeadModel,
  onSetOrchestratorLead,
  voiceMode = false,
}) => {
  const [search, setSearch] = useState('');
  const [showAllModels, setShowAllModels] = useState(false);
  const [activeTheme, setActiveTheme] = useState<ThemeFilterOption>('recommended');
  const [selectedCap, setSelectedCap] = useState<ModelCapability | 'all'>('all');
  const [selectedProvider, setSelectedProvider] = useState<string | 'all'>('all');
  const [sortOption, setSortOption] = useState<ModelSortOption>('recommended');

  const [internalIsSyncing, setInternalIsSyncing] = useState(false);
  const [internalCatalog, setInternalCatalog] = useState<ModelSpec[]>(catalog || []);
  const [internalLastSync, setInternalLastSync] = useState<string | null>(lastSyncTime || null);

  useEffect(() => {
    if (catalog && catalog.length > 0) {
      setInternalCatalog(catalog);
    }
  }, [catalog]);

  const baseCatalog = internalCatalog.length > 0 ? internalCatalog : catalog;
  const voiceFiltered = voiceMode && !showAllModels;
  const activeCatalog = voiceFiltered ? listVoiceModels(baseCatalog) : baseCatalog;
  const isSyncingActive = isSyncing || internalIsSyncing;

  const activeLead = orchestratorLeadModel || getOrchestratorLeadModel(apiKeys);
  const leadModelSpec = activeCatalog.find((m) => m.id === activeLead) || activeCatalog[0];

  const handleTriggerSync = async () => {
    if (onSyncLiveCatalog) {
      await onSyncLiveCatalog();
      return;
    }
    setInternalIsSyncing(true);
    try {
      const res = await syncLiveModelsCatalog(apiKeys || [], true);
      if (res.success && res.models.length > 0) {
        setInternalCatalog(res.models);
        setInternalLastSync(res.timestamp);
      }
    } finally {
      setInternalIsSyncing(false);
    }
  };

  const handleSetLead = (modelId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setOrchestratorLeadModel(modelId);
    onSetOrchestratorLead?.(modelId);
    onSelectModel(modelId, false);
    onToggleAutoRouting(false);
  };

  if (!isOpen) return null;

  // Handle Theme Selection Change: Automatically filters models to match the theme!
  const handleThemeChange = (themeId: ThemeFilterOption) => {
    setActiveTheme(themeId);
    const theme = THEME_DEFINITIONS.find((t) => t.id === themeId);
    if (!theme) return;

    setSortOption(theme.sort);
    if (theme.cap) {
      setSelectedCap(theme.cap);
    } else {
      setSelectedCap('all');
    }
  };

  // Filter and sort catalog
  let filteredModels = filterAndSortModels(activeCatalog, {
    search,
    capability: selectedCap,
    provider: selectedProvider,
    sort: sortOption,
  });

  // ORB : ordre voix (gratuits puis débit) tant que le tri n'est pas changé
  if (voiceFiltered && sortOption === 'recommended') {
    filteredModels = listVoiceModels(filteredModels);
  }

  // If "free" theme selected, prioritize free & cheap models
  if (activeTheme === 'free') {
    filteredModels = filteredModels.filter(
      (m) => m.cost === 'free' || (m.pricing?.promptPerM ?? 0) <= 0.5
    );
  }

  const currentThemeDef = THEME_DEFINITIONS.find((t) => t.id === activeTheme) || THEME_DEFINITIONS[0];
  const bestThemeModel =
    filteredModels.find((m) => m.id === currentThemeDef.recommendedModelId) ||
    filteredModels[0] ||
    catalog[0];

  // Calculate counts per capability
  const capCounts: Record<string, number> = { all: catalog.length };
  (Object.keys(CAPABILITY_METADATA) as ModelCapability[]).forEach((cap) => {
    capCounts[cap] = catalog.filter((m) => m.caps.includes(cap)).length;
  });

  // Check which providers user has keys for
  const hasProviderKey = (provider: AIProviderId | string): boolean => {
    if (provider === 'pollinations') return false;
    const p = provider.toLowerCase();
    // Gemini operates out-of-the-box via native server fallback
    if (p === 'gemini' || p === 'google') return true;
    return apiKeys.some((k) => {
      const kp = (k.provider || '').toLowerCase();
      const ks = (k.service || '').toLowerCase();
      return (
        kp === p ||
        ks.includes(p) ||
        (p === 'openrouter' && (kp.includes('openrouter') || ks.includes('openrouter')))
      );
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-md animate-in fade-in duration-200"
      id="modelSelectorModalBackdrop"
      onClick={onClose}
    >
      <div
        className="relative flex h-[90vh] max-h-[860px] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1017] shadow-2xl"
        id="modelSelectorModalDialog"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#141724]/90 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 shadow-md shadow-violet-600/30 text-white">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white tracking-tight">
                  Catalogue des Modèles & Capacités IA
                </h2>
                <span className="rounded-full bg-violet-500/20 px-2.5 py-0.5 text-xs font-semibold text-violet-300 border border-violet-500/30">
                  {activeCatalog.length} modèles
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Filtrez par types de données (Images, PDF, Vidéo, Code) et triez selon vos critères.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Sync live button - Always available */}
            <button
              onClick={handleTriggerSync}
              disabled={isSyncingActive}
              className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/20 hover:border-amber-500/60 transition-all shadow-sm disabled:opacity-50 cursor-pointer"
              title="Interroger les API en temps réel (OpenRouter, Gemini, Groq, Mistral) pour mettre à jour les 460+ modèles disponibles"
              id="syncLiveCatalogBtn"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-amber-400 ${isSyncingActive ? 'animate-spin' : ''}`} />
              <span>{isSyncingActive ? 'Mise à jour...' : 'Mettre à jour les Modèles'}</span>
            </button>

            <button
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
              id="closeModelModalBtn"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Smart Auto-Routing Hero Banner */}
        <div className="border-b border-white/10 bg-gradient-to-r from-violet-950/40 via-indigo-950/20 to-transparent p-4 px-6">
          <div
            onClick={() => {
              onToggleAutoRouting?.(true);
              onSelectModel('auto', true);
              onClose();
            }}
            className={`group relative flex cursor-pointer items-center justify-between rounded-xl border p-3.5 transition-all ${
              isAutoRouting
                ? 'border-violet-500/60 bg-violet-600/20 shadow-lg shadow-violet-600/10'
                : 'border-white/10 bg-white/[0.03] hover:border-violet-500/30 hover:bg-white/[0.06]'
            }`}
            id="smartAutoRouteOption"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-md">
                <Sparkles className="h-5 w-5 animate-pulse" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-white text-sm">
                    🧠 Auto-Routeur Intelligent (Recommandé)
                  </span>
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 border border-emerald-500/30">
                    Auto-Adaptatif
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-zinc-300 leading-relaxed">
                  Orchestre intelligemment vos requêtes avec repli multi-fournisseurs (OpenRouter Free, Groq, Gemini, Mistral, DeepSeek, Venice). Analyse vos fichiers et route sans jamais bloquer vos requêtes.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="rounded-lg bg-violet-500/20 px-3 py-1.5 text-xs font-semibold text-violet-200 group-hover:bg-violet-500 group-hover:text-white transition-colors">
                {isAutoRouting ? 'Actif ✓' : 'Activer'}
              </span>
            </div>
          </div>
        </div>

        {/* Chef d'Orchestre Active Selector Banner */}
        <div className="border-b border-amber-500/20 bg-gradient-to-r from-amber-950/30 via-[#131622] to-indigo-950/20 px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 shadow-sm">
              <Crown className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-white">Chef d'Orchestre Actif :</span>
                <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-bold text-amber-300 border border-amber-500/40">
                  {leadModelSpec?.label || activeLead}
                </span>
                <span className="text-[10px] text-zinc-400 font-mono">({activeLead})</span>
              </div>
              <p className="text-[11px] text-zinc-300 mt-0.5 line-clamp-1">
                Le modèle chef prend le lead sur les conversations et dirige les réponses sans monopole obligatoire.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeLead !== 'openrouter/free' && (
              <button
                onClick={(e) => handleSetLead('openrouter/free', e)}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1.5 text-xs font-bold text-emerald-200 active:scale-95 transition-all shadow-sm"
                title="Définir le Routeur Gratuit Universel OpenRouter comme Chef d'Orchestre"
              >
                <span>🆓 Mettre openrouter/free en Chef</span>
              </button>
            )}
          </div>
        </div>

        {/* Search, Filter & Sort Controls Bar */}
        <div className="border-b border-white/10 bg-[#11131e] p-4 px-6 space-y-3">
          {voiceMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2" id="voiceModelsFilterBar">
              <span className="text-[11px] text-emerald-200">
                {showAllModels
                  ? 'Tous les modèles sont affichés : certains peuvent être lents à l’oral.'
                  : `Modèles compatibles voix (${activeCatalog.length}) : rapides, en streaming, gratuits d’abord. Mistral et modèles lourds exclus.`}
              </span>
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-zinc-100">
                <input
                  type="checkbox"
                  id="voiceShowAllModels"
                  checked={showAllModels}
                  onChange={(e) => setShowAllModels(e.target.checked)}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
                Afficher tous les modèles
              </label>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Search input */}
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                placeholder="Rechercher un modèle, vision, code, 1M, Claude, Groq..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 w-full rounded-xl border border-white/15 bg-black/40 pl-9 pr-4 text-xs font-medium text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none transition-colors"
                id="searchModelInput"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400 hover:text-white"
                >
                  Effacer
                </button>
              )}
            </div>

            {/* Provider Filter */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400 font-medium">Fournisseur :</span>
              <select
                value={selectedProvider}
                onChange={(e) => setSelectedProvider(e.target.value)}
                className="h-10 rounded-xl border border-white/15 bg-[#171926] px-3 pr-8 text-xs font-medium text-white focus:border-violet-500 focus:outline-none"
                id="filterProviderSelect"
              >
                <option value="all">Tous les fournisseurs ({catalog.length})</option>
                <option value="openrouter_free">🟢 OpenRouter (100% Gratuit / Free Router &amp; :free)</option>
                <option value="openrouter_paid">💳 OpenRouter (Payant / Crédits Requis)</option>
                {Object.entries(PROVIDER_METADATA)
                  .filter(([k]) => k !== 'openrouter' && k !== 'google')
                  .map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.emoji} {meta.label}
                    </option>
                  ))}
              </select>
            </div>

            {/* Sort & Theme Filter */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400 font-medium flex items-center gap-1">
                <ArrowUpDown className="h-3.5 w-3.5 text-zinc-500" />
                Trier par / Thème :
              </span>
              <select
                value={activeTheme}
                onChange={(e) => handleThemeChange(e.target.value as ThemeFilterOption)}
                className="h-10 rounded-xl border border-violet-500/40 bg-[#1a1d2e] px-3 pr-8 text-xs font-semibold text-white focus:border-violet-400 focus:outline-none shadow-sm cursor-pointer"
                id="sortModelSelect"
              >
                {THEME_DEFINITIONS.map((theme) => (
                  <option key={theme.id} value={theme.id}>
                    {theme.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Active Theme Highlight Banner with One-Click Select */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-violet-500/30 bg-gradient-to-r from-violet-950/40 via-[#151829] to-indigo-950/30 p-2.5 px-3.5 text-xs text-violet-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-xl">{currentThemeDef.emoji}</span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-white text-xs sm:text-sm">
                    {currentThemeDef.label}
                  </span>
                  <span className="rounded-full bg-violet-500/20 px-2 py-0.2 text-[10px] font-mono text-violet-300 border border-violet-500/30">
                    {filteredModels.length} modèle(s)
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-1">
                  {currentThemeDef.description}
                </p>
              </div>
            </div>

            {bestThemeModel && (
              <button
                onClick={() => {
                  onToggleAutoRouting(false);
                  onSelectModel(bestThemeModel.id, false);
                  onClose();
                }}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-md shadow-violet-600/30 hover:from-violet-500 hover:to-indigo-500 active:scale-95 transition-all shrink-0 ml-auto"
                title={`Activer directement le modèle recommandé pour ce thème : ${bestThemeModel.label}`}
              >
                <Zap className="h-3.5 w-3.5 text-amber-300 fill-amber-300" />
                <span>Activer : {bestThemeModel.label}</span>
              </button>
            )}
          </div>

          {/* Capability Filters Horizontal Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs">
            <button
              onClick={() => {
                setSelectedCap('all');
                setActiveTheme('recommended');
                setSortOption('recommended');
              }}
              className={`flex items-center gap-1 rounded-xl px-3 py-1.5 font-medium whitespace-nowrap transition-all ${
                selectedCap === 'all' && activeTheme === 'recommended'
                  ? 'bg-violet-600 text-white shadow-md shadow-violet-600/20'
                  : 'bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
              }`}
              id="filterCapAll"
            >
              <span>Tous les modèles</span>
              <span className="rounded-full bg-black/30 px-1.5 py-0.2 text-[10px] text-zinc-300">
                {capCounts.all}
              </span>
            </button>

            {(Object.entries(CAPABILITY_METADATA) as [ModelCapability, typeof CAPABILITY_METADATA[ModelCapability]][]).map(
              ([capKey, meta]) => {
                const isSelected = selectedCap === capKey;
                const count = capCounts[capKey] || 0;
                if (count === 0) return null;
                return (
                  <button
                    key={capKey}
                    onClick={() => {
                      setSelectedCap(capKey);
                      // Match theme if available
                      const matchingTheme = THEME_DEFINITIONS.find((t) => t.cap === capKey);
                      if (matchingTheme) {
                        setActiveTheme(matchingTheme.id);
                        setSortOption(matchingTheme.sort);
                      }
                    }}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-medium whitespace-nowrap border transition-all ${
                      isSelected
                        ? 'border-violet-500 bg-violet-500/20 text-white shadow-sm'
                        : 'border-transparent bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
                    }`}
                    title={meta.description}
                    id={`filterCap_${capKey}`}
                  >
                    <span>{meta.icon}</span>
                    <span>{meta.label}</span>
                    <span className="rounded-full bg-black/40 px-1.5 py-0.2 text-[10px] text-zinc-300 font-mono">
                      {count}
                    </span>
                  </button>
                );
              }
            )}
          </div>
        </div>

        {/* Models Grid Listing */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* Quick Action for OpenRouter / openrouter/free / OpenRouter URL */}
          {(search.toLowerCase().includes('openrouter') ||
            search.toLowerCase().includes('free') ||
            search.toLowerCase().includes('openrouter.ai')) && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-gradient-to-r from-emerald-950/40 via-[#101920] to-indigo-950/30 p-3 px-4">
              <div className="flex items-center gap-2.5">
                <span className="text-xl">🆓</span>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-emerald-300">
                      Routeur Gratuit Officiel OpenRouter (Auto Free Models)
                    </span>
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.2 text-[10px] font-semibold text-emerald-300 border border-emerald-500/30 font-mono">
                      openrouter/free
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 mt-0.5">
                    Modèle officiel OpenRouter (https://openrouter.ai/openrouter/free) : sélectionne automatiquement parmi les meilleurs LLM gratuits actifs (DeepSeek V4 Pro, GPT-OSS, Qwen, Gemini).
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href="https://openrouter.ai/openrouter/free"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-white/10 hover:text-white transition-colors"
                  onClick={(e) => e.stopPropagation()}
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>Documentation OpenRouter</span>
                </a>
                <button
                  onClick={(e) => {
                    handleSetLead('openrouter/free', e);
                    onClose();
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/20 hover:bg-amber-500/30 px-3 py-1.5 text-xs font-bold text-amber-200 transition-all"
                  title="Désigner openrouter/free comme Chef d'Orchestre principal"
                >
                  <Crown className="h-3.5 w-3.5 text-amber-400" />
                  <span>👑 Définir Chef</span>
                </button>
                <button
                  onClick={() => {
                    onToggleAutoRouting?.(false);
                    onSelectModel('openrouter/free', false);
                    onClose();
                  }}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-md shadow-emerald-600/30 hover:bg-emerald-500 active:scale-95 transition-all"
                  id="selectOpenRouterFreeBannerBtn"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Activer openrouter/free</span>
                </button>
              </div>
            </div>
          )}

          {filteredModels.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-800 text-zinc-400">
                <Search className="h-6 w-6" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-white">Aucun modèle ne correspond</h3>
              <p className="mt-1 text-xs text-zinc-400 max-w-sm">
                Essayez de modifier votre recherche ou réinitialisez les filtres de modalité.
              </p>

              {search.trim().length > 3 && (
                <div className="mt-4 p-3 rounded-xl border border-violet-500/30 bg-violet-950/20 max-w-md text-left">
                  <div className="text-xs text-violet-300 font-semibold mb-1">
                    💡 Vous recherchez un modèle OpenRouter personnalisé ?
                  </div>
                  <div className="text-[11px] text-zinc-300 mb-2">
                    Vous pouvez sélectionner directement cet identifiant ou URL : <code className="font-mono text-white bg-black/40 px-1 py-0.5 rounded">{search.trim()}</code>
                  </div>
                  <button
                    onClick={() => {
                      let customId = search.trim();
                      if (customId.startsWith('https://openrouter.ai/')) {
                        customId = customId.replace(/^https?:\/\/openrouter\.ai\//, '');
                        if (customId === 'free') customId = 'openrouter/free';
                        else if (!customId.startsWith('openrouter/')) customId = `openrouter/${customId}`;
                      } else if (!customId.startsWith('openrouter/') && customId !== 'openrouter/free') {
                        customId = `openrouter/${customId}`;
                      }
                      onToggleAutoRouting?.(false);
                      onSelectModel(customId, false);
                      onClose();
                    }}
                    className="w-full rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-500 transition-colors"
                  >
                    Utiliser comme modèle personnalisé
                  </button>
                </div>
              )}

              <button
                onClick={() => {
                  setSearch('');
                  setSelectedCap('all');
                  setSelectedProvider('all');
                }}
                className="mt-4 rounded-xl bg-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-300 hover:text-white transition-colors"
              >
                Réinitialiser les filtres
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {/* OpenRouter Free vs Paid Clarity Banner */}
              {(selectedProvider === 'all' || selectedProvider.includes('openrouter')) && (
                <div className="col-span-full mb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-950/30 via-[#10141f] to-amber-950/20 p-3.5 text-xs text-zinc-300 shadow-lg">
                  <div className="flex items-start sm:items-center gap-2.5">
                    <span className="text-xl shrink-0">🟢</span>
                    <div className="space-y-0.5">
                      <div className="font-bold text-white flex items-center gap-2 flex-wrap">
                        <span>Distinction OpenRouter : Gratuit vs Payant</span>
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.2 text-[10px] text-emerald-300 font-semibold">
                          Zéro crédit requis
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-300 leading-relaxed">
                        Le routeur <strong className="text-emerald-300 font-mono">openrouter/free</strong> (et modèles avec suffixe <strong className="text-emerald-300 font-mono">:free</strong>) est <strong>100% gratuit</strong> sans consommer de crédit, mais leurs données peuvent servir à l'entraînement (pas de rétention zéro). Les autres modèles (<strong className="text-amber-300">openrouter/auto, Claude, Grok...</strong>) nécessitent du solde payant sur votre compte OpenRouter.
                      </p>
                    </div>
                  </div>
                  <a
                    href="https://openrouter.ai/openrouter/free"
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25 transition-all shadow-sm"
                  >
                    <span>Page OpenRouter Free</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}

              {filteredModels.map((model) => {
                const isSelected = selectedModelId === model.id && !isAutoRouting;
                const isLead = model.id === activeLead;
                const provMeta = PROVIDER_METADATA[model.provider as AIProviderId] || {
                  label: model.provider,
                  emoji: '🤖',
                };
                const hasKey = hasProviderKey(model.provider);

                // Specific badge determination
                const isOpenRouterFreeRouter = model.provider === 'openrouter' && (model.openRouterTier === 'free_router' || model.id === 'openrouter/free');
                const isOpenRouterFreeModel = model.provider === 'openrouter' && (model.openRouterTier === 'free_model' || model.id.endsWith(':free'));
                const isOpenRouterPaid = model.provider === 'openrouter' && !isOpenRouterFreeRouter && !isOpenRouterFreeModel;

                return (
                  <div
                    key={model.id}
                    onClick={() => {
                      onToggleAutoRouting(false);
                      onSelectModel(model.id, false);
                      onClose();
                    }}
                    className={`group relative flex flex-col justify-between rounded-2xl border p-4 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-violet-500 bg-violet-950/30 shadow-lg shadow-violet-500/10'
                        : isLead
                        ? 'border-amber-500/50 bg-[#161726] shadow-md shadow-amber-500/5'
                        : isOpenRouterFreeRouter
                        ? 'border-emerald-500/50 bg-[#0d1617] hover:border-emerald-400 hover:bg-[#101d1e]'
                        : 'border-white/10 bg-[#121420]/80 hover:border-violet-500/40 hover:bg-[#16192a]'
                    }`}
                    id={`modelCard_${model.id.replace(/[^a-z0-9]/gi, '_')}`}
                  >
                    <div>
                      {/* Top Bar: Provider + Cost Badge + Chef Status */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-base">{provMeta.emoji}</span>
                          <span className="text-[11px] font-semibold text-zinc-400 truncate">
                            {provMeta.label}
                          </span>
                          {model.provider !== 'openrouter' && model.provider !== 'other' && (
                            <span
                              className="rounded-full border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5 text-[9px] font-bold text-sky-300"
                              title={`Appel direct à ${provMeta.label}, avec votre clé ${provMeta.label}`}
                              data-testid="model-direct-badge"
                            >
                              Direct
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
                          {isLead && (
                            <span className="flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/50 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              <Crown className="h-3 w-3 text-amber-400" />
                              Chef
                            </span>
                          )}

                          {/* Differentiated Cost / OpenRouter Badges */}
                          {isOpenRouterFreeRouter ? (
                            <span className="rounded-full bg-emerald-500/25 border border-emerald-500/60 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-300 shadow-sm shadow-emerald-950/50">
                              🟢 100% Gratuit (Free Router)
                            </span>
                          ) : isOpenRouterFreeModel ? (
                            <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              🟢 Gratuit (:free)
                            </span>
                          ) : isOpenRouterPaid ? (
                            <span className="rounded-full bg-amber-500/15 border border-amber-500/35 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              💳 Payant ({model.pricing ? `~${model.pricing.promptPerM.toFixed(2)}$ / 1M` : 'Crédits'})
                            </span>
                          ) : model.cost === 'free' ? (
                            <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              Gratuit
                            </span>
                          ) : (
                            <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              {model.pricing ? `~${model.pricing.promptPerM.toFixed(2)}$ / 1M` : 'Payant'}
                            </span>
                          )}

                          {(isOpenRouterFreeRouter || isOpenRouterFreeModel) && (
                            <span className="text-[10px] text-amber-300/80" title="Les modèles gratuits d'OpenRouter n'offrent pas de rétention zéro. Les autres modèles restent protégés.">
                              {FREE_TRAINING_LABEL.replace('Gratuit · ', '')}
                            </span>
                          )}

                          {isSelected && (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-600 text-white">
                              <Check className="h-3 w-3 stroke-[3]" />
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Model Title */}
                      <div className="mt-2.5 flex items-start justify-between gap-2">
                        <h4 className="font-bold text-white text-sm group-hover:text-violet-300 transition-colors">
                          {model.label}
                        </h4>
                        {!isLead && (
                          <button
                            onClick={(e) => handleSetLead(model.id, e)}
                            className="shrink-0 flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/25 px-2 py-1 text-[10px] font-bold text-amber-300 transition-all active:scale-95"
                            title="Désigner ce modèle comme Chef d'Orchestre principal"
                          >
                            <Crown className="h-3 w-3 text-amber-400" />
                            <span>Mettre en Chef</span>
                          </button>
                        )}
                      </div>

                      {/* Description */}
                      <p className="mt-1 text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                        {model.description}
                      </p>

                      {/* Capabilities Badges */}
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {model.caps.map((cap) => {
                          const meta = CAPABILITY_METADATA[cap];
                          if (!meta) return null;
                          return (
                            <span
                              key={cap}
                              className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium ${meta.tagColor}`}
                              title={meta.description}
                            >
                              <span>{meta.icon}</span>
                              <span>{meta.label.split(' ')[0]}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {/* Footer Stats: Context Window & Speed */}
                    <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-3 text-[11px] text-zinc-400">
                      <div className="flex items-center gap-1" title="Fenêtre de contexte maximale">
                        <FileText className="h-3.5 w-3.5 text-zinc-500" />
                        <span>{model.contextWindow}</span>
                      </div>

                      {model.speedTps && (
                        <div className="flex items-center gap-1 text-lime-400 font-mono text-[10px]" title="Débit d'inférence estimé">
                          <Zap className="h-3 w-3" />
                          <span>~{model.speedTps} tok/s</span>
                        </div>
                      )}

                      {/* Vault Key Status */}
                      <div>
                        {hasKey ? (
                          <span className="flex items-center gap-1 text-[10px] text-emerald-400">
                            <ShieldCheck className="h-3 w-3" />
                            <span>Clé prête</span>
                          </span>
                        ) : (
                          <span className="text-[10px] text-zinc-500">Auto-relais</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Info & Last Sync status */}
        <div className="flex items-center justify-between border-t border-white/10 bg-[#121420] px-6 py-3 text-xs text-zinc-400">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-violet-400" />
            <span>
              Tous les modèles sont compatibles avec le basculement automatique et l'ingestion multimodale.
            </span>
          </div>

          {lastSyncTime && (
            <div className="text-[11px] text-zinc-500">
              Dernière sync : {new Date(lastSyncTime).toLocaleTimeString('fr-FR')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
