import { AiAtlasView } from './components/AiAtlasView';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { migrateLegacySkillsStorage } from './lib/skillsStorage';
import { motion, AnimatePresence } from 'motion/react';
import { CommandPalette } from './components/CommandPalette';











import { ProfileModal } from './components/ProfileModal';
import { ChangelogBlogModal } from './components/ChangelogBlogModal';
import { MemoryManagerModal } from './components/MemoryManagerModal';
import { LandingPageView } from './components/LandingPageView';
import { upsertConversation } from './lib/conversationFallback';
import { AuthModal } from './components/AuthModal';
import { LegalTermsModal, LegalTabId } from './components/LegalTermsModal';
import { AccountDeletionModal } from './components/AccountDeletionModal';
import { SubscriptionPaywall } from './components/SubscriptionPaywall';
import { AdminSubscriptionModal } from './components/AdminSubscriptionModal';
import { SettingsModal } from './components/SettingsModal';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { UsageGuideChatModal } from './components/UsageGuideChatModal';
import { NexusVoiceOrbScreen } from './components/NexusVoiceOrbScreen';
import { AudioTranscriberModal } from './components/AudioTranscriberModal';
import { EnterpriseKnowledgeModal } from './components/EnterpriseKnowledgeModal';
import { OriginalToolsHubModal } from './components/OriginalToolsHubModal';


import { LaptekMobileBottomBar } from './components/studio/LaptekMobileBottomBar';
import {
  LaptekStudioParameterDrawer,
  StudioParametersState,
  DEFAULT_STUDIO_PARAMETERS,
} from './components/studio/LaptekStudioParameterDrawer';


import { NexusTopBar } from './components/NexusTopBar';
import { NexusOrbHomeView } from './components/NexusOrbHomeView';
import { TokenEconomyView } from './components/TokenEconomyView';
import { loadPricingCatalog } from './lib/usePricingCatalog';
import { CloudSessionDiagnosticModal } from './components/CloudSessionDiagnosticModal';
import { LaptekLogoIcon } from './components/LaptekLogoIcon';
import { getOrchestratorLeadModel, getStoredApiKeysFromStorage } from './lib/pricing';
import { useLaptekTheme } from './context/LaptekThemeContext';
import { resolveGlobalToolShortcut } from './lib/toolKeyboard';
import { useToolLauncher } from './hooks/useToolLauncher';
import { ToolFeedback } from './components/tools/ToolFeedback';
import McpConfirmHost from './components/McpConfirmHost';
import { onAuthStateChanged, User } from 'firebase/auth';
import { migrateLocalDataToNewUid } from './lib/uidMigration';
import {
  auth,
  checkRedirectAuthResult,
  saveUserDataToCloud,
  saveUserApiKeysToCloud,
  loadUserDataFromCloudChecked,
  loadUserApiKeysFromCloud,
  saveConversationToCloud,
  deleteConversationFromCloud,
  loadConversationsFromCloud,
  testCloudSessionConnection,
  getUserSubscription,
} from './lib/firebase';
import { isUserAdmin, UserSubscriptionData } from './types/subscription';
import { startVisualViewportSync } from './lib/visualViewportInset';

import {
  type CloudSyncStatus,
  type Tombstones,
  type PromptWithTime,
  hydrateWorkspace,
  mergeNotes,
  mergeCustomPrompts,
  migrateLegacyNotesPrompts,
  purgeLegacyNotesPrompts,
  readLocalWorkspace,
  recordDeletions,
  withDefaultPrompts,
  normalizeCustomPrompts,
  mergeTombstones,
  writeLocalTombstones,
  notesTombstonesKey,
  promptsTombstonesKey,
  statusFromSave,
  syncStatusMessage,
  classifyCloudLoadError,
  makeDefaultNote,
  ensureDefaultNote,
} from './lib/workspaceSync';
import { mergeConversationSources } from './lib/cloudLayout';
import { conversationsScope, readAllLocalConversations, writeConversationsIfHydrated } from './lib/conversationStorage';
import { addTextToNotes, type AddToNotesOutcome } from './lib/chatShortcuts';
import { Bot, Loader2, Scale, ShieldCheck, Lock, HelpCircle, Sparkles, BookMarked, Columns2 } from 'lucide-react';
import {
  Conversation,
  ApiKeyRecord,
  ExpenseRecord,
  ExpenseUsage,
  NoteItem,
  PromptItem,
  Profile,
} from './types';
import {
  DEFAULT_PROFILES,
  DEFAULT_PROMPTS,
  INITIAL_API_KEYS,
} from './data/defaultData';

// Clef de stockage localStorage strictement isolée par UID utilisateur
// Empêche strictement tout partage de clés API ou de session entre différents comptes
import {
  ACTIVE_USER_UID_STORAGE_KEY,
  getUserStorageKey,
  getUserApiKeyStorageKey,
  shouldClearGuestSessionOnUnauth,
} from './lib/userStorageKeys';
import {
  applyAccountSettingsToRuntime,
  clearRuntimeAccountMirror,
  collectRuntimeAccountSettings,
  isPlaceholderSecret,
  loadAccountStateFromServer,
  loadLocalAccountSettings,
  normalizeAndMergeApiKeys,
  persistUserApiKeysEverywhere,
  syncAccountStateToServer,
  upsertApiKeyRecord,
} from './lib/accountState';
import { clearCache } from './lib/semanticCache';

/* ------------------------------------------------------------------
 * VUES D'ONGLET CHARGÉES À LA DEMANDE
 * Chaque vue de studio (et ses dépendances lourdes : three, jspdf,
 * pptxgenjs, html2canvas, @google/genai…) quitte le chunk d'entrée pour
 * être téléchargée à la première ouverture de l'onglet. Le Hub (Alt + O),
 * la palette (Ctrl + K) restent statiques : les
 * raccourcis doivent répondre instantanément.
 * ------------------------------------------------------------------ */
const OrchestratorView = React.lazy(() => import('./components/OrchestratorView').then((m) => ({ default: m.OrchestratorView })));
const ArenaView = React.lazy(() => import('./components/ArenaView').then((m) => ({ default: m.ArenaView })));
const AutonomousAgentView = React.lazy(() => import('./components/AutonomousAgentView').then((m) => ({ default: m.AutonomousAgentView })));
const ManusBrowserOperatorView = React.lazy(() => import('./components/ManusBrowserOperatorView').then((m) => ({ default: m.ManusBrowserOperatorView })));
const ProjectAuditorView = React.lazy(() => import('./components/ProjectAuditorView').then((m) => ({ default: m.ProjectAuditorView })));
const CreativeStudioView = React.lazy(() => import('./components/CreativeStudioView').then((m) => ({ default: m.CreativeStudioView })));
const HoloSpinStudioView = React.lazy(() => import('./components/HoloSpinStudioView').then((m) => ({ default: m.HoloSpinStudioView })));
const VideoViralAnalyzerView = React.lazy(() => import('./components/VideoViralAnalyzerView').then((m) => ({ default: m.VideoViralAnalyzerView })));
const DossierRenseignementView = React.lazy(() => import('./components/DossierRenseignementView').then((m) => ({ default: m.DossierRenseignementView })));
const WildCard3DView = React.lazy(() => import('./components/wildcard/WildCard3DView').then((m) => ({ default: m.WildCard3DView })));
const PhotoAlbumView = React.lazy(() => import('./components/PhotoAlbumView').then((m) => ({ default: m.PhotoAlbumView })));
const ConnectorsView = React.lazy(() => import('./components/ConnectorsView').then((m) => ({ default: m.ConnectorsView })));
const ApiVaultView = React.lazy(() => import('./components/ApiVaultView').then((m) => ({ default: m.ApiVaultView })));
const BudgetAnalyticsView = React.lazy(() => import('./components/BudgetAnalyticsView').then((m) => ({ default: m.BudgetAnalyticsView })));
const PromptLibraryView = React.lazy(() => import('./components/PromptLibraryView').then((m) => ({ default: m.PromptLibraryView })));
const NotesView = React.lazy(() => import('./components/NotesView').then((m) => ({ default: m.NotesView })));
const SkillsAcademyView = React.lazy(() => import('./components/SkillsAcademyView').then((m) => ({ default: m.SkillsAcademyView })));
const TechnicalAuditView = React.lazy(() => import('./components/TechnicalAuditView').then((m) => ({ default: m.TechnicalAuditView })));
const GoogleStudioStructuredPromptView = React.lazy(() => import('./components/studio/GoogleStudioStructuredPromptView').then((m) => ({ default: m.GoogleStudioStructuredPromptView })));
const SunoAudioLtxStudioView = React.lazy(() => import('./components/audioStudio/SunoAudioLtxStudioView').then((m) => ({ default: m.SunoAudioLtxStudioView })));

/** Emplateur discret affiché pendant le téléchargement d'un studio. */
const StudioChunkLoader: React.FC = () => (
  <div className="flex h-full min-h-[320px] w-full items-center justify-center gap-3 p-8 text-center">
    <span className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
    <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-500">Chargement du studio…</span>
  </div>
);

export { getUserStorageKey, getUserApiKeyStorageKey };

export default function App() {
  const { isDark, toggleTheme } = useLaptekTheme();
  useEffect(() => startVisualViewportSync(), []);
  const [activeTab, setActiveTab] = useState<string>('home');
  const [isStudioParamsOpen, setIsStudioParamsOpen] = useState<boolean>(false);
  const [studioParams, setStudioParams] = useState<StudioParametersState>(() => {
    try {
      const saved = localStorage.getItem('laptek_studio_params');
      return saved ? JSON.parse(saved) : DEFAULT_STUDIO_PARAMETERS;
    } catch {
      return DEFAULT_STUDIO_PARAMETERS;
    }
  });

  const handleUpdateStudioParams = useCallback((updates: Partial<StudioParametersState>) => {
    setStudioParams((prev) => {
      const next = { ...prev, ...updates };
      try {
        localStorage.setItem('laptek_studio_params', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isUsageGuideOpen, setIsUsageGuideOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isChangelogOpen, setIsChangelogOpen] = useState(false);
  const [isMemoryOpen, setIsMemoryOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isLegalModalOpen, setIsLegalModalOpen] = useState(false);
  const [isAccountDeletionOpen, setIsAccountDeletionOpen] = useState(false);
  const [isKnowledgeModalOpen, setIsKnowledgeModalOpen] = useState(false);
  const [isJarvisVoiceOpen, setIsJarvisVoiceOpen] = useState(false);
  const [isTranscriberOpen, setIsTranscriberOpen] = useState(false);
  const [isToolsHubOpen, setIsToolsHubOpen] = useState(false);
  const [isCloudDiagnosticOpen, setIsCloudDiagnosticOpen] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalTabId>('cgu');
  const [isPasscodeVerified, setIsPasscodeVerified] = useState<boolean>(() => {
    try {
      return (
        sessionStorage.getItem('laptek_passcode_verified') === 'true' ||
        localStorage.getItem('laptek_passcode_verified') === 'true'
      );
    } catch {
      return false;
    }
  });
  const [isImmersiveMode, setIsImmersiveMode] = useState<boolean>(() => {
    try {
      return Boolean(document.fullscreenElement);
    } catch {
      return false;
    }
  });

  // Retour d'une connexion MCP par compte (OAuth) : ouvrir la page Connecteurs, qui affiche le résultat.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('mcp_oauth')) setActiveTab('connecteurs');
  }, []);

  useEffect(() => {
    const handleFullscreen = () => {
      setIsImmersiveMode(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreen);
    return () => document.removeEventListener('fullscreenchange', handleFullscreen);
  }, []);
  const [isVaultLocked, setIsVaultLocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cockpit_vault_locked') === 'true';
    } catch {
      return false;
    }
  });
  const handleToggleVaultLock = () => {
    setIsVaultLocked((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cockpit_vault_locked', String(next));
      } catch {}
      return next;
    });
  };
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [userSubscription, setUserSubscription] = useState<UserSubscriptionData | null>(null);
  const [isAdminSubModalOpen, setIsAdminSubModalOpen] = useState<boolean>(false);
  const [isSubscriptionLoading, setIsSubscriptionLoading] = useState<boolean>(false);
  const isCloudDataLoadedRef = useRef<boolean>(false);
  const hydratedAccountKeyRef = useRef<string | null>(null);
  // Clé locale de conversations déjà relue : aucune écriture avant (sinon l'écran de chargement écrase l'historique).
  const conversationsHydratedKeyRef = useRef<string | null>(conversationsScope(null));
  // Synchro cloud notes/prompts : statut affiché, tombstones de suppression, jeton anti-course entre comptes
  const [cloudSync, setCloudSync] = useState<CloudSyncStatus>({ kind: 'loading' });
  // Bannière de synchro masquée par l'utilisateur (jusqu'au prochain changement de statut).
  const [cloudBannerDismissed, setCloudBannerDismissed] = useState<string | null>(null);
  const notesTombstonesRef = useRef<Tombstones>({});
  const promptsTombstonesRef = useRef<Tombstones>({});
  const prevNotesRef = useRef<{ uid: string; items: NoteItem[] } | null>(null);
  const prevPromptsRef = useRef<{ uid: string; items: PromptItem[] } | null>(null);
  const authRunRef = useRef<number>(0);
  const authHadUserRef = useRef<boolean>(false);
  const retryCloudLoadRef = useRef<(() => void) | null>(null);

  // Load and refresh user subscription status
  const refreshSubscription = useCallback(async (user: User) => {
    if (!user) return;
    setIsSubscriptionLoading(true);
    try {
      const sub = await getUserSubscription(user.uid, user.email);
      if (sub) {
        setUserSubscription(sub);
      } else if (isUserAdmin(user.email)) {
        setUserSubscription({
          userId: user.uid,
          email: user.email || '',
          displayName: user.displayName || 'Administrateur',
          photoURL: user.photoURL || '',
          status: 'active',
          planName: 'Admin Illimité',
          validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          createdAt: new Date().toISOString(),
        });
      } else {
        setUserSubscription(null);
      }
    } catch (err) {
      console.warn('Erreur chargement abonnement:', err);
    } finally {
      setIsSubscriptionLoading(false);
    }
  }, []);

  const [navigationError, setNavigationError] = useState<string | null>(null);

  // Centralized tab normalization & navigation handler
  const handleNavigateTab = useCallback((rawTab: string) => {
    setNavigationError(null);
    if (!rawTab) {
      setNavigationError('Navigation impossible : destination vide.');
      return false;
    }
    if (rawTab === 'live' || rawTab === 'preview') {
      setActiveTab('orchestrator');
      setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('cockpit_inject_prompt', {
            detail: { openLivePreview: true },
          })
        );
      }, 50);
      return;
    }
    const tabMap: Record<string, string> = {
      // Immersive Orb Home View
      home: 'home',
      accueil: 'home',
      orb: 'home',
      voice: 'home',

      // Chat Studio & Orchestrator
      ai_atlas: 'ai_atlas',
      atlas: 'ai_atlas',
      chat: 'orchestrator',
      orchestrator: 'orchestrator',

      // Web Factory & Project Auditor
      project_auditor: 'project_auditor',
      web_factory: 'project_auditor',
      web_builder: 'project_auditor',
      web_clone: 'project_auditor',
      clone: 'project_auditor',
      cloner: 'project_auditor',
      code_interpreter: 'project_auditor',
      sandbox: 'project_auditor',

      // Studio Visuel & Images
      creative_studio: 'creative_studio',
      image_studio: 'creative_studio',
      document_studio: 'creative_studio',
      studio_creatif: 'creative_studio',
      holospin: 'holospin',
      holospin_3d: 'holospin',
      'holospin-3d': 'holospin',
      photo_album: 'photo_album',
      album_photo: 'photo_album',
      album_3d: 'photo_album',

      // Audio Suno & LTX
      suno_audio: 'suno_audio',
      audio_studio: 'suno_audio',
      suno: 'suno_audio',
      music_studio: 'suno_audio',
      ltx: 'suno_audio',

      // Agent Smith Autonome
      agent_autonomous: 'agent_autonomous',
      autonomous_agent: 'agent_autonomous',
      agent: 'agent_autonomous',

      // Navigateur Autonome (Manus)
      browser_operator: 'browser_operator',
      manus: 'browser_operator',
      web_operator: 'browser_operator',

      // Analyseur Vidéo Viral
      video_viral: 'video_viral',
      viral_analyzer: 'video_viral',
      video_studio: 'video_viral',

      // Dossier Renseignement
      dossier_renseignement: 'dossier_renseignement',
      dossier: 'dossier_renseignement',
      renseignement: 'dossier_renseignement',

      // Wild Card 3D
      wildcard: 'wildcard',
      wild_card: 'wildcard',
      wildcard3d: 'wildcard',

      // Prompt Structuré Few-Shot
      structured_prompt: 'structured_prompt',
      prompt_studio: 'structured_prompt',
      few_shot: 'structured_prompt',

      // Académie des Compétences & Audit
      skills_academy: 'skills_academy',
      academy: 'skills_academy',
      technical_audit: 'technical_audit',
      audit: 'technical_audit',

      // Arène Multi-IA
      arena: 'arena',
      team: 'arena',
      arene: 'arena',

      // Coffre API
      keys: 'api_vault',
      vault: 'api_vault',
      api_vault: 'api_vault',

      // Connecteurs (GitHub, MCP)
      connecteurs: 'connecteurs',
      connectors: 'connecteurs',
      mcp: 'connecteurs',

      // Budget & Tokens
      budget: 'budget',
      tokens: 'budget',
      token: 'budget',
      analytics: 'budget',

      // Bibliothèque de Prompts & Notes
      prompts: 'prompts_notes',
      notes: 'prompts_notes',
      prompts_notes: 'prompts_notes',
    };

    // Sub-tab specific actions for Prompts & Notes
    if (rawTab === 'notes') {
      setPromptsNotesSubTab('notes');
      setActiveTab('prompts_notes');
      return;
    }
    if (rawTab === 'prompts') {
      setPromptsNotesSubTab('prompts');
      setActiveTab('prompts_notes');
      return;
    }

    // Modal triggers & tools
    if (rawTab === 'transcriber' || rawTab === 'transcribe_audio' || rawTab === 'audio_transcriber') {
      setIsTranscriberOpen(true);
      return;
    }
    if (rawTab === 'orb_voice' || rawTab === 'live_orb' || rawTab === 'jarvis' || rawTab === 'voice_orb') {
      setIsJarvisVoiceOpen(true);
      return;
    }
    if (rawTab === 'tools_hub' || rawTab === 'tools' || rawTab === 'hub') {
      setIsCommandPaletteOpen(false);
      setIsToolsHubOpen(true);
      return;
    }
    if (rawTab === 'settings') {
      setIsSettingsOpen(true);
      return;
    }
    if (rawTab === 'profile' || rawTab === 'compte') {
      setIsProfileModalOpen(true);
      return;
    }
    if (rawTab === 'memory') {
      setIsMemoryOpen(true);
      return;
    }
    if (rawTab === 'changelog') {
      setIsChangelogOpen(true);
      return;
    }
    if (rawTab === 'cloud_diagnostic' || rawTab === 'diagnostic') {
      setIsCloudDiagnosticOpen(true);
      return;
    }
    if (rawTab === 'usage_guide' || rawTab === 'guide' || rawTab === 'help') {
      setIsUsageGuideOpen(true);
      return;
    }
    if (rawTab === 'command_palette' || rawTab === 'palette') {
      setIsToolsHubOpen(false);
      setIsCommandPaletteOpen(true);
      return;
    }
    if (rawTab === 'auth' || rawTab === 'login') {
      setIsAuthModalOpen(true);
      return;
    }
    if (rawTab === 'cgu' || rawTab === 'privacy' || rawTab === 'security' || rawTab === 'mentions') {
      handleOpenLegal(rawTab as LegalTabId);
      return;
    }
    if (rawTab === 'admin_subscriptions' || rawTab === 'admin') {
      if (isUserAdmin(currentUser?.email)) {
        setIsAdminSubModalOpen(true);
        return;
      }
      setNavigationError('Navigation refusée : droits administrateur requis.');
      return false;
    }
    if (rawTab === 'knowledge' || rawTab === 'enterprise' || rawTab === 'laptek') {
      if (isUserAdmin(currentUser?.email)) {
        setIsKnowledgeModalOpen(true);
        return;
      }
      setNavigationError('Navigation refusée : droits administrateur requis.');
      return false;
    }

    if (Object.hasOwn(tabMap, rawTab)) {
      setActiveTab(tabMap[rawTab]);
      return;
    }

    setNavigationError(`Navigation impossible : destination inconnue « ${rawTab} ».`);
    return false;
  }, [currentUser]);

  const closeToolMenus = useCallback(() => {
    setIsCommandPaletteOpen(false);
    setIsToolsHubOpen(false);
  }, []);
  const catalogLauncher = useToolLauncher({
    onNavigate: handleNavigateTab,
    onOpenJarvis: () => setIsJarvisVoiceOpen(true),
    onOpenTranscriber: () => setIsTranscriberOpen(true),
  }, closeToolMenus);

  // Un seul menu de lancement à la fois, aucune interception pendant la saisie.
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      const shortcut = resolveGlobalToolShortcut(e);
      if (!shortcut) return;
      e.preventDefault();
      e.stopPropagation();
      if (shortcut.kind === 'tool') {
        void catalogLauncher.launch(shortcut.toolId);
      } else if (shortcut.kind === 'theme') {
        toggleTheme();
      } else if (shortcut.kind === 'palette') {
        setIsCommandPaletteOpen((prev) => !prev);
        setIsToolsHubOpen(false);
      } else if (shortcut.kind === 'hub') {
        setIsToolsHubOpen((prev) => !prev);
        setIsCommandPaletteOpen(false);
      }
    };

    const handleOpenCommandPaletteEvent = () => {
      console.log('%c✨ [Event] cockpit_open_command_palette reçu', 'color: #10b981;');
      closeToolMenus();
      setIsCommandPaletteOpen(true);
    };

    const handleOpenToolsHubEvent = () => {
      console.log('%c⚡ [Event] cockpit_open_tools_hub reçu', 'color: #8b5cf6;');
      closeToolMenus();
      setIsToolsHubOpen(true);
    };

    const handleNavigateTabEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ tab: string }>;
      const targetTab = customEvent.detail?.tab;
      if (targetTab) {
        console.log('%c🚀 [Event] cockpit_navigate_tab reçu:', 'color: #06b6d4; font-weight: bold;', targetTab);
        handleNavigateTab(targetTab);
      }
    };

    window.addEventListener('keydown', handleGlobalShortcuts, { capture: true });
    window.addEventListener('cockpit_open_command_palette', handleOpenCommandPaletteEvent);
    window.addEventListener('cockpit_open_tools_hub', handleOpenToolsHubEvent);
    window.addEventListener('cockpit_navigate_tab', handleNavigateTabEvent);

    return () => {
      window.removeEventListener('keydown', handleGlobalShortcuts, { capture: true });
      window.removeEventListener('cockpit_open_command_palette', handleOpenCommandPaletteEvent);
      window.removeEventListener('cockpit_open_tools_hub', handleOpenToolsHubEvent);
      window.removeEventListener('cockpit_navigate_tab', handleNavigateTabEvent);
    };
  }, [toggleTheme, catalogLauncher.launch, closeToolMenus, handleNavigateTab]);

  // Profiles State
  const [profiles, setProfiles] = useState<Profile[]>(() => {
    try {
      const saved = localStorage.getItem('cockpit_profiles');
      return saved ? JSON.parse(saved) : DEFAULT_PROFILES;
    } catch {
      return DEFAULT_PROFILES;
    }
  });

  const [currentProfile, setCurrentProfile] = useState<Profile>(
    () => profiles[0] || DEFAULT_PROFILES[0]
  );

  // Key prefix for strict per-user and per-profile isolation
  const getStorageKey = useCallback(
    (key: string) => {
      const uid = currentUser?.uid;
      if (!uid) return `cockpit_session_unauth_${key}`;
      return `cockpit_usr_${uid}_${currentProfile.id}_${key}`;
    },
    [currentUser?.uid, currentProfile.id]
  );

  // Conversations State
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    try {
      const saved = localStorage.getItem(getStorageKey('conversations'));
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [
      {
        id: 'conv_default',
        title: 'Session Principale',
        messages: [],
        model: 'gemini-3.8-flash',
        created: new Date().toISOString(),
        profileId: currentProfile.id,
      },
    ];
  });
  const [activeConvId, setActiveConvId] = useState<string>(
    conversations[0]?.id || 'conv_default'
  );

  // API Keys State - Strictement persistant & conservé dans le navigateur jusqu'à suppression manuelle
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>(() => {
    try {
      const lastActiveUid =
        localStorage.getItem(ACTIVE_USER_UID_STORAGE_KEY) ||
        localStorage.getItem('cockpit_last_active_uid');
      const targetStorageKey = getUserApiKeyStorageKey(lastActiveUid);
      const saved = localStorage.getItem(targetStorageKey);
      let userParsed: ApiKeyRecord[] = [];
      if (saved) {
        try {
          userParsed = JSON.parse(saved);
        } catch {}
      }
      let unauthParsed: ApiKeyRecord[] = [];
      const unauthSaved = localStorage.getItem('cockpit_api_keys_unauth');
      if (unauthSaved) {
        try {
          unauthParsed = JSON.parse(unauthSaved);
        } catch {}
      }
      const stored = getStoredApiKeysFromStorage();
      return normalizeAndMergeApiKeys(INITIAL_API_KEYS, stored, unauthParsed, userParsed);
    } catch {
      // ignore
    }
    return INITIAL_API_KEYS;
  });

  // Expenses State
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(() => {
    try {
      const saved = localStorage.getItem(getStorageKey('expenses'));
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [monthlyBudget, setMonthlyBudget] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('cockpit_monthly_budget');
      return saved ? parseFloat(saved) : 25.0;
    } catch {
      return 25.0;
    }
  });

  // Prompts State : les prompts perso d'un compte ne sont chargés qu'à la connexion (clés par utilisateur)
  const [prompts, setPrompts] = useState<PromptItem[]>(DEFAULT_PROMPTS);

  // Dynamic Prompt & Model Injection to Orchestrator
  const [injectedPrompt, setInjectedPrompt] = useState<string>('');
  const [injectedModel, setInjectedModel] = useState<string | null>(null);

  // Sub-tab state for Prompts & Notes to avoid visual overlaps
  const [promptsNotesSubTab, setPromptsNotesSubTab] = useState<'prompts' | 'notes' | 'split'>('prompts');

  // Notes State : les notes d'un compte ne sont chargées qu'à la connexion (clés par utilisateur)
  const [notes, setNotes] = useState<NoteItem[]>(() => [makeDefaultNote()]);
  const notesLiveRef = useRef<NoteItem[]>(notes);
  notesLiveRef.current = notes;

  // Auth State & Cloud Sync Listener (Multi-Device & Release Persistence)
  useEffect(() => {
    // Safety fallback: if Firebase Auth is slow or restricted in iframe, never freeze the app
    const authSafetyTimer = setTimeout(() => {
      setIsAuthChecking(false);
    }, 1800);

    // Check if returning from a redirect auth flow
    checkRedirectAuthResult().catch((err) => {
      console.warn('Vérification redirect auth terminée:', err);
    });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      clearTimeout(authSafetyTimer);
      setIsAuthChecking(false);
      if (user) {
        authHadUserRef.current = true;
        // Bloquer l'auto-sync montant jusqu'à ce que l'hydratation locale + Cloud soit terminée
        isCloudDataLoadedRef.current = false;
        const runId = ++authRunRef.current;
        setCloudSync({ kind: 'loading' });

        // Changement de projet Firebase : même e-mail, nouvel uid → copie (jamais d'effacement) des données locales.
        try {
          const migratedFrom = await migrateLocalDataToNewUid(localStorage, user);
          if (migratedFrom.length) console.info('[auth] données locales reprises depuis', migratedFrom.length, 'ancien(s) identifiant(s)');
        } catch {}
        if (runId !== authRunRef.current) return;

        // Isolation notes/prompts : migration unique des anciennes clés partagées (seulement si ce
        // compte était le dernier actif du navigateur), sinon purge. Les clés « invité » ne migrent jamais.
        let previousActiveUid: string | null = null;
        try {
          previousActiveUid = localStorage.getItem('cockpit_last_active_uid');
        } catch {}
        const profileIdAtLogin = currentProfile.id;
        // Historique local lu AVANT toute écriture du compte, et affiché tout de suite (même si le cloud échoue).
        conversationsHydratedKeyRef.current = null;
        let localConvsAtLogin: Conversation[] = [];
        try {
          localConvsAtLogin = readAllLocalConversations(localStorage, user.uid, profileIdAtLogin, previousActiveUid);
        } catch {}
        if (localConvsAtLogin.length > 0) {
          setConversations(localConvsAtLogin);
          setActiveConvId(localConvsAtLogin[0].id);
        } else {
          setConversations([]);
          setActiveConvId('');
        }
        setExpenses([]);
        if (previousActiveUid && previousActiveUid !== user.uid) {
          clearRuntimeAccountMirror();
          clearCache();
        }
        let localWorkspace = readLocalWorkspace(localStorage, user.uid, profileIdAtLogin);
        try {
          migrateLegacyNotesPrompts(localStorage, user.uid, profileIdAtLogin, previousActiveUid);
          localWorkspace = readLocalWorkspace(localStorage, user.uid, profileIdAtLogin);
        } catch {}
        notesTombstonesRef.current = localWorkspace.notesTombstones;
        promptsTombstonesRef.current = localWorkspace.promptsTombstones;
        const localPromptList = withDefaultPrompts(DEFAULT_PROMPTS, localWorkspace.customPrompts);
        prevNotesRef.current = { uid: user.uid, items: localWorkspace.notes };
        prevPromptsRef.current = { uid: user.uid, items: localPromptList };
        // Les notes/prompts du compte précédent ne doivent jamais rester affichés : on remplace tout d'un coup.
        setNotes(localWorkspace.notes);
        setPrompts(localPromptList);

        // 1. HYDRATATION LOCALE SYNCHRONE AVANT TOUT RENDU (empêche tout écrasement du localStorage)
        const userStorageKey = getUserApiKeyStorageKey(user.uid);
        let localUserKeys: ApiKeyRecord[] = [];
        try {
          const saved = localStorage.getItem(userStorageKey);
          if (saved) localUserKeys = JSON.parse(saved);
        } catch {}

        let unauthLocalKeys: ApiKeyRecord[] = [];
        // Reprise unique des éventuelles clés saisies en mode invité avant la toute première connexion uniquement.
        // Jamais de reprise si un autre compte était connecté auparavant.
        if (!previousActiveUid || previousActiveUid === user.uid) {
          try {
            const savedUnauth = localStorage.getItem('cockpit_api_keys_unauth');
            if (savedUnauth) unauthLocalKeys = JSON.parse(savedUnauth);
          } catch {}
        }

        const initialUserKeys = normalizeAndMergeApiKeys(
          INITIAL_API_KEYS,
          unauthLocalKeys,
          localUserKeys
        );
        try {
          localStorage.removeItem('cockpit_api_keys_unauth');
        } catch {}

        // Anciennes méthodes IA (stockage global) : reprises par le PREMIER compte connecté uniquement, jamais écrasées.
        migrateLegacySkillsStorage(user.uid);
        const localSettings = loadLocalAccountSettings(user.uid);
        applyAccountSettingsToRuntime(user.uid, localSettings, false);
        if (typeof localSettings.monthlyBudgetEur === 'number') {
          setMonthlyBudget(localSettings.monthlyBudgetEur);
        } else {
          try {
            const mb = localStorage.getItem(getUserStorageKey(user.uid, 'monthly_budget'));
            if (mb && !Number.isNaN(Number(mb))) setMonthlyBudget(Number(mb));
          } catch {}
        }
        if (localSettings.studioParams) {
          setStudioParams((prev) => ({ ...prev, ...localSettings.studioParams }));
        }

        try {
          localStorage.setItem(ACTIVE_USER_UID_STORAGE_KEY, user.uid);
          localStorage.setItem('cockpit_last_active_uid', user.uid);
          localStorage.setItem(userStorageKey, JSON.stringify(initialUserKeys));
          sessionStorage.setItem('laptek_passcode_verified', 'true');
          localStorage.setItem('laptek_passcode_verified', 'true');
        } catch {}

        hydratedAccountKeyRef.current = user.uid;
        setIsPasscodeVerified(true);
        setApiKeys(initialUserKeys);
        setCurrentUser(user);

        // Fetch subscription state
        refreshSubscription(user);

        // 2. CHARGEMENT PARALLÈLE CLOUD FIRESTORE + COFFRE SERVEUR DU COMPTE
        try {
          const [cloudKeysRaw, cloudResult, cloudConvs, serverAccountState] = await Promise.all([
            loadUserApiKeysFromCloud(user.uid),
            loadUserDataFromCloudChecked(user.uid),
            loadConversationsFromCloud(user.uid),
            loadAccountStateFromServer(user.uid),
          ]);

          // Un autre compte s'est connecté entre-temps : on abandonne sans rien appliquer ni écrire.
          if (runId !== authRunRef.current) return;
          const cloudOk = cloudResult.ok;
          const cloudData: any = 'partial' in cloudResult ? cloudResult.partial : cloudResult.data;

          // Sessions / Conversations par utilisateur
          // Union sans perte : documents individuels + ancien document unique + copie de l'appareil
          // (qui garde les pièces jointes en base64, jamais envoyées au cloud).
          const localConvs: Conversation[] = localConvsAtLogin;
          const userConversations: Conversation[] = mergeConversationSources(
            [
              Array.isArray(cloudConvs) ? cloudConvs : [],
              Array.isArray(cloudData?.conversations) ? cloudData.conversations : [],
            ],
            localConvs
          );

          conversationsHydratedKeyRef.current = conversationsScope(user.uid);
          if (userConversations.length > 0) {
            setConversations(userConversations);
            setActiveConvId(userConversations[0].id);
          } else {
            const freshConv: Conversation = {
              id: `conv_${Date.now()}`,
              title: 'Session Principale',
              messages: [],
              model: 'gemini-3.8-flash',
              created: new Date().toISOString(),
              profileId: currentProfile.id,
            };
            setConversations([freshConv]);
            setActiveConvId(freshConv.id);
            if (cloudOk) saveConversationToCloud(user.uid, freshConv).catch(() => {});
          }

          // Notes & prompts : fusion local/cloud par date de modification, sans jamais rien perdre.
          // Échec de chargement cloud => on garde le local tel quel et la synchro montante reste suspendue.
          const hydrated = hydrateWorkspace(
            readLocalWorkspace(localStorage, user.uid, profileIdAtLogin),
            cloudResult.ok ? { ok: true, data: cloudResult.data } : { ok: false, reason: classifyCloudLoadError('error' in cloudResult ? cloudResult.error : undefined) }
          );
          const notesTombs = mergeTombstones(hydrated.notesTombstones, notesTombstonesRef.current);
          const promptsTombs = mergeTombstones(hydrated.promptsTombstones, promptsTombstonesRef.current);
          notesTombstonesRef.current = notesTombs;
          promptsTombstonesRef.current = promptsTombs;
          writeLocalTombstones(localStorage, notesTombstonesKey(user.uid), notesTombs);
          writeLocalTombstones(localStorage, promptsTombstonesKey(user.uid), promptsTombs);
          setNotes((prev) => {
            const merged = mergeNotes(prev, hydrated.notes, notesTombs);
            return cloudOk ? ensureDefaultNote(merged, notesTombs) : merged;
          });
          setPrompts((prev) =>
            withDefaultPrompts(
              DEFAULT_PROMPTS,
              mergeCustomPrompts(normalizeCustomPrompts(prev), hydrated.customPrompts, promptsTombs)
            )
          );

          // Autres données de travail (Dépenses, Profils)
          if (cloudData) {
            if (cloudData.expenses?.length) setExpenses(cloudData.expenses);
            if (cloudData.profiles?.length) setProfiles(cloudData.profiles);
          }

          // Paramètres personnels du compte (Routeur, ZDR, DLP, Budget, Studio)
          const mergedSettings = {
            ...localSettings,
            ...(serverAccountState?.settings || {}),
            ...(cloudData?.accountSettings || {}),
          };
          applyAccountSettingsToRuntime(user.uid, mergedSettings, true);
          if (typeof mergedSettings.monthlyBudgetEur === 'number') {
            setMonthlyBudget(mergedSettings.monthlyBudgetEur);
          }
          if (mergedSettings.studioParams) {
            setStudioParams((prev) => ({ ...prev, ...mergedSettings.studioParams }));
          }

          // Consolidation des Clés API du compte (Local + Coffre Serveur + Cloud Firestore)
          const cloudKeys: ApiKeyRecord[] =
            cloudKeysRaw && cloudKeysRaw.length > 0
              ? cloudKeysRaw
              : cloudData?.apiKeys && Array.isArray(cloudData.apiKeys)
              ? cloudData.apiKeys
              : [];

          const finalKeys = normalizeAndMergeApiKeys(
            INITIAL_API_KEYS,
            initialUserKeys,
            serverAccountState?.apiKeys,
            cloudKeys
          );

          setApiKeys(finalKeys);
          localStorage.setItem(userStorageKey, JSON.stringify(finalKeys));
          localStorage.removeItem('cockpit_api_keys_unauth');

          const hasAnyValid = finalKeys.some((k) => !isPlaceholderSecret(k.key));
          if (hasAnyValid && cloudOk) {
            saveUserApiKeysToCloud(user.uid, finalKeys).catch((e) =>
              console.warn('Initial cloud sync clés API:', e)
            );
          }
          void syncAccountStateToServer(user.uid, {
            apiKeys: finalKeys,
            settings: collectRuntimeAccountSettings(user.uid),
          });

          // Jamais de synchro montante après un échec de chargement cloud.
          isCloudDataLoadedRef.current = hydrated.canPushToCloud;
          setCloudSync(hydrated.status);
        } catch (err) {
          console.error('Erreur chargement cloud Firestore:', err);
          if (runId === authRunRef.current) {
            isCloudDataLoadedRef.current = false;
            // Le local reste affiché et redevient la référence de l'appareil.
            if (localConvsAtLogin.length > 0) {
              setConversations((prev) => mergeConversationSources([prev], localConvsAtLogin));
            }
            conversationsHydratedKeyRef.current = conversationsScope(user.uid);
            setCloudSync({ kind: 'load_failed', reason: classifyCloudLoadError(err) });
          }
        }
      } else {
        isCloudDataLoadedRef.current = false;
        authRunRef.current += 1;
        hydratedAccountKeyRef.current = 'unauth';
        const wasLoggedIn = shouldClearGuestSessionOnUnauth(authHadUserRef.current);
        authHadUserRef.current = false;
        setCloudSync({ kind: 'ok' });
        setCurrentUser(null);
        setUserSubscription(null);
        if (!wasLoggedIn) {
          // Chargement invité (Firebase n'a pas de session) : conserver coffre et historique invité.
          return;
        }
        // Déconnexion : plus rien des notes/prompts du compte en mémoire, ni de clés partagées sur disque.
        purgeLegacyNotesPrompts(localStorage);
        notesTombstonesRef.current = {};
        promptsTombstonesRef.current = {};
        prevNotesRef.current = null;
        prevPromptsRef.current = null;
        setPrompts(DEFAULT_PROMPTS);
        setCloudSync({ kind: 'ok' });
        setCurrentUser(null);
        setUserSubscription(null);
        try {
          localStorage.removeItem(ACTIVE_USER_UID_STORAGE_KEY);
          localStorage.removeItem('cockpit_last_active_uid');
          localStorage.removeItem('cockpit_api_keys_unauth');
          clearRuntimeAccountMirror();
          clearCache();
          const restored = normalizeAndMergeApiKeys(INITIAL_API_KEYS);
          setApiKeys(restored);
          conversationsHydratedKeyRef.current = conversationsScope(null);
          setConversations([]);
          setActiveConvId('');
          setNotes([]);
          setExpenses([]);
        } catch {}
      }
    });

    return () => unsubscribe();
  }, [refreshSubscription]);

  // Synchronisation automatique des paramètres personnels du compte (Routeur, ZDR, DLP, Budget)
  useEffect(() => {
    const syncSettings = () => {
      const uid = currentUser?.uid;
      const snapshot = collectRuntimeAccountSettings(uid);
      applyAccountSettingsToRuntime(uid, snapshot, true);
      if (uid && isCloudDataLoadedRef.current) {
        void syncAccountStateToServer(uid, { settings: snapshot });
        void saveUserDataToCloud(uid, { accountSettings: snapshot });
      }
    };
    window.addEventListener('cockpit_account_settings_changed', syncSettings);
    window.addEventListener('cockpit_zero_retention_changed', syncSettings);
    window.addEventListener('cockpit_dlp_scrubbing_changed', syncSettings);
    window.addEventListener('cockpit_orchestrator_lead_changed', syncSettings);
    window.addEventListener('cockpit_chef_delegation_changed', syncSettings);
    return () => {
      window.removeEventListener('cockpit_account_settings_changed', syncSettings);
      window.removeEventListener('cockpit_zero_retention_changed', syncSettings);
      window.removeEventListener('cockpit_dlp_scrubbing_changed', syncSettings);
      window.removeEventListener('cockpit_orchestrator_lead_changed', syncSettings);
      window.removeEventListener('cockpit_chef_delegation_changed', syncSettings);
    };
  }, [currentUser]);

  // Tarifs dynamiques (modèles + taux USD→EUR) : chargés dès la connexion pour que tous les coûts affichés soient à jour.
  useEffect(() => {
    if (currentUser?.uid) void loadPricingCatalog();
  }, [currentUser?.uid]);

  const handleOpenLegal = (tab: LegalTabId = 'cgu') => {
    setLegalModalTab(tab);
    setIsLegalModalOpen(true);
  };

  // Auto-sync to Cloud Firestore when user is logged in (multi-device persistence)
  // SÉCURITÉ : Ne synchronise QUE si le chargement initial Cloud a abouti pour ne jamais écraser avec du vide
  useEffect(() => {
    if (!currentUser || !isCloudDataLoadedRef.current) {
      return;
    }
    const uid = currentUser.uid;
    const runAtSchedule = authRunRef.current;
    const timer = setTimeout(() => {
      // Le compte a changé ou la synchro a été suspendue depuis la planification : on n'écrit rien.
      if (authRunRef.current !== runAtSchedule || !isCloudDataLoadedRef.current) return;
      const accountSettings = {
        ...collectRuntimeAccountSettings(uid),
        monthlyBudgetEur: monthlyBudget,
        studioParams,
      };
      saveUserDataToCloud(uid, {
        conversations,
        notes,
        // Les prompts par défaut viennent du code : seuls les prompts perso sont synchronisés.
        prompts: prompts.filter((p) => p.isCustom),
        notesDeleted: notesTombstonesRef.current,
        promptsDeleted: promptsTombstonesRef.current,
        expenses,
        profiles,
        apiKeys,
        accountSettings,
      }).then((result) => {
        if (authRunRef.current !== runAtSchedule) return;
        const next = statusFromSave(result);
        setCloudSync((prev) => (prev.kind === next.kind && prev.kind !== 'near_limit' ? prev : next));
      });
      saveUserApiKeysToCloud(uid, apiKeys).catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [conversations, notes, prompts, expenses, profiles, apiKeys, monthlyBudget, studioParams, currentUser, cloudSync.kind]);

  // Save changes to LocalStorage (uniquement une fois la partition du compte hydratée)
  useEffect(() => {
    const activeKey = currentUser?.uid || 'unauth';
    if (hydratedAccountKeyRef.current && hydratedAccountKeyRef.current !== activeKey) return;
    localStorage.setItem(getUserStorageKey(currentUser?.uid, 'profiles'), JSON.stringify(profiles));
  }, [profiles, currentUser]);

  useEffect(() => {
    const activeKey = currentUser?.uid || 'unauth';
    if (hydratedAccountKeyRef.current && hydratedAccountKeyRef.current !== activeKey) return;
    writeConversationsIfHydrated(localStorage, getStorageKey('conversations'), conversationsHydratedKeyRef.current, conversations);
  }, [conversations, currentProfile.id, currentUser, getStorageKey]);

  useEffect(() => {
    const activeKey = currentUser?.uid || 'unauth';
    if (hydratedAccountKeyRef.current && hydratedAccountKeyRef.current !== activeKey) return;
    const storageKey = getUserApiKeyStorageKey(currentUser?.uid);
    localStorage.setItem(storageKey, JSON.stringify(apiKeys));
    if (currentUser?.uid) {
      localStorage.removeItem('cockpit_api_keys_unauth');
      localStorage.setItem(ACTIVE_USER_UID_STORAGE_KEY, currentUser.uid);
      localStorage.setItem('cockpit_last_active_uid', currentUser.uid);
    }
    window.dispatchEvent(new CustomEvent('cockpit-apikeys-updated', { detail: apiKeys }));
  }, [apiKeys, currentUser]);

  // Synchronisation multi-onglets en temps réel (conversations, notes, clés du MÊME compte)
  useEffect(() => {
    const uid = currentUser?.uid || null;
    const convKey = getStorageKey('conversations');
    const notesKey = uid ? getStorageKey('notes') : null;
    const apiStorageKey = getUserApiKeyStorageKey(uid);
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || !ev.newValue) return;
      try {
        if (ev.key === convKey) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) setConversations(parsed);
        } else if (notesKey && ev.key === notesKey) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) setNotes(parsed);
        } else if (ev.key === apiStorageKey) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) setApiKeys(normalizeAndMergeApiKeys(INITIAL_API_KEYS, parsed));
        }
      } catch {}
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [currentUser, getStorageKey]);

  useEffect(() => {
    const activeKey = currentUser?.uid || 'unauth';
    if (hydratedAccountKeyRef.current && hydratedAccountKeyRef.current !== activeKey) return;
    localStorage.setItem(getStorageKey('expenses'), JSON.stringify(expenses));
  }, [expenses, currentProfile.id, currentUser, getStorageKey]);

  useEffect(() => {
    const activeKey = currentUser?.uid || 'unauth';
    if (hydratedAccountKeyRef.current && hydratedAccountKeyRef.current !== activeKey) return;
    localStorage.setItem(getUserStorageKey(currentUser?.uid, 'monthly_budget'), monthlyBudget.toString());
  }, [monthlyBudget, currentUser]);

  useEffect(() => {
    const activeKey = currentUser?.uid || 'unauth';
    if (hydratedAccountKeyRef.current && hydratedAccountKeyRef.current !== activeKey) return;
    const uid = currentUser?.uid;
    if (!uid) return; // jamais de copie « invité » des prompts
    const custom = prompts.filter((p) => p.isCustom);
    try {
      localStorage.setItem(getUserStorageKey(uid, 'prompts'), JSON.stringify(custom));
    } catch (e) {
      console.warn('Enregistrement local des prompts impossible:', e);
    }
    // Suppression explicite => tombstone (pour que « tout supprimer » se synchronise)
    const prev = prevPromptsRef.current;
    if (prev && prev.uid === uid) {
      const next = recordDeletions(prev.items.filter((p) => p.isCustom), custom, promptsTombstonesRef.current);
      if (next !== promptsTombstonesRef.current) {
        promptsTombstonesRef.current = next;
        writeLocalTombstones(localStorage, promptsTombstonesKey(uid), next);
      }
    }
    prevPromptsRef.current = { uid, items: prompts };
  }, [prompts, currentUser]);

  useEffect(() => {
    const activeKey = currentUser?.uid || 'unauth';
    if (hydratedAccountKeyRef.current && hydratedAccountKeyRef.current !== activeKey) return;
    const uid = currentUser?.uid;
    if (!uid) return; // jamais de copie « invité » des notes
    try {
      localStorage.setItem(getStorageKey('notes'), JSON.stringify(notes));
    } catch (e) {
      console.warn('Enregistrement local des notes impossible:', e);
    }
    const prev = prevNotesRef.current;
    if (prev && prev.uid === uid) {
      const next = recordDeletions(prev.items, notes, notesTombstonesRef.current);
      if (next !== notesTombstonesRef.current) {
        notesTombstonesRef.current = next;
        writeLocalTombstones(localStorage, notesTombstonesKey(uid), next);
      }
    }
    prevNotesRef.current = { uid, items: notes };
  }, [notes, currentProfile.id, currentUser, getStorageKey]);

  // Conversation Handlers avec synchronisation Cloud Firestore en temps réel
  const handleNewConversation = () => {
    const newConv: Conversation = {
      id: `conv_${Date.now()}`,
      title: 'Nouvelle conversation',
      messages: [],
      model: 'gemini-3.8-flash',
      created: new Date().toISOString(),
      profileId: currentProfile.id,
    };
    setConversations((prev) => [newConv, ...prev]);
    setActiveConvId(newConv.id);
    if (currentUser) {
      saveConversationToCloud(currentUser.uid, newConv).catch(console.warn);
    }
  };

  const handleDeleteConversation = (id: string) => {
    const remaining = conversations.filter((c) => c.id !== id);
    if (remaining.length === 0) {
      handleNewConversation();
    } else {
      setConversations(remaining);
      if (activeConvId === id) {
        setActiveConvId(remaining[0].id);
      }
    }
    if (currentUser) {
      deleteConversationFromCloud(currentUser.uid, id).catch(console.warn);
    }
  };

  const liveUserUidRef = useRef<string | null>(currentUser?.uid ?? null);
  liveUserUidRef.current = currentUser?.uid ?? null;
  const renderAccountUid = currentUser?.uid ?? null;

  const handleUpdateConversation = (updated: Conversation) => {
    // Garde-fou anti-réponse tardive : ignore toute écriture si le compte a changé pendant une requête asynchrone.
    if (liveUserUidRef.current !== renderAccountUid) return;
    // Upsert : une conversation absente de la liste (session de secours) est ajoutée au lieu d'être perdue.
    setConversations((prev) => upsertConversation(prev, updated));
    setActiveConvId((id) => (id && id !== '' ? id : updated.id));
    if (renderAccountUid) {
      saveConversationToCloud(renderAccountUid, updated).catch(console.warn);
    }
  };

  const handleImportConversations = (importedList: Conversation[]) => {
    if (!importedList || importedList.length === 0) return;
    setConversations((prev) => {
      // Avoid duplicate IDs
      const existingIds = new Set(prev.map((c) => c.id));
      const filtered = importedList.filter((c) => !existingIds.has(c.id));
      return [...filtered, ...prev];
    });
    if (importedList[0]?.id) {
      setActiveConvId(importedList[0].id);
    }
    if (currentUser) {
      importedList.forEach((c) => {
        saveConversationToCloud(currentUser.uid, c).catch(console.warn);
      });
    }
  };

  const handleClearAllConversations = () => {
    if (currentUser) {
      conversations.forEach((c) => {
        deleteConversationFromCloud(currentUser.uid, c.id).catch(console.warn);
      });
    }
    const brandNew: Conversation = {
      id: `conv_${Date.now()}`,
      title: 'Session Principale',
      messages: [],
      model: 'gemini-3.8-flash',
      created: new Date().toISOString(),
      profileId: currentProfile.id,
    };
    setConversations([brandNew]);
    setActiveConvId(brandNew.id);
    if (currentUser) {
      saveConversationToCloud(currentUser.uid, brandNew).catch(console.warn);
    }
  };

  // Dedicated handler to inject prompts & pre-select models into the Orchestrator with Live Preview dispatch
  const handleInjectToOrchestrator = (
    text: string,
    modelId?: string,
    options?: { openLivePreview?: boolean; autoSend?: boolean }
  ) => {
    if (text && text.trim()) {
      setInjectedPrompt(text);
    }
    if (modelId && modelId.trim()) {
      setInjectedModel(modelId);
    }
    // If the active conversation already has messages, create a fresh one for this prompt
    const currentConv = conversations.find((c) => c.id === activeConvId);
    if (currentConv && currentConv.messages && currentConv.messages.length > 0) {
      handleNewConversation();
    }
    setActiveTab('orchestrator');

    // Dispatch custom event for real-time live preview & auto-execution
    setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent('cockpit_inject_prompt', {
          detail: {
            prompt: text,
            openLivePreview: options?.openLivePreview ?? false,
            autoSend: options?.autoSend ?? false,
            modelId,
          },
        })
      );
    }, 80);
  };

  // Expense Logger
  const handleLogExpense = (
    amount: number,
    desc: string,
    model: string,
    tokens: number | ExpenseUsage
  ) => {
    // Jamais de répartition inventée entrée/sortie : seuls les chiffres renvoyés par le fournisseur sont gardés.
    const usage: ExpenseUsage = typeof tokens === 'number'
      ? { totalTokens: tokens > 0 ? tokens : undefined, reported: tokens > 0 }
      : tokens;
    const newRecord: ExpenseRecord = {
      id: Date.now(),
      date: new Date().toLocaleDateString('fr-FR'),
      amount,
      desc,
      model,
      ...(usage.reported && usage.totalTokens !== undefined ? { tokens: usage.totalTokens } : {}),
      ...(usage.reported && usage.promptTokens !== undefined ? { tokensIn: usage.promptTokens } : {}),
      ...(usage.reported && usage.completionTokens !== undefined ? { tokensOut: usage.completionTokens } : {}),
      ...(usage.reported && usage.thoughtsTokens ? { tokensThoughts: usage.thoughtsTokens } : {}),
      ...(usage.officialCostEur !== undefined ? { officialCostEur: usage.officialCostEur } : {}),
      tokensReported: usage.reported,
      isAuto: true,
    };
    // Journal borné (stockage local par compte) : les 2 000 derniers appels.
    setExpenses((prev) => [newRecord, ...prev].slice(0, 2000));
  };

  // Dépenses média (vidéo Gemini Omni…) émises hors du chat : même journal Coûts.
  const logExpenseRef = useRef(handleLogExpense);
  logExpenseRef.current = handleLogExpense;
  useEffect(() => {
    const onExpense = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (!d || typeof d.amount !== 'number' || !Number.isFinite(d.amount) || d.amount < 0) return;
      logExpenseRef.current(d.amount, String(d.desc || 'Média'), String(d.model || ''), d.usage && typeof d.usage.reported === 'boolean' ? d.usage : { reported: false });
    };
    window.addEventListener('nexus:expense', onExpense);
    return () => window.removeEventListener('nexus:expense', onExpense);
  }, []);

  const handleAddManualExpense = (amount: number, desc: string) => {
    const newRecord: ExpenseRecord = {
      id: Date.now(),
      date: new Date().toLocaleDateString('fr-FR'),
      amount,
      desc,
      isAuto: false,
    };
    setExpenses((prev) => [newRecord, ...prev]);
  };

  // API Keys Handlers with real-time multi-device cloud persistence (strict isolation per user)
  const handleSaveKey = (keyRecord: ApiKeyRecord) => {
    setApiKeys((prev) => {
      const updated = upsertApiKeyRecord(prev, keyRecord);
      const isClearing = !keyRecord.key || !keyRecord.key.trim();
      persistUserApiKeysEverywhere(currentUser?.uid, updated, { replaceKeys: isClearing });
      localStorage.setItem('cockpit_api_keys_unauth', JSON.stringify(updated));
      if (currentUser) {
        saveUserApiKeysToCloud(currentUser.uid, updated, isClearing).catch((err) =>
          console.error('Erreur sync cloud API keys:', err)
        );
      }
      return updated;
    });
  };

  const handleDeleteKey = (id: string) => {
    setApiKeys((prev) => {
      const updated = prev.filter((k) => k.id !== id);
      persistUserApiKeysEverywhere(currentUser?.uid, updated, { replaceKeys: true });
      localStorage.setItem('cockpit_api_keys_unauth', JSON.stringify(updated));
      if (currentUser) {
        saveUserApiKeysToCloud(currentUser.uid, updated, true).catch((err) =>
          console.error('Erreur sync cloud API keys:', err)
        );
      }
      return updated;
    });
  };

  const handleClearAllKeys = () => {
    const emptyKeys = INITIAL_API_KEYS.map((k) => ({ ...k, key: '' }));
    setApiKeys(emptyKeys);
    persistUserApiKeysEverywhere(currentUser?.uid, emptyKeys, { replaceKeys: true });
    localStorage.setItem('cockpit_api_keys_unauth', JSON.stringify(emptyKeys));
    localStorage.setItem('cockpit_synced_models_v1', JSON.stringify([]));
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('cockpit_api_keys') || key === 'nexus_api_vault_keys' || key === 'laptek_api_keys')) {
          localStorage.setItem(key, JSON.stringify(emptyKeys));
        }
      }
    } catch {}
    window.dispatchEvent(new CustomEvent('cockpit-models-updated', { detail: [] }));
    window.dispatchEvent(new CustomEvent('cockpit-apikeys-updated', { detail: emptyKeys }));
    if (currentUser) {
      saveUserApiKeysToCloud(currentUser.uid, emptyKeys, true).catch((err) =>
        console.error('Erreur sync cloud API keys clear all:', err)
      );
    }
  };

  const handleForceSyncApiKeys = async () => {
    if (!currentUser) return;
    await Promise.all([
      saveUserApiKeysToCloud(currentUser.uid, apiKeys),
      syncAccountStateToServer(currentUser.uid, {
        apiKeys,
        settings: collectRuntimeAccountSettings(currentUser.uid),
      }),
    ]);
  };

  const handleForceRestoreApiKeys = async () => {
    if (!currentUser) return;
    try {
      const [cloudKeysRaw, cloudResult, serverState] = await Promise.all([
        loadUserApiKeysFromCloud(currentUser.uid),
        loadUserDataFromCloudChecked(currentUser.uid),
        loadAccountStateFromServer(currentUser.uid),
      ]);
      const cloudData: any = 'partial' in cloudResult ? cloudResult.partial : cloudResult.data;
      const cloudKeys: ApiKeyRecord[] =
        cloudKeysRaw && cloudKeysRaw.length > 0
          ? cloudKeysRaw
          : cloudData?.apiKeys && Array.isArray(cloudData.apiKeys)
          ? cloudData.apiKeys
          : [];

      const restored = normalizeAndMergeApiKeys(
        INITIAL_API_KEYS,
        apiKeys,
        serverState?.apiKeys,
        cloudKeys
      );
      setApiKeys(restored);
      persistUserApiKeysEverywhere(currentUser.uid, restored);
      localStorage.setItem('cockpit_api_keys_unauth', JSON.stringify(restored));
    } catch (e) {
      console.error('Erreur restauration cloud manuelle:', e);
      throw e;
    }
  };

  const handleImportKeys = (importedKeys: ApiKeyRecord[], replace: boolean) => {
    setApiKeys((prev) => {
      const updated = replace
        ? normalizeAndMergeApiKeys(INITIAL_API_KEYS, importedKeys)
        : normalizeAndMergeApiKeys(INITIAL_API_KEYS, prev, importedKeys);
      persistUserApiKeysEverywhere(currentUser?.uid, updated, { replaceKeys: replace });
      localStorage.setItem('cockpit_api_keys_unauth', JSON.stringify(updated));
      if (currentUser) {
        saveUserApiKeysToCloud(currentUser.uid, updated, replace).catch((err) =>
          console.error('Erreur sync cloud import:', err)
        );
      }
      return updated;
    });
  };

  // Profile Handlers
  const handleCreateProfile = (name: string, emoji: string) => {
    const newProf: Profile = {
      id: `prof_${Date.now()}`,
      name,
      emoji,
      role: 'user',
      created: new Date().toISOString(),
    };
    setProfiles((prev) => [...prev, newProf]);
    setCurrentProfile(newProf);
  };

  const handleDeleteProfile = (id: string) => {
    if (profiles.length <= 1) return;
    const remaining = profiles.filter((p) => p.id !== id);
    setProfiles(remaining);
    if (currentProfile.id === id) {
      setCurrentProfile(remaining[0]);
    }
  };

  const handleSendToNotes = (title: string, content: string) => {
    const newNote: NoteItem = {
      id: `n_${Date.now()}`,
      title,
      content,
      updated: Date.now(),
      profileId: currentProfile.id,
    };
    setNotes((prev) => [newNote, ...prev]);
    setActiveTab('prompts_notes');
    setPromptsNotesSubTab('notes');
  };

  /** Chat : ajoute un texte aux notes (nouvelle note ou note choisie) SANS quitter la conversation. */
  const handleAddToNotes = (target: { noteId?: string }, text: string): AddToNotesOutcome | undefined => {
    const now = Date.now();
    const outcome = addTextToNotes(notesLiveRef.current, text, target, {
      now,
      newId: `n_${now}`,
      profileId: currentProfile.id,
    });
    notesLiveRef.current = outcome.notes;
    setNotes(outcome.notes);
    return outcome;
  };

  /** Ouvre l'onglet Notes avec la note demandée en première position (elle s'affiche d'emblée). */
  const handleOpenNote = (noteId: string) => {
    setNotes((prev) => {
      const target = prev.find((n) => n.id === noteId);
      return target ? [target, ...prev.filter((n) => n.id !== noteId)] : prev;
    });
    setPromptsNotesSubTab('notes');
    setActiveTab('prompts_notes');
  };

  /** Mini-agent : ajoute une note SANS changer d'onglet (l'utilisateur garde la main sur la conversation). */
  const handleAgentCreateNote = (title: string, content: string) => {
    const newNote: NoteItem = { id: `n_${Date.now()}`, title, content, updated: Date.now(), profileId: currentProfile.id };
    setNotes((prev) => [newNote, ...prev]);
  };

  if (isAuthChecking) {
    return (
      <div className="min-h-screen bg-[#090a12] text-white flex flex-col items-center justify-center space-y-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-violet-600 via-indigo-600 to-cyan-400 shadow-xl shadow-violet-600/30 animate-pulse">
          <Bot className="h-8 w-8 text-white" />
        </div>
        <div className="flex items-center gap-2 text-sm text-zinc-300 font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
          <span>Chargement du Cockpit Multi-IA Pro...</span>
        </div>
      </div>
    );
  }

  // Check if current user is an admin or has an active personal account (unless explicitly blocked)
  const isAdmin = isUserAdmin(currentUser?.email);
  const isSubscriptionActive =
    isAdmin ||
    userSubscription === null ||
    (userSubscription.status !== 'blocked' &&
      (!userSubscription.validUntil ||
        new Date(userSubscription.validUntil).getTime() >= Date.now()));

  // If user is logged in, but not active (pending, blocked, or expired) and not admin
  if (currentUser && !isSubscriptionActive && !isSubscriptionLoading && userSubscription !== null) {
    return (
      <>
        <SubscriptionPaywall
          user={currentUser}
          subscription={userSubscription}
          onRefresh={() => refreshSubscription(currentUser)}
          onOpenLegal={handleOpenLegal}
        />
        <LegalTermsModal
          isOpen={isLegalModalOpen}
          onClose={() => setIsLegalModalOpen(false)}
          initialTab={legalModalTab}
          onOpenAccountDeletion={() => setIsAccountDeletionOpen(true)}
        />
        <AccountDeletionModal
          isOpen={isAccountDeletionOpen}
          onClose={() => setIsAccountDeletionOpen(false)}
          currentUser={currentUser}
          onAccountDeleted={() => setCurrentUser(null)}
        />
      </>
    );
  }

  const handleSavePrompt = (newPrompt: { title: string; content: string; tags: string[] }) => {
    const item: PromptItem = {
      id: `prompt_${Date.now()}`,
      title: newPrompt.title,
      text: newPrompt.content,
      model: studioParams.modelId,
      cat: 'custom',
      isCustom: true,
    };
    handleAddPrompt(item);
  };

  const handleAddPrompt = (item: PromptItem) => {
    const stamped: PromptWithTime = { ...item, updatedAt: Date.now() };
    setPrompts((prev) => [stamped, ...prev]);
  };

  const handleDeletePrompt = (id: string) => {
    setPrompts((prev) => prev.filter((p) => p.id !== id));
  };

  const handleUsePrompt = (promptText: string, modelId?: string) => {
    handleInjectToOrchestrator(promptText, modelId);
  };

  const handleSaveNote = (title: string, content: string) => {
    handleSendToNotes(title, content);
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  };

  const handleSendToChat = (content: string) => {
    handleInjectToOrchestrator(content);
  };

  const currentConv = conversations.find((c) => c.id === activeConvId) || conversations[0] || {
    id: 'conv_default',
    title: 'Session Principale',
    messages: [],
    model: 'gemini-3.8-flash',
    created: new Date().toISOString(),
    profileId: currentProfile.id,
  };

  if (isAuthChecking) {
    return (
      <div className="min-h-screen bg-[#060810] flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center space-y-4">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-cyan-500/30 to-blue-600/30 border border-cyan-500/40 p-2 shadow-2xl animate-pulse">
            <LaptekLogoIcon className="h-full w-full text-cyan-400" />
          </div>
          <div className="text-center space-y-1">
            <div className="text-sm font-bold text-white font-mono tracking-wider">NEXUS COCKPIT AI</div>
            <div className="text-xs text-zinc-400">Vérification de la session sécurisée...</div>
          </div>
        </div>
      </div>
    );
  }

  // Tout compte connecté accède directement à son espace personnel et à ses clés/paramètres
  const isAccessUnlocked = Boolean(currentUser) || isPasscodeVerified;

  if (!isAccessUnlocked) {
    return (
      <LandingPageView
        onAuthSuccess={(user) => {
          setIsPasscodeVerified(true);
          try {
            sessionStorage.setItem('laptek_passcode_verified', 'true');
            localStorage.setItem('laptek_passcode_verified', 'true');
          } catch {}
        }}
        onContinueAsGuest={() => {
          setIsPasscodeVerified(true);
          try {
            sessionStorage.setItem('laptek_passcode_verified', 'true');
            localStorage.setItem('laptek_passcode_verified', 'true');
          } catch {}
        }}
        onOpenLegal={handleOpenLegal}
        currentUser={currentUser}
      />
    );
  }

  return (
    <div
      className={`min-h-screen flex flex-col font-sans transition-colors duration-150 ${
        isDark
          ? activeTab === 'home'
            ? 'bg-black text-slate-100 selection:bg-cyan-500/30 selection:text-cyan-200'
            : 'bg-[#0a0d14] text-slate-100 selection:bg-amber-500/30 selection:text-amber-200'
          : 'bg-slate-50 text-slate-900 selection:bg-amber-500/20 selection:text-amber-900'
      }`}
    >
      <div className="fixed left-1/2 top-2 z-[100] w-full max-w-xl -translate-x-1/2">
        <ToolFeedback error={catalogLauncher.error || navigationError} pending={catalogLauncher.pending} />
      </div>
      {/* Nexus AI Focused TopBar */}
      <NexusTopBar
        activeTab={activeTab}
        onNavigateTab={handleNavigateTab}
        apiKeys={apiKeys}
        isVaultLocked={isVaultLocked}
        onToggleVaultLock={handleToggleVaultLock}
        currentUser={currentUser}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        isAdmin={isAdmin}
        onOpenAdminModal={() => setIsAdminSubModalOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenCloudDiagnostic={() => setIsCloudDiagnosticOpen(true)}
        onOpenToolsHub={() => { closeToolMenus(); setIsToolsHubOpen(true); }}
        isImmersiveMode={isImmersiveMode}
        onToggleImmersiveMode={() => setIsImmersiveMode((prev) => !prev)}
      />

      {/* PWA & Mobile Native Install Banner */}
      <PWAInstallBanner />

      {/* Main Views Router */}
      <div
        className={`flex-1 min-h-0 w-full ${
          ['home', 'orchestrator', 'project_auditor', 'orb'].includes(activeTab)
            ? `h-[calc(100dvh-var(--app-header-h)-var(--keyboard-inset,0px))] overflow-hidden flex flex-col ${activeTab === 'home' ? 'bg-black' : ''}`
            : 'pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:pb-6'
        }`}
      >
        <AiAtlasView visible={activeTab === 'ai_atlas'} onOpenChat={() => handleInjectToOrchestrator('/atlas aide')} />
        <AnimatePresence initial={false} mode="wait">
          <motion.div
            key={`${currentUser?.uid || 'guest'}:${activeTab}`}
            initial={{ opacity: 0.96 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.12 }}
            className={`w-full min-h-0 ${
              ['home', 'orchestrator', 'project_auditor', 'orb'].includes(activeTab)
                ? 'h-full flex-1 flex flex-col overflow-hidden'
                : ''
            }`}
          >
            <React.Suspense fallback={<StudioChunkLoader />}>
            {activeTab === 'home' && (
              <NexusOrbHomeView
                conversation={currentConv}
                onUpdateConversation={handleUpdateConversation}
                apiKeys={apiKeys}
                onLogExpense={handleLogExpense}
                selectedModel={currentConv?.model || getOrchestratorLeadModel(apiKeys)}
                onSelectModel={(m) => handleUpdateConversation({ ...currentConv, model: m })}
                userEmail={currentUser?.email || undefined}
                currentUser={currentUser}
                onOpenAuthModal={() => setIsAuthModalOpen(true)}
                onOpenAdminModal={() => setIsAdminSubModalOpen(true)}
                onNavigateTab={handleNavigateTab}
                onOpenVault={() => handleNavigateTab('api_vault')}
                onInjectToOrchestrator={handleInjectToOrchestrator}
              />
            )}

            {activeTab === 'orchestrator' && (
              <OrchestratorView
                conversations={conversations}
                activeConversationId={activeConvId}
                onSelectConversation={setActiveConvId}
                onNewConversation={handleNewConversation}
                onDeleteConversation={handleDeleteConversation}
                onUpdateConversation={handleUpdateConversation}
                onImportConversations={handleImportConversations}
                onClearAllConversations={handleClearAllConversations}
                apiKeys={apiKeys}
                onLogExpense={handleLogExpense}
                onOpenVault={() => handleNavigateTab('api_vault')}
                onSaveNote={handleSendToNotes}
                onAgentCreateNote={handleAgentCreateNote}
                notes={notes}
                onAddToNotes={handleAddToNotes}
                onOpenNote={handleOpenNote}
                onOpenPromptsNotes={() => handleNavigateTab('prompts_notes')}
                onNavigateTab={handleNavigateTab}
                injectedPrompt={injectedPrompt}
                injectedModel={injectedModel || studioParams.modelId}
                onClearInjectedPrompt={() => {
                  setInjectedPrompt('');
                  setInjectedModel(null);
                }}
                isAdmin={isAdmin}
                userEmail={currentUser?.email || undefined}
                userId={currentUser?.uid}
                onOpenOrb={() => handleNavigateTab('home')}
                onOpenCommandPalette={() => { closeToolMenus(); setIsCommandPaletteOpen(true); }}
              />
            )}

            {activeTab === 'project_auditor' && (
              <ProjectAuditorView
                key={currentUser?.uid || 'guest'}
                userId={currentUser?.uid}
                apiKeys={apiKeys}
                onLogExpense={handleLogExpense}
                onSendToNotes={handleSendToNotes}
                onInjectToOrchestrator={handleInjectToOrchestrator}
              />
            )}

            {activeTab === 'creative_studio' && (
              <CreativeStudioView
                apiKeys={apiKeys}
                onSaveApiKey={handleSaveKey}
                onSendToNotes={handleSendToNotes}
              />
            )}

            {activeTab === 'holospin' && (
              <HoloSpinStudioView
                key={currentUser?.uid || 'guest'}
                apiKeys={apiKeys}
                userId={currentUser?.uid}
                onNavigateTab={handleNavigateTab}
              />
            )}

            {activeTab === 'suno_audio' && (
              <SunoAudioLtxStudioView
                apiKeys={apiKeys}
                userEmail={currentUser?.email || undefined}
                userKey={currentUser?.uid || null}
                onSendToNotes={handleSendToNotes}
                onSendToOrchestrator={handleInjectToOrchestrator}
              />
            )}

            {activeTab === 'agent_autonomous' && (
              <AutonomousAgentView
                apiKeys={apiKeys}
                onLogExpense={handleLogExpense}
                onSendToNotes={handleSendToNotes}
                onSendToOrchestrator={handleInjectToOrchestrator}
                onNavigateTab={handleNavigateTab}
              />
            )}

            {activeTab === 'browser_operator' && (
              <ManusBrowserOperatorView
                apiKeys={apiKeys}
                onLogExpense={handleLogExpense}
                onSendToNotes={handleSendToNotes}
                onSendToOrchestrator={handleInjectToOrchestrator}
                onNavigateTab={handleNavigateTab}
              />
            )}

            {activeTab === 'video_viral' && (
              <VideoViralAnalyzerView
                apiKeys={apiKeys}
                userEmail={currentUser?.email || undefined}
                onSendToNotes={handleSendToNotes}
                onSendToOrchestrator={handleInjectToOrchestrator}
                onNavigateTab={handleNavigateTab}
              />
            )}

            {activeTab === 'dossier_renseignement' && (
              <DossierRenseignementView
                apiKeys={apiKeys}
                onSendToNotes={handleSendToNotes}
              />
            )}

            {activeTab === 'wildcard' && (
              <WildCard3DView
                apiKeys={apiKeys}
                userId={currentUser?.uid || null}
                onSendToNotes={(title, content) => handleSendToNotes(title, content)}
                onNavigateTab={handleNavigateTab}
              />
            )}

            {activeTab === 'photo_album' && (
              <PhotoAlbumView key={currentUser?.uid || 'guest'} userId={currentUser?.uid || null} />
            )}

            {activeTab === 'structured_prompt' && (
              <GoogleStudioStructuredPromptView
                apiKeys={apiKeys}
                studioParams={studioParams}
                onOpenStudioParams={() => setIsStudioParamsOpen(true)}
                onSendToNotes={handleSendToNotes}
                onSavePrompt={handleSavePrompt}
              />
            )}

            {activeTab === 'skills_academy' && (
              <SkillsAcademyView
                apiKeys={apiKeys}
                userEmail={currentUser?.email || undefined}
                userId={currentUser?.uid}
                onNavigateToChatWithPrompt={(prompt, modelId) => handleInjectToOrchestrator(prompt, modelId)}
              />
            )}

            {activeTab === 'technical_audit' && (
              <TechnicalAuditView
                apiKeys={apiKeys}
                onOpenVault={() => handleNavigateTab('api_vault')}
                onNavigateTab={handleNavigateTab}
                currentUserEmail={currentUser?.email || undefined}
              />
            )}

            {activeTab === 'arena' && (
              <ArenaView
                apiKeys={apiKeys}
                onLogExpense={handleLogExpense}
                userEmail={currentUser?.email || undefined}
              />
            )}

            {activeTab === 'connecteurs' && <ConnectorsView />}

            {activeTab === 'api_vault' && (
              <ApiVaultView
                apiKeys={apiKeys}
                currentUser={currentUser}
                onSaveKey={handleSaveKey}
                onDeleteKey={handleDeleteKey}
                onClearAllKeys={handleClearAllKeys}
                onForceSyncCloud={handleForceSyncApiKeys}
                onForceRestoreCloud={handleForceRestoreApiKeys}
                onImportKeys={handleImportKeys}
                isVaultLocked={isVaultLocked}
                onToggleVaultLock={handleToggleVaultLock}
              />
            )}

            {activeTab === 'budget' && (
              <TokenEconomyView
                expenses={expenses}
                conversations={conversations}
                onNavigateTab={handleNavigateTab}
                onOpenVault={() => handleNavigateTab('api_vault')}
                uid={currentUser?.uid}
              />
            )}

            {activeTab === 'prompts_notes' && (
              <div className="w-full min-h-0 flex flex-col">
                <div className="mx-auto max-w-7xl w-full px-4 pt-4 pb-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 p-1 rounded-xl bg-white/5 border border-white/10">
                    <button
                      onClick={() => setPromptsNotesSubTab('prompts')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        promptsNotesSubTab === 'prompts'
                          ? 'bg-cyan-500 text-black shadow-md'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Mes prompts
                    </button>
                    <button
                      onClick={() => setPromptsNotesSubTab('notes')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        promptsNotesSubTab === 'notes'
                          ? 'bg-cyan-500 text-black shadow-md'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Mes notes ({notes.length})
                    </button>
                  </div>
                </div>
                {promptsNotesSubTab === 'prompts' ? (
                  <PromptLibraryView
                    prompts={prompts}
                    onAddPrompt={handleAddPrompt}
                    onDeletePrompt={handleDeletePrompt}
                    onSendToOrchestrator={handleUsePrompt}
                    onNavigateTab={handleNavigateTab}
                    apiKeys={apiKeys}
                    userKey={currentUser?.uid ? `${currentUser.uid}_${currentProfile.id}` : currentProfile.id}
                  />
                ) : (
                  <NotesView
                    notes={notes}
                    onSaveNotes={(updatedNotes) => {
                      setNotes(updatedNotes);
                    }}
                    apiKeys={apiKeys}
                  />
                )}
              </div>
            )}

            {/* Fallback protection */}
            {![
              'home',
              'orchestrator',
              'project_auditor',
              'creative_studio',
              'holospin',
              'suno_audio',
              'agent_autonomous',
              'browser_operator',
              'video_viral',
              'dossier_renseignement',
              'wildcard',
              'photo_album',
              'structured_prompt',
              'skills_academy',
              'technical_audit',
              'arena',
              'api_vault',
              'budget',
              'prompts_notes',
              'ai_atlas',
            ].includes(activeTab) && (
              <div className="flex flex-col items-center justify-center h-full min-h-[350px] text-zinc-400 gap-3 p-6 text-center">
                <p className="text-sm text-zinc-300 font-medium">Espace non trouvé ou en cours de chargement</p>
                <button
                  onClick={() => handleNavigateTab('home')}
                  className="px-4 py-2 rounded-xl bg-cyan-500 text-black text-xs font-bold hover:bg-cyan-400 transition-colors cursor-pointer shadow-md"
                >
                  Retourner à l'Accueil
                </button>
              </div>
            )}
            </React.Suspense>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom Status & Legal Bar - Desktop only, hidden in immersive mode */}
      {!isImmersiveMode && (
        <footer
          className={`hidden md:flex border-t px-4 py-2 text-[11px] items-center justify-between gap-2 transition-colors duration-150 ${
            isDark
              ? 'border-white/10 bg-[#0c0e18] text-zinc-400'
              : 'border-slate-200 bg-slate-100 text-slate-600'
          }`}
        >
          <div className="flex items-center gap-3">
            <button
              onClick={() => setIsCloudDiagnosticOpen(true)}
              className="flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 cursor-pointer transition-all bg-emerald-500/10 hover:bg-emerald-500/20 px-2 py-0.5 rounded-lg border border-emerald-500/30"
              title="Tester la connexion et l'isolation des sessions Cloud Firestore"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-semibold">Synchronisation cloud active</span>
              <span className="text-[9px] font-bold uppercase bg-emerald-500/30 text-emerald-300 px-1 rounded">
                Tester
              </span>
            </button>
            <span className={isDark ? 'text-zinc-600' : 'text-slate-300'}>|</span>
            <span>
              Profil actif : <strong className={isDark ? 'text-zinc-200' : 'text-slate-900'}>{currentProfile.name}</strong>
            </span>
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={() => handleOpenLegal('cgu')}
              className="hover:text-amber-500 transition-colors"
            >
              CGU
            </button>
            <span>•</span>
            <button
              onClick={() => handleOpenLegal('privacy')}
              className="hover:text-emerald-500 transition-colors"
            >
              Confidentialité & RGPD
            </button>
            <span>•</span>
            <button
              onClick={() => handleOpenLegal('security')}
              className="hover:text-cyan-500 transition-colors"
            >
              Sécurité des Clés
            </button>
            <span>•</span>
            <button
              onClick={() => handleOpenLegal('mentions')}
              className="hover:text-amber-500 transition-colors"
            >
              Mentions Légales
            </button>
          </div>
        </footer>
      )}


      {/* Command Palette (⌘K) */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNavigate={handleNavigateTab}
        onSelectPrompt={(text) => handleInjectToOrchestrator(text)}
        onSelectModel={(modelId) => handleInjectToOrchestrator('', modelId)}
        onOpenTranscriber={() => setIsTranscriberOpen(true)}
        onOpenJarvis={() => setIsJarvisVoiceOpen(true)}
        onOpenToolsHub={() => { closeToolMenus(); setIsToolsHubOpen(true); }}
        isAdmin={isAdmin}
      />


      {/* Legal Center Modal */}
      <LegalTermsModal
        isOpen={isLegalModalOpen}
        onClose={() => setIsLegalModalOpen(false)}
        initialTab={legalModalTab}
        onOpenAccountDeletion={() => setIsAccountDeletionOpen(true)}
      />

      {/* Profile Switcher Modal */}
      <ProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        profiles={profiles}
        currentProfile={currentProfile}
        onSelectProfile={setCurrentProfile}
        onCreateProfile={handleCreateProfile}
        onDeleteProfile={handleDeleteProfile}
        currentUser={currentUser}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
      />

      {/* Auth & Google Login Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentUser={currentUser}
        onOpenAccountDeletion={() => setIsAccountDeletionOpen(true)}
        onOpenAdminModal={() => setIsAdminSubModalOpen(true)}
      />

      {/* Account Deletion & Right to Erasure Modal */}
      <AccountDeletionModal
        isOpen={isAccountDeletionOpen}
        onClose={() => setIsAccountDeletionOpen(false)}
        currentUser={currentUser}
        onAccountDeleted={() => setCurrentUser(null)}
      />

      {/* Changelog & Blog Modal */}
      <ChangelogBlogModal
        isOpen={isChangelogOpen}
        onClose={() => setIsChangelogOpen(false)}
      />

      {/* Persistent Memory Modal */}
      <MemoryManagerModal
        isOpen={isMemoryOpen}
        onClose={() => setIsMemoryOpen(false)}
        userId={currentUser?.uid}
      />

      {/* Global Settings & Configuration Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        apiKeys={apiKeys}
        isVaultLocked={isVaultLocked}
        onToggleVaultLock={handleToggleVaultLock}
        onOpenVaultTab={() => handleNavigateTab('api_vault')}
        onSaveKey={handleSaveKey}
        onDeleteKey={handleDeleteKey}
        currentProfile={currentProfile}
        onOpenProfileModal={() => setIsProfileModalOpen(true)}
        onOpenMemory={() => setIsMemoryOpen(true)}
        onOpenChangelog={() => setIsChangelogOpen(true)}
        onOpenLegal={handleOpenLegal}
        currentUser={currentUser}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onOpenAdminSubscriptions={() => setIsAdminSubModalOpen(true)}
        userSubscription={userSubscription}
        onNavigateTab={handleNavigateTab}
        onOpenAccountDeletion={() => setIsAccountDeletionOpen(true)}
        onOpenCloudDiagnostic={() => setIsCloudDiagnosticOpen(true)}
      />

      {/* Cloud Session Diagnostic & Isolation Verification Modal */}
      <CloudSessionDiagnosticModal
        isOpen={isCloudDiagnosticOpen}
        onClose={() => setIsCloudDiagnosticOpen(false)}
        currentUser={currentUser}
        conversations={conversations}
        onOpenAuth={() => setIsAuthModalOpen(true)}
      />

      {/* Admin Subscription & Client Management Modal */}
      {isAdmin && (
        <AdminSubscriptionModal
          isOpen={isAdminSubModalOpen}
          onClose={() => {
            setIsAdminSubModalOpen(false);
            if (currentUser) refreshSubscription(currentUser);
          }}
          currentUserEmail={currentUser?.email}
        />
      )}

      {/* Usage Guide & Interactive Support Chat Modal */}
      <UsageGuideChatModal
        isOpen={isUsageGuideOpen}
        onClose={() => setIsUsageGuideOpen(false)}
        activeTab={activeTab}
        setActiveTab={handleNavigateTab}
        apiKeys={apiKeys}
        onOpenApiVault={() => handleNavigateTab('api_vault')}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      {/* Central Enterprise Knowledge Base Modal (LAPTEK) - Réservé Super-Admin */}
      {isAdmin && (
        <EnterpriseKnowledgeModal
          isOpen={isKnowledgeModalOpen}
          onClose={() => setIsKnowledgeModalOpen(false)}
          currentUserEmail={currentUser?.email}
        />
      )}

      {/* Studio Parameters Drawer */}
      <LaptekStudioParameterDrawer
        isOpen={isStudioParamsOpen}
        onClose={() => setIsStudioParamsOpen(false)}
        params={studioParams}
        onChangeParams={setStudioParams}
        apiKeys={apiKeys}
        onOpenVault={() => {
          handleNavigateTab('api_vault');
          setIsStudioParamsOpen(false);
        }}
      />

      {/* Ultra Mobile Bottom Navigation Bar (Smartphone First) */}
      <LaptekMobileBottomBar
        activeTab={activeTab}
        onNavigateTab={handleNavigateTab}
        onOpenToolsHub={() => { closeToolMenus(); setIsToolsHubOpen(true); }}
      />

      {/* NEXUS AI 3D Holographic Fullscreen Immersive Voice Orb (Mobile-First) */}
      <NexusVoiceOrbScreen
        key={currentUser?.uid || 'guest'}
        isOpen={isJarvisVoiceOpen}
        onClose={() => setIsJarvisVoiceOpen(false)}
        conversation={conversations.find((c) => c.id === activeConvId) || conversations[0]}
        onUpdateConversation={handleUpdateConversation}
        apiKeys={apiKeys}
        onLogExpense={handleLogExpense}
        selectedModel={studioParams.modelId}
        userEmail={currentUser?.email || undefined}
        onNavigateTab={handleNavigateTab}
        onAgentCreateNote={handleAgentCreateNote}
        onOpenToolsHub={() => { closeToolMenus(); setIsToolsHubOpen(true); }}
      />

      {/* Hub Central de tous les Outils d'Origine (Raccourci Alt + O) */}
      <OriginalToolsHubModal
        isOpen={isToolsHubOpen}
        onClose={() => setIsToolsHubOpen(false)}
        onNavigateTab={handleNavigateTab}
        activeTab={activeTab}
        onOpenJarvisVoice={() => setIsJarvisVoiceOpen(true)}
        onOpenTranscriber={() => setIsTranscriberOpen(true)}
        onOpenKnowledge={() => setIsKnowledgeModalOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenApiVault={() => handleNavigateTab('api_vault')}
        isAdmin={isAdmin}
      />

      {/* Dedicated Audio Transcription Modal (gemini-3.5-transcribe) */}
      <AudioTranscriberModal
        isOpen={isTranscriberOpen}
        onClose={() => setIsTranscriberOpen(false)}
        apiKeys={apiKeys}
        userEmail={currentUser?.email || undefined}
        onInsertToChat={(text) => {
          window.dispatchEvent(
            new CustomEvent('cockpit_inject_prompt', {
              detail: {
                prompt: text,
                openLivePreview: false,
                autoSend: false,
              },
            })
          );
          handleNavigateTab('orchestrator');
        }}
        onInsertToNotes={(text) => {
          const newNote: NoteItem = {
            id: `note_${Date.now()}`,
            title: `Note Vocale ${new Date().toLocaleDateString('fr-FR')}`,
            content: text,
            updated: Date.now(),
          };
          setNotes((prev) => [newNote, ...prev]);
          handleNavigateTab('prompts_notes');
        }}
        onInsertToPromptLibrary={(title, prompt) => {
          const newPrompt: PromptItem = {
            id: `prompt_${Date.now()}`,
            cat: 'custom',
            title,
            model: 'gemini-3.5-transcribe',
            text: prompt,
            isCustom: true,
            updatedAt: Date.now(),
          } as PromptWithTime;
          setPrompts((prev) => [newPrompt, ...prev]);
          handleNavigateTab('prompts_notes');
        }}
      />

      {/* Alerte discrète de synchro cloud (chargement/enregistrement échoué, document proche de 1 Mo) */}
      {currentUser && syncStatusMessage(cloudSync) && cloudBannerDismissed !== syncStatusMessage(cloudSync) && (
        <div
          role="alert"
          id="cloudSyncBanner"
          data-testid="cloud-sync-banner"
          // En HAUT de l'écran : en bas, la bannière (z-50) recouvrait la zone de saisie du chat et bloquait l'envoi.
          className="fixed top-3 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-lg border border-amber-500/40 bg-[#1a1408]/95 px-3 py-2 text-xs text-amber-200 shadow-xl backdrop-blur-md"
        >
          <span>{syncStatusMessage(cloudSync)}</span>
          {cloudSync.kind === 'load_failed' && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="shrink-0 rounded border border-amber-400/50 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/20"
            >
              Réessayer
            </button>
          )}
          <button
            type="button"
            aria-label="Masquer l'alerte de synchronisation"
            onClick={() => setCloudBannerDismissed(syncStatusMessage(cloudSync))}
            className="shrink-0 rounded px-1.5 py-0.5 text-amber-300 hover:bg-amber-500/20"
          >
            ✕
          </button>
        </div>
      )}

      {/* Permanent Floating Usage Guide & Assistant Launcher */}
      <button
        onClick={() => setIsUsageGuideOpen(true)}
        className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-5 right-4 z-40 min-h-11 items-center gap-2 rounded-full border border-cyan-500/40 bg-[#0d101d]/95 px-3.5 py-2.5 text-xs font-bold text-cyan-200 shadow-xl backdrop-blur-md hover:bg-cyan-600/20 hover:border-cyan-400 hover:scale-105 transition-all group active:scale-95 ${
          activeTab === 'orchestrator' ? 'hidden md:flex' : 'flex'
        }`}
        title="Ouvrir le Guide Pas à Pas & Chat d'Assistance Dédié"
        id="floatingUsageGuideBtn"
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-400" />
        </span>
        <HelpCircle className="h-4 w-4 text-cyan-400 group-hover:rotate-12 transition-transform" />
        <span className="hidden sm:inline">Guide & Chat Support</span>
      </button>
      <McpConfirmHost />
    </div>
  );
}
