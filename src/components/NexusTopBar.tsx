import { useToolLauncher } from '../hooks/useToolLauncher';
import { describeToolError, ToolAction, ToolNavigation } from '../lib/toolLauncher';
import { ToolFeedback } from './tools/ToolFeedback';
import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  KeyRound,
  Coins,
  Lock,
  Unlock,
  Sun,
  Moon,
  User,
  Settings,
  Loader2,
  LayoutGrid,
  Palette,
  Bot,
  ChevronDown,
  Code2,
  Maximize2,
  Minimize2,
  Shield,
  Search,
  X,
  Compass,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { User as FirebaseUser } from 'firebase/auth';
import { LaptekLogoIcon } from './LaptekLogoIcon';
import { useLaptekTheme } from '../context/LaptekThemeContext';
import { useTaskActivity } from '../context/TaskActivityContext';
import { ApiKeyRecord } from '../types';
import { getOrchestratorLeadModel, MASTER_MODELS_CATALOG } from '../lib/pricing';
import {
  SYSTEM_TOOLS_CATALOG,
  TOOL_THEMES,
  TOOL_FUNCTIONS,
  THEME_ORDER,
  ToolThemeId,
  ToolFunctionId,
  SystemToolRecord,
  searchTools,
} from '../lib/toolsCatalog';
import { useToolPreferences } from '../lib/toolPreferences';
import { ShortcutKey } from './tools/ToolVisualAtoms';

export interface NexusTopBarProps {
  activeTab: string;
  onNavigateTab: ToolNavigation;
  apiKeys: ApiKeyRecord[];
  isVaultLocked: boolean;
  onToggleVaultLock: () => void;
  currentUser?: FirebaseUser | null;
  onOpenAuthModal?: () => void;
  isAdmin?: boolean;
  onOpenAdminModal?: () => void;
  onOpenSettings: () => void;
  onOpenCloudDiagnostic?: () => void;
  onOpenSidebar?: () => void;
  onOpenTranscriber?: ToolAction;
  onOpenJarvis?: ToolAction;
  onOpenToolsHub?: () => void;
  isProcessing?: boolean;
  isImmersiveMode?: boolean;
  onToggleImmersiveMode?: () => void;
}

export const NexusTopBar: React.FC<NexusTopBarProps> = ({
  activeTab,
  onNavigateTab,
  apiKeys,
  isVaultLocked,
  onToggleVaultLock,
  currentUser,
  onOpenAuthModal,
  isAdmin,
  onOpenAdminModal,
  onOpenSettings,
  onOpenCloudDiagnostic,
  onOpenSidebar,
  onOpenTranscriber,
  onOpenJarvis,
  onOpenToolsHub,
  isProcessing: propIsProcessing,
  isImmersiveMode,
  onToggleImmersiveMode,
}) => {
  const { toggleTheme, isDark } = useLaptekTheme();
  const taskActivity = useTaskActivity();
  const isProcessing = propIsProcessing ?? taskActivity.isProcessing;
  const { primaryTask, isTabBusy } = taskActivity;
  const toolPrefs = useToolPreferences();
  const [isToolsDropdownOpen, setIsToolsDropdownOpen] = useState(false);
  const [dropdownTheme, setDropdownTheme] = useState<ToolThemeId | 'all'>('all');
  const [dropdownFunction, setDropdownFunction] = useState<ToolFunctionId | 'all'>('all');
  const [dropdownSearch, setDropdownSearch] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const toolsDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    setFullscreenError(null);
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
      setIsFullscreen(Boolean(document.fullscreenElement));
    } catch (cause) {
      setFullscreenError(`Plein écran indisponible : ${describeToolError(cause)}`);
      return;
    }
    if (onToggleImmersiveMode) onToggleImmersiveMode();
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (toolsDropdownRef.current && !toolsDropdownRef.current.contains(e.target as Node)) {
        setIsToolsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const activeKeysCount = apiKeys.filter((k) => k.key && k.key.trim().length > 0).length;
  const leadModelId = getOrchestratorLeadModel(apiKeys);
  const leadModelSpec = MASTER_MODELS_CATALOG.find((m) => m.id === leadModelId);
  const leadModelName = leadModelSpec?.label || (leadModelId.includes('openrouter') ? 'OpenRouter Auto' : 'Chef d\'Orchestre IA');

  // Recherche unifiée (score de pertinence partagé avec le Hub et la palette ⌘K)
  const displayedDropdownTools = React.useMemo(
    () =>
      searchTools({
        theme: dropdownTheme,
        function: dropdownFunction,
        query: dropdownSearch,
      }),
    [dropdownTheme, dropdownFunction, dropdownSearch]
  );

  /** Outils du dropdown découpés en sections thématiques, favoris en tête. */
  const dropdownSections = React.useMemo(() => {
    const favorites = displayedDropdownTools.filter((tool) => toolPrefs.isFavorite(tool.id));
    const sections = THEME_ORDER.map((themeId) => ({
      themeId,
      theme: TOOL_THEMES[themeId],
      tools: displayedDropdownTools.filter((tool) => tool.theme === themeId),
    })).filter((section) => section.tools.length > 0);
    return { favorites, sections };
  }, [displayedDropdownTools, toolPrefs.favoriteIds]);

  const isCurrentTabInTools = SYSTEM_TOOLS_CATALOG.some((t) => t.target === activeTab);
  const activeToolSpec = SYSTEM_TOOLS_CATALOG.find((t) => t.target === activeTab);
  const ActiveToolIcon = activeToolSpec ? activeToolSpec.icon : LayoutGrid;

  const launcher = useToolLauncher({ onNavigate: onNavigateTab, onOpenJarvis, onOpenTranscriber }, () => setIsToolsDropdownOpen(false));
  const handleSelectTool = (tool: SystemToolRecord) => launcher.launch(tool.id);

  /**
   * Ligne d'outil compacte du dropdown : icône thémée, nom, badge fonction,
   * raccourci clavier et état « actif ». Rendu mutualisé (favoris + sections).
   */
  const renderToolRow = (tool: SystemToolRecord) => {
    const Icon = tool.icon;
    const isSelected = activeTab === tool.target;
    const funcDef = TOOL_FUNCTIONS[tool.function];
    const themeDef = TOOL_THEMES[tool.theme];

    return (
      <button
        key={tool.id}
        onClick={() => handleSelectTool(tool)}
        title={`${tool.name} — ${tool.shortDescription}`}
        className={`w-full flex items-start gap-2.5 p-2 rounded-xl text-left transition-all cursor-pointer ${
          isSelected
            ? isDark
              ? 'bg-violet-600/20 border border-violet-500/40 text-white'
              : 'bg-violet-50 border border-violet-300 text-violet-950 font-medium'
            : isDark
            ? 'hover:bg-white/5 border border-transparent text-zinc-300'
            : 'hover:bg-slate-100 border border-transparent text-slate-700'
        }`}
      >
        <div
          className={`p-2 rounded-xl border shrink-0 mt-0.5 ${
            isDark ? tool.accentColor : `${themeDef.lightAccentColor} ${themeDef.lightBorderClass} ${themeDef.lightBgClass.split(' ')[0]}`
          }`}
        >
          <Icon className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className={`text-xs font-bold flex items-center justify-between gap-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
            <span className="truncate">{tool.name}</span>
            <span className="flex shrink-0 items-center gap-1">
              {toolPrefs.isFavorite(tool.id) && <span className="text-[10px] text-amber-400">★</span>}
              {tool.shortcut && <ShortcutKey shortcut={tool.shortcut} isDark={isDark} />}
              <span
                className={`text-[9px] font-mono px-1.5 py-0.2 rounded-full border ${
                  isDark ? funcDef.bgClass : funcDef.lightBgClass
                } ${isDark ? funcDef.accentColor : funcDef.lightAccentColor}`}
              >
                {funcDef.badge}
              </span>
              {isSelected && (
                <span className="text-[9px] text-cyan-500 dark:text-cyan-300 font-mono font-bold">Actif</span>
              )}
            </span>
          </div>
          <p className={`text-[11px] line-clamp-1 mt-0.5 ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
            {tool.shortDescription}
          </p>
        </div>
      </button>
    );
  };

  return (
    <header
      className={`sticky top-0 z-40 w-full border-b backdrop-blur-xl select-none transition-colors duration-200 ${
        isDark
          ? 'border-white/10 bg-[#090b11]/90 text-zinc-100'
          : 'border-slate-200 bg-white/95 text-slate-800 shadow-xs'
      }`}
    >
      <ToolFeedback error={fullscreenError} />
      <div className="mx-auto flex h-14 w-full items-center justify-between px-3 sm:px-6 max-w-7xl">
        {/* BRAND & LOGO */}
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            onClick={() => onNavigateTab('home')}
            className="flex items-center gap-2 text-left focus:outline-none group cursor-pointer"
            title="Accueil Orbe Holographique 3D & Intelligence Centrale"
          >
            <LaptekLogoIcon className="h-7 w-7 text-cyan-400 group-hover:scale-105 transition-transform" />
            <div className="flex flex-col">
              <span
                className={`font-bold text-sm sm:text-base tracking-tight font-mono flex items-center gap-1.5 ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                <span>ORBFLUX</span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded bg-gradient-to-r from-cyan-500/20 via-violet-500/20 to-indigo-500/20 text-cyan-500 dark:text-cyan-300 border border-cyan-500/30">
                  UNIVERSAL CODER
                </span>
              </span>
            </div>
          </button>

          {/* Lead Model Badge */}
          <div
            className={`hidden lg:flex items-center gap-1.5 ml-2 px-2.5 py-1 rounded-full border text-[11px] font-mono transition-colors ${
              isDark
                ? 'border-white/10 bg-white/5 text-zinc-300'
                : 'border-slate-200 bg-slate-100 text-slate-700'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
            <span className={isDark ? 'text-zinc-400' : 'text-slate-500'}>Chef :</span>
            <span
              className={`font-semibold truncate max-w-[130px] ${
                isDark ? 'text-white' : 'text-slate-900'
              }`}
            >
              {leadModelName}
            </span>
          </div>
        </div>

        {/* CENTER NAVIGATION PILL TABS + ACTIVE TASK INDICATOR */}
        <div className="flex items-center gap-2 sm:gap-3">
          <nav
            className={`flex items-center gap-1 sm:gap-1.5 border p-1 rounded-2xl transition-colors ${
              isDark ? 'bg-black/40 border-white/10' : 'bg-slate-100 border-slate-200'
            }`}
          >
            {/* 1. IMMERSIVE HOME TAB (ORB) */}
            <button
              onClick={() => onNavigateTab('home')}
              className={`relative flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'home'
                  ? 'bg-gradient-to-r from-cyan-500/25 via-violet-500/20 to-indigo-500/25 border border-cyan-400/50 text-cyan-600 dark:text-cyan-200 shadow-md shadow-cyan-950/20'
                  : isDark
                  ? 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 border border-transparent'
              }`}
              title="Accueil Cockpit — Orbe Vocal 3D Immersif"
            >
              <Sparkles className={`h-3.5 w-3.5 ${activeTab === 'home' ? 'text-cyan-400 animate-pulse' : isDark ? 'text-zinc-400' : 'text-slate-500'}`} />
              <span className="font-bold">Accueil</span>
            </button>

            {/* 2. DISCRETE CHAT STUDIO TAB */}
            <button
              onClick={() => onNavigateTab('orchestrator')}
              className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'orchestrator'
                  ? 'bg-violet-500/20 border border-violet-500/40 text-violet-700 dark:text-violet-200 shadow-sm'
                  : isDark
                  ? 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 border border-transparent'
              }`}
              title="Chat Studio Multi-IA — Outils & Développement"
            >
              <Bot className={`h-3.5 w-3.5 ${activeTab === 'orchestrator' ? 'text-violet-400' : isDark ? 'text-zinc-400' : 'text-slate-500'}`} />
              <span className="hidden sm:inline">Chat Studio</span>
            </button>

            {/* 2b. USINE WEB 360° & SITE WEB PREMIUM */}
            <button
              onClick={() => onNavigateTab('project_auditor')}
              className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'project_auditor'
                  ? 'bg-gradient-to-r from-emerald-500/20 to-teal-500/20 border border-emerald-500/40 text-emerald-600 dark:text-emerald-200 shadow-sm'
                  : isDark
                  ? 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 border border-transparent'
              }`}
              title="Usine Web 360° — Créateur de Site Premium, Cloneur d'URL & Export Hostinger"
            >
              <Code2 className={`h-3.5 w-3.5 ${activeTab === 'project_auditor' ? 'text-emerald-400' : isDark ? 'text-zinc-400' : 'text-slate-500'}`} />
              <span className="hidden md:inline font-bold">Usine Web 360°</span>
              <span className="md:hidden font-bold">Web</span>
            </button>

            {/* 3. OTHER TOOLS & STUDIOS SWITCHER DROPDOWN */}
            <div className="relative" ref={toolsDropdownRef}>
              <button
                type="button"
                onClick={() => setIsToolsDropdownOpen(!isToolsDropdownOpen)}
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  isCurrentTabInTools
                    ? 'bg-gradient-to-r from-indigo-500/20 to-violet-500/20 border border-violet-500/40 text-violet-700 dark:text-violet-200 shadow-sm'
                    : isDark
                    ? 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 border border-transparent'
                }`}
                title="Accéder aux Studios Spécialisés & Outils IA (Par Thème & Fonction)"
              >
                <ActiveToolIcon className="h-3.5 w-3.5 text-violet-400" />
                <span className="hidden sm:inline font-medium">
                  {isCurrentTabInTools && activeToolSpec ? activeToolSpec.name.split('&')[0].trim() : 'Studios & Outils'}
                </span>
                <span className="sm:hidden font-medium">Outils</span>
                <ChevronDown className={`h-3 w-3 ${isDark ? 'text-zinc-400' : 'text-slate-500'} transition-transform ${isToolsDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {/* Tools Switcher Dropdown Popover */}
              <AnimatePresence>
                {isToolsDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.96 }}
                    transition={{ duration: 0.15 }}
                    className={`fixed sm:absolute top-16 sm:top-full left-2 right-2 sm:left-auto sm:-right-24 md:right-0 mt-1 sm:mt-2 sm:w-[500px] md:w-[540px] rounded-2xl border p-3 shadow-2xl z-50 overflow-hidden ${
                      isDark
                        ? 'border-white/15 bg-[#0b0e18]/95 backdrop-blur-2xl text-zinc-100'
                        : 'border-slate-200 bg-white/98 backdrop-blur-2xl shadow-slate-400/20 text-slate-800'
                    }`}
                  >
                    <ToolFeedback error={launcher.error || toolPrefs.error} pending={launcher.pending} />
                    {/* Header */}
                    <div className={`flex items-center justify-between px-1 py-1 border-b pb-2 mb-2.5 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
                      <div className="flex items-center gap-2">
                        <LayoutGrid className="h-4 w-4 text-violet-400" />
                        <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-white' : 'text-slate-900'}`}>
                          Studios &amp; Outils ({displayedDropdownTools.length} / {SYSTEM_TOOLS_CATALOG.length})
                        </span>
                      </div>
                      {onOpenToolsHub && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsToolsDropdownOpen(false);
                            onOpenToolsHub();
                          }}
                          className="flex items-center gap-1 px-2 py-0.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-[10px] font-bold text-cyan-400 cursor-pointer transition-all"
                          title="Ouvrir le Hub des Outils complet 360°"
                        >
                          <Compass className="h-3 w-3" />
                          <span>Hub 360°</span>
                        </button>
                      )}
                    </div>

                    {/* Quick Search */}
                    <div className="relative mb-2">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                      <input
                        type="text"
                        placeholder="Filtrer un outil (ex: react, audio, manus, few-shot, agent)..."
                        value={dropdownSearch}
                        onChange={(e) => setDropdownSearch(e.target.value)}
                        className={`w-full pl-8 pr-7 py-1.5 rounded-xl border text-xs font-mono transition-all focus:outline-none ${
                          isDark
                            ? 'border-white/10 bg-black/40 text-white placeholder-zinc-500 focus:border-violet-500/50'
                            : 'border-slate-200 bg-slate-50 text-slate-900 placeholder-slate-400 focus:border-violet-500/50'
                        }`}
                      />
                      {dropdownSearch && (
                        <button
                          onClick={() => setDropdownSearch('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-zinc-400 hover:text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    {/* Filter Row 1 : Themes */}
                    <div className="flex items-center gap-1 overflow-x-auto pb-1.5 mb-1.5 scrollbar-none border-b border-white/5">
                      <button
                        onClick={() => setDropdownTheme('all')}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold whitespace-nowrap transition-all cursor-pointer ${
                          dropdownTheme === 'all'
                            ? 'bg-violet-500 text-white font-bold shadow-xs'
                            : isDark
                            ? 'bg-white/5 text-zinc-400 hover:text-white'
                            : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Tous univers
                      </button>
                      {Object.values(TOOL_THEMES).map((theme) => {
                        const Icon = theme.icon;
                        const isSelected = dropdownTheme === theme.id;
                        return (
                          <button
                            key={theme.id}
                            onClick={() => setDropdownTheme(theme.id)}
                            className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold whitespace-nowrap transition-all cursor-pointer ${
                              isSelected
                                ? `${theme.bgClass} ${theme.borderClass} ${theme.accentColor} border font-bold shadow-xs`
                                : isDark
                                ? 'bg-white/5 text-zinc-400 hover:text-white border border-transparent'
                                : 'bg-slate-100 text-slate-600 hover:text-slate-900 border border-transparent'
                            }`}
                          >
                            <Icon className="h-3 w-3" />
                            <span>{theme.badge}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Filter Row 2 : Functions */}
                    <div className="flex items-center gap-1 overflow-x-auto pb-1 mb-2 scrollbar-none">
                      <button
                        onClick={() => setDropdownFunction('all')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-medium whitespace-nowrap transition-all cursor-pointer ${
                          dropdownFunction === 'all'
                            ? isDark
                              ? 'bg-white/15 text-white font-semibold'
                              : 'bg-slate-300 text-slate-900 font-semibold'
                            : isDark
                            ? 'text-zinc-500 hover:text-zinc-300'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        Toutes fonctions
                      </button>
                      {Object.values(TOOL_FUNCTIONS).map((func) => {
                        const isSelected = dropdownFunction === func.id;
                        return (
                          <button
                            key={func.id}
                            onClick={() => setDropdownFunction(func.id)}
                            className={`px-2 py-0.5 rounded-md text-[10px] whitespace-nowrap transition-all cursor-pointer ${
                              isSelected
                                ? `${func.bgClass} ${func.accentColor} font-bold border`
                                : isDark
                                ? 'text-zinc-400 hover:text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {func.badge}
                          </button>
                        );
                      })}
                    </div>

                    {/* Tools List — regroupée par univers thématique */}
                    <div className="grid grid-cols-1 gap-1 max-h-[52vh] overflow-y-auto pr-1">
                      {displayedDropdownTools.length === 0 ? (
                        <div className="py-8 text-center text-xs text-zinc-500">
                          <p>Aucun outil ne correspond aux filtres.</p>
                          <button
                            onClick={() => {
                              setDropdownTheme('all');
                              setDropdownFunction('all');
                              setDropdownSearch('');
                            }}
                            className="mt-2 text-cyan-400 hover:underline cursor-pointer text-[11px]"
                          >
                            Réinitialiser les filtres
                          </button>
                        </div>
                      ) : (
                        <>
                          {dropdownSections.favorites.length > 0 && !dropdownSearch.trim() && (
                            <div className={`mb-1 flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none ${isDark ? '' : ''}`}>
                              <span className={`shrink-0 font-mono text-[9px] font-bold uppercase tracking-widest ${isDark ? 'text-amber-400' : 'text-amber-600'}`}>
                                ★ Favoris
                              </span>
                              {dropdownSections.favorites.slice(0, 5).map((tool) => (
                                <button
                                  key={`fav-${tool.id}`}
                                  type="button"
                                  onClick={() => handleSelectTool(tool)}
                                  title={tool.name}
                                  className={`flex shrink-0 items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[10px] font-semibold transition-all cursor-pointer ${
                                    isDark
                                      ? 'border-amber-400/30 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20'
                                      : 'border-amber-400/40 bg-amber-50 text-amber-700 hover:bg-amber-100'
                                  }`}
                                >
                                  <tool.icon className="h-3 w-3" />
                                  {tool.badge}
                                </button>
                              ))}
                            </div>
                          )}

                          {dropdownSections.sections.map(({ themeId, theme, tools }) => (
                            <div key={themeId} className="mb-1">
                              <div className={`flex items-center gap-1.5 border-b px-1 pb-1 ${isDark ? 'border-white/5' : 'border-slate-100'}`}>
                                <theme.icon className="h-3 w-3" style={{ color: theme.hex }} />
                                <span className={`font-mono text-[9px] font-bold uppercase tracking-widest ${isDark ? theme.accentColor : theme.lightAccentColor}`}>
                                  {theme.shortLabel}
                                </span>
                                <span className={`font-mono text-[9px] ${isDark ? 'text-zinc-600' : 'text-slate-400'}`}>
                                  {tools.length}
                                </span>
                              </div>

                              {tools.map((tool) => renderToolRow(tool))}
                            </div>
                          ))}
                        </>
                      )}
                    </div>

                    {/* Pied du dropdown : raccourcis clavier disponibles */}
                    <div className={`mt-2 flex items-center justify-between gap-2 border-t px-1 pt-2 font-mono text-[10px] ${isDark ? 'border-white/10 text-zinc-500' : 'border-slate-200 text-slate-400'}`}>
                      <span className="flex items-center gap-1.5">
                        <kbd className={`rounded border px-1 py-0.5 ${isDark ? 'border-white/15 bg-white/5 text-zinc-300' : 'border-slate-300 bg-slate-100 text-slate-600'}`}>Alt</kbd>
                        + lettre = lancement direct
                      </span>
                      <span className="flex items-center gap-1">
                        <ShortcutKey shortcut="Ctrl + K" isDark={isDark} withModifier={false} title="Palette de commandes" />
                        <ShortcutKey shortcut="Alt + O" isDark={isDark} withModifier={false} title="Hub des outils 360°" />
                        <ShortcutKey shortcut="Alt + R" isDark={isDark} withModifier={false} title="Roue radiale des studios" />
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* 3. API VAULT TAB */}
            <button
              onClick={() => onNavigateTab('api_vault')}
              className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'api_vault'
                  ? 'bg-gradient-to-r from-amber-500/20 to-yellow-500/20 border border-amber-500/40 text-amber-600 dark:text-amber-200 shadow-sm'
                  : isDark
                  ? 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 border border-transparent'
              }`}
              title="Coffre Chiffré des Clés API Multi-Fournisseurs"
            >
              <KeyRound className={`h-3.5 w-3.5 ${activeTab === 'api_vault' ? 'text-amber-400' : isDark ? 'text-zinc-400' : 'text-slate-500'}`} />
              <span className="hidden sm:inline">Coffre API</span>
              {activeKeysCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-amber-500/30 text-amber-600 dark:text-amber-300">
                  {activeKeysCount}
                </span>
              )}
            </button>

            {/* 4. BUDGET & TOKENS TAB */}
            <button
              onClick={() => onNavigateTab('budget')}
              className={`relative hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'budget'
                  ? 'bg-gradient-to-r from-emerald-500/20 to-teal-500/20 border border-emerald-500/40 text-emerald-600 dark:text-emerald-200 shadow-sm'
                  : isDark
                  ? 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 border border-transparent'
              }`}
              title="Consommation de Tokens, Métriques &amp; Économie"
            >
              <Coins className={`h-3.5 w-3.5 ${activeTab === 'budget' ? 'text-emerald-400' : isDark ? 'text-zinc-400' : 'text-slate-500'}`} />
              <span>Coûts</span>
            </button>
          </nav>

          {/* DEDICATED VISUAL INDICATOR: SPINNER & COLORED PULSATING ANIMATION */}
          <AnimatePresence>
            {isProcessing && (
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.85, x: -6 }}
                animate={{ opacity: 1, scale: 1, x: 0 }}
                exit={{ opacity: 0, scale: 0.85, x: -6 }}
                transition={{ duration: 0.2 }}
                onClick={() => {
                  if (primaryTask?.tabId) onNavigateTab(primaryTask.tabId);
                }}
                className="flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-2xl bg-gradient-to-r from-cyan-500/15 via-indigo-500/15 to-violet-500/15 hover:from-cyan-500/25 hover:to-violet-500/25 border border-cyan-400/40 text-cyan-600 dark:text-cyan-200 text-xs shadow-[0_0_15px_rgba(6,182,212,0.25)] transition-all cursor-pointer group select-none"
                title={`Tâche active : ${primaryTask?.label || 'Traitement de données en cours'}. Cliquez pour accéder.`}
              >
                <span className="relative flex h-2.5 w-2.5 flex-shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-85" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,1)]" />
                </span>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-500 dark:text-cyan-300 flex-shrink-0" />
                <span className="hidden md:inline font-mono text-[11px] font-medium text-cyan-700 dark:text-cyan-100 tracking-tight truncate max-w-[170px]">
                  {primaryTask?.label || 'Traitement en cours...'}
                </span>
                <span className="inline md:hidden font-mono text-[10px] font-medium text-cyan-700 dark:text-cyan-100">
                  En cours
                </span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* RIGHT CONTROLS */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Fullscreen / Immersive mode toggle */}
          <button
            onClick={toggleFullscreen}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              isFullscreen
                ? 'border-cyan-500/50 bg-cyan-500/20 text-cyan-300 shadow-sm shadow-cyan-950/40'
                : isDark
                ? 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 shadow-xs'
            }`}
            title={isFullscreen ? 'Quitter le mode plein écran immersif' : 'Basculer en mode plein écran immersif'}
            aria-label="Mode plein écran immersif"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4 text-cyan-400" /> : <Maximize2 className="h-4 w-4" />}
          </button>

          {/* Vault Lock button */}
          <button
            onClick={onToggleVaultLock}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              isVaultLocked
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-500 dark:text-amber-300 hover:bg-amber-500/20'
                : isDark
                ? 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 shadow-xs'
            }`}
            title={isVaultLocked ? 'Coffre API Verrouillé' : 'Coffre API Déverrouillé'}
          >
            {isVaultLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
          </button>

          {/* Theme switch - ALWAYS visible on all screen sizes, with explicit contrast */}
          <button
            onClick={toggleTheme}
            className={`p-2 rounded-xl border transition-all cursor-pointer ${
              isDark
                ? 'border-white/10 bg-white/5 text-amber-300 hover:bg-white/10 hover:border-amber-400/40'
                : 'border-slate-300 bg-white text-indigo-600 hover:bg-slate-100 hover:border-indigo-400/40 shadow-xs'
            }`}
            title={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
            aria-label={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
            id="themeToggleBtn"
          >
            {isDark ? (
              <Sun className="h-4 w-4 text-amber-400 transition-transform active:rotate-45" />
            ) : (
              <Moon className="h-4 w-4 text-indigo-600 transition-transform active:-rotate-45" />
            )}
          </button>

          {/* Settings */}
          <button
            onClick={onOpenSettings}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              isDark
                ? 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 shadow-xs'
            }`}
            title="Paramètres"
          >
            <Settings className="h-4 w-4" />
          </button>

          {/* Admin shortcut button for alexis.smartconnect@gmail.com */}
          {isAdmin && onOpenAdminModal && (
            <button
              onClick={onOpenAdminModal}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 font-bold text-xs shadow-xs transition-colors cursor-pointer"
              title="Panneau Super Admin (Gestion utilisateurs & abonnements)"
            >
              <Shield className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden lg:inline">Admin</span>
            </button>
          )}

          {/* Auth button */}
          <button
            onClick={onOpenAuthModal}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition-colors cursor-pointer text-xs font-semibold ${
              isDark
                ? 'border-white/10 bg-white/5 hover:bg-white/10 text-zinc-200'
                : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800 shadow-xs'
            }`}
            title={currentUser ? currentUser.email || 'Compte connecté' : 'Se connecter'}
          >
            {currentUser?.photoURL ? (
              <img
                src={currentUser.photoURL}
                alt={currentUser.displayName || 'User'}
                className="h-5 w-5 rounded-full object-cover border border-white/20"
              />
            ) : (
              <User className="h-3.5 w-3.5 text-cyan-500 dark:text-cyan-400" />
            )}
            <span className="hidden md:inline max-w-[90px] truncate">
              {currentUser ? currentUser.displayName || 'Connecté' : 'Connexion'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
