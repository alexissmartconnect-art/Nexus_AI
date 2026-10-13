import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  Bot,
  Table,
  FolderSearch,
  Music,
  Palette,
  BookMarked,
  BrainCircuit,
  GraduationCap,
  Flame,
  Columns2,
  PieChart,
  KeyRound,
  Activity,
  HelpCircle,
  Sun,
  Moon,
  ChevronDown,
  X,
  PanelLeftClose,
  Globe,
  Settings,
  Code2,
} from 'lucide-react';
import { useLaptekTheme } from '../../context/LaptekThemeContext';
import { LaptekLogoIcon } from '../LaptekLogoIcon';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  description?: string;
}

interface LaptekStudioNavigationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: string;
  onNavigateTab: (tab: string) => void;
  onOpenSettings: () => void;
  onOpenUsageGuide?: () => void;
}

export const LaptekStudioNavigationDrawer: React.FC<LaptekStudioNavigationDrawerProps> = ({
  isOpen,
  onClose,
  activeTab,
  onNavigateTab,
  onOpenSettings,
  onOpenUsageGuide,
}) => {
  const { theme, toggleTheme, isDark } = useLaptekTheme();
  const [isNewPromptMenuOpen, setIsNewPromptMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close on Escape key or click outside
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isNewPromptMenuOpen) {
          setIsNewPromptMenuOpen(false);
        } else {
          onClose();
        }
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isNewPromptMenuOpen, onClose]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsNewPromptMenuOpen(false);
      }
    };
    if (isNewPromptMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isNewPromptMenuOpen]);

  const mainPromptItems: NavItem[] = [
    { id: 'orchestrator', label: 'Chat Multi-IA', icon: Bot, badge: 'Multi-IA' },
  ];

  const appItems: NavItem[] = [
    {
      id: 'project_auditor',
      label: 'Apps / Usine Web 360',
      icon: FolderSearch,
      badge: 'Studio Apps',
      description: 'Visualiseur Live, Cloneur, Bac à sable & Export ZIP',
    },
    {
      id: 'suno_audio',
      label: 'Audio Suno & Découpe LTX',
      icon: Music,
      badge: 'Suno / LTX',
      description: 'Anonymisation anti-copyright et découpe pour clips',
    },
    {
      id: 'prompts_notes',
      label: 'Bibliothèque de Prompts & Vidéo',
      icon: BookMarked,
      badge: 'Templates',
      description: 'Générateurs LTX-2, Hailuo H3, Krea 2 et prompts Suno',
    },
    {
      id: 'creative_studio',
      label: 'Studio Graphique & Médias',
      icon: Palette,
      badge: 'Visuels',
      description: 'Images IA, GenSpark docs et assets',
    },
  ];

  const advancedEngineeringItems: NavItem[] = [
    { id: 'structured_prompt', label: 'Prompt Structuré (Few-Shot)', icon: Table, badge: 'Few-Shot' },
    { id: 'arena', label: 'Arène Multi-IA', icon: Columns2, badge: 'Comparatif' },
    { id: 'agent_autonomous', label: 'Agent Smith Autonome', icon: BrainCircuit, badge: 'Agent' },
    {
      id: 'browser_operator',
      label: 'Navigateur Autonome (Manus)',
      icon: Globe,
      badge: 'Manus',
      description: 'Délégation automatique, formulaires & extraction via session locale',
    },
    { id: 'video_viral', label: 'Analyseur Vidéo Viral', icon: Flame, badge: 'Social' },
    { id: 'skills_academy', label: 'Académie des Compétences', icon: GraduationCap, badge: 'Savoirs' },
    { id: 'budget', label: 'Factures, Devis & Budget', icon: PieChart, badge: 'Cash' },
  ];

  const settingsItems: NavItem[] = [
    { id: 'api_vault', label: 'Coffre des Clés API', icon: KeyRound, badge: 'Multi-API' },
    {
      id: 'technical_audit',
      label: 'Audit Technique & Santé',
      icon: Activity,
      badge: 'Live',
      description: 'Diagnostic temps réel API, microservices & ruptures',
    },
    {
      id: 'settings',
      label: 'Paramètres & Profils',
      icon: Settings,
      badge: 'Système',
      description: 'Configuration globale, profils et gestion de session',
    },
  ];

  const handleSelectTab = (id: string) => {
    if (id === 'settings') {
      onOpenSettings();
    } else {
      onNavigateTab(id);
    }
    if (window.innerWidth < 1024) {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop for mobile */}
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs lg:hidden"
      />

      {/* Drawer Panel */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r transition-all duration-200 shadow-2xl ${
          isDark
            ? 'border-white/10 bg-[#0e1218] text-slate-100'
            : 'border-slate-200 bg-white text-slate-900 shadow-xl'
        }`}
      >
        {/* Drawer Header with Project Branding */}
        <div
          className={`flex h-14 items-center justify-between border-b px-4 ${
            isDark ? 'border-white/10 bg-[#121620]' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/40 bg-gradient-to-tr from-cyan-600/30 to-indigo-500/30 p-1">
              <LaptekLogoIcon className="h-full w-full" glowOnHover={true} />
            </div>
            <div>
              <span className="font-bold tracking-tight text-sm font-['Plus_Jakarta_Sans'] text-white">
                Laptek Nexus IA
              </span>
              <p className="text-[10px] text-cyan-400">Cockpit Holographique &amp; Studio Multi-IA</p>
            </div>
          </div>

          <button
            onClick={onClose}
            title="Fermer le menu latéral"
            className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
              isDark ? 'text-slate-400 hover:bg-white/10 hover:text-white' : 'text-slate-500 hover:bg-slate-200'
            }`}
          >
            <PanelLeftClose className="h-4 w-4 hidden lg:block" />
            <X className="h-4 w-4 lg:hidden" />
          </button>
        </div>

        {/* Action Button: + New Prompt Dropdown */}
        <div className="p-3">
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setIsNewPromptMenuOpen((prev) => !prev)}
              aria-expanded={isNewPromptMenuOpen}
              className="flex w-full items-center justify-between rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20 hover:brightness-110 transition-all cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Plus className="h-4 w-4 stroke-[2.5]" />
                <span>Nouveau Prompt</span>
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  isNewPromptMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {/* Dropdown Menu */}
            {isNewPromptMenuOpen && (
              <div
                className={`absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border p-1.5 shadow-xl transition-all ${
                  isDark ? 'border-white/10 bg-[#161b27]' : 'border-slate-300 bg-white'
                }`}
              >
                <button
                  onClick={() => {
                    handleSelectTab('orchestrator');
                    setIsNewPromptMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    isDark ? 'text-slate-200 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Bot className="h-4 w-4 text-amber-400" />
                  <div className="text-left">
                    <span className="block font-bold">Chat</span>
                    <span className="text-[10px] text-slate-400">Discussion interactive multi-modèles</span>
                  </div>
                </button>

                <button
                  onClick={() => {
                    handleSelectTab('project_auditor');
                    setIsNewPromptMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    isDark ? 'text-slate-200 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Code2 className="h-4 w-4 text-emerald-400" />
                  <div className="text-left">
                    <span className="block font-bold">Nouveau Site Web (Usine 360°)</span>
                    <span className="text-[10px] text-slate-400">React 19, Cloneur &amp; Export Hostinger</span>
                  </div>
                </button>

                <button
                  onClick={() => {
                    handleSelectTab('structured_prompt');
                    setIsNewPromptMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    isDark ? 'text-slate-200 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Table className="h-4 w-4 text-orange-400" />
                  <div className="text-left">
                    <span className="block font-bold">Prompt Structuré</span>
                    <span className="text-[10px] text-slate-400">Exemples Few-Shot (Input ➔ Output)</span>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Navigation Categories */}
        <div className="flex-1 overflow-y-auto px-2 space-y-4 text-xs">
          {/* Section 1: Chat Principal */}
          <div className="space-y-1">
            <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Espace Principal
            </span>
            {mainPromptItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleSelectTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 transition-all cursor-pointer ${
                    isActive
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30'
                        : 'bg-amber-500 text-white font-bold shadow-xs'
                      : isDark
                      ? 'text-slate-300 hover:bg-white/5 hover:text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-amber-400" />
                    <span>{item.label}</span>
                  </div>
                  {item.badge && (
                    <span
                      className={`rounded px-1.5 py-0.2 text-[9px] font-bold ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : isDark
                          ? 'bg-white/10 text-slate-400'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Section 2: Apps & Builder (Google Studio Apps Hub) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between px-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Apps &amp; Usines Créatives
              </span>
              <span className="text-[9px] text-amber-400 font-bold font-mono">/apps</span>
            </div>
            {appItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleSelectTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 transition-all cursor-pointer ${
                    isActive
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30'
                        : 'bg-amber-500 text-white font-bold shadow-xs'
                      : isDark
                      ? 'text-slate-300 hover:bg-white/5 hover:text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Icon className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                  {item.badge && (
                    <span
                      className={`rounded px-1.5 py-0.2 text-[9px] font-bold shrink-0 ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : isDark
                          ? 'bg-white/10 text-slate-400'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Section 3: Ingénierie & Outils Avancés (Few-Shot, Arène, Agent, etc.) */}
          <div className="space-y-1">
            <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Ingénierie &amp; Outils Avancés
            </span>
            {advancedEngineeringItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleSelectTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 transition-all cursor-pointer ${
                    isActive
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30'
                        : 'bg-amber-500 text-white font-bold shadow-xs'
                      : isDark
                      ? 'text-slate-300 hover:bg-white/5 hover:text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Icon className="h-4 w-4 text-indigo-400 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                  {item.badge && (
                    <span
                      className={`rounded px-1.5 py-0.2 text-[9px] font-bold shrink-0 ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : isDark
                          ? 'bg-white/10 text-slate-400'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Section 4: Settings & Vault */}
          <div className="space-y-1">
            <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Sécurité &amp; Clés
            </span>
            {settingsItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleSelectTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 transition-all cursor-pointer ${
                    isActive
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30'
                        : 'bg-amber-500 text-white font-bold shadow-xs'
                      : isDark
                      ? 'text-slate-300 hover:bg-white/5 hover:text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-amber-400" />
                    <span>{item.label}</span>
                  </div>
                  {item.badge && (
                    <span
                      className={`rounded px-1.5 py-0.2 text-[9px] font-bold ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : isDark
                          ? 'bg-white/10 text-slate-400'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Drawer Footer with Dark/Light Toggle & Quick Support */}
        <div
          className={`border-t p-3 space-y-2 ${
            isDark ? 'border-white/10 bg-[#121620]' : 'border-slate-200 bg-slate-50'
          }`}
        >
          {/* Theme Toggle in Drawer */}
          <button
            onClick={toggleTheme}
            className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
              isDark
                ? 'border-white/10 bg-white/5 text-slate-300 hover:border-amber-400 hover:text-amber-300'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center gap-2">
              {isDark ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" />
              )}
              <span>{isDark ? 'Passer en Style Blanc' : 'Passer en Style Sombre'}</span>
            </div>
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase font-mono">
              {theme}
            </span>
          </button>

          {/* Guide & Support button */}
          {onOpenUsageGuide && (
            <button
              onClick={() => {
                onOpenUsageGuide();
                onClose();
              }}
              className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                isDark ? 'text-slate-400 hover:bg-white/5 hover:text-white' : 'text-slate-600 hover:bg-slate-200'
              }`}
            >
              <HelpCircle className="h-4 w-4 text-cyan-400" />
              <span>Guide &amp; Chat Support</span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
};
