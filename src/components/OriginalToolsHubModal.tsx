import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  X,
  ArrowUpRight,
  Building2,
  Sliders,
  KeyRound,
  Layers,
  Wand2,
  Compass,
  CheckCircle2,
  Star,
  History,
  Keyboard,
  LayoutGrid,
  Rows3,
  ArrowDownAZ,
  Clock,
  RotateCcw,
  Command,
} from 'lucide-react';
import {
  SYSTEM_TOOLS_CATALOG,
  TOOL_THEMES,
  TOOL_FUNCTIONS,
  ToolThemeId,
  ToolFunctionId,
  SystemToolRecord,
  GLOBAL_SHORTCUTS,
  THEME_ORDER,
  FUNCTION_ORDER,
  buildToolSections,
  countToolsByFunction,
  countToolsByTheme,
  findToolByShortcutKey,
  formatToolShortcut,
  searchTools,
  ToolSortMode,
} from '../lib/toolsCatalog';
import {
  ToolDensityPref,
  ToolGroupModePref,
  ToolSortModePref,
  useToolPreferences,
} from '../lib/toolPreferences';
import {
  FavoriteToggle,
  ShortcutKey,
  ToolBadge,
  getToolAccent,
  getToolSurface,
} from './tools/ToolVisualAtoms';
import { useLaptekTheme } from '../context/LaptekThemeContext';

// Backward compatibility types
export type OriginalToolItem = SystemToolRecord;
export const ORIGINAL_TOOLS_LIST = SYSTEM_TOOLS_CATALOG;

export interface OriginalToolsHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateTab: (tabId: string) => void;
  onOpenJarvisVoice?: () => void;
  onOpenTranscriber?: () => void;
  onOpenKnowledge?: () => void;
  onOpenSettings?: () => void;
  onOpenApiVault?: () => void;
  isAdmin?: boolean;
  /** Onglet actif, pour mettre en évidence l'outil déjà ouvert. */
  activeTab?: string;
}

const SHORTCUT_TOOL_COUNT = SYSTEM_TOOLS_CATALOG.filter((tool) => Boolean(tool.shortcut)).length;

export const OriginalToolsHubModal: React.FC<OriginalToolsHubModalProps> = ({
  isOpen,
  onClose,
  onNavigateTab,
  onOpenJarvisVoice,
  onOpenTranscriber,
  onOpenKnowledge,
  onOpenSettings,
  onOpenApiVault,
  isAdmin = false,
  activeTab,
}) => {
  const { isDark } = useLaptekTheme();
  const surface = useMemo(() => getToolSurface(isDark), [isDark]);
  const prefs = useToolPreferences();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTheme, setSelectedTheme] = useState<ToolThemeId | 'all'>('all');
  const [selectedFunction, setSelectedFunction] = useState<ToolFunctionId | 'all'>('all');
  const [focusedIndex, setFocusedIndex] = useState(0);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const groupMode = prefs.layout.groupMode;
  const sortMode = prefs.layout.sortMode;
  const density = prefs.layout.density;
  const isCompact = density === 'compact';

  /* ------------------------------- Filtrage ------------------------------ */

  const filteredTools = useMemo(() => {
    return searchTools({
      theme: groupMode === 'theme' ? selectedTheme : 'all',
      function: groupMode === 'function' ? selectedFunction : 'all',
      query: searchQuery,
    });
  }, [groupMode, selectedTheme, selectedFunction, searchQuery]);

  const sections = useMemo(
    () => buildToolSections(filteredTools, groupMode, sortMode as ToolSortMode, isDark),
    [filteredTools, groupMode, sortMode, isDark]
  );

  /** Liste plate (ordre d'affichage réel) pour la navigation clavier. */
  const flatTools = useMemo(() => sections.flatMap((section) => section.tools), [sections]);

  /* ----------------------------- Raccourcis ----------------------------- */

  const handleLaunchTool = useCallback(
    (tool: SystemToolRecord, source: 'click' | 'keyboard' = 'click') => {
      prefs.registerUsage(tool.id);
      onClose();
      if (tool.actionType === 'modal') {
        if (tool.target === 'orb_voice' && onOpenJarvisVoice) onOpenJarvisVoice();
        else if (tool.target === 'transcriber' && onOpenTranscriber) onOpenTranscriber();
        return;
      }
      onNavigateTab(tool.target);
      if (source === 'keyboard') {
        console.log(
          `%c⚡ [ToolsHub] Lancement clavier ${formatToolShortcut(tool)} -> ${tool.name}`,
          'color: #22d3ee; font-weight: bold;'
        );
      }
    },
    [onClose, onNavigateTab, onOpenJarvisVoice, onOpenTranscriber, prefs.registerUsage]
  );

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }

      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || (e.target as HTMLElement)?.isContentEditable;

      // Alt + lettre : raccourci global (géré aussi par App.tsx). On laisse
      // le gestionnaire global prendre la main pour éviter un double lancement.
      if (e.altKey || e.metaKey || e.ctrlKey) return;

      // Raccourcis d'outils à une lettre (Hub ouvert, hors champ de saisie)
      if (!isTyping) {
        const matchedTool = findToolByShortcutKey(e.key);
        if (matchedTool) {
          e.preventDefault();
          handleLaunchTool(matchedTool, 'keyboard');
          return;
        }
      }

      if (isTyping && e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return;

      // Navigation clavier dans la liste plate des outils filtrés
      const total = flatTools.length;
      if (total === 0) return;

      if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey && isTyping)) {
        e.preventDefault();
        setFocusedIndex((prev) => (prev + 1) % total);
      } else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey && isTyping)) {
        e.preventDefault();
        setFocusedIndex((prev) => (prev - 1 + total) % total);
      } else if (e.key === 'Enter') {
        const tool = flatTools[focusedIndex];
        if (tool) {
          e.preventDefault();
          handleLaunchTool(tool, 'keyboard');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, handleLaunchTool, flatTools, focusedIndex]);

  useEffect(() => {
    setFocusedIndex(0);
  }, [searchQuery, selectedTheme, selectedFunction, groupMode, sortMode]);

  // Maintient l'outil focalisé visible pendant la navigation clavier
  useEffect(() => {
    const tool = flatTools[focusedIndex];
    if (!tool) return;
    const node = cardRefs.current.get(tool.id);
    node?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focusedIndex, flatTools]);

  const themeCounts = useMemo(() => countToolsByTheme(), []);
  const functionCounts = useMemo(() => countToolsByFunction(), []);
  const showFavorites = prefs.favorites.length > 0 && !searchQuery.trim();
  const showRecents = prefs.recents.length > 0 && !searchQuery.trim();

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedTheme('all');
    setSelectedFunction('all');
    searchInputRef.current?.focus();
  };

  if (!isOpen) return null;

  /* ------------------------------- Rendu -------------------------------- */

  const renderCard = (tool: SystemToolRecord, indexInFlatList: number) => {
    const Icon = tool.icon;
    const accent = getToolAccent(tool, isDark);
    const themeDef = TOOL_THEMES[tool.theme];
    const funcDef = TOOL_FUNCTIONS[tool.function];
    const isFavorite = prefs.isFavorite(tool.id);
    const isActiveTab = Boolean(activeTab && tool.target === activeTab);
    const isFocused = flatTools[indexInFlatList]?.id === tool.id;

    return (
      <motion.div
        key={tool.id}
        ref={(node) => {
          if (node) cardRefs.current.set(tool.id, node);
          else cardRefs.current.delete(tool.id);
        }}
        layout="position"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        whileHover={{ y: -2 }}
        onClick={() => handleLaunchTool(tool)}
        onMouseEnter={() => setFocusedIndex(indexInFlatList)}
        role="button"
        tabIndex={-1}
        aria-label={`${tool.name} — ${themeDef.label} — raccourci ${formatToolShortcut(tool) || 'aucun'}`}
        className={`group relative flex flex-col overflow-hidden rounded-2xl border transition-all cursor-pointer ${
          isDark ? 'shadow-lg' : 'shadow-sm'
        } ${isCompact ? 'p-3 gap-2' : 'p-4 sm:p-5 gap-3'} ${surface.card} ${surface.cardHover} ${
          isFocused
            ? isDark
              ? 'border-cyan-400/60 shadow-cyan-950/40 ring-1 ring-cyan-400/30'
              : 'border-cyan-500/60 shadow-cyan-200/60 ring-1 ring-cyan-500/25'
            : isDark
            ? 'border-white/10 shadow-black/40'
            : 'border-slate-200 shadow-slate-200/70'
        }`}
      >
        {/* Halo d'ambiance coloré par univers thématique */}
        <div
          className={`absolute inset-0 bg-gradient-to-br ${tool.bgGradient} pointer-events-none transition-opacity ${
            isDark ? 'opacity-40 group-hover:opacity-90' : 'opacity-25 group-hover:opacity-60'
          }`}
        />
        {/* Liseré latéral à la couleur du thème */}
        <span
          className="absolute left-0 top-0 h-full w-[3px] opacity-60 group-hover:opacity-100 transition-opacity"
          style={{ backgroundColor: accent.hex }}
        />

        <div className="relative z-10">
          <div className={`flex items-start justify-between gap-2 ${isCompact ? 'mb-1.5' : 'mb-2.5'}`}>
            <div
              className={`flex items-center justify-center rounded-xl border transition-transform group-hover:scale-110 shrink-0 ${
                isCompact ? 'h-8 w-8' : 'h-10 w-10'
              } ${accent.iconWrap} ${isDark ? 'shadow-sm' : 'shadow-xs'}`}
            >
              <Icon className={isCompact ? 'h-4 w-4' : 'h-5 w-5'} />
            </div>

            <div className="flex items-center gap-1.5">
              {isActiveTab && (
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-500 dark:text-emerald-300">
                  Ouvert
                </span>
              )}
              {tool.shortcut && <ShortcutKey shortcut={tool.shortcut} isDark={isDark} />}
              <FavoriteToggle
                active={isFavorite}
                isDark={isDark}
                size={isCompact ? 'xs' : 'sm'}
                onClick={(event) => {
                  event.stopPropagation();
                  prefs.toggleFavorite(tool.id);
                }}
              />
            </div>
          </div>

          <h3
            className={`flex items-start gap-1.5 font-mono font-bold leading-snug transition-colors ${
              isCompact ? 'text-[13px]' : 'text-sm'
            } ${surface.title} group-hover:text-cyan-500 dark:group-hover:text-cyan-300`}
          >
            <span>{tool.name}</span>
            <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-500 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100 dark:text-cyan-400" />
          </h3>

          <p className={`mt-1 leading-relaxed ${surface.muted} ${isCompact ? 'text-[11px] line-clamp-1' : 'text-xs line-clamp-2'}`}>
            {tool.shortDescription}
          </p>
        </div>

        <div className={`relative z-10 mt-auto border-t pt-2.5 ${surface.divider}`}>
          <div className="mb-2 flex flex-wrap items-center gap-1">
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${accent.themeBorder} ${accent.themeBg} ${accent.themeText}`}
            >
              {themeDef.badge}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${accent.functionBg} ${accent.functionText}`}
            >
              {funcDef.badge}
            </span>
            {!isCompact &&
              tool.capabilities.slice(0, 2).map((cap) => <ToolBadge key={cap} label={cap} isDark={isDark} />)}
          </div>

          <div className="flex items-center justify-between font-mono text-[11px] font-semibold text-cyan-600 dark:text-cyan-400/90">
            <span className="flex items-center gap-1">
              <CheckCircle2 className="h-3 w-3 text-emerald-500 dark:text-emerald-400" />
              <span>Ouvrir l'outil</span>
            </span>
            <span className={`font-sans text-[10px] ${surface.faint}`}>
              {tool.functionLabel}
            </span>
          </div>
        </div>
      </motion.div>
    );
  };

  const gridClass = isCompact
    ? 'grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
    : 'grid grid-cols-1 gap-3.5 sm:gap-4 md:grid-cols-2 lg:grid-cols-3';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6 select-none">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={`fixed inset-0 backdrop-blur-md ${surface.overlay}`}
          onClick={onClose}
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className={`relative z-10 flex h-[94vh] max-h-[920px] w-full max-w-7xl flex-col overflow-hidden rounded-3xl border shadow-2xl ${
            isDark
              ? 'border-cyan-500/25 bg-[#0b0d18] text-slate-100 shadow-cyan-950/40'
              : 'border-slate-300 bg-white text-slate-800 shadow-slate-400/30'
          }`}
        >
          {/* ------------------------------ HEADER ------------------------------ */}
          <div
            className={`relative border-b px-4 py-3.5 sm:px-6 ${surface.divider} ${
              isDark
                ? 'bg-gradient-to-r from-cyan-950/50 via-violet-950/25 to-slate-900/60'
                : 'bg-gradient-to-r from-cyan-50 via-violet-50 to-slate-50'
            }`}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border shadow-inner ${
                    isDark
                      ? 'border-cyan-500/40 bg-gradient-to-br from-cyan-500/20 to-violet-500/20'
                      : 'border-cyan-500/30 bg-gradient-to-br from-cyan-100 to-violet-100'
                  }`}
                >
                  <Compass className="h-6 w-6 animate-pulse text-cyan-500 dark:text-cyan-400" />
                </div>
                <div>
                  <h2 className={`flex flex-wrap items-center gap-2 font-mono text-lg font-bold tracking-tight sm:text-xl ${surface.title}`}>
                    <span>Hub des Outils &amp; Studios</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest ${
                        isDark ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300' : 'border-cyan-500/30 bg-cyan-50/80 text-cyan-700'
                      }`}
                    >
                      {groupMode === 'theme' ? 'Disposition par thème' : 'Disposition par fonction'}
                    </span>
                  </h2>
                  <p className={`mt-0.5 text-xs ${surface.muted}`}>
                    {SYSTEM_TOOLS_CATALOG.length} outils · {Object.keys(TOOL_THEMES).length} univers ·{' '}
                    {SHORTCUT_TOOL_COUNT} raccourcis clavier. Lancez au clic, à la touche ou au clavier (↑ ↓ puis
                    Entrée).
                  </p>
                </div>
              </div>

              {/* Bascules de disposition */}
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className={`flex rounded-xl border p-1 text-xs font-semibold ${
                    isDark ? 'border-white/15 bg-black/50' : 'border-slate-300 bg-slate-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => prefs.updateLayout({ groupMode: 'theme' as ToolGroupModePref })}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all cursor-pointer ${
                      groupMode === 'theme'
                        ? 'bg-cyan-500 font-bold text-black shadow-md shadow-cyan-500/20'
                        : `${surface.muted} hover:${surface.title}`
                    }`}
                    title="Regrouper les outils par univers thématique"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Par thème</span>
                    <span className="sm:hidden">Thème</span>
                    <span className="opacity-70">({THEME_ORDER.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => prefs.updateLayout({ groupMode: 'function' as ToolGroupModePref })}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all cursor-pointer ${
                      groupMode === 'function'
                        ? 'bg-violet-500 font-bold text-white shadow-md shadow-violet-500/20'
                        : `${surface.muted} hover:${surface.title}`
                    }`}
                    title="Regrouper les outils par fonction opérationnelle"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Par fonction</span>
                    <span className="sm:hidden">Fonction</span>
                    <span className="opacity-70">({FUNCTION_ORDER.length})</span>
                  </button>
                </div>

                {/* Tri */}
                <div
                  className={`flex items-center gap-1 rounded-xl border p-1 ${
                    isDark ? 'border-white/15 bg-black/50' : 'border-slate-300 bg-slate-100'
                  }`}
                >
                  {(
                    [
                      { id: 'catalog', icon: LayoutGrid, label: 'Ordre catalogue' },
                      { id: 'alpha', icon: ArrowDownAZ, label: 'Ordre alphabétique' },
                      { id: 'shortcut', icon: Keyboard, label: 'Ordre des raccourcis' },
                    ] as { id: ToolSortModePref; icon: React.ComponentType<{ className?: string }>; label: string }[]
                  ).map((option) => {
                    const OptionIcon = option.icon;
                    const selected = sortMode === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => prefs.updateLayout({ sortMode: option.id })}
                        title={`Tri : ${option.label}`}
                        aria-pressed={selected}
                        className={`rounded-lg p-1.5 transition-all cursor-pointer ${
                          selected
                            ? isDark
                              ? 'bg-white/15 text-white'
                              : 'bg-white text-slate-900 shadow-xs'
                            : `${surface.faint} hover:${surface.title}`
                        }`}
                      >
                        <OptionIcon className="h-3.5 w-3.5" />
                      </button>
                    );
                  })}
                </div>

                {/* Densité */}
                <button
                  type="button"
                  onClick={() =>
                    prefs.updateLayout({ density: (isCompact ? 'confortable' : 'compact') as ToolDensityPref })
                  }
                  className={`rounded-xl border p-2 transition-all cursor-pointer ${
                    isDark ? 'border-white/15 bg-black/50 text-zinc-300 hover:text-white' : 'border-slate-300 bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                  title={isCompact ? 'Passer en densité confortable' : 'Passer en densité compacte (plus d\'outils visibles)'}
                  aria-label="Basculer la densité d'affichage"
                >
                  {isCompact ? <LayoutGrid className="h-4 w-4" /> : <Rows3 className="h-4 w-4" />}
                </button>

                {/* Panneau raccourcis */}
                <button
                  type="button"
                  onClick={() => prefs.updateLayout({ showShortcutsPanel: !prefs.layout.showShortcutsPanel })}
                  className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                    prefs.layout.showShortcutsPanel
                      ? 'border-amber-400/50 bg-amber-400/15 text-amber-500 dark:text-amber-300'
                      : isDark
                      ? 'border-white/15 bg-black/50 text-zinc-300 hover:text-white'
                      : 'border-slate-300 bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                  title="Afficher / masquer l'antisèche des raccourcis clavier"
                >
                  <Keyboard className="h-4 w-4" />
                  <span className="hidden lg:inline">Raccourcis</span>
                </button>

                <button
                  onClick={onClose}
                  className={`rounded-xl p-2 transition-colors cursor-pointer ${surface.muted} hover:${surface.title} ${
                    isDark ? 'hover:bg-white/10' : 'hover:bg-slate-200'
                  }`}
                  title="Fermer (Échap)"
                  aria-label="Fermer le hub"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Recherche + filtres facette */}
            <div className="mt-3.5 flex flex-col gap-2.5 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cyan-500 dark:text-cyan-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Rechercher un outil, une capacité, un tag ou un raccourci (ex : FLUX, manus, W)…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={`w-full rounded-xl border py-2 pl-10 pr-20 font-mono text-xs transition-all focus:outline-none focus:ring-1 sm:text-sm ${surface.input} ${
                    isDark ? 'focus:border-cyan-500/60 focus:ring-cyan-500/40' : 'focus:border-cyan-500 focus:ring-cyan-500/30'
                  }`}
                  autoFocus
                  aria-label="Rechercher un outil"
                />
                <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-2">
                  <span className={`hidden font-mono text-[10px] sm:inline ${surface.faint}`}>
                    {filteredTools.length}/{SYSTEM_TOOLS_CATALOG.length}
                  </span>
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className={`text-xs cursor-pointer ${surface.muted} hover:${surface.title}`}
                      title="Effacer la recherche"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none lg:pb-0">
                {groupMode === 'theme' ? (
                  <>
                    <button
                      onClick={() => setSelectedTheme('all')}
                      className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                        selectedTheme === 'all'
                          ? isDark
                            ? 'bg-white text-black'
                            : 'bg-slate-900 text-white'
                          : `${surface.chip} border hover:${surface.title}`
                      }`}
                    >
                      Tous les univers ({SYSTEM_TOOLS_CATALOG.length})
                    </button>
                    {THEME_ORDER.map((themeId) => {
                      const theme = TOOL_THEMES[themeId];
                      const ThemeIcon = theme.icon;
                      const selected = selectedTheme === themeId;
                      return (
                        <button
                          key={themeId}
                          onClick={() => setSelectedTheme(selected ? 'all' : themeId)}
                          title={theme.tagline}
                          className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                            selected
                              ? `${isDark ? theme.bgClass : theme.lightBgClass} ${isDark ? theme.borderClass : theme.lightBorderClass} ${
                                  isDark ? theme.accentColor : theme.lightAccentColor
                                } font-bold shadow-sm`
                              : `${surface.chip} hover:${surface.title}`
                          }`}
                        >
                          <ThemeIcon className="h-3.5 w-3.5" />
                          <span>{theme.shortLabel}</span>
                          <span className="text-[10px] opacity-70">{themeCounts[themeId]}</span>
                        </button>
                      );
                    })}
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => setSelectedFunction('all')}
                      className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                        selectedFunction === 'all'
                          ? isDark
                            ? 'bg-white text-black'
                            : 'bg-slate-900 text-white'
                          : `${surface.chip} border hover:${surface.title}`
                      }`}
                    >
                      Toutes les fonctions ({SYSTEM_TOOLS_CATALOG.length})
                    </button>
                    {FUNCTION_ORDER.map((funcId) => {
                      const func = TOOL_FUNCTIONS[funcId];
                      const selected = selectedFunction === funcId;
                      return (
                        <button
                          key={funcId}
                          onClick={() => setSelectedFunction(selected ? 'all' : funcId)}
                          title={func.actionTagline}
                          className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                            selected
                              ? `${isDark ? func.bgClass : func.lightBgClass} ${isDark ? func.accentColor : func.lightAccentColor} font-bold shadow-sm`
                              : `${surface.chip} hover:${surface.title}`
                          }`}
                        >
                          <span>{func.label}</span>
                          <span className="text-[10px] opacity-70">{functionCounts[funcId]}</span>
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* ------------------------- ANTISÈCHE RACCOURCIS ------------------------- */}
          <AnimatePresence initial={false}>
            {prefs.layout.showShortcutsPanel && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18 }}
                className={`overflow-hidden border-b ${surface.divider} ${isDark ? 'bg-black/40' : 'bg-slate-50'}`}
              >
                <div className="grid gap-4 px-4 py-3 sm:px-6 lg:grid-cols-2">
                  <div>
                    <p className={`mb-2 font-mono text-[10px] font-bold uppercase tracking-widest ${surface.faint}`}>
                      Raccourcis globaux
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {GLOBAL_SHORTCUTS.map((shortcut) => (
                        <span
                          key={shortcut.id}
                          title={shortcut.description}
                          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] ${surface.chip}`}
                        >
                          <ShortcutKey shortcut={shortcut.display} isDark={isDark} withModifier={false} />
                          <span className={surface.muted}>{shortcut.label}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className={`mb-2 font-mono text-[10px] font-bold uppercase tracking-widest ${surface.faint}`}>
                      Lancement direct des outils ({SHORTCUT_TOOL_COUNT})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {SYSTEM_TOOLS_CATALOG.filter((tool) => tool.shortcut)
                        .slice()
                        .sort((a, b) => (a.shortcut || '').localeCompare(b.shortcut || ''))
                        .map((tool) => (
                          <button
                            key={tool.id}
                            type="button"
                            onClick={() => handleLaunchTool(tool)}
                            title={`${tool.name} — ${tool.themeLabel}`}
                            className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition-all cursor-pointer ${surface.chip} hover:border-cyan-400/50`}
                          >
                            <ShortcutKey shortcut={tool.shortcut} isDark={isDark} />
                            <span className={`max-w-[150px] truncate ${surface.muted}`}>{tool.badge}</span>
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ------------------------------ FAVORIS / RECENTS ------------------------------ */}
          {(showFavorites || showRecents) && (
            <div className={`flex flex-col gap-2 border-b px-4 py-2.5 sm:px-6 ${surface.divider} ${isDark ? 'bg-white/[0.02]' : 'bg-white'}`}>
              {showFavorites && (
                <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
                  <span className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-amber-500 dark:text-amber-400">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                    Favoris
                  </span>
                  {prefs.favorites.map((tool) => {
                    const Icon = tool.icon;
                    const accent = getToolAccent(tool, isDark);
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => handleLaunchTool(tool)}
                        title={`${tool.name}${formatToolShortcut(tool) ? ` — ${formatToolShortcut(tool)}` : ''}`}
                        className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                          isDark ? 'border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10' : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className={`h-3.5 w-3.5 ${accent.themeText}`} />
                        <span className="max-w-[130px] truncate">{tool.badge}</span>
                        {tool.shortcut && <ShortcutKey shortcut={tool.shortcut} isDark={isDark} />}
                      </button>
                    );
                  })}
                </div>
              )}
              {showRecents && (
                <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
                  <span className={`flex shrink-0 items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-widest ${surface.faint}`}>
                    <History className="h-3 w-3" />
                    Récents
                  </span>
                  {prefs.recents.map((tool) => {
                    const Icon = tool.icon;
                    const accent = getToolAccent(tool, isDark);
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => handleLaunchTool(tool)}
                        title={tool.name}
                        className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] transition-all cursor-pointer ${
                          isDark ? 'border-white/10 bg-black/30 text-zinc-300 hover:bg-white/10' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className={`h-3.5 w-3.5 ${accent.themeText}`} />
                        <span className="max-w-[120px] truncate">{tool.badge}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={prefs.clearRecents}
                    title="Effacer l'historique des outils récemment ouverts"
                    className={`flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-[10px] transition-colors cursor-pointer ${surface.faint} hover:${surface.muted}`}
                  >
                    <RotateCcw className="h-3 w-3" />
                    Vider
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ------------------------------- GRILLE ------------------------------- */}
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            {flatTools.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <Search className={`mb-3 h-10 w-10 animate-pulse ${surface.faint}`} />
                <p className={`text-base font-semibold ${surface.text}`}>Aucun outil ne correspond à ces critères</p>
                <p className={`mt-1 text-xs ${surface.muted}`}>
                  Essayez un tag (« audio », « agent »), une capacité ou la touche d'un raccourci.
                </p>
                <button
                  onClick={resetFilters}
                  className={`mt-4 rounded-xl border px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
                    isDark
                      ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20'
                      : 'border-cyan-500/40 bg-cyan-50 text-cyan-700 hover:bg-cyan-100'
                  }`}
                >
                  Réinitialiser les filtres
                </button>
              </div>
            ) : (
              sections.map((section) => {
                const SectionIcon = section.icon;
                return (
                  <section key={section.id} id={`tools-section-${section.id}`} className="scroll-mt-4">
                    {/* En-tête de groupe thématique */}
                    <div className={`mb-2.5 flex items-center gap-2.5 border-b pb-2 ${surface.divider}`}>
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border"
                        style={{
                          borderColor: `${section.hex}55`,
                          backgroundColor: `${section.hex}1a`,
                          color: section.hex,
                        }}
                      >
                        <SectionIcon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className={`truncate font-mono text-sm font-bold ${surface.title}`}>{section.title}</h3>
                        <p className={`truncate text-[11px] ${surface.muted}`}>{section.subtitle}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                          isDark ? 'border-white/10 bg-white/5 text-zinc-300' : 'border-slate-200 bg-slate-100 text-slate-600'
                        }`}
                      >
                        {section.tools.length}
                      </span>
                    </div>

                    <div className={gridClass}>
                      {section.tools.map((tool) => renderCard(tool, flatTools.findIndex((t) => t.id === tool.id)))}
                    </div>
                  </section>
                );
              })
            )}
          </div>

          {/* ------------------------------- FOOTER ------------------------------- */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 font-mono text-[11px] sm:px-6 ${
              surface.divider
            } ${isDark ? 'bg-black/60 text-zinc-400' : 'bg-slate-50 text-slate-500'}`}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className={`flex items-center gap-1.5 ${surface.text}`}>
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500 dark:bg-emerald-400" />
                {flatTools.length} outil{flatTools.length > 1 ? 's' : ''} affiché{flatTools.length > 1 ? 's' : ''} /{' '}
                {SYSTEM_TOOLS_CATALOG.length}
              </span>
              <span className="hidden items-center gap-1.5 sm:flex">
                <Command className="h-3 w-3" />
                <ShortcutKey shortcut="Ctrl + K" isDark={isDark} withModifier={false} /> palette
                <ShortcutKey shortcut="Alt + O" isDark={isDark} withModifier={false} /> hub
                <ShortcutKey shortcut="Alt + R" isDark={isDark} withModifier={false} /> roue
              </span>
              {isAdmin && onOpenKnowledge && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenKnowledge();
                  }}
                  className="flex items-center gap-1 text-violet-500 hover:underline dark:text-violet-400 cursor-pointer"
                >
                  <Building2 className="h-3 w-3" />
                  Base Enterprise (Admin)
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {onOpenApiVault && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenApiVault();
                  }}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    isDark
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                      : 'border-amber-500/40 bg-amber-50 text-amber-700 hover:bg-amber-100'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Coffre Clés API</span>
                </button>
              )}
              {onOpenSettings && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    isDark
                      ? 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Sliders className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Paramètres</span>
                </button>
              )}
              <button
                onClick={resetFilters}
                className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${surface.chip}`}
                title="Réinitialiser la recherche et les filtres"
              >
                <Clock className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Réinitialiser</span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
