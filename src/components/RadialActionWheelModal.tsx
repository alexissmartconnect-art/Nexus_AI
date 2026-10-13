import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Bot,
  Zap,
  Flame,
  BrainCircuit,
  FolderSearch,
  Mail,
  Presentation,
  KeyRound,
  Search,
  Sparkles,
  X,
  Code2,
  Cpu,
  Layers,
  FileText,
  Volume2,
  Wand2,
  Workflow,
  PieChart,
  Subtitles,
  Columns2,
  Boxes,
  Plug,
  Trophy,
  BookMarked,
  ExternalLink,
  Palette,
  Building2,
  GraduationCap,
  Music,
  Globe,
  ShieldCheck,
} from 'lucide-react';

interface RadialMenuModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (tab: string) => void;
  onOpenCommandPalette: () => void;
  activeTab: string;
  isAdmin?: boolean;
}

export const RadialActionWheelModal: React.FC<RadialMenuModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onOpenCommandPalette,
  activeTab,
  isAdmin = false,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'creative' | 'agents' | 'code' | 'productivity'>('all');
  const [filterQuery, setFilterQuery] = useState('');

  // Close on Escape
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const allStudios = [
    {
      id: 'orchestrator',
      label: 'Chat Multi-IA',
      desc: 'Catalogue OpenRouter unifié & multi-modèles',
      icon: Bot,
      color: 'from-violet-500 to-indigo-600',
      tag: 'Principal',
      category: 'creative',
    },
    {
      id: 'structured_prompt',
      label: 'Prompt Structuré',
      desc: 'Few-Shot Input/Output & Inférence en tableau',
      icon: Boxes,
      color: 'from-blue-500 to-indigo-600',
      tag: 'Few-Shot',
      category: 'code',
    },
    {
      id: 'suno_audio',
      label: 'Audio Suno & Clips LTX',
      desc: 'Anonymisation anti-copyright chunks.md & découpe 20s/30s',
      icon: Music,
      color: 'from-amber-500 to-orange-600',
      tag: 'Audio',
      category: 'creative',
    },
    {
      id: 'creative_studio',
      label: 'Studio Créatif',
      desc: 'Génération Images & Designs IA',
      icon: Palette,
      color: 'from-fuchsia-500 to-pink-600',
      tag: 'Créatif',
      category: 'creative',
    },
    {
      id: 'video_viral',
      label: 'Analyseur Vidéo',
      desc: 'Scoring viral TikTok / Reels / YouTube',
      icon: Flame,
      color: 'from-rose-500 to-orange-600',
      tag: 'Viral',
      category: 'creative',
    },
    {
      id: 'agent_autonomous',
      label: 'Agent Smith',
      desc: 'Boucle récursive & résolution multi-étapes',
      icon: BrainCircuit,
      color: 'from-cyan-500 to-blue-600',
      tag: 'Auto',
      category: 'agents',
    },
    {
      id: 'project_auditor',
      label: 'Usine Web & Studio Google AI',
      desc: 'Créer, cloner, auditer et coder en direct avec le MOA',
      icon: FolderSearch,
      color: 'from-amber-500 to-orange-600',
      tag: 'Studio',
      category: 'code',
    },
    {
      id: 'arena',
      label: 'Arène Multi-IA',
      desc: 'Comparatif aveugle 2 à 3 modèles simultanés',
      icon: Columns2,
      color: 'from-sky-500 to-blue-600',
      tag: 'Arena',
      category: 'productivity',
    },
    {
      id: 'prompts_notes',
      label: 'Prompts & Notes',
      desc: 'Bibliothèque de prompts et bloc-notes synchronisé',
      icon: BookMarked,
      color: 'from-emerald-500 to-teal-600',
      tag: 'Notes',
      category: 'productivity',
    },
    {
      id: 'skills_academy',
      label: 'Académie Compétences',
      desc: 'Fiches pratiques, guides de prompt & méthodes IA',
      icon: GraduationCap,
      color: 'from-amber-500 to-yellow-600',
      tag: 'Academy',
      category: 'productivity',
    },
    {
      id: 'budget',
      label: 'Devis, Factures & Budget',
      desc: 'Machine à cash : devis PDF clients & arbitrage des coûts',
      icon: PieChart,
      color: 'from-amber-500 to-orange-600',
      tag: 'Cash',
      category: 'productivity',
    },
    {
      id: 'browser_operator',
      label: 'Navigateur Autonome (Manus)',
      desc: 'Délégation web, formulaires & extraction en session locale',
      icon: Globe,
      color: 'from-sky-500 to-blue-600',
      tag: 'Manus',
      category: 'agents' as const,
    },
    {
      id: 'technical_audit',
      label: 'Audit Technique & Santé',
      desc: 'Diagnostic temps réel API, microservices & sécurité OWASP',
      icon: ShieldCheck,
      color: 'from-cyan-500 to-teal-600',
      tag: 'Audit',
      category: 'code' as const,
    },
    {
      id: 'api_vault',
      label: 'Coffre Clés API',
      desc: 'Gestion de vos clés personnelles privées & chiffrées',
      icon: KeyRound,
      color: 'from-purple-600 to-violet-700',
      tag: 'Sécurité',
      category: 'productivity' as const,
    },
    ...(isAdmin ? [
      {
        id: 'knowledge',
        label: 'Base LAPTEK (Admin)',
        desc: 'Base de connaissances officielle & tarifs',
        icon: Building2,
        color: 'from-amber-600 to-orange-700',
        tag: 'LAPTEK',
        category: 'productivity' as const,
      }
    ] : []),
  ];

  const filteredStudios = allStudios.filter((item) => {
    const matchesCategory = selectedCategory === 'all' || item.category === selectedCategory;
    const matchesQuery =
      filterQuery.trim() === '' ||
      item.label.toLowerCase().includes(filterQuery.toLowerCase()) ||
      item.desc.toLowerCase().includes(filterQuery.toLowerCase()) ||
      item.tag.toLowerCase().includes(filterQuery.toLowerCase());
    return matchesCategory && matchesQuery;
  });

  const handleSelect = (itemId: string, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    onClose();
    requestAnimationFrame(() => {
      if (itemId === 'cmd_search') {
        onOpenCommandPalette();
      } else {
        onNavigate(itemId);
      }
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2.5 sm:p-4 backdrop-blur-xl animate-in fade-in duration-150"
          onClick={onClose}
          id="radialActionModalBackdrop"
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 10 }}
            transition={{ duration: 0.15 }}
            className="relative flex w-full max-w-4xl max-h-[92vh] sm:max-h-[88vh] flex-col rounded-3xl border border-white/20 bg-[#0d0f1a] p-3.5 sm:p-6 shadow-2xl shadow-violet-950/50 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
            id="radialActionWheelModalCard"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3 sm:pb-4 mb-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-violet-600 to-amber-500 p-0.5 shadow-lg shadow-amber-500/20 shrink-0">
                  <div className="flex h-full w-full items-center justify-center rounded-[14px] bg-[#0f111e]">
                    <Zap className="h-5 w-5 text-amber-400 fill-amber-400/30" />
                  </div>
                </div>
                <div>
                  <h3 className="text-base sm:text-xl font-bold text-white font-['Plus_Jakarta_Sans'] flex items-center gap-2">
                    <span>Menu Raccourcis Studios</span>
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/30">
                      {allStudios.length} Outils
                    </span>
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-300 font-medium">
                    Accédez directement à tous les studios et interfaces d'IA
                  </p>
                </div>
              </div>

              <button
                onClick={onClose}
                className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/5 text-zinc-300 hover:bg-white/15 hover:text-white transition-colors shrink-0"
                title="Fermer"
                aria-label="Fermer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Quick Filter & Search Bar */}
            <div className="flex flex-col sm:flex-row gap-2.5 mb-3">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                <input
                  type="text"
                  placeholder="Rechercher un studio, module ou outil..."
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  className="w-full bg-white/[0.06] border border-white/15 rounded-xl pl-10 pr-4 py-2 sm:py-2 text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-violet-500"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
                {(
                  [
                    { id: 'all', label: 'Tous' },
                    { id: 'creative', label: 'Médias & Studios' },
                    { id: 'agents', label: 'Agents IA' },
                    { id: 'code', label: 'Code & MCP' },
                    { id: 'productivity', label: 'Productivité' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all ${
                      selectedCategory === cat.id
                        ? 'bg-violet-600 text-white shadow-md'
                        : 'bg-white/5 text-zinc-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Pie Matrix / Responsive Grid of Studios */}
            <div className="flex-1 overflow-y-auto pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
                {filteredStudios.map((item) => {
                  const Icon = item.icon;
                  const isCurrent =
                    activeTab === item.id ||
                    (item.id === 'creative_studio' && activeTab === 'image_studio') ||
                    (item.id === 'image_studio' && activeTab === 'creative_studio');
                  return (
                    <button
                      key={item.id}
                      onClick={(e) => handleSelect(item.id, e)}
                      className={`group relative flex items-center gap-3.5 sm:gap-3 rounded-2xl border p-3 sm:p-3.5 text-left transition-all active:scale-[0.98] min-h-[64px] ${
                        isCurrent
                          ? 'border-violet-500 bg-violet-600/25 text-white shadow-lg shadow-violet-500/20 ring-1 ring-violet-400'
                          : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:border-white/20 hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      {/* Icon */}
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr ${item.color} text-white shadow-md group-hover:scale-105 transition-transform`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0 pr-2">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-sm sm:text-base font-bold text-white truncate">
                            {item.label}
                          </span>
                          <span className="shrink-0 rounded-full border border-white/10 bg-black/40 px-2 py-0.5 text-xs font-bold text-zinc-300">
                            {item.tag}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-zinc-300 line-clamp-1 mt-0.5 leading-normal">
                          {item.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {filteredStudios.length === 0 && (
                <div className="text-center py-10 text-zinc-400 text-sm font-medium">
                  Aucun studio ne correspond à "{filterQuery}".
                </div>
              )}
            </div>

            {/* Quick Command Palette Trigger at bottom */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs sm:text-sm text-zinc-300">
              <button
                onClick={(e) => handleSelect('cmd_search', e)}
                className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-zinc-200 hover:border-violet-500/50 hover:bg-violet-500/15 hover:text-violet-200 transition-all font-semibold"
              >
                <Search className="h-4 w-4 text-violet-400" />
                <span>Ouvrir la palette globale (⌘K)</span>
              </button>

              <span className="text-xs text-zinc-400 font-mono hidden sm:inline">
                Raccourci : <strong>⌘K</strong> / <strong>Ctrl+K</strong>
              </span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
