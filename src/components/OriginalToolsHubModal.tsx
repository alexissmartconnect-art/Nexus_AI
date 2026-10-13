import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  X,
  Sparkles,
  ArrowUpRight,
  Building2,
  Sliders,
  KeyRound,
  Layers,
  Wand2,
  Compass,
  CheckCircle2,
  FolderSearch,
} from 'lucide-react';
import {
  SYSTEM_TOOLS_CATALOG,
  TOOL_THEMES,
  TOOL_FUNCTIONS,
  ToolThemeId,
  ToolFunctionId,
  SystemToolRecord,
} from '../lib/toolsCatalog';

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
}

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
}) => {
  const [viewMode, setViewMode] = useState<'theme' | 'function'>('theme');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTheme, setSelectedTheme] = useState<ToolThemeId | 'all'>('all');
  const [selectedFunction, setSelectedFunction] = useState<ToolFunctionId | 'all'>('all');

  // Keyboard shortcut listener for ESC & tool shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
        return;
      }
      // Do not trigger single-letter shortcuts when user is typing in search input
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;

      const upperKey = e.key.toUpperCase();
      const matchedTool = SYSTEM_TOOLS_CATALOG.find((t) => t.shortcut === upperKey);
      if (matchedTool && isOpen) {
        e.preventDefault();
        handleLaunchTool(matchedTool);
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Filtered tools based on active view mode and search
  const filteredTools = useMemo(() => {
    return SYSTEM_TOOLS_CATALOG.filter((tool) => {
      // Filter by theme when in theme mode
      if (viewMode === 'theme' && selectedTheme !== 'all' && tool.theme !== selectedTheme) {
        return false;
      }
      // Filter by function when in function mode
      if (viewMode === 'function' && selectedFunction !== 'all' && tool.function !== selectedFunction) {
        return false;
      }

      // Search query filter
      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;

      const inName = tool.name.toLowerCase().includes(q);
      const inDesc = tool.shortDescription.toLowerCase().includes(q) || tool.fullDescription.toLowerCase().includes(q);
      const inTheme = tool.themeLabel.toLowerCase().includes(q);
      const inFunc = tool.functionLabel.toLowerCase().includes(q);
      const inBadge = tool.badge.toLowerCase().includes(q);
      const inTags = tool.tags.some((t) => t.toLowerCase().includes(q));
      const inCapabilities = tool.capabilities.some((c) => c.toLowerCase().includes(q));
      const inDetails = tool.details.some((d) => d.toLowerCase().includes(q));

      return inName || inDesc || inTheme || inFunc || inBadge || inTags || inCapabilities || inDetails;
    });
  }, [viewMode, selectedTheme, selectedFunction, searchQuery]);

  const handleLaunchTool = (tool: SystemToolRecord) => {
    onClose();
    if (tool.actionType === 'modal') {
      if (tool.target === 'orb_voice' && onOpenJarvisVoice) {
        onOpenJarvisVoice();
      } else if (tool.target === 'transcriber' && onOpenTranscriber) {
        onOpenTranscriber();
      }
    } else {
      onNavigateTab(tool.target);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 select-none">
        {/* Backdrop overlay */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/85 backdrop-blur-md"
          onClick={onClose}
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="relative z-10 flex flex-col w-full max-w-6xl h-[92vh] max-h-[900px] overflow-hidden rounded-3xl border border-cyan-500/30 bg-[#0b0d18] shadow-2xl shadow-cyan-950/40 text-slate-100"
        >
          {/* Header */}
          <div className="relative border-b border-white/10 px-5 sm:px-7 py-4 bg-gradient-to-r from-cyan-950/40 via-violet-950/20 to-slate-900/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-cyan-500/40 bg-gradient-to-br from-cyan-500/20 to-violet-500/20 shadow-inner shrink-0">
                  <Compass className="h-6 w-6 text-cyan-400 animate-pulse" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg sm:text-xl font-bold font-mono tracking-tight text-white flex items-center gap-2">
                      <span>Hub des Outils &amp; Studios</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full border border-cyan-500/40 bg-cyan-500/10 text-cyan-300 uppercase tracking-widest font-mono">
                        Architecture Thèmes &amp; Fonctions
                      </span>
                    </h2>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Structure unifiée : explorez vos {SYSTEM_TOOLS_CATALOG.length} outils et studios par univers thématique ou par fonction opérationnelle.
                  </p>
                </div>
              </div>

              {/* View Switcher: Par Thème vs Par Fonction */}
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <div className="flex rounded-xl border border-white/15 bg-black/60 p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setViewMode('theme')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      viewMode === 'theme'
                        ? 'bg-cyan-500 text-black font-bold shadow-md shadow-cyan-500/20'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Par Thème ({Object.keys(TOOL_THEMES).length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('function')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      viewMode === 'function'
                        ? 'bg-violet-500 text-white font-bold shadow-md shadow-violet-500/20'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Par Fonction ({Object.keys(TOOL_FUNCTIONS).length})</span>
                  </button>
                </div>

                <button
                  onClick={onClose}
                  className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  title="Fermer (Échap)"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Search Bar + Dynamic Filter Category Pills */}
            <div className="mt-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
              {/* Search input */}
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-cyan-400" />
                <input
                  type="text"
                  placeholder="Rechercher par nom, mot-clé, capability ou raccourci (ex: React, FLUX, Audio, Few-Shot, SecOps)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-16 py-2 rounded-xl border border-white/15 bg-black/50 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500/60 focus:ring-1 focus:ring-cyan-500/40 transition-all font-mono"
                  autoFocus
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Effacer
                  </button>
                )}
              </div>

              {/* Filter Pills based on active view mode */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
                {viewMode === 'theme' ? (
                  <>
                    <button
                      onClick={() => setSelectedTheme('all')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        selectedTheme === 'all'
                          ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 font-bold'
                          : 'border border-white/10 bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      Tous les univers ({SYSTEM_TOOLS_CATALOG.length})
                    </button>
                    {Object.values(TOOL_THEMES).map((theme) => {
                      const count = SYSTEM_TOOLS_CATALOG.filter((t) => t.theme === theme.id).length;
                      const Icon = theme.icon;
                      return (
                        <button
                          key={theme.id}
                          onClick={() => setSelectedTheme(theme.id)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                            selectedTheme === theme.id
                              ? `${theme.bgClass} ${theme.borderClass} ${theme.accentColor} border font-bold shadow-sm`
                              : 'border border-white/10 bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{theme.label.split(',')[0]}</span>
                          <span className="text-[10px] opacity-70">({count})</span>
                        </button>
                      );
                    })}
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => setSelectedFunction('all')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        selectedFunction === 'all'
                          ? 'bg-violet-500/20 border border-violet-400/50 text-violet-200 font-bold'
                          : 'border border-white/10 bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      Toutes les fonctions ({SYSTEM_TOOLS_CATALOG.length})
                    </button>
                    {Object.values(TOOL_FUNCTIONS).map((func) => {
                      const count = SYSTEM_TOOLS_CATALOG.filter((t) => t.function === func.id).length;
                      return (
                        <button
                          key={func.id}
                          onClick={() => setSelectedFunction(func.id)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                            selectedFunction === func.id
                              ? `${func.bgClass} ${func.accentColor} border font-bold shadow-sm`
                              : 'border border-white/10 bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
                          }`}
                        >
                          <span>{func.label}</span>
                          <span className="text-[10px] opacity-70">({count})</span>
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Tools Grid Container */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {filteredTools.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <Search className="h-10 w-10 text-zinc-600 mb-3 animate-pulse" />
                <p className="text-base font-semibold text-zinc-300">Aucun outil ne correspond à ces critères</p>
                <p className="text-xs text-zinc-500 mt-1">Modifiez vos mots-clés ou réinitialisez le filtre.</p>
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedTheme('all');
                    setSelectedFunction('all');
                  }}
                  className="mt-4 px-4 py-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 transition-all cursor-pointer"
                >
                  Réinitialiser tous les filtres
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                {filteredTools.map((tool) => {
                  const Icon = tool.icon;
                  const themeDef = TOOL_THEMES[tool.theme];
                  const funcDef = TOOL_FUNCTIONS[tool.function];

                  return (
                    <motion.div
                      key={tool.id}
                      whileHover={{ scale: 1.015, y: -2 }}
                      transition={{ duration: 0.15 }}
                      onClick={() => handleLaunchTool(tool)}
                      className="group relative flex flex-col justify-between p-4 sm:p-5 rounded-2xl border border-white/10 bg-[#111422]/90 hover:border-cyan-500/50 hover:bg-[#15192c] transition-all cursor-pointer overflow-hidden shadow-lg shadow-black/40"
                    >
                      {/* Ambient background glow */}
                      <div
                        className={`absolute inset-0 bg-gradient-to-br ${tool.bgGradient} opacity-50 group-hover:opacity-100 transition-opacity pointer-events-none`}
                      />

                      {/* Top Header Card */}
                      <div className="relative z-10">
                        <div className="flex items-start justify-between gap-2 mb-2.5">
                          <div
                            className={`flex h-10 w-10 items-center justify-center rounded-xl border ${tool.accentColor} transition-transform group-hover:scale-110 shadow-sm shrink-0`}
                          >
                            <Icon className="h-5 w-5" />
                          </div>

                          {/* Dual Badges: Theme & Function */}
                          <div className="flex items-center gap-1.5 flex-wrap justify-end">
                            <span
                              className={`text-[9px] font-mono font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${themeDef.borderClass} ${themeDef.bgClass} ${themeDef.accentColor}`}
                            >
                              {themeDef.badge}
                            </span>
                            <span
                              className={`text-[9px] font-mono font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${funcDef.bgClass} ${funcDef.accentColor}`}
                            >
                              {funcDef.badge}
                            </span>
                          </div>
                        </div>

                        {/* Title & Shortcut */}
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold text-white group-hover:text-cyan-300 transition-colors flex items-center gap-1.5 font-mono">
                            <span>{tool.name}</span>
                            <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all text-cyan-400" />
                          </h3>
                          {tool.shortcut && (
                            <span className="hidden sm:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded border border-white/10 bg-white/5 text-zinc-400">
                              {tool.shortcut}
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-zinc-400 mt-1.5 line-clamp-2 leading-relaxed">
                          {tool.shortDescription}
                        </p>
                      </div>

                      {/* Capabilities pills & Launch Action */}
                      <div className="relative z-10 mt-3.5 pt-3 border-t border-white/10">
                        {/* Capabilities bullets */}
                        <div className="flex items-center flex-wrap gap-1 mb-2.5">
                          {tool.capabilities.slice(0, 3).map((cap, idx) => (
                            <span
                              key={idx}
                              className="text-[10px] px-1.5 py-0.5 rounded-md bg-black/40 border border-white/5 text-zinc-300 font-mono"
                            >
                              {cap}
                            </span>
                          ))}
                        </div>

                        <div className="flex items-center justify-between text-[11px] font-mono font-semibold text-cyan-400/90 group-hover:text-cyan-300">
                          <span className="flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                            <span>Ouvrir l'outil</span>
                          </span>
                          <span className="text-[10px] text-zinc-500 font-sans group-hover:text-zinc-300">
                            {tool.functionLabel}
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Modal Footer Controls */}
          <div className="border-t border-white/10 px-5 sm:px-7 py-3 bg-black/60 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400 font-mono">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 text-zinc-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>{SYSTEM_TOOLS_CATALOG.length} Outils architecturés</span>
              </span>
              {isAdmin && (
                <button
                  onClick={() => {
                    onClose();
                    if (onOpenKnowledge) onOpenKnowledge();
                  }}
                  className="text-[11px] text-violet-400 hover:text-violet-300 hover:underline flex items-center gap-1 cursor-pointer"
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
                  className="px-3 py-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Coffre Clés API</span>
                </button>
              )}
              {onOpenSettings && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="px-3 py-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-zinc-200 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Sliders className="h-3.5 w-3.5" />
                  <span>Paramètres</span>
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
