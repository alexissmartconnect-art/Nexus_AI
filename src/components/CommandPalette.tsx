import { useToolLauncher } from '../hooks/useToolLauncher';
import { ToolAction, ToolNavigation } from '../lib/toolLauncher';
import { ToolFeedback } from './tools/ToolFeedback';
import { shouldIgnoreToolKey, hasToolKeyModifier, canNavigateToolResults } from '../lib/toolKeyboard';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  KeyRound,
  Sparkles,
  Zap,
  History,
  Star,
  Building2,
  ArrowRight,
  CornerDownLeft,
} from 'lucide-react';
import { DEFAULT_PROMPTS } from '../data/defaultData';
import { MASTER_MODELS_CATALOG } from '../lib/pricing';
import {
  SYSTEM_TOOLS_CATALOG,
  THEME_ORDER,
  TOOL_THEMES,
  formatToolShortcut,
  searchTools,
} from '../lib/toolsCatalog';
import { useToolPreferences } from '../lib/toolPreferences';
import { ShortcutKey, ToolBadge, getToolAccent, getToolSurface } from './tools/ToolVisualAtoms';
import { useLaptekTheme } from '../context/LaptekThemeContext';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: ToolNavigation;
  onSelectPrompt: (promptText: string) => void;
  onSelectModel: (modelId: string) => void;
  onOpenTranscriber?: ToolAction;
  onOpenJarvis?: ToolAction;
  onOpenToolsHub?: () => void;
  isAdmin?: boolean;
}

type PaletteEntry =
  | { kind: 'tool'; id: string; label: string; hint: string; run: () => void; icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>; hex: string; shortcut?: string; badge?: string }
  | { kind: 'action'; id: string; label: string; hint: string; run: () => void; icon: React.ComponentType<{ className?: string }>; hex: string }
  | { kind: 'model'; id: string; label: string; hint: string; run: () => void; icon: React.ComponentType<{ className?: string }>; hex: string; extra?: string }
  | { kind: 'prompt'; id: string; label: string; hint: string; run: () => void; icon: React.ComponentType<{ className?: string }>; hex: string; extra?: string };

interface PaletteSection {
  id: string;
  title: string;
  entries: PaletteEntry[];
}

/**
 * Palette de commandes (⌘K / Ctrl+K).
 * Les outils proviennent du catalogue unique et sont présentés par univers
 * thématique, avec leur raccourci clavier et une navigation ↑ ↓ + Entrée.
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onSelectPrompt,
  onSelectModel,
  onOpenTranscriber,
  onOpenJarvis,
  onOpenToolsHub,
  isAdmin = false,
}) => {
  const { isDark } = useLaptekTheme();
  const surface = useMemo(() => getToolSurface(isDark), [isDark]);
  const prefs = useToolPreferences();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const launcher = useToolLauncher({ onNavigate, onOpenJarvis, onOpenTranscriber }, onClose);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const launchTool = launcher.launch;

  const sections = useMemo<PaletteSection[]>(() => {
    const q = query.trim();
    const result: PaletteSection[] = [];

    /* --- Actions système & navigation globale --- */
    const actions: PaletteEntry[] = [];
    if (onOpenToolsHub) {
      actions.push({
        kind: 'action',
        id: 'tools_hub',
        label: 'Hub des Outils & Studios',
        hint: `Vue 360° des ${SYSTEM_TOOLS_CATALOG.length} outils, classés par thème et fonction`,
        run: () => {
          onClose();
          onOpenToolsHub();
        },
        icon: Sparkles,
        hex: TOOL_THEMES.ai_agents.hex,
      });
    }
    if (isAdmin) {
      actions.push({
        kind: 'action',
        id: 'knowledge',
        label: 'Base LAPTEK (Admin)',
        hint: 'Tarifs, horaires et consignes IA de la base enterprise',
        run: () => onNavigate('knowledge'),
        icon: Building2,
        hex: '#f59e0b',
      });
    }
    const filteredActions = actions.filter(
      (entry) => !q || entry.label.toLowerCase().includes(q.toLowerCase()) || entry.hint.toLowerCase().includes(q.toLowerCase())
    );
    if (filteredActions.length > 0) result.push({ id: 'actions', title: 'Navigation Rapide', entries: filteredActions });

    /* --- Favoris & récents (uniquement quand la recherche est vide) --- */
    if (!q) {
      const quickEntries: PaletteEntry[] = [...prefs.favorites, ...prefs.recents.filter((tool) => !prefs.favorites.some((fav) => fav.id === tool.id))]
        .slice(0, 6)
        .map((tool) => ({
          kind: 'tool' as const,
          id: `quick-${tool.id}`,
          label: tool.name,
          hint: tool.shortDescription,
          run: () => void launchTool(tool.id),
          icon: tool.icon,
          hex: getToolAccent(tool, isDark).hex,
          shortcut: tool.shortcut,
          badge: tool.badge,
        }));
      if (quickEntries.length > 0) result.push({ id: 'quick', title: prefs.favorites.length ? 'Favoris & Récents' : 'Récents', entries: quickEntries });
    }

    /* --- Outils du catalogue, groupés par univers thématique --- */
    const tools = searchTools({ query: q });
    THEME_ORDER.forEach((themeId) => {
      const themeTools = tools.filter((tool) => tool.theme === themeId);
      if (themeTools.length === 0) return;
      const theme = TOOL_THEMES[themeId];
      result.push({
        id: themeId,
        title: `${theme.shortLabel} — ${theme.badge}`,
        entries: themeTools.map((tool) => ({
          kind: 'tool' as const,
          id: tool.id,
          label: tool.name,
          hint: tool.shortDescription,
          run: () => void launchTool(tool.id),
          icon: tool.icon,
          hex: theme.hex,
          shortcut: tool.shortcut,
          badge: tool.badge,
        })),
      });
    });

    /* --- Modèles IA --- */
    const models = MASTER_MODELS_CATALOG.filter(
      (m) => m.label.toLowerCase().includes(q.toLowerCase()) || m.description.toLowerCase().includes(q.toLowerCase())
    ).slice(0, 4);
    if (models.length > 0) {
      result.push({
        id: 'models',
        title: 'Modèles IA',
        entries: models.map((model) => ({
          kind: 'model' as const,
          id: `model-${model.id}`,
          label: model.label,
          hint: model.description,
          extra: model.cost === 'free' ? 'Gratuit' : model.cost,
          run: () => {
            onSelectModel(model.id);
            onNavigate('orchestrator');
            onClose();
          },
          icon: Zap,
          hex: '#22d3ee',
        })),
      });
    }

    /* --- Prompts recommandés --- */
    const prompts = DEFAULT_PROMPTS.filter(
      (p) => p.title.toLowerCase().includes(q.toLowerCase()) || p.text.toLowerCase().includes(q.toLowerCase())
    ).slice(0, 4);
    if (prompts.length > 0) {
      result.push({
        id: 'prompts',
        title: 'Prompts Recommandés',
        entries: prompts.map((prompt) => ({
          kind: 'prompt' as const,
          id: `prompt-${prompt.id}`,
          label: prompt.title,
          hint: prompt.text,
          extra: prompt.cat,
          run: () => {
            onSelectPrompt(prompt.text);
            onNavigate('orchestrator');
            onClose();
          },
          icon: Sparkles,
          hex: '#fbbf24',
        })),
      });
    }

    return result;
  }, [query, prefs.favorites, prefs.recents, isAdmin, isDark, launchTool, onNavigate, onClose, onOpenToolsHub, onSelectModel, onSelectPrompt]);

  const flatEntries = useMemo(() => sections.flatMap((section) => section.entries), [sections]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    setActiveIndex((index) => Math.min(index, Math.max(0, flatEntries.length - 1)));
  }, [flatEntries.length]);

  useEffect(() => {
    const entry = flatEntries[activeIndex];
    if (!entry) return;
    itemRefs.current.get(entry.id)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, flatEntries]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (shouldIgnoreToolKey(e)) return;
      if (e.key === 'Escape' && !hasToolKeyModifier(e)) {
        e.preventDefault();
        onClose();
        return;
      }
      if (!canNavigateToolResults(e, searchInputRef.current)) return;
      if (flatEntries.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % flatEntries.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + flatEntries.length) % flatEntries.length);
      } else if (e.key === 'Enter') {
        const entry = flatEntries[activeIndex];
        if (entry) {
          e.preventDefault();
          entry.run();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, flatEntries, activeIndex, onOpenToolsHub]);

  if (!isOpen) return null;

  let runningIndex = -1;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-start justify-center p-4 pt-20 backdrop-blur-md ${surface.overlay}`}
      onClick={onClose}
    >
      <div
        className={`w-full max-w-2xl overflow-hidden rounded-2xl border shadow-2xl ${
          isDark ? 'border-white/15 bg-[#0f111a] shadow-black/80' : 'border-slate-300 bg-white shadow-slate-400/40'
        }`}
        onClick={(e) => e.stopPropagation()}
        id="commandPaletteModal"
      >
        <ToolFeedback error={launcher.error || prefs.error} pending={launcher.pending} />
        {/* Search Input Bar */}
        <div className={`flex items-center gap-3 border-b px-4 py-3.5 ${surface.divider}`}>
          <Search className="h-5 w-5 text-violet-500 dark:text-violet-400" />
          <input
            ref={searchInputRef}
            type="text"
            className={`flex-1 bg-transparent text-sm focus:outline-none ${isDark ? 'text-white placeholder-zinc-500' : 'text-slate-900 placeholder-slate-400'}`}
            placeholder="Rechercher un outil, un modèle, un prompt ou un raccourci…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
            id="commandPaletteInput"
            aria-label="Recherche dans la palette de commandes"
          />
          <span className={`hidden items-center gap-1.5 sm:flex ${surface.faint}`}>
            <ShortcutKey shortcut="Alt + O" isDark={isDark} withModifier={false} title="Ouvrir le hub complet des outils" />
          </span>
          <kbd className={`rounded border px-2 py-0.5 text-xs ${isDark ? 'border-white/10 bg-white/5 text-zinc-400' : 'border-slate-300 bg-slate-100 text-slate-500'}`}>
            ESC
          </kbd>
        </div>

        {/* Results Container */}
        <div ref={listRef} className="max-h-[62vh] space-y-3 overflow-y-auto p-3">
          {sections.length === 0 && (
            <div className={`px-3 py-10 text-center text-sm ${surface.muted}`}>
              Aucun résultat pour « {query} ». Essayez « audio », « agent », « devis » ou la touche d'un raccourci.
            </div>
          )}

          {sections.map((section) => (
            <div key={section.id}>
              <div className={`flex items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wider ${surface.faint}`}>
                <span>{section.title}</span>
                <span className="font-mono normal-case">{section.entries.length}</span>
              </div>
              <div className="mt-1 space-y-1">
                {section.entries.map((entry) => {
                  runningIndex += 1;
                  const entryIndex = runningIndex;
                  const isActive = entryIndex === activeIndex;
                  const Icon = entry.icon;
                  return (
                    <button
                      key={entry.id}
                      ref={(node) => {
                        if (node) itemRefs.current.set(entry.id, node);
                        else itemRefs.current.delete(entry.id);
                      }}
                      onClick={() => {
                        setActiveIndex(entryIndex);
                        entry.run();
                      }}
                      onMouseEnter={() => setActiveIndex(entryIndex)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer ${
                        isActive
                          ? isDark
                            ? 'bg-violet-600/20 text-violet-100 ring-1 ring-violet-500/40'
                            : 'bg-violet-50 text-violet-900 ring-1 ring-violet-200'
                          : isDark
                          ? 'text-zinc-200 hover:bg-white/[0.05]'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                            isDark ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-slate-50'
                          }`}
                        >
                          <Icon className="h-4 w-4" style={{ color: entry.hex }} />
                        </span>
                        <div className="min-w-0">
                          <div className={`flex items-center gap-2 text-sm font-medium ${surface.title}`}>
                            <span className="truncate">{entry.label}</span>
                            {entry.kind === 'tool' && entry.badge && <ToolBadge label={entry.badge} isDark={isDark} />}
                            {entry.kind === 'tool' && prefs.isFavorite(entry.id) && (
                              <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />
                            )}
                          </div>
                          <div className={`truncate text-xs ${surface.muted}`}>{entry.hint}</div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {entry.kind === 'tool' && entry.shortcut && <ShortcutKey shortcut={entry.shortcut} isDark={isDark} title={`Raccourci : ${formatToolShortcut({ shortcut: entry.shortcut })}`} />}
                        {(entry.kind === 'model' || entry.kind === 'prompt') && entry.extra && (
                          <span className={`rounded px-2 py-0.5 font-mono text-[10px] ${isDark ? 'bg-white/5 text-zinc-400' : 'bg-slate-100 text-slate-500'}`}>
                            {entry.extra}
                          </span>
                        )}
                        {isActive ? (
                          <CornerDownLeft className="h-3.5 w-3.5 text-violet-500 dark:text-violet-400" />
                        ) : (
                          <ArrowRight className={`h-3.5 w-3.5 ${surface.faint}`} />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Footer hints */}
        <div className={`flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 font-mono text-[10px] ${surface.divider} ${surface.faint}`}>
          <span className="flex items-center gap-1.5">
            <History className="h-3 w-3" />
            ↑ ↓ naviguer · Entrée ouvrir · Échap fermer
          </span>
          <span className="flex items-center gap-1.5">
            <KeyRound className="h-3 w-3 text-amber-500 dark:text-amber-400" />
            {SYSTEM_TOOLS_CATALOG.length} outils · {SYSTEM_TOOLS_CATALOG.filter((t) => t.shortcut).length} raccourcis
          </span>
        </div>
      </div>
    </div>
  );
};
