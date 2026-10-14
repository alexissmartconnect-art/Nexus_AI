import { useToolLauncher } from '../hooks/useToolLauncher';
import { ToolAction, ToolNavigation } from '../lib/toolLauncher';
import { ToolFeedback } from './tools/ToolFeedback';
import { shouldIgnoreToolKey, hasToolKeyModifier } from '../lib/toolKeyboard';
import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Zap,
  Building2,
  KeyRound,
  Search,
  Sparkles,
  X,
  Layers,
  Keyboard,
  Compass,
  History,
  RotateCcw,
} from 'lucide-react';
import {
  GLOBAL_SHORTCUTS,
  SYSTEM_TOOLS_CATALOG,
  TOOL_THEMES,
  THEME_ORDER,
  SystemToolRecord,
  ToolThemeId,
  formatToolShortcut,
  searchTools,
} from '../lib/toolsCatalog';
import { useToolPreferences } from '../lib/toolPreferences';
import { ShortcutKey, getToolAccent, getToolSurface } from './tools/ToolVisualAtoms';
import { useLaptekTheme } from '../context/LaptekThemeContext';

interface RadialMenuModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: ToolNavigation;
  onOpenCommandPalette: () => void;
  activeTab: string;
  isAdmin?: boolean;
  onOpenToolsHub?: () => void;
  onOpenJarvis?: ToolAction;
  onOpenTranscriber?: ToolAction;
  onOpenKnowledge?: () => void;
}

/**
 * Roue radiale des studios : grille de lancement rapide.
 * Les outils proviennent du catalogue unique (SYSTEM_TOOLS_CATALOG) et sont
 * regroupés par univers thématique — plus aucune liste dupliquée en dur.
 */
export const RadialActionWheelModal: React.FC<RadialMenuModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onOpenCommandPalette,
  activeTab,
  isAdmin = false,
  onOpenToolsHub,
  onOpenJarvis,
  onOpenTranscriber,
  onOpenKnowledge,
}) => {
  const { isDark } = useLaptekTheme();
  const surface = useMemo(() => getToolSurface(isDark), [isDark]);
  const prefs = useToolPreferences();

  const [selectedCategory, setSelectedCategory] = useState<ToolThemeId | 'all'>('all');
  const [filterQuery, setFilterQuery] = useState('');

  // Close on Escape
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (!shouldIgnoreToolKey(e) && !hasToolKeyModifier(e) && e.key === 'Escape' && isOpen) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const filteredTools = useMemo(
    () => searchTools({ theme: selectedCategory, query: filterQuery }),
    [selectedCategory, filterQuery]
  );

  const sections = useMemo(() => {
    return THEME_ORDER.map((themeId) => ({
      themeId,
      theme: TOOL_THEMES[themeId],
      tools: filteredTools.filter((tool) => tool.theme === themeId),
    })).filter((section) => section.tools.length > 0);
  }, [filteredTools]);

  const launcher = useToolLauncher({ onNavigate, onOpenJarvis, onOpenTranscriber }, onClose);
  const handleLaunch = (tool: SystemToolRecord) => launcher.launch(tool.id);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-2.5 backdrop-blur-xl sm:p-4 ${surface.overlay}`}
          onClick={onClose}
          id="radialActionModalBackdrop"
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 10 }}
            transition={{ duration: 0.15 }}
            className={`relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border p-3.5 shadow-2xl sm:max-h-[88vh] sm:p-5 ${
              isDark
                ? 'border-white/15 bg-[#0d0f1a] shadow-violet-950/50'
                : 'border-slate-300 bg-white shadow-slate-400/30'
            }`}
            onClick={(e) => e.stopPropagation()}
            id="radialActionWheelModalCard"
          >
            <ToolFeedback error={launcher.error || prefs.error} pending={launcher.pending} />
            {/* Header */}
            <div className={`mb-3 flex items-center justify-between border-b pb-3 sm:pb-4 ${surface.divider}`}>
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-violet-600 to-amber-500 p-0.5 shadow-lg shadow-amber-500/20">
                  <div className={`flex h-full w-full items-center justify-center rounded-[14px] ${isDark ? 'bg-[#0f111e]' : 'bg-white'}`}>
                    <Zap className="h-5 w-5 text-amber-400 fill-amber-400/30" />
                  </div>
                </div>
                <div>
                  <h3 className={`flex items-center gap-2 text-base font-bold sm:text-xl ${surface.title}`}>
                    <span>Menu Raccourcis Studios</span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                        isDark ? 'border-violet-500/30 bg-violet-500/20 text-violet-300' : 'border-violet-300 bg-violet-50 text-violet-700'
                      }`}
                    >
                      {SYSTEM_TOOLS_CATALOG.length} outils
                    </span>
                  </h3>
                  <p className={`text-xs font-medium sm:text-sm ${surface.muted}`}>
                    Lancement direct par univers — chaque touche {`Alt + lettre`} ouvre son studio.
                  </p>
                </div>
              </div>

              <button
                onClick={onClose}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl transition-colors cursor-pointer ${
                  isDark ? 'bg-white/5 text-zinc-300 hover:bg-white/15 hover:text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-900'
                }`}
                title="Fermer (Échap)"
                aria-label="Fermer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Quick Filter & Search Bar */}
            <div className="mb-3 flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className={`absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${surface.faint}`} />
                <input
                  type="text"
                  placeholder="Rechercher un studio, une capacité ou un raccourci…"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  className={`w-full rounded-xl border py-2 pl-10 pr-4 text-sm focus:outline-none ${surface.input} ${
                    isDark ? 'focus:border-violet-500' : 'focus:border-violet-500'
                  }`}
                  aria-label="Filtrer les studios"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none sm:pb-0">
                <button
                  onClick={() => setSelectedCategory('all')}
                  className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer sm:text-sm ${
                    selectedCategory === 'all'
                      ? 'bg-violet-600 text-white shadow-md'
                      : `${surface.chip} border hover:${surface.title}`
                  }`}
                >
                  Tous ({SYSTEM_TOOLS_CATALOG.length})
                </button>
                {THEME_ORDER.map((themeId) => {
                  const theme = TOOL_THEMES[themeId];
                  const selected = selectedCategory === themeId;
                  return (
                    <button
                      key={themeId}
                      onClick={() => setSelectedCategory(selected ? 'all' : themeId)}
                      title={theme.tagline}
                      className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer sm:text-sm ${
                        selected
                          ? `${isDark ? theme.bgClass : theme.lightBgClass} ${isDark ? theme.borderClass : theme.lightBorderClass} ${
                              isDark ? theme.accentColor : theme.lightAccentColor
                            } font-bold`
                          : `${surface.chip} hover:${surface.title}`
                      }`}
                    >
                      <theme.icon className="h-3.5 w-3.5" />
                      {theme.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Récents + Favoris */}
            {(prefs.recents.length > 0 || prefs.favorites.length > 0) && !filterQuery.trim() && (
              <div className={`mb-3 flex flex-wrap items-center gap-1.5 rounded-2xl border px-3 py-2 ${surface.border} ${isDark ? 'bg-white/[0.02]' : 'bg-slate-50'}`}>
                {prefs.favorites.slice(0, 4).map((tool) => (
                  <button
                    key={`fav-${tool.id}`}
                    type="button"
                    onClick={() => handleLaunch(tool)}
                    title={`Favori — ${tool.name}`}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                      isDark ? 'border-amber-400/30 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20' : 'border-amber-400/40 bg-amber-50 text-amber-700 hover:bg-amber-100'
                    }`}
                  >
                    <tool.icon className="h-3.5 w-3.5" />
                    {tool.badge}
                  </button>
                ))}
                {prefs.recents.slice(0, 4).map((tool) => (
                  <button
                    key={`rec-${tool.id}`}
                    type="button"
                    onClick={() => handleLaunch(tool)}
                    title={`Récent — ${tool.name}`}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition-all cursor-pointer ${surface.chip}`}
                  >
                    <History className="h-3 w-3" />
                    {tool.badge}
                  </button>
                ))}
                {prefs.recents.length > 0 && (
                  <button
                    type="button"
                    onClick={prefs.clearRecents}
                    title="Vider l'historique des studios récents"
                    className={`ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] transition-colors cursor-pointer ${surface.faint} hover:${surface.muted}`}
                  >
                    <RotateCcw className="h-3 w-3" />
                    Vider
                  </button>
                )}
              </div>
            )}

            {/* Grille des studios, groupée par univers */}
            <div className="flex-1 space-y-3 overflow-y-auto pr-1">
              {sections.map(({ themeId, theme, tools }) => (
                <section key={themeId}>
                  <div className={`mb-1.5 flex items-center gap-2 border-b pb-1 ${surface.divider}`}>
                    <theme.icon className="h-3.5 w-3.5" style={{ color: theme.hex }} />
                    <span className={`font-mono text-[11px] font-bold uppercase tracking-wider ${isDark ? theme.accentColor : theme.lightAccentColor}`}>
                      {theme.shortLabel}
                    </span>
                    <span className={`font-mono text-[10px] ${surface.faint}`}>{tools.length}</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-2.5 lg:grid-cols-3">
                    {tools.map((tool) => {
                      const Icon = tool.icon;
                      const accent = getToolAccent(tool, isDark);
                      const isCurrent = activeTab === tool.target;
                      return (
                        <button
                          key={tool.id}
                          onClick={() => handleLaunch(tool)}
                          className={`group relative flex min-h-[64px] items-center gap-3 overflow-hidden rounded-2xl border p-3 text-left transition-all active:scale-[0.98] cursor-pointer ${
                            isCurrent
                              ? isDark
                                ? 'border-violet-500 bg-violet-600/25 text-white shadow-lg shadow-violet-500/20 ring-1 ring-violet-400'
                                : 'border-violet-400 bg-violet-50 text-slate-900 ring-1 ring-violet-300'
                              : isDark
                              ? 'border-white/10 bg-white/[0.03] text-zinc-200 hover:border-white/25 hover:bg-white/[0.08] hover:text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                          title={`${tool.name} — ${tool.shortDescription}`}
                        >
                          <span
                            className="absolute left-0 top-0 h-full w-[3px] opacity-70 transition-opacity group-hover:opacity-100"
                            style={{ backgroundColor: accent.hex }}
                          />
                          <div
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border bg-gradient-to-br text-white shadow-md transition-transform group-hover:scale-105 ${tool.bgGradient} ${accent.themeBorder}`}
                          >
                            <Icon className="h-5 w-5" style={{ color: accent.hex }} />
                          </div>

                          <div className="min-w-0 flex-1 pr-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="flex min-w-0 items-center gap-1.5">
                                {isCurrent && (
                                  <span className="relative flex h-2 w-2 shrink-0" title="Outil actuellement ouvert">
                                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                                  </span>
                                )}
                                <span className={`truncate text-sm font-bold ${surface.title}`}>{tool.badge}</span>
                                {isCurrent && (
                                  <span className="shrink-0 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-300">
                                    Actif
                                  </span>
                                )}
                              </span>
                              {tool.shortcut && <ShortcutKey shortcut={tool.shortcut} isDark={isDark} />}
                            </div>
                            <p className={`mt-0.5 line-clamp-2 text-xs leading-normal ${surface.muted}`}>
                              {tool.shortDescription}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}

              {filteredTools.length === 0 && (
                <div className={`py-10 text-center text-sm font-medium ${surface.muted}`}>
                  Aucun studio ne correspond à « {filterQuery} ».
                  <button
                    type="button"
                    onClick={() => {
                      setFilterQuery('');
                      setSelectedCategory('all');
                    }}
                    className="ml-2 text-cyan-500 underline dark:text-cyan-400 cursor-pointer"
                  >
                    Réinitialiser
                  </button>
                </div>
              )}
            </div>

            {/* Pied : accès hub complet, palette globale + antisèche raccourcis */}
            <div className={`mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs sm:text-sm ${surface.divider}`}>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onClose();
                    requestAnimationFrame(() => onOpenCommandPalette());
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 font-semibold transition-all cursor-pointer ${
                    isDark
                      ? 'border-white/15 bg-white/[0.05] text-zinc-200 hover:border-violet-500/50 hover:bg-violet-500/15 hover:text-violet-200'
                      : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-violet-400 hover:bg-violet-50 hover:text-violet-700'
                  }`}
                >
                  <Search className="h-4 w-4 text-violet-500 dark:text-violet-400" />
                  <span>Palette globale</span>
                  <ShortcutKey shortcut="Ctrl + K" isDark={isDark} withModifier={false} />
                </button>

                {onOpenToolsHub && (
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onClose();
                      requestAnimationFrame(() => onOpenToolsHub?.());
                    }}
                    className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 font-semibold transition-all cursor-pointer ${
                      isDark
                        ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20'
                        : 'border-cyan-500/40 bg-cyan-50 text-cyan-700 hover:bg-cyan-100'
                    }`}
                  >
                    <Compass className="h-4 w-4" />
                    <span>Hub 360° détaillé</span>
                    <ShortcutKey shortcut="Alt + O" isDark={isDark} withModifier={false} />
                  </button>
                )}

                {isAdmin && onOpenKnowledge && (
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onClose();
                      requestAnimationFrame(() => onOpenKnowledge?.());
                    }}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-semibold transition-all cursor-pointer ${
                      isDark
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                        : 'border-amber-400/50 bg-amber-50 text-amber-700 hover:bg-amber-100'
                    }`}
                  >
                    <Building2 className="h-4 w-4" />
                    <span>Base LAPTEK</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Keyboard className={`h-3.5 w-3.5 ${surface.faint}`} />
                {GLOBAL_SHORTCUTS.filter((shortcut) => shortcut.id !== 'radial_wheel').map((shortcut) => (
                  <ShortcutKey key={shortcut.id} shortcut={shortcut.display} isDark={isDark} withModifier={false} title={shortcut.description} />
                ))}
                <span className={`hidden font-mono text-[10px] sm:inline ${surface.faint}`}>
                  <Layers className="mr-1 inline h-3 w-3" />
                  {formatToolShortcut({ shortcut: 'lettre' })} = outil direct
                </span>
              </div>
            </div>

            {/* Rappel coffre API (raccourci dédié) */}
            <div className={`mt-2 flex items-center justify-between rounded-xl border px-3 py-1.5 text-[11px] ${surface.border} ${isDark ? 'bg-black/30 text-zinc-400' : 'bg-slate-50 text-slate-500'}`}>
              <span className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
                Vos clés API restent chiffrées (AES-256) et ne quittent jamais le coffre.
              </span>
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3 w-3 text-cyan-500 dark:text-cyan-400" />
                <ShortcutKey shortcut="K" isDark={isDark} title="Ouvrir le coffre de clés API" />
              </span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
