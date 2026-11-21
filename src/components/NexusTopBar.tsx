import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Bot,
  ChevronDown,
  Code2,
  Coins,
  KeyRound,
  LayoutGrid,
  Lock,
  Loader2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Moon,
  Settings,
  Shield,
  Sparkles,
  StickyNote,
  Sun,
  Unlock,
  User,
  Film,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import { LaptekLogoIcon } from './LaptekLogoIcon';
import { ToolFeedback } from './tools/ToolFeedback';
import { useLaptekTheme } from '../context/LaptekThemeContext';
import { useTaskActivity } from '../context/TaskActivityContext';
import { ApiKeyRecord } from '../types';
import { SYSTEM_TOOLS_CATALOG } from '../lib/toolsCatalog';
import { describeToolError, ToolNavigation } from '../lib/toolLauncher';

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
  onOpenToolsHub?: () => void;
  isProcessing?: boolean;
  isImmersiveMode?: boolean;
  onToggleImmersiveMode?: () => void;
}

const navItemBase =
  'flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer';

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
  onOpenToolsHub,
  isProcessing: propIsProcessing,
  isImmersiveMode,
  onToggleImmersiveMode,
}) => {
  const { toggleTheme, isDark } = useLaptekTheme();
  const taskActivity = useTaskActivity();
  const isProcessing = propIsProcessing ?? taskActivity.isProcessing;
  const { primaryTask } = taskActivity;
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [isUtilityMenuOpen, setIsUtilityMenuOpen] = useState(false);
  const utilityMenuRef = useRef<HTMLDivElement>(null);
  const utilitySheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  useEffect(() => {
    if (!isUtilityMenuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (utilityMenuRef.current?.contains(target) || utilitySheetRef.current?.contains(target)) {
        return;
      }
      setIsUtilityMenuOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsUtilityMenuOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isUtilityMenuOpen]);

  const toggleFullscreen = async () => {
    setFullscreenError(null);
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
      setIsFullscreen(Boolean(document.fullscreenElement));
      onToggleImmersiveMode?.();
    } catch (cause) {
      setFullscreenError(`Plein écran indisponible : ${describeToolError(cause)}`);
    }
  };

  const activeKeysCount = apiKeys.filter((key) => Boolean(key.key?.trim())).length;
  const activeTool = SYSTEM_TOOLS_CATALOG.find((tool) => tool.target === activeTab);
  const isHomeActive = activeTab === 'home' || activeTab === 'orb';
  const isToolsActive = Boolean(activeTool) &&
    !['home', 'orb', 'orchestrator', 'project_auditor', 'api_vault', 'budget'].includes(activeTab);
  const ActiveToolIcon = isToolsActive && activeTool ? activeTool.icon : LayoutGrid;
  const isImmersiveActive = isFullscreen || Boolean(isImmersiveMode);

  const activeNavClass = isDark
    ? 'border-white/10 bg-white/10 text-white shadow-sm'
    : 'border-slate-300 bg-white text-slate-900 shadow-xs';
  const inactiveNavClass = isDark
    ? 'border-transparent text-zinc-400 hover:border-white/10 hover:bg-white/5 hover:text-white'
    : 'border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-100 hover:text-slate-900';
  const utilityButtonClass = isDark
    ? 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white'
    : 'border-slate-300 bg-white text-slate-700 shadow-xs hover:bg-slate-100';
  const menuItemClass = isDark
    ? 'text-zinc-200 hover:bg-white/5 hover:text-white'
    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950';

  const renderNavButton = (
    label: string,
    icon: React.ComponentType<{ className?: string }>,
    isActive: boolean,
    onClick: () => void,
    title?: string,
    accentClass = ''
  ) => {
    const Icon = icon;
    return (
      <button
        type="button"
        onClick={onClick}
        aria-current={isActive ? 'page' : undefined}
        title={title || label}
        className={`${navItemBase} ${isActive ? activeNavClass : inactiveNavClass}`}
      >
        <Icon className={`h-3.5 w-3.5 ${accentClass || (isActive ? 'text-cyan-400' : '')}`} />
        <span>{label}</span>
      </button>
    );
  };

  return (
    <header
      className={`sticky top-0 z-40 w-full border-b backdrop-blur-xl select-none transition-colors duration-200 pt-[env(safe-area-inset-top,0px)] ${
        isDark
          ? 'border-white/10 bg-[#090b11]/95 text-zinc-100'
          : 'border-slate-200 bg-white/95 text-slate-800 shadow-xs'
      }`}
    >
      <ToolFeedback error={fullscreenError} />
      <div className="mx-auto flex h-14 w-full items-center justify-between gap-2 px-3 sm:px-5 max-w-7xl">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onNavigateTab('home')}
          className="flex min-h-11 shrink-0 items-center gap-2 text-left group cursor-pointer"
          title="Aller à l’Orbe NEXUS"
        >
          <LaptekLogoIcon className="h-7 w-7 text-cyan-400 transition-transform group-hover:scale-105" />
          <span className={`font-bold text-sm tracking-tight font-mono ${isDark ? 'text-white' : 'text-slate-900'}`}>
            ORBFLUX
          </span>
        </button>

        {/* Desktop navigation: one concise route to each main area and one tools hub */}
        <div className="hidden lg:flex min-w-0 flex-1 items-center justify-center gap-2">
          <nav
            aria-label="Navigation principale"
            className={`flex items-center gap-1 rounded-2xl border p-1 ${
              isDark ? 'border-white/10 bg-black/30' : 'border-slate-200 bg-slate-100'
            }`}
          >
            {renderNavButton('Orbe', Sparkles, isHomeActive, () => onNavigateTab('home'), 'Accueil Orbe')}
            {renderNavButton('Chat', Bot, activeTab === 'orchestrator', () => onNavigateTab('orchestrator'), 'Chat multi-IA')}
            {renderNavButton('Web', Code2, activeTab === 'project_auditor', () => onNavigateTab('project_auditor'), 'Usine Web')}
            <button
              type="button"
              onClick={onOpenToolsHub}
              disabled={!onOpenToolsHub}
              aria-current={isToolsActive ? 'page' : undefined}
              title={isToolsActive && activeTool ? `Outil ouvert : ${activeTool.name}` : 'Explorer tous les studios et outils'}
              className={`${navItemBase} ${isToolsActive ? activeNavClass : inactiveNavClass} disabled:cursor-not-allowed disabled:opacity-50`}
            >
              <ActiveToolIcon className={`h-3.5 w-3.5 ${isToolsActive ? 'text-violet-400' : ''}`} />
              <span>Outils</span>
              <ChevronDown className="h-3 w-3 opacity-60" />
            </button>
            {renderNavButton(
              'Clés',
              KeyRound,
              activeTab === 'api_vault',
              () => onNavigateTab('api_vault'),
              activeKeysCount > 0 ? `Coffre API — ${activeKeysCount} clé(s) configurée(s)` : 'Ajouter vos clés API personnelles',
              activeTab === 'api_vault' ? 'text-amber-400' : ''
            )}
            {renderNavButton('Coûts', Coins, activeTab === 'budget', () => onNavigateTab('budget'), 'Consommation et coûts')}
          </nav>

          {isProcessing && (
            <button
              type="button"
              onClick={() => primaryTask?.tabId && onNavigateTab(primaryTask.tabId)}
              className="flex max-w-48 shrink-0 items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-[10px] font-medium text-cyan-300"
              title={`Tâche active : ${primaryTask?.label || 'Traitement en cours'}`}
            >
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              <span className="truncate">{primaryTask?.label || 'En cours…'}</span>
            </button>
          )}
        </div>

        {/* Utilities */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className={`flex h-11 w-11 lg:h-9 lg:w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${utilityButtonClass}`}
            title={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
            aria-label={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
            id="themeToggleBtn"
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-600" />}
          </button>

          <div className="relative" ref={utilityMenuRef}>
            <button
              type="button"
              onClick={() => setIsUtilityMenuOpen((open) => !open)}
              aria-label="Ouvrir les réglages et raccourcis"
              aria-haspopup="menu"
              aria-expanded={isUtilityMenuOpen}
              className={`flex h-11 w-11 lg:h-9 lg:w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${utilityButtonClass}`}
              title="Réglages et raccourcis"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {isUtilityMenuOpen && createPortal(
              <div ref={utilitySheetRef}>
              <button
                type="button"
                className="fixed inset-0 z-50 bg-black/50 lg:bg-transparent"
                aria-label="Fermer le menu"
                onClick={() => setIsUtilityMenuOpen(false)}
              />
              <div
                role="menu"
                aria-label="Réglages et raccourcis"
                className={`fixed z-[60] border p-2 shadow-2xl inset-x-0 bottom-0 w-full max-h-[85dvh] overflow-y-auto rounded-t-3xl rounded-b-none pb-[calc(1rem+env(safe-area-inset-bottom,0px))] lg:inset-auto lg:right-4 lg:top-[calc(var(--app-header-h)+0.35rem)] lg:bottom-auto lg:w-64 lg:rounded-2xl ${
                  isDark ? 'border-white/10 bg-[#11141d]/98 text-zinc-100' : 'border-slate-200 bg-white text-slate-900'
                }`}
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest('button')) setIsUtilityMenuOpen(false);
                }}
              >
                <div className="mx-auto mb-3 mt-1 h-1 w-10 rounded-full bg-white/20 lg:hidden" aria-hidden />
                <div className="lg:hidden">
                  <p className={`px-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] ${isDark ? 'text-zinc-500' : 'text-slate-400'}`}>
                    Espaces
                  </p>
                  <button type="button" role="menuitem" onClick={() => onNavigateTab('prompts_notes')} className={`flex w-full min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${menuItemClass}`}>
                    <StickyNote className="h-4 w-4 text-amber-300" />
                    <span className="flex-1 text-left">Notes</span>
                  </button>
                  <button type="button" role="menuitem" onClick={() => onNavigateTab('project_auditor')} className={`flex w-full min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${menuItemClass}`}>
                    <Code2 className="h-4 w-4 text-cyan-400" />
                    <span className="flex-1 text-left">Usine Web</span>
                  </button>
                  <button type="button" role="menuitem" onClick={() => onNavigateTab('creative_studio')} className={`flex w-full min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${menuItemClass}`}>
                    <Film className="h-4 w-4 text-violet-400" />
                    <span className="flex-1 text-left">Studio vidéo</span>
                  </button>
                  <div className={`my-1.5 border-t ${isDark ? 'border-white/10' : 'border-slate-200'}`} />
                </div>
                <p className={`px-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] ${isDark ? 'text-zinc-500' : 'text-slate-400'}`}>
                  Préférences
                </p>
                <button type="button" role="menuitem" onClick={toggleFullscreen} className={`flex w-full min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${menuItemClass}`}>
                  {isImmersiveActive ? <Minimize2 className="h-4 w-4 text-cyan-400" /> : <Maximize2 className="h-4 w-4 text-cyan-400" />}
                  <span className="flex-1 text-left">{isImmersiveActive ? 'Quitter le plein écran' : 'Mode plein écran'}</span>
                </button>
                <button type="button" role="menuitem" onClick={onOpenSettings} className={`flex w-full min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${menuItemClass}`}>
                  <Settings className="h-4 w-4 text-violet-400" />
                  <span className="flex-1 text-left">Paramètres</span>
                </button>
                {onOpenCloudDiagnostic && (
                  <button type="button" role="menuitem" onClick={onOpenCloudDiagnostic} className={`flex w-full min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${menuItemClass}`}>
                    <Activity className="h-4 w-4 text-cyan-400" />
                    <span className="flex-1 text-left">Diagnostic cloud</span>
                  </button>
                )}

                <div className={`my-1.5 border-t ${isDark ? 'border-white/10' : 'border-slate-200'}`} />
                <p className={`px-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] ${isDark ? 'text-zinc-500' : 'text-slate-400'}`}>
                  Sécurité
                </p>
                <button type="button" role="menuitem" onClick={onToggleVaultLock} className={`flex w-full min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${menuItemClass}`}>
                  {isVaultLocked ? <Lock className="h-4 w-4 text-amber-400" /> : <Unlock className="h-4 w-4 text-emerald-400" />}
                  <span className="flex-1 text-left">{isVaultLocked ? 'Déverrouiller le coffre' : 'Verrouiller le coffre'}</span>
                  <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${isVaultLocked ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
                    {isVaultLocked ? 'Verrouillé' : 'Ouvert'}
                  </span>
                </button>
                <button type="button" role="menuitem" onClick={() => onNavigateTab('api_vault')} className={`flex w-full min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${menuItemClass}`}>
                  <KeyRound className="h-4 w-4 text-amber-400" />
                  <span className="flex-1 text-left">Gérer mes clés API</span>
                  <span className={`text-[10px] ${isDark ? 'text-zinc-500' : 'text-slate-400'}`}>{activeKeysCount}</span>
                </button>
                {isAdmin && onOpenAdminModal && (
                  <button type="button" role="menuitem" onClick={onOpenAdminModal} className={`flex w-full min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${menuItemClass}`}>
                    <Shield className="h-4 w-4 text-amber-400" />
                    <span className="flex-1 text-left">Administration</span>
                  </button>
                )}
              </div>
              </div>,
              document.body
            )}
          </div>

          <button
            type="button"
            onClick={onOpenAuthModal}
            disabled={!onOpenAuthModal}
            className={`flex h-11 min-w-11 lg:h-9 items-center justify-center gap-1.5 rounded-xl border px-2 sm:px-2.5 transition-colors cursor-pointer disabled:opacity-50 ${utilityButtonClass}`}
            title={currentUser ? currentUser.email || 'Compte connecté' : 'Se connecter'}
            aria-label={currentUser ? `Compte connecté : ${currentUser.displayName || currentUser.email || 'utilisateur'}` : 'Se connecter'}
          >
            {currentUser?.photoURL ? (
              <img
                src={currentUser.photoURL}
                alt=""
                className="h-5 w-5 rounded-full border border-white/20 object-cover"
              />
            ) : (
              <User className="h-4 w-4 text-cyan-500 dark:text-cyan-400" />
            )}
            <span className="hidden xl:inline max-w-24 truncate text-xs font-semibold">
              {currentUser ? currentUser.displayName || 'Mon compte' : 'Connexion'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
