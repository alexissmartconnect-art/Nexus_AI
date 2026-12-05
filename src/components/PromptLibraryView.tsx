import React, { useState, useMemo } from 'react';
import {
  Sparkles,
  Search,
  Copy,
  Check,
  Send,
  Plus,
  Trash2,
  Tag,
  Music,
  Film,
  Code2,
  PenTool,
  Brain,
  GraduationCap,
  Eye,
  X,
  Maximize2,
  SlidersHorizontal,
  Info,
  CheckCircle2,
  RotateCcw,
  Volume2,
  Wand2,
  HelpCircle,
  Headphones,
  LayoutGrid,
  List,
} from 'lucide-react';
import { ApiKeyRecord, PromptItem } from '../types';
import { FEATURE_FLAGS, visiblePromptCategories, resolvePromptCategory } from '../lib/featureFlags';
import { hasVideoChainPrefill, peekVideoChainOpenTab } from '../lib/videoChainPrefill';
import { MUSIC_UNIFIED_PROMPT_ID, MUSIC_MODES, MUSIC_MODE_EXTRA_VARS } from '../data/mediaPromptCards';
import { sunoPresetLabels } from '../lib/sunoStylePresets';
const WanGpDatabaseModal = React.lazy(() => import('./WanGpDatabaseModal').then(m => ({ default: m.WanGpDatabaseModal })));
const UnifiedVideoGenerator = React.lazy(() => import('./videoStudio/UnifiedVideoGenerator').then(m => ({ default: m.UnifiedVideoGenerator })));

interface PromptLibraryViewProps {
  prompts: PromptItem[];
  onAddPrompt: (item: PromptItem) => void;
  onDeletePrompt: (id: string) => void;
  onSendToOrchestrator: (promptText: string, modelId?: string) => void;
  onNavigateTab?: (tab: string) => void;
  apiKeys?: ApiKeyRecord[];
  /** Utilisateur + profil courant (mémorise le dernier modèle vidéo choisi). */
  userKey?: string | null;
}

export const PromptLibraryView: React.FC<PromptLibraryViewProps> = ({
  prompts,
  onAddPrompt,
  onDeletePrompt,
  onSendToOrchestrator,
  onNavigateTab,
  apiKeys = [],
  userKey,
}) => {
  const [activeCategory, setActiveCategoryRaw] = useState<string>('all');
  const setActiveCategory = (id: string) => setActiveCategoryRaw(resolvePromptCategory(id));
  const [searchQuery, setSearchQuery] = useState('');
  const [variableFilter, setVariableFilter] = useState<'all' | 'with-vars' | 'direct' | 'custom'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedPrompt, setSelectedPrompt] = useState<PromptItem | null>(null);
  const [previewPrompt, setPreviewPrompt] = useState<PromptItem | null>(null);
  const [variableValues, setVariableValues] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [showSunoGuide, setShowSunoGuide] = useState(true);
  const [showVideoGenerator, setShowVideoGenerator] = useState(() => hasVideoChainPrefill() || peekVideoChainOpenTab() === 'h3');
  const [isWangpModalOpen, setIsWangpModalOpen] = useState(false);

  // New prompt form state
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<PromptItem['cat']>('musique');
  const [newModel, setNewModel] = useState('Gemini 3.7 Flash');
  const [newText, setNewText] = useState('');

  // Categories definitions with icons and themes
  const categories = [
    { id: 'all', label: 'Tous les Prompts', icon: Sparkles },
    { id: 'musique', label: '🎵 Musique IA (Suno / Udio)', icon: Music },
    { id: 'video', label: '🎬 Vidéo IA (LTX / MiniMax)', icon: Film },
    { id: 'code', label: '💻 Code & Dev', icon: Code2 },
    { id: 'redaction', label: '✍️ Rédaction & Copy', icon: PenTool },
    { id: 'recherche', label: '🔍 Recherche & SWOT', icon: Search },
    { id: 'reflexion', label: '🧠 Réflexion & Stratégie', icon: Brain },
    { id: 'apprentissage', label: '🎓 Apprentissage', icon: GraduationCap },
    { id: 'creation', label: '🎨 Créatif & Visuel', icon: Wand2 },
    { id: 'wangp', label: '🎥 Base WanGP v12', icon: Film },
  ];

  // Helper to test if a bracketed token is a structural song/video tag rather than a user variable
  const isStructuralTag = (tag: string): boolean => {
    const clean = tag.trim().toLowerCase();
    const structuralPrefixes = [
      'intro',
      'verse',
      'pre-chorus',
      'chorus',
      'post-chorus',
      'bridge',
      'outro',
      'solo',
      'guitar solo',
      'instrumental solo',
      'fade out',
      'end',
      'pianissimo',
      'camera movement',
      'subject & physical action',
      'environment & atmosphere',
      'lighting & lens optics',
      'cinematic style',
      'primary action',
      'expressions',
      'lighting, color',
    ];
    return structuralPrefixes.some((p) => clean === p || clean.startsWith(p + ':') || clean.startsWith(p + ' '));
  };

  // Extract fillable [VARIABLES] from prompt text (excluding structural tags)
  const extractVariables = (text: string): string[] => {
    // Matches bracketed expressions like [THÈME OU HISTOIRE] or [VOTRE CODE] or [GENRE EX: ...]
    const matches = text.match(/\[([A-ZÀÉÈÊÎÏÔÙÛÇ0-9_][A-ZÀÉÈÊÎÏÔÙÛÇ0-9_ \-:\/,'.?!]{1,90})\]/g);
    if (!matches) return [];
    const rawList = Array.from(new Set(matches.map((m) => m.slice(1, -1))));
    return rawList.filter((item) => !isStructuralTag(item));
  };

  // Variables à choix fini → liste déroulante (au lieu d'un champ libre). Le mode de la carte
  // musique unique se choisit ici ; oui/non pour l'image de référence de la carte vidéo.
  const getVariableOptions = (key: string): string[] | null => {
    if (key === 'MODE') return [...MUSIC_MODES];
    if (key === 'STYLE PRÉ-ENREGISTRÉ' || key === 'STYLE PRÉ-ENREGISTRÉ (MODERNE / LÉGENDES FR-US)') return ['aucun', ...sunoPresetLabels()];
    if (key === 'IMAGE DE RÉFÉRENCE') return ['non', 'oui'];
    return null;
  };

  // Carte musique unique : on n'affiche que les variables du mode choisi (les champs propres aux
  // autres modes sont masqués). Les autres prompts affichent toutes leurs variables.
  const getVisibleVariables = (prompt: PromptItem): string[] => {
    const all = extractVariables(prompt.text);
    if (prompt.id !== MUSIC_UNIFIED_PROMPT_ID) return all;
    const mode = variableValues['MODE'] || MUSIC_MODES[0];
    const hidden = new Set(
      Object.entries(MUSIC_MODE_EXTRA_VARS)
        .filter(([m]) => m !== mode)
        .flatMap(([, vars]) => vars),
    );
    return all.filter((v) => !hidden.has(v));
  };

  // Styling by category
  const getCategoryTheme = (cat: string) => {
    switch (cat) {
      case 'musique':
        return {
          label: 'Musique IA (Suno / Udio)',
          icon: Music,
          badgeBg: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
          hoverBorder: 'hover:border-amber-500/50',
          accentColor: 'text-amber-400',
        };
      case 'video':
        return {
          label: 'Vidéo IA (LTX / MiniMax)',
          icon: Film,
          badgeBg: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
          hoverBorder: 'hover:border-rose-500/50',
          accentColor: 'text-rose-400',
        };
      case 'code':
        return {
          label: 'Code & Dev',
          icon: Code2,
          badgeBg: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
          hoverBorder: 'hover:border-cyan-500/50',
          accentColor: 'text-cyan-400',
        };
      case 'redaction':
        return {
          label: 'Rédaction & Copy',
          icon: PenTool,
          badgeBg: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
          hoverBorder: 'hover:border-emerald-500/50',
          accentColor: 'text-emerald-400',
        };
      case 'recherche':
        return {
          label: 'Recherche & SWOT',
          icon: Search,
          badgeBg: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
          hoverBorder: 'hover:border-blue-500/50',
          accentColor: 'text-blue-400',
        };
      case 'reflexion':
        return {
          label: 'Réflexion & Stratégie',
          icon: Brain,
          badgeBg: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
          hoverBorder: 'hover:border-purple-500/50',
          accentColor: 'text-purple-400',
        };
      case 'apprentissage':
        return {
          label: 'Apprentissage',
          icon: GraduationCap,
          badgeBg: 'bg-pink-500/15 text-pink-300 border-pink-500/30',
          hoverBorder: 'hover:border-pink-500/50',
          accentColor: 'text-pink-400',
        };
      case 'creation':
        return {
          label: 'Créatif & Visuel',
          icon: Wand2,
          badgeBg: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
          hoverBorder: 'hover:border-violet-500/50',
          accentColor: 'text-violet-400',
        };
      case 'wangp':
        return {
          label: 'Base WanGP v12',
          icon: Film,
          badgeBg: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
          hoverBorder: 'hover:border-indigo-500/50',
          accentColor: 'text-indigo-400',
        };
      default:
        return {
          label: 'Général',
          icon: Tag,
          badgeBg: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
          hoverBorder: 'hover:border-zinc-500/50',
          accentColor: 'text-zinc-400',
        };
    }
  };

  // Filtered prompts calculation
  const filteredPrompts = useMemo(() => {
    return prompts.filter((p) => {
      const matchesCat = activeCategory === 'all' || p.cat === activeCategory;
      const q = searchQuery.toLowerCase().trim();
      const matchesQuery =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.text.toLowerCase().includes(q) ||
        p.model.toLowerCase().includes(q) ||
        p.cat.toLowerCase().includes(q);

      const vars = extractVariables(p.text);
      let matchesVariableFilter = true;
      if (variableFilter === 'with-vars') matchesVariableFilter = vars.length > 0;
      if (variableFilter === 'direct') matchesVariableFilter = vars.length === 0;
      if (variableFilter === 'custom') matchesVariableFilter = !!p.isCustom;

      return matchesCat && matchesQuery && matchesVariableFilter;
    });
  }, [prompts, activeCategory, searchQuery, variableFilter]);

  // Counts per category for badges
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: prompts.length, wangp: 12 };
    prompts.forEach((p) => {
      counts[p.cat] = (counts[p.cat] || 0) + 1;
    });
    return counts;
  }, [prompts]);

  const handleOpenFillModal = (prompt: PromptItem) => {
    setSelectedPrompt(prompt);
    const vars = extractVariables(prompt.text);
    const initial: Record<string, string> = {};
    vars.forEach((v) => {
      const opts = getVariableOptions(v);
      initial[v] = opts ? opts[0] : ''; // liste déroulante : premier choix par défaut
    });
    setVariableValues(initial);
  };

  const getComputedPrompt = (prompt: PromptItem): string => {
    let result = prompt.text;
    Object.entries(variableValues).forEach(([key, val]) => {
      const stringVal = String(val || '').trim();
      if (stringVal) {
        result = result.split(`[${key}]`).join(stringVal);
      }
    });
    return result;
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCreatePrompt = () => {
    if (!newTitle.trim() || !newText.trim()) return;

    const newItem: PromptItem = {
      id: `p_custom_${Date.now()}`,
      cat: newCategory,
      title: newTitle.trim(),
      model: newModel.trim(),
      text: newText.trim(),
      isCustom: true,
      color: 'violet',
    };

    onAddPrompt(newItem);
    setShowNewModal(false);
    setNewTitle('');
    setNewText('');
  };

  // Render text with highlighted variables cleanly without line collisions
  const renderHighlightedSnippet = (text: string) => {
    const lines = text.split('\n').filter((l) => l.trim().length > 0);
    const snippet = lines.slice(0, 3).join(' ');
    const displaySnippet = snippet.length > 170 ? snippet.slice(0, 170) + '...' : snippet;
    const parts = displaySnippet.split(/(\[[^\]\n]+\])/g);

    return (
      <div className="text-xs text-zinc-300 leading-relaxed font-sans line-clamp-3 break-words">
        {parts.map((part, idx) => {
          if (part.startsWith('[') && part.endsWith(']')) {
            const inner = part.slice(1, -1);
            if (isStructuralTag(inner)) {
              return (
                <span
                  key={idx}
                  className="inline px-1 py-0.5 mx-0.5 rounded bg-violet-500/20 text-violet-300 font-mono text-[10px] font-semibold border border-violet-500/30"
                >
                  {part}
                </span>
              );
            }
            return (
              <span
                key={idx}
                className="inline px-1.5 py-0.5 mx-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold border border-amber-500/40"
              >
                {part}
              </span>
            );
          }
          return <span key={idx}>{part}</span>;
        })}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-7xl p-3 sm:p-5 space-y-5" id="promptsContainer">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 text-xl sm:text-2xl font-bold text-white font-['Plus_Jakarta_Sans']">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-600 p-0.5 shadow-lg shadow-violet-600/30">
              <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-[#0e101a]">
                <Sparkles className="h-5 w-5 text-violet-400" />
              </div>
            </div>
            <span>Mes prompts</span>
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-3xl">
            Choisis un prompt, remplis les mots entre crochets, copie. Pour une vidéo : « Générateur vidéo ».
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowVideoGenerator((prev) => !prev)}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              showVideoGenerator || activeCategory === 'video'
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-md'
                : 'bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10'
            }`}
          >
            <Film className="h-4 w-4 text-rose-400" />
            <span>🎬 Générateur vidéo</span>
          </button>
          {FEATURE_FLAGS.wangpDatabase && <button
            onClick={() => setIsWangpModalOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-500 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-indigo-500/30 hover:opacity-90 active:scale-95 transition-all cursor-pointer whitespace-nowrap"
          >
            <Film className="h-4 w-4" />
            <span>WanGP v12 Database</span>
          </button>}
          <button
            onClick={() => setShowNewModal(true)}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:opacity-90 active:scale-95 transition-all cursor-pointer whitespace-nowrap"
            id="addPromptBtn"
          >
            <Plus className="h-4 w-4" />
            <span>Nouveau Prompt</span>
          </button>
        </div>
      </div>

      <React.Suspense fallback={<p role="status" className="p-4 text-sm text-zinc-400">Chargement du générateur vidéo…</p>}>
      {(showVideoGenerator || activeCategory === 'video') && (
        <div className="animate-in fade-in duration-200">
          <UnifiedVideoGenerator onSendToOrchestrator={onSendToOrchestrator} onSavePrompt={onAddPrompt} onNavigateTab={onNavigateTab} apiKeys={apiKeys} userKey={userKey} />
        </div>
      )}
      </React.Suspense>

      {/* Suno AI Music Special Feature Banner (Visible if All or Musique selected) */}
      {(activeCategory === 'all' || activeCategory === 'musique') && showSunoGuide && (
        <div className="relative overflow-hidden rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-950/30 via-[#151124] to-[#12131f] p-4 sm:p-5 shadow-xl animate-in fade-in">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30">
                <Headphones className="h-5 w-5" />
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-white">
                    Guide Suno v6 : pack Title / Style / Exclude Styles / Lyrics
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/30">
                    Suno v6 &amp; Udio
                  </span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed max-w-4xl">
                  Suno v6 en mode <strong>Custom</strong> : le champ <strong>Style of Music</strong> (1 000 caractères, 100–300 suffisent) reçoit d'abord la <strong>voix humaine</strong> (timbre, souffle, respirations audibles), puis 2–3 instruments acoustiques réellement joués, puis le tempo ; <strong>Exclude Styles</strong> écarte le rendu artificiel (autotune, vocoder, voix robotique, bruits électroniques) ; les <strong>Lyrics</strong> portent la structure avec des balises seules sur leur ligne, comme <code className="text-amber-300 font-mono font-bold">[Verse 1]</code> ou <code className="text-amber-300 font-mono font-bold">[Chorus]</code>. Pas de nom d'artiste, pas de tempo ni de tonalité dans les balises. Les balises guident le modèle sans le commander.</p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    onClick={() => {
                      const sunoPrompt = prompts.find((p) => p.id === MUSIC_UNIFIED_PROMPT_ID) || prompts.find((p) => p.cat === 'musique');
                      if (sunoPrompt) {
                        handleOpenFillModal(sunoPrompt);
                      }
                    }}
                    className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-3.5 py-1.5 text-xs font-bold text-black shadow-md shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 active:scale-95 transition-all cursor-pointer"
                  >
                    <Music className="h-3.5 w-3.5 text-black" />
                    <span>🎵 Configurer le Morceau Suno v6 (Thème, Genre &amp; Tempo)</span>
                  </button>
                  {onNavigateTab && (
                    <button
                      onClick={() => onNavigateTab('suno_audio')}
                      className="flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 px-3.5 py-1.5 text-xs font-bold text-white border border-white/15 active:scale-95 transition-all cursor-pointer"
                      title="Deux modes : analyser un style connu (ex. Petit Papa Noël) ou transformer ton morceau en techno electro, classique…"
                    >
                      <Headphones className="h-3.5 w-3.5" />
                      <span>🎧 Analyser un style connu · Transformer en techno / classique</span>
                    </button>
                  )}

                  <p className="pt-1 text-[11px] text-amber-200/90">
                    <strong>Mode Analyse</strong> : tu donnes un style connu (ex. « Petit Papa Noël »), il est analysé et le pack garde précisément ce style sans le cloner. <strong>Mode Transforme</strong> : tu gardes ton original et tu le mixes dans le mode demandé (techno electro, classique, jazz…), voix humaine avec souffle et instruments réels même en électro.
                  </p>

                  <div className="hidden sm:flex flex-wrap gap-1.5 text-[10px]">
                    <span className="px-2 py-1 rounded-md bg-white/5 text-zinc-300 border border-white/10">
                      🎛️ Style 1 000 car. max
                    </span>
                    <span className="px-2 py-1 rounded-md bg-white/5 text-zinc-300 border border-white/10">
                      🎤 Voices &amp; stems (Get Stems)
                    </span>
                    <span className="px-2 py-1 rounded-md bg-white/5 text-zinc-300 border border-white/10">
                      🏷️ Balises seules sur leur ligne
                    </span>
                    <span className="px-2 py-1 rounded-md bg-white/5 text-zinc-300 border border-white/10">
                      🚫 Exclude Styles
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <button
              onClick={() => setShowSunoGuide(false)}
              className="text-zinc-500 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
              title="Masquer le bandeau"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Category Tabs Bar */}
      <div className="space-y-3">
        <div className="flex gap-2 overflow-x-auto pb-1.5 scrollbar-thin scrollbar-thumb-white/10">
          {visiblePromptCategories(categories).map((c) => {
            const count = categoryCounts[c.id] || 0;
            const Icon = c.icon;
            const isActive = activeCategory === c.id;

            return (
              <button
                key={c.id}
                onClick={() => {
                  if (c.id === 'wangp' && FEATURE_FLAGS.wangpDatabase) {
                    setIsWangpModalOpen(true);
                  } else {
                    setActiveCategory(c.id);
                  }
                }}
                className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/30 border border-violet-400/40'
                    : 'border border-white/10 bg-[#0f111c]/90 text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${isActive ? 'text-white' : 'text-zinc-400'}`} />
                <span>{c.label}</span>
                <span
                  className={`ml-1 rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                    isActive ? 'bg-white/20 text-white' : 'bg-white/5 text-zinc-400 border border-white/10'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Toolbar : Search + Filter by variables + ViewMode Switcher */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0e101a] p-3">
          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher par titre, thème, mot-clé, modèle..."
              className="w-full rounded-xl border border-white/10 bg-black/40 pl-9 pr-8 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500 transition-colors"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-zinc-500 hover:text-white cursor-pointer"
                title="Effacer la recherche"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5">
            {/* Sub-Filters */}
            <div className="flex items-center gap-1 overflow-x-auto text-xs">
              <button
                onClick={() => setVariableFilter('all')}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  variableFilter === 'all'
                    ? 'bg-white/15 text-white font-bold'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                Tous ({prompts.length})
              </button>
              <button
                onClick={() => setVariableFilter('with-vars')}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer flex items-center gap-1 ${
                  variableFilter === 'with-vars'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <span>Variables [X]</span>
              </button>
              <button
                onClick={() => setVariableFilter('direct')}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  variableFilter === 'direct'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-bold'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                Prêts directs
              </button>
              <button
                onClick={() => setVariableFilter('custom')}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  variableFilter === 'custom'
                    ? 'bg-violet-500/20 text-violet-300 border border-violet-500/30 font-bold'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                Personnalisés
              </button>
            </div>

            {/* View Mode Switcher (Grid vs List) */}
            <div className="flex items-center rounded-xl bg-black/40 p-1 border border-white/10 shrink-0">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-white/20 text-white'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
                title="Vue Grille aérée"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-white/20 text-white'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
                title="Vue Liste compacte et ordonnée"
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Prompts Display (Empty, Grid, or List) */}
      {filteredPrompts.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-[#0e101a] p-12 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5 text-zinc-400">
            <Search className="h-6 w-6" />
          </div>
          <h4 className="text-base font-bold text-white">Aucun prompt ne correspond à vos critères</h4>
          <p className="text-xs text-zinc-400 max-w-sm mx-auto">
            Modifiez votre recherche ou réinitialisez les filtres de catégorie pour voir tous les prompts d'élite.
          </p>
          <button
            onClick={() => {
              setActiveCategory('all');
              setSearchQuery('');
              setVariableFilter('all');
            }}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold cursor-pointer transition-colors"
          >
            Réinitialiser les filtres
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        /* GRID VIEW */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPrompts.map((p) => {
            const vars = extractVariables(p.text);
            const theme = getCategoryTheme(p.cat);
            const CategoryIcon = theme.icon;

            return (
              <div
                key={p.id}
                className={`group flex flex-col h-full justify-between rounded-2xl border border-white/10 bg-[#0f111c]/95 p-4 sm:p-5 shadow-lg backdrop-blur-xl transition-all duration-200 ${theme.hoverBorder} hover:shadow-xl hover:shadow-violet-950/20`}
              >
                <div className="flex-1 flex flex-col space-y-3">
                  {/* Top Bar: Category Chip + Model + Actions */}
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${theme.badgeBg}`}
                    >
                      <CategoryIcon className="h-3 w-3" />
                      <span>{theme.label}</span>
                    </span>

                    <div className="flex items-center gap-1">
                      {p.isCustom && (
                        <button
                          onClick={() => onDeletePrompt(p.id)}
                          className="text-zinc-500 hover:text-red-400 p-1 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                          title="Supprimer ce prompt personnalisé"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => setPreviewPrompt(p)}
                        className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                        title="Aperçu complet du prompt"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Title */}
                  <h4
                    onClick={() => setPreviewPrompt(p)}
                    className="font-bold text-white text-sm leading-snug group-hover:text-violet-200 transition-colors cursor-pointer line-clamp-2"
                  >
                    {p.title}
                  </h4>

                  {/* Model tag and Variable count badge */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-mono text-zinc-400 bg-black/40 px-2 py-0.5 rounded-md border border-white/5">
                      🤖 {p.model}
                    </span>
                    {vars.length > 0 ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                        <span>⚡ {vars.length} variable{vars.length > 1 ? 's' : ''}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                        <span>✓ Prêt à l'emploi</span>
                      </span>
                    )}
                  </div>

                  {/* Formatted Text Preview */}
                  <div
                    onClick={() => setPreviewPrompt(p)}
                    className="rounded-xl border border-white/5 bg-black/50 p-3 hover:border-white/15 transition-all cursor-pointer"
                    title="Cliquer pour afficher le texte complet"
                  >
                    {renderHighlightedSnippet(p.text)}
                    <div className="mt-2 flex items-center justify-between text-[10px] text-zinc-500 pt-1.5 border-t border-white/5">
                      <span>Voir le prompt intégral</span>
                      <Eye className="h-3 w-3 text-zinc-400" />
                    </div>
                  </div>
                </div>

                {/* Footer Action Bar */}
                <div className="flex items-center justify-between gap-2 pt-3 mt-3 border-t border-white/10">
                  <button
                    onClick={() => handleCopy(p.text, p.id)}
                    className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-zinc-300 hover:bg-white/10 hover:text-white text-xs font-semibold transition-all cursor-pointer"
                    title="Copier le prompt brut"
                  >
                    {copiedId === p.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-400 font-bold">Copié !</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-zinc-400" />
                        <span>Copier</span>
                      </>
                    )}
                  </button>

                  {/* Inter-Tool Bridge for Audio / Video */}
                  {onNavigateTab && (p.cat === 'musique' || p.cat === 'video') && (
                    <button
                      onClick={() => {
                        handleCopy(p.text, p.id);
                        onNavigateTab(p.cat === 'musique' ? 'suno_audio' : 'video_viral');
                      }}
                      className="flex items-center gap-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-amber-300 hover:bg-amber-500/20 text-xs font-semibold transition-all cursor-pointer shrink-0"
                      title={p.cat === 'musique' ? "Copier et ouvrir dans Suno Audio & LTX" : "Copier et ouvrir dans l'Analyseur Vidéo"}
                    >
                      {p.cat === 'musique' ? <Music className="h-3.5 w-3.5" /> : <Film className="h-3.5 w-3.5" />}
                      <span className="hidden sm:inline">{p.cat === 'musique' ? 'Suno' : 'Vidéo'}</span>
                    </button>
                  )}

                  <button
                    onClick={() => {
                      if (vars.length > 0) {
                        handleOpenFillModal(p);
                      } else {
                        onSendToOrchestrator(p.text, p.model);
                      }
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3 py-1.5 font-bold text-white hover:from-violet-500 hover:to-indigo-500 active:scale-95 transition-all text-xs shadow-md shadow-violet-600/20 cursor-pointer"
                    title={
                      vars.length > 0
                        ? "Remplir les variables dynamiques et injecter"
                        : "Injecter directement dans l'Orchestrateur Chat"
                    }
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{vars.length > 0 ? `Remplir (${vars.length})` : 'Injecter'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* LIST VIEW (Compact & Orderly, strictly without superposition) */
        <div className="space-y-2.5">
          {filteredPrompts.map((p) => {
            const vars = extractVariables(p.text);
            const theme = getCategoryTheme(p.cat);
            const CategoryIcon = theme.icon;

            return (
              <div
                key={p.id}
                className={`group flex flex-col md:flex-row items-start md:items-center justify-between gap-3.5 rounded-2xl border border-white/10 bg-[#0f111c]/95 p-3.5 sm:p-4 shadow-lg backdrop-blur-xl transition-all duration-200 ${theme.hoverBorder}`}
              >
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <div className={`p-2 rounded-xl border shrink-0 ${theme.badgeBg}`}>
                    <CategoryIcon className="h-4 w-4" />
                  </div>
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4
                        onClick={() => setPreviewPrompt(p)}
                        className="font-bold text-white text-sm hover:text-violet-200 transition-colors cursor-pointer"
                      >
                        {p.title}
                      </h4>
                      <span className="text-[10px] font-mono text-zinc-400 bg-black/40 px-2 py-0.5 rounded border border-white/5 shrink-0">
                        🤖 {p.model}
                      </span>
                      {p.isCustom && (
                        <span className="text-[10px] font-bold text-violet-300 bg-violet-500/20 px-2 py-0.5 rounded border border-violet-500/30">
                          Custom
                        </span>
                      )}
                    </div>

                    {/* Variables chips preview */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {vars.length > 0 ? (
                        <>
                          <span className="text-[10px] font-bold text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                            ⚡ {vars.length} variable{vars.length > 1 ? 's' : ''} :
                          </span>
                          {vars.slice(0, 3).map((v) => (
                            <span
                              key={v}
                              className="text-[10px] font-mono text-amber-200/80 bg-black/40 px-1.5 py-0.5 rounded border border-amber-500/20 max-w-[160px] truncate"
                            >
                              [{v}]
                            </span>
                          ))}
                          {vars.length > 3 && (
                            <span className="text-[10px] text-zinc-500 font-mono">
                              +{vars.length - 3} autres
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-[10px] font-semibold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                          ✓ Prêt à l'emploi direct
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* List Action Buttons */}
                <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                  <button
                    onClick={() => setPreviewPrompt(p)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:text-white hover:bg-white/10 text-xs font-semibold transition-all cursor-pointer"
                    title="Aperçu complet"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Aperçu</span>
                  </button>

                  <button
                    onClick={() => handleCopy(p.text, p.id)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:text-white hover:bg-white/10 text-xs font-semibold transition-all cursor-pointer"
                    title="Copier le prompt"
                  >
                    {copiedId === p.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-400 font-bold">Copié</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-zinc-400" />
                        <span className="hidden sm:inline">Copier</span>
                      </>
                    )}
                  </button>

                  {/* Inter-Tool Bridge for Audio / Video */}
                  {onNavigateTab && (p.cat === 'musique' || p.cat === 'video') && (
                    <button
                      onClick={() => {
                        handleCopy(p.text, p.id);
                        onNavigateTab(p.cat === 'musique' ? 'suno_audio' : 'video_viral');
                      }}
                      className="flex items-center gap-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-amber-300 hover:bg-amber-500/20 text-xs font-semibold transition-all cursor-pointer shrink-0"
                      title={p.cat === 'musique' ? "Copier et ouvrir dans Suno Audio & LTX" : "Copier et ouvrir dans l'Analyseur Vidéo"}
                    >
                      {p.cat === 'musique' ? <Music className="h-3.5 w-3.5" /> : <Film className="h-3.5 w-3.5" />}
                      <span className="hidden sm:inline">{p.cat === 'musique' ? 'Suno' : 'Vidéo'}</span>
                    </button>
                  )}

                  <button
                    onClick={() => {
                      if (vars.length > 0) {
                        handleOpenFillModal(p);
                      } else {
                        onSendToOrchestrator(p.text, p.model);
                      }
                    }}
                    className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3.5 py-1.5 font-bold text-white hover:from-violet-500 hover:to-indigo-500 active:scale-95 transition-all text-xs shadow-md shadow-violet-600/20 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{vars.length > 0 ? `Remplir (${vars.length})` : 'Injecter'}</span>
                  </button>

                  {p.isCustom && (
                    <button
                      onClick={() => onDeletePrompt(p.id)}
                      className="text-zinc-500 hover:text-red-400 p-1.5 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                      title="Supprimer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Preview & Read Modal */}
      {previewPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5 backdrop-blur-md animate-in fade-in"
          onClick={() => setPreviewPrompt(null)}
        >
          <div
            className="w-full max-w-3xl rounded-3xl border border-white/20 bg-[#0f111c] p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold border ${
                      getCategoryTheme(previewPrompt.cat).badgeBg
                    }`}
                  >
                    {getCategoryTheme(previewPrompt.cat).label}
                  </span>
                  <span className="text-xs font-mono text-zinc-400 bg-white/5 px-2 py-0.5 rounded-md border border-white/10">
                    {previewPrompt.model}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white">{previewPrompt.title}</h3>
              </div>
              <button
                onClick={() => setPreviewPrompt(null)}
                className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Prompt Body */}
            <div className="flex-1 overflow-y-auto rounded-2xl border border-white/10 bg-black/50 p-4 text-xs font-mono text-zinc-200 whitespace-pre-wrap leading-relaxed">
              {previewPrompt.text}
            </div>

            {/* Modal Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
              <div className="text-xs text-zinc-400">
                {extractVariables(previewPrompt.text).length} variable(s) détectée(s)
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleCopy(previewPrompt.text, previewPrompt.id)}
                  className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copier le texte</span>
                </button>
                <button
                  onClick={() => {
                    const vars = extractVariables(previewPrompt.text);
                    const pr = previewPrompt;
                    setPreviewPrompt(null);
                    if (vars.length > 0) {
                      handleOpenFillModal(pr);
                    } else {
                      onSendToOrchestrator(pr.text, pr.model);
                    }
                  }}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:opacity-90 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>
                    {extractVariables(previewPrompt.text).length > 0
                      ? 'Remplir les variables'
                      : "Injecter dans l'Orchestrateur"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Variable Filling Modal */}
      {selectedPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-5 backdrop-blur-md animate-in fade-in"
          onClick={() => setSelectedPrompt(null)}
        >
          <div
            className="w-full max-w-2xl rounded-3xl border border-white/20 bg-[#111322] p-6 shadow-2xl space-y-4 max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-white/10 pb-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/30">
                    Configuration des Variables
                  </span>
                  <span className="text-[11px] text-zinc-400 font-mono">Modèle : {selectedPrompt.model}</span>
                </div>
                <h3 className="text-base font-bold text-white">{selectedPrompt.title}</h3>
              </div>
              <button
                onClick={() => setSelectedPrompt(null)}
                className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Variables Input Fields */}
            <div className="flex-1 overflow-y-auto space-y-3.5 pr-1">
              <p className="text-xs text-zinc-400">
                Renseignez les champs ci-dessous pour injecter dynamiquement vos informations dans le prompt structuré.
              </p>

              {getVisibleVariables(selectedPrompt).map((variableKey) => {
                const options = getVariableOptions(variableKey);
                return (
                  <div key={variableKey} className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-1.5">
                    <label className="text-xs font-bold text-amber-300 flex items-center gap-1 font-mono">
                      <span>[{variableKey}]</span>
                    </label>
                    {options ? (
                      <select
                        value={variableValues[variableKey] || options[0]}
                        onChange={(e) => setVariableValues({ ...variableValues, [variableKey]: e.target.value })}
                        className="w-full rounded-lg border border-white/15 bg-black/50 p-2.5 text-xs text-white focus:outline-none focus:border-amber-500 transition-colors cursor-pointer"
                      >
                        {options.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                      </select>
                    ) : (
                      <textarea
                        rows={2}
                        value={variableValues[variableKey] || ''}
                        onChange={(e) => setVariableValues({ ...variableValues, [variableKey]: e.target.value })}
                        placeholder={`Exemple pour ${variableKey}...`}
                        className="w-full rounded-lg border border-white/15 bg-black/50 p-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500 transition-colors"
                      />
                    )}
                  </div>
                );
              })}

              {/* Computed Live Result Preview */}
              <div className="rounded-xl border border-white/10 bg-black/40 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-zinc-300 flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Aperçu en direct du prompt généré :</span>
                  </label>
                  <button
                    onClick={() => {
                      const empty: Record<string, string> = {};
                      extractVariables(selectedPrompt.text).forEach((v) => {
                        const opts = getVariableOptions(v);
                        empty[v] = opts ? opts[0] : ''; // listes déroulantes : premier choix, pas vide
                      });
                      setVariableValues(empty);
                    }}
                    className="text-[11px] text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Vider les champs</span>
                  </button>
                </div>
                <div className="rounded-lg border border-white/5 bg-black/60 p-3 text-xs text-zinc-200 font-mono whitespace-pre-wrap max-h-36 overflow-y-auto leading-relaxed">
                  {getComputedPrompt(selectedPrompt)}
                </div>
              </div>
            </div>

            {/* Modal Bottom Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/10">
              <button
                onClick={() => {
                  handleCopy(getComputedPrompt(selectedPrompt), selectedPrompt.id);
                  setSelectedPrompt(null);
                }}
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copier le résultat</span>
              </button>
              <button
                onClick={() => {
                  onSendToOrchestrator(getComputedPrompt(selectedPrompt), selectedPrompt.model);
                  setSelectedPrompt(null);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:opacity-90 active:scale-95 transition-all cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Injecter dans l'Orchestrateur</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Custom Prompt Modal */}
      {showNewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-5 backdrop-blur-md animate-in fade-in"
          onClick={() => setShowNewModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-white/20 bg-[#12131f] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-violet-400" />
                <h3 className="text-base font-bold text-white">Créer un Nouveau Prompt</h3>
              </div>
              <button onClick={() => setShowNewModal(false)} className="text-zinc-400 hover:text-white p-1">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="font-semibold text-zinc-300 block mb-1">Titre du Prompt</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ex: Générateur de Hit Trap Melodic Suno AI"
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-zinc-300 block mb-1">Catégorie</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as PromptItem['cat'])}
                    className="w-full rounded-xl border border-white/15 bg-[#181a29] px-3 py-2 text-white focus:outline-none focus:border-violet-500"
                  >
                    <option value="musique">🎵 Musique IA (Suno / Udio)</option>
                    <option value="video">🎬 Vidéo IA (LTX / MiniMax)</option>
                    <option value="code">💻 Code &amp; Dev</option>
                    <option value="redaction">✍️ Rédaction &amp; Copy</option>
                    <option value="recherche">🔍 Recherche &amp; SWOT</option>
                    <option value="apprentissage">🎓 Apprentissage</option>
                    <option value="reflexion">🧠 Réflexion &amp; Stratégie</option>
                    <option value="creation">🎨 Créatif &amp; Visuel</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-zinc-300 block mb-1">Modèle Recommandé</label>
                  <input
                    type="text"
                    value={newModel}
                    onChange={(e) => setNewModel(e.target.value)}
                    placeholder="Ex: Gemini 3.7 Flash / Claude Sonnet"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-zinc-300 block mb-1">
                  Texte du Prompt (utilisez des crochets <code className="text-amber-300">[VARIABLES]</code> pour les champs dynamiques)
                </label>
                <textarea
                  rows={6}
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  placeholder={`Tu es un producteur expert. Compose un morceau sur le thème [THÈME] dans le style de [ARTISTE].
Règles :
[Verse 1]
...`}
                  className="w-full rounded-xl border border-white/15 bg-black/40 p-3 text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500 font-mono text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-white/10">
              <button
                onClick={() => setShowNewModal(false)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={handleCreatePrompt}
                disabled={!newTitle.trim() || !newText.trim()}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-40 shadow-lg shadow-violet-600/30 transition-all cursor-pointer"
              >
                Enregistrer le Prompt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wangp v12 Database Modal */}
      <React.Suspense fallback={<p role="status">Chargement de WanGP…</p>}>
      {FEATURE_FLAGS.wangpDatabase && isWangpModalOpen && <WanGpDatabaseModal
        isOpen={isWangpModalOpen}
        onClose={() => setIsWangpModalOpen(false)}
        onInjectPrompt={onSendToOrchestrator}
      />}
      </React.Suspense>
    </div>
  );
};
