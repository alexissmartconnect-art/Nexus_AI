import { useToolLauncher } from '../hooks/useToolLauncher';
import { ToolAction, ToolNavigation } from '../lib/toolLauncher';
import { ToolFeedback } from './tools/ToolFeedback';
import { shouldIgnoreToolKey, hasToolKeyModifier, keyboardTarget, isInteractiveTarget, canNavigateToolResults } from '../lib/toolKeyboard';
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
  onNavigateTab: ToolNavigation;
  onOpenJarvisVoice?: ToolAction;
  onOpenTranscriber?: ToolAction;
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
  const [focusedIndex, setFocusedIndex] = useState(0);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Affichage volontairement simple : une seule grille lisible, sans options de disposition.
  const isCompact = false;

  /* ------------------------------- Filtrage ------------------------------ */

  const filteredTools = useMemo(() => {
    const found = searchTools({ query: searchQuery });
    if (searchQuery.trim()) return found; // la pertinence prime pendant une recherche
    return found.slice().sort((a, b) => SYSTEM_TOOLS_CATALOG.indexOf(a) - SYSTEM_TOOLS_CATALOG.indexOf(b));
  }, [searchQuery]);

  const mainTools = useMemo(() => filteredTools.filter((tool) => !tool.advanced), [filteredTools]);
  const advancedTools = useMemo(() => filteredTools.filter((tool) => tool.advanced), [filteredTools]);

  /** Liste plate (ordre d'affichage réel) pour la navigation clavier. */
  const flatTools = useMemo(() => [...mainTools, ...advancedTools], [mainTools, advancedTools]);

  /* ----------------------------- Raccourcis ----------------------------- */

  const launcher = useToolLauncher({ onNavigate: onNavigateTab, onOpenJarvis: onOpenJarvisVoice, onOpenTranscriber }, onClose);
  const handleLaunchTool = useCallback((tool: SystemToolRecord) => launcher.launch(tool.id), [launcher.launch]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (shouldIgnoreToolKey(e)) return;
      if (e.key === 'Escape' && !hasToolKeyModifier(e)) {
        e.preventDefault();
        onClose();
        return;
      }

      if (hasToolKeyModifier(e)) return;
      const target = keyboardTarget(e);
      if (!isInteractiveTarget(target)) {
        const matchedTool = findToolByShortcutKey(e.key);
        if (matchedTool) {
          e.preventDefault();
          void handleLaunchTool(matchedTool);
          return;
        }
      }
      if (!canNavigateToolResults(e, searchInputRef.current)) return;

      // Navigation clavier dans la liste plate des outils filtrés
      const total = flatTools.length;
      if (total === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIndex((prev) => (prev + 1) % total);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIndex((prev) => (prev - 1 + total) % total);
      } else if (e.key === 'Enter') {
        const tool = flatTools[focusedIndex];
        if (tool) {
          e.preventDefault();
          handleLaunchTool(tool);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, handleLaunchTool, flatTools, focusedIndex]);

  useEffect(() => {
    setFocusedIndex(0);
  }, [searchQuery]);

  // Maintient l'outil focalisé visible pendant la navigation clavier
  useEffect(() => {
    const tool = flatTools[focusedIndex];
    if (!tool) return;
    const node = cardRefs.current.get(tool.id);
    node?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focusedIndex, flatTools]);

  const showFavorites = prefs.favorites.length > 0 && !searchQuery.trim();
  const showRecents = prefs.recents.length > 0 && !searchQuery.trim();

  const resetFilters = () => {
    setSearchQuery('');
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
    const isFocused = indexInFlatList === focusedIndex;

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
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || shouldIgnoreToolKey(e.nativeEvent) || hasToolKeyModifier(e.nativeEvent)) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            void handleLaunchTool(tool);
          }
        }}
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
              <ArrowUpRight className="h-3 w-3" />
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
      <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-6 select-none">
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
          className={`relative z-10 flex h-[100dvh] max-h-[100dvh] w-full max-w-7xl flex-col overflow-hidden rounded-none sm:h-[94vh] sm:max-h-[920px] sm:rounded-3xl border shadow-2xl ${
            isDark
              ? 'border-cyan-500/25 bg-[#0b0d18] text-slate-100 shadow-cyan-950/40'
              : 'border-slate-300 bg-white text-slate-800 shadow-slate-400/30'
          }`}
        >
          <ToolFeedback error={launcher.error || prefs.error} pending={launcher.pending} />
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
                    <span>Tous les outils</span>
                  </h2>
                  <p className={`mt-0.5 text-xs ${surface.muted}`}>Clique sur un outil pour l’ouvrir.</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={onClose}
                  className={`flex h-11 w-11 items-center justify-center rounded-xl p-2 transition-colors cursor-pointer ${surface.muted} hover:${surface.title} ${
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

            </div>
          </div>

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
                <p className={`text-base font-semibold ${surface.text}`}>Aucun outil ne correspond</p>
                <p className={`mt-1 text-xs ${surface.muted}`}>
                  Essaie un mot simple : « image », « audio », « note »…
                </p>
                <button
                  onClick={resetFilters}
                  className={`mt-4 rounded-xl border px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
                    isDark
                      ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20'
                      : 'border-cyan-500/40 bg-cyan-50 text-cyan-700 hover:bg-cyan-100'
                  }`}
                >
                  Effacer la recherche
                </button>
              </div>
            ) : (
              <>
                <div className={gridClass}>
                  {mainTools.map((tool) => renderCard(tool, flatTools.findIndex((t) => t.id === tool.id)))}
                </div>
                {advancedTools.length > 0 && (
                  <section aria-label="Outils avancés" className="pt-2">
                    <h3 className={`mb-2.5 border-b pb-2 text-sm font-semibold ${surface.divider} ${surface.muted}`}>
                      Plus d’outils (avancés)
                    </h3>
                    <div className={gridClass}>
                      {advancedTools.map((tool) => renderCard(tool, flatTools.findIndex((t) => t.id === tool.id)))}
                    </div>
                  </section>
                )}
              </>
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
                {flatTools.length} outil{flatTools.length > 1 ? 's' : ''}
              </span>
              <span className="hidden items-center gap-1.5 sm:flex">
                <Command className="h-3 w-3" />
                <ShortcutKey shortcut="Ctrl + K" isDark={isDark} withModifier={false} /> recherche rapide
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
                  className={`flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    isDark
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                      : 'border-amber-500/40 bg-amber-50 text-amber-700 hover:bg-amber-100'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Mes clés</span>
                </button>
              )}
              {onOpenSettings && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className={`flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    isDark
                      ? 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Sliders className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Paramètres</span>
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
