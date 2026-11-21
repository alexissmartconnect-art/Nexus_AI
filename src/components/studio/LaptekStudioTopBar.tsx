import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  Sliders,
  Sun,
  Moon,
  Bot,
  Table,
  FolderSearch,
  Music,
  BookMarked,
  KeyRound,
  User,
  Settings,
  HelpCircle,
  Menu,
  ChevronDown,
  Layers,
  Crown,
  Lock,
  Unlock,
  Shield,
  Search,
  Columns2,
  BrainCircuit,
  Palette,
  Flame,
  PieChart,
  GraduationCap,
  Activity,
  Globe,
  Loader2,
  ScanEye,
  Users,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { User as FirebaseUser } from 'firebase/auth';
import { useTaskActivity } from '../../context/TaskActivityContext';
import { ApiKeyRecord, Profile } from '../../types';
import { UserSubscriptionData, isUserAdmin } from '../../types/subscription';
import { LaptekLogoIcon } from '../LaptekLogoIcon';
import { useLaptekTheme } from '../../context/LaptekThemeContext';
import { MASTER_MODELS_CATALOG } from '../../lib/pricing';
import { StudioParametersState } from './LaptekStudioParameterDrawer';

interface LaptekStudioTopBarProps {
  activeTab: string;
  onNavigateTab: (tab: string) => void;
  studioParams: StudioParametersState;
  onToggleParamsDrawer: () => void;
  isParamsDrawerOpen: boolean;
  onToggleSidebar: () => void;
  isSidebarOpen: boolean;
  currentProfile: Profile;
  onOpenProfileModal: () => void;
  isVaultLocked: boolean;
  onToggleVaultLock: () => void;
  onOpenCommandPalette: () => void;
  currentUser?: FirebaseUser | null;
  onOpenAuthModal?: () => void;
  onOpenSettings: () => void;
  onOpenUsageGuide?: () => void;
  onOpenJarvis?: () => void;
  apiKeys: ApiKeyRecord[];
}

export const LaptekStudioTopBar: React.FC<LaptekStudioTopBarProps> = ({
  activeTab,
  onNavigateTab,
  studioParams,
  onToggleParamsDrawer,
  isParamsDrawerOpen,
  onToggleSidebar,
  isSidebarOpen,
  currentProfile,
  onOpenProfileModal,
  isVaultLocked,
  onToggleVaultLock,
  onOpenCommandPalette,
  currentUser,
  onOpenAuthModal,
  onOpenSettings,
  onOpenUsageGuide,
  onOpenJarvis,
  apiKeys,
}) => {
  const { theme, toggleTheme, isDark } = useLaptekTheme();
  const { isProcessing, primaryTask } = useTaskActivity();
  const [isAdvancedMenuOpen, setIsAdvancedMenuOpen] = useState(false);
  const advancedMenuRef = useRef<HTMLDivElement>(null);

  // Close dropdown on click outside & on Escape key
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (advancedMenuRef.current && !advancedMenuRef.current.contains(event.target as Node)) {
        setIsAdvancedMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsAdvancedMenuOpen(false);
      }
    };

    if (isAdvancedMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAdvancedMenuOpen]);

  const activeModelSpec = MASTER_MODELS_CATALOG.find((m) => m.id === studioParams.modelId);
  const activeKeysCount = apiKeys.filter((k) => k.key && k.key.trim().length > 0).length;

  const isAdvancedActive = [
    'structured_prompt',
    'arena',
    'agent_autonomous',
    'creative_studio',
    'video_viral',
    'budget',
    'dossier_renseignement',
  ].includes(activeTab);

  return (
    <header
      className={`sticky top-0 z-40 w-full border-b transition-colors duration-150 ${
        isDark
          ? 'border-white/10 bg-[#0d1017]/90 text-slate-100 backdrop-blur-md'
          : 'border-slate-200 bg-white/95 text-slate-900 backdrop-blur-md shadow-xs'
      }`}
    >
      <div className="mx-auto flex h-14 w-full items-center justify-between px-3 sm:px-4">
        {/* Left Side: Sidebar Toggle + Brand */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            className={`rounded-lg p-2 transition-colors cursor-pointer ${
              isDark
                ? 'text-slate-400 hover:bg-white/10 hover:text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
            title="Basculer le menu latéral Studio"
          >
            <Menu className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('orb')}
            className="flex items-center gap-2.5 text-left focus:outline-none group cursor-pointer"
            title="Laptek Nexus IA — Orbe Vocal & Hub Multi-IA"
          >
            <div className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/40 bg-gradient-to-tr from-cyan-600/30 via-indigo-500/20 to-cyan-400/30 p-1 shadow-sm transition-all group-hover:scale-105">
              <LaptekLogoIcon className="h-full w-full" glowOnHover={true} />
            </div>

            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="font-bold tracking-tight font-['Plus_Jakarta_Sans'] text-sm sm:text-base transition-colors group-hover:text-cyan-400">
                  Nexus AI
                </span>
                <span className="hidden sm:inline px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  ORB 3D
                </span>
              </div>
            </div>
          </button>
        </div>

        {/* Center: Clean Core Pillars Navigation (Orb, Chat, Multi-IA Arena, Token Economy, API Vault) */}
        <nav className="hidden lg:flex items-center gap-1">
          {/* 1. Orbe Vocal Accueil */}
          <button
            onClick={() => onNavigateTab('home')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'home' || activeTab === 'orb'
                ? isDark
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-xs'
                  : 'bg-cyan-600 text-white font-bold shadow-xs'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-white/5'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
            title="Accueil Orbe Holographique 3D & Entrée Vocale"
          >
            <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
            <span>Accueil</span>
          </button>

          {/* 2. Chat Studio Connecté */}
          <button
            onClick={() => onNavigateTab('orchestrator')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'orchestrator'
                ? isDark
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-xs'
                  : 'bg-amber-500 text-white font-bold shadow-xs'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-white/5'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
            title="Chat Studio Multi-IA & Orchestration"
          >
            <Bot className="h-3.5 w-3.5 text-amber-400" />
            <span>Chat Connecté</span>
          </button>

          {/* 3. Multi-IA Collaboration & Arène */}
          <button
            onClick={() => onNavigateTab('arena')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'arena'
                ? isDark
                  ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40 shadow-xs'
                  : 'bg-violet-600 text-white font-bold shadow-xs'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-white/5'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
            title="Arène & Collaboration Multi-Modèles (Agnes, Gemini, Claude, Mistral)"
          >
            <Columns2 className="h-3.5 w-3.5 text-violet-400" />
            <span>Multi-IA &amp; Arène</span>
          </button>

          {/* 4. Économie de Tokens & Budget */}
          <button
            onClick={() => onNavigateTab('budget')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'budget'
                ? isDark
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-xs'
                  : 'bg-emerald-600 text-white font-bold shadow-xs'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-white/5'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
            title="Gestion des Tokens, Cache Sémantique & Économies"
          >
            <PieChart className="h-3.5 w-3.5 text-emerald-400" />
            <span>Économie Tokens</span>
          </button>

          {/* 5. Coffre & Gestion APIs */}
          <button
            onClick={() => onNavigateTab('api_vault')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'api_vault'
                ? isDark
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-xs'
                  : 'bg-amber-500 text-white font-bold shadow-xs'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-white/5'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
            title="Gestion des clés API (Agnes, Gemini, OpenRouter, Mistral...)"
          >
            <KeyRound className="h-3.5 w-3.5 text-amber-400" />
            <span>Gestion APIs</span>
          </button>

          {/* Plus Avancé Dropdown (Few-Shot, Agents, Vidéo, Prompts) */}
          <div className="relative" ref={advancedMenuRef}>
            <button
              onClick={() => setIsAdvancedMenuOpen((prev) => !prev)}
              aria-expanded={isAdvancedMenuOpen}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                isAdvancedActive
                  ? isDark
                    ? 'bg-white/10 text-white border border-white/20 shadow-xs'
                    : 'bg-slate-200 text-slate-900 font-bold shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white hover:bg-white/5'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Layers className="h-3.5 w-3.5 text-zinc-400" />
              <span>Plus</span>
              <ChevronDown
                className={`h-3 w-3 transition-transform duration-200 ${
                  isAdvancedMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {/* Dropdown Box */}
            {isAdvancedMenuOpen && (
              <div
                className={`absolute left-0 top-full mt-1.5 z-50 w-64 rounded-xl border p-1.5 shadow-2xl transition-all animate-in fade-in-50 zoom-in-95 ${
                  isDark ? 'border-white/10 bg-[#141824] text-slate-100' : 'border-slate-200 bg-white text-slate-900'
                }`}
              >
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-white/5 mb-1">
                  Ingénierie &amp; Outils Spécialisés
                </div>

                <button
                  onClick={() => {
                    onNavigateTab('structured_prompt');
                    setIsAdvancedMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'structured_prompt'
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-amber-50 text-amber-900'
                      : isDark
                      ? 'hover:bg-white/5 text-slate-200'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <Table className="h-4 w-4 text-orange-400 shrink-0" />
                  <div className="text-left">
                    <span className="block font-medium">Prompt Structuré</span>
                    <span className="text-[10px] text-slate-400">Par exemples : entrée → sortie, puis essai en direct</span>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onNavigateTab('arena');
                    setIsAdvancedMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'arena'
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-amber-50 text-amber-900'
                      : isDark
                      ? 'hover:bg-white/5 text-slate-200'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <Columns2 className="h-4 w-4 text-cyan-400 shrink-0" />
                  <div className="text-left">
                    <span className="block font-medium">Arène Multi-IA</span>
                    <span className="text-[10px] text-slate-400">Comparatif direct 2 à 3 modèles</span>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onNavigateTab('agent_autonomous');
                    setIsAdvancedMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'agent_autonomous'
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-amber-50 text-amber-900'
                      : isDark
                      ? 'hover:bg-white/5 text-slate-200'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <BrainCircuit className="h-4 w-4 text-emerald-400 shrink-0" />
                  <div className="text-left">
                    <span className="block font-medium">Agent Smith Autonome</span>
                    <span className="text-[10px] text-slate-400">Résolution d'objectifs multi-étapes</span>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onNavigateTab('browser_operator');
                    setIsAdvancedMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'browser_operator'
                      ? isDark
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'bg-cyan-50 text-cyan-900'
                      : isDark
                      ? 'hover:bg-white/5 text-slate-200'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <Globe className="h-4 w-4 text-cyan-400 shrink-0" />
                  <div className="text-left">
                    <span className="block font-medium flex items-center gap-1.5">
                      <span>Navigateur Chromium</span>
                      <span className="rounded bg-cyan-500/20 border border-cyan-500/40 px-1 py-0.2 text-[9px] text-cyan-300 font-bold">Nouveau</span>
                    </span>
                    <span className="text-[10px] text-slate-400">Recherche, clics &amp; missions Agent Smith dans un vrai Chromium</span>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onNavigateTab('creative_studio');
                    setIsAdvancedMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'creative_studio'
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-amber-50 text-amber-900'
                      : isDark
                      ? 'hover:bg-white/5 text-slate-200'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <Palette className="h-4 w-4 text-pink-400 shrink-0" />
                  <div className="text-left">
                    <span className="block font-medium">Studio créatif</span>
                    <span className="text-[10px] text-slate-400">Génération d'images &amp; GenSpark</span>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onNavigateTab('skills_academy');
                    setIsAdvancedMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'skills_academy'
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-amber-50 text-amber-900'
                      : isDark
                      ? 'hover:bg-white/5 text-slate-200'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <GraduationCap className="h-4 w-4 text-yellow-400 shrink-0" />
                  <div className="text-left">
                    <span className="block font-medium">Mes méthodes IA</span>
                    <span className="text-[10px] text-slate-400">Tes consignes réutilisables</span>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onNavigateTab('dossier_renseignement');
                    setIsAdvancedMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'dossier_renseignement'
                      ? isDark
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'bg-cyan-50 text-cyan-900'
                      : isDark
                      ? 'hover:bg-white/5 text-slate-200'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <ScanEye className="h-4 w-4 text-cyan-400 shrink-0" />
                  <div className="text-left">
                    <span className="block font-medium">Dossier Renseignement</span>
                    <span className="text-[10px] text-slate-400">Fiche biométrique, profil analytique &amp; voix off</span>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onNavigateTab('video_viral');
                    setIsAdvancedMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'video_viral'
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-amber-50 text-amber-900'
                      : isDark
                      ? 'hover:bg-white/5 text-slate-200'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <Flame className="h-4 w-4 text-rose-400 shrink-0" />
                  <div className="text-left">
                    <span className="block font-medium">Analyseur Vidéo Viral</span>
                    <span className="text-[10px] text-slate-400">Diagnostic de rétention &amp; hooks</span>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onNavigateTab('budget');
                    setIsAdvancedMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'budget'
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-amber-50 text-amber-900'
                      : isDark
                      ? 'hover:bg-white/5 text-slate-200'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <PieChart className="h-4 w-4 text-amber-400 shrink-0" />
                  <div className="text-left">
                    <span className="block font-medium">Factures, Devis &amp; Budget</span>
                    <span className="text-[10px] text-slate-400">Machine à cash &amp; rentabilité API</span>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onNavigateTab('technical_audit');
                    setIsAdvancedMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'technical_audit'
                      ? isDark
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-emerald-50 text-emerald-900'
                      : isDark
                      ? 'hover:bg-white/5 text-slate-200'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <Activity className="h-4 w-4 text-emerald-400 shrink-0" />
                  <div className="text-left">
                    <span className="block font-medium">Audit Technique &amp; Santé</span>
                    <span className="text-[10px] text-slate-400">Diagnostic API, microservices &amp; pannes</span>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Active Processing Indicator */}
          <AnimatePresence>
            {isProcessing && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/40 px-2 py-1 text-xs text-cyan-200 shadow-sm shadow-cyan-500/10"
                title={`Traitement en cours : ${primaryTask?.label || 'Tâche active'}`}
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-400" />
                </span>
                <Loader2 className="h-3 w-3 animate-spin text-cyan-300" />
                <span className="hidden xl:inline font-mono text-[11px] truncate max-w-[130px]">
                  {primaryTask?.label || 'Traitement en cours...'}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </nav>

        {/* Right Side Controls: Jarvis Voice Orb + Model Badge + Theme Switcher + Params Drawer + Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* J.A.R.V.I.S. Interactive Voice Orb Trigger */}
          <button
            type="button"
            onClick={onOpenJarvis}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-gradient-to-r from-cyan-950/60 to-blue-950/40 px-2.5 py-1 text-xs font-extrabold text-cyan-300 shadow-sm shadow-cyan-500/20 hover:bg-cyan-500/20 hover:border-cyan-400 hover:shadow-cyan-500/40 transition-all cursor-pointer group active:scale-95"
            title="Ouvrir l'Assistant Vocal J.A.R.V.I.S. avec Orbe Holographique Parlante"
            id="openJarvisVoiceTopBtn"
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
            </span>
            <Bot className="h-3.5 w-3.5 text-cyan-400 group-hover:animate-pulse" />
            <span className="hidden sm:inline tracking-wider uppercase font-mono">JARVIS</span>
          </button>

          {/* Bibliothèque de personnages — Dossier Renseignement */}
          <button
            type="button"
            onClick={() => onNavigateTab('dossier_renseignement')}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-extrabold transition-all cursor-pointer group active:scale-95 ${
              activeTab === 'dossier_renseignement'
                ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200 shadow-sm shadow-cyan-500/30'
                : isDark
                  ? 'border-cyan-500/30 bg-cyan-950/30 text-cyan-300/90 hover:border-cyan-400 hover:text-cyan-200'
                  : 'border-cyan-600/40 bg-cyan-50 text-cyan-800 hover:bg-cyan-100'
            }`}
            title="Bibliothèque de personnages — Dossier Renseignement (Alt+J)"
            id="openDossierRenseignementTopBtn"
          >
            <Users className="h-3.5 w-3.5" />
            <ScanEye className="hidden lg:inline h-3.5 w-3.5 opacity-70" />
            <span className="hidden md:inline tracking-wide">Personnages</span>
          </button>

          {/* Active Model Pill */}
          <button
            onClick={onToggleParamsDrawer}
            className={`hidden sm:flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
              isDark
                ? 'border-white/10 bg-[#141824] text-slate-200 hover:border-amber-400/60'
                : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
            }`}
            title={`Modèle actif : ${activeModelSpec?.label || studioParams.modelId} (Cliquez pour modifier les hyperparamètres)`}
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span className="max-w-[90px] md:max-w-[130px] lg:max-w-[170px] truncate">
              {activeModelSpec?.label || studioParams.modelId}
            </span>
          </button>

          {/* Bouton Sombre / Style Blanc */}
          <button
            type="button"
            onClick={toggleTheme}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition-all cursor-pointer shadow-xs ${
              isDark
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:border-amber-400'
                : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200 hover:border-slate-400'
            }`}
            title={isDark ? 'Passer en Style Blanc (Google Studio Light)' : 'Passer en Style Sombre (Google Studio Dark)'}
            id="themeToggleStudioBtn"
          >
            {isDark ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400" />
                <span className="hidden sm:inline">Style Blanc</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-slate-700" />
                <span className="hidden sm:inline">Style Sombre</span>
              </>
            )}
          </button>

          {/* Quick Parameters Drawer Toggle */}
          <button
            onClick={onToggleParamsDrawer}
            className={`rounded-lg p-2 transition-all cursor-pointer ${
              isParamsDrawerOpen
                ? 'bg-amber-500 text-slate-950 font-bold shadow-md'
                : isDark
                ? 'text-slate-300 hover:bg-white/10'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
            title="Afficher/Masquer les paramètres Studio (Modèle, Température, Top P, Top K)"
          >
            <Sliders className="h-4 w-4" />
          </button>

          {/* Vault Key Indicator */}
          <button
            onClick={() => onNavigateTab('api_vault')}
            className={`hidden md:flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium cursor-pointer transition-all ${
              activeKeysCount > 0
                ? isDark
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                  : 'border-emerald-400 bg-emerald-50 text-emerald-700'
                : isDark
                ? 'border-white/10 bg-white/5 text-slate-400'
                : 'border-slate-200 bg-slate-100 text-slate-600'
            }`}
            title="Coffre des clés API multi-fournisseurs"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>{activeKeysCount} Clé{activeKeysCount > 1 ? 's' : ''}</span>
          </button>

          {/* Command Palette trigger */}
          <button
            onClick={onOpenCommandPalette}
            className={`hidden xl:flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs text-slate-400 transition-colors ${
              isDark ? 'border-white/10 bg-white/5 hover:text-white' : 'border-slate-300 bg-slate-100 hover:text-slate-900'
            }`}
            title="Recherche & Palette de commandes (⌘K)"
          >
            <Search className="h-3 w-3" />
            <kbd className="text-[10px] font-mono">⌘K</kbd>
          </button>

          {/* Settings */}
          <button
            onClick={onOpenSettings}
            className={`rounded-lg p-2 transition-colors cursor-pointer ${
              isDark ? 'text-slate-400 hover:bg-white/10 hover:text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
            title="Paramètres de l'application"
          >
            <Settings className="h-4 w-4" />
          </button>

          {/* User Profile */}
          <button
            onClick={currentUser ? onOpenProfileModal : onOpenAuthModal}
            className={`flex items-center gap-1.5 rounded-lg border p-1 sm:px-2 sm:py-1 text-xs font-semibold transition-all cursor-pointer ${
              currentUser
                ? isDark
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  : 'border-amber-400 bg-amber-50 text-amber-800'
                : isDark
                ? 'border-white/10 bg-white/5 text-slate-300'
                : 'border-slate-200 bg-slate-100 text-slate-700'
            }`}
          >
            {currentUser?.photoURL ? (
              <img src={currentUser.photoURL} alt="Avatar" className="h-5 w-5 rounded-full object-cover" />
            ) : (
              <User className="h-4 w-4 text-amber-400" />
            )}
            <span className="hidden sm:inline max-w-[80px] lg:max-w-[120px] truncate" title={currentUser?.displayName || currentProfile.name}>
              {currentUser?.displayName || currentProfile.name}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
