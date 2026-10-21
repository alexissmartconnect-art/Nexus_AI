import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Send,
  Paperclip,
  Sparkles,
  Bot,
  Globe,
  Zap,
  RotateCcw,
  Download,
  Upload,
  Copy,
  Check,
  FileText,
  Image as ImageIcon,
  CheckCircle2,
  Trash2,
  Square,
  AlertCircle,
  Clock,
  Coins,
  Cpu,
  Plus,
  Compass,
  ChevronDown,
  Layers,
  Search,
  RefreshCw,
  Info,
  FileJson,
  FileDown,
  FileUp,
  SlidersHorizontal,
  FolderDown,
  BookMarked,
  MoreHorizontal,
  X,
  Maximize2,
  Minimize2,
  Menu,
  Mic,
  MicOff,
  ArrowDown,
  Flame,
  Presentation,
  BrainCircuit,
  KeyRound,
  Video,
  Film,
  Wand2,
  Loader2,
  Users,
  Scale,
  Swords,
  Crown,
  ArrowRight,
  Code2,
  Music,
  FolderSearch,
  GraduationCap,
  Command,
  ExternalLink,
  ShieldCheck,
  MonitorPlay,
  Eye,
  Layout,
  Volume2,
  VolumeX,
  Radio,
  Headphones,
} from 'lucide-react';
import { LaptekLogoIcon } from './LaptekLogoIcon';
import { NexusHolographicOrb3D, NexusOrbState } from './NexusHolographicOrb3D';
import { ParallaxCard } from './ParallaxCard';
import { NexusSpeechSynthesizer } from '../lib/nexusSpeechSynthesis';
import {
  Conversation,
  Message,
  Attachment,
  ApiKeyRecord,
  ModelSpec,
  MessageMediaItem,
  ChatExecutionMode,
  ChatTeamMember,
  RequestTelemetry,
} from '../types';
import { DEFAULT_CHAT_TEAM_PRESETS } from '../data/chatTeamPresets';
import { MultiApiTeamModal } from './chat/MultiApiTeamModal';
import { MultiModelMessageCard } from './chat/MultiModelMessageCard';
import { AnonymityTelemetryModal } from './chat/AnonymityTelemetryModal';
import {
  parseChatMentions,
  executeChatTeamSquad,
  executeChatTeamConsensus,
  executeChatTeamArenaCompare,
} from '../lib/teamOrchestrator';
import { parseUploadedDocument } from '../lib/documentExtractor';
import { generateConversationPDF, generateMessagePDF } from '../lib/pdfGenerator';
import { getFormattedAgentSystemPrompt, parseAgentExecutionJson } from '../lib/cockpitAgentPrompt';
import { AgentExecutionCard } from './AgentExecutionCard';
import {
  MASTER_MODELS_CATALOG,
  calculateCostEur,
  PROVIDER_METADATA,
  CAPABILITY_METADATA,
  determineSmartAutoRoute,
  SmartRouteDecision,
  getOrchestratorLeadModel,
  setOrchestratorLeadModel,
  isChefDelegationModeEnabled,
  syncLiveModelsCatalog,
} from '../lib/pricing';
import { generateStyledDocumentPDF } from '../lib/pdfGenerator';
import {
  executeOrchestratedChat,
  executeOrchestratedChatParallel,
  streamOrchestratedChat,
  generateMediaImage,
  generateMediaVideo,
  fetchCreditsStatus,
} from '../lib/orchestratorEngine';
import { getCacheStats } from '../lib/semanticCache';
import { ModelSelectorModal } from './ModelSelectorModal';
import { ChefOrchestratorMenu } from './ChefOrchestratorMenu';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ChatMediaStudioModal } from './ChatMediaStudioModal';
import { ChatMediaCard } from './ChatMediaCard';
import { AiActivityProgress } from './AiActivityProgress';
import { GoogleStudioLivePreview } from './webStudio/GoogleStudioLivePreview';
import { ProWebBuilderStudio } from './webStudio/ProWebBuilderStudio';
import { WebProjectFile } from './webStudio/webStudioTypes';
import { VoiceAudioRecorder, VoiceRecorderState } from '../lib/voiceAudioRecorder';
import {
  extractWebFilesFromMessage,
  isWebBuildingQuery,
  mergeProjectFiles,
  BANANA_STORE_PROJECT_FILES,
} from '../lib/webArtifactExtractor';
import { useTaskTracker } from '../context/TaskActivityContext';

interface OrchestratorViewProps {
  conversations: Conversation[];
  activeConversationId: string;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onDeleteConversation: (id: string) => void;
  onUpdateConversation: (conv: Conversation) => void;
  onImportConversations?: (imported: Conversation[]) => void;
  onClearAllConversations?: () => void;
  apiKeys: ApiKeyRecord[];
  onLogExpense: (amount: number, desc: string, model: string, tokens: number) => void;
  onOpenVault: () => void;
  onSaveNote?: (title: string, content: string) => void;
  onOpenPromptsNotes?: () => void;
  onNavigateTab?: (tab: string) => void;
  injectedPrompt?: string;
  injectedModel?: string | null;
  onClearInjectedPrompt?: () => void;
  isAdmin?: boolean;
  userEmail?: string;
  onOpenOrb?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenRadialWheel?: () => void;
}

export const OrchestratorView: React.FC<OrchestratorViewProps> = ({
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
  onUpdateConversation,
  onImportConversations,
  onClearAllConversations,
  apiKeys,
  onLogExpense,
  onOpenVault,
  onSaveNote,
  onOpenPromptsNotes,
  onNavigateTab,
  injectedPrompt,
  injectedModel,
  onClearInjectedPrompt,
  isAdmin = false,
  userEmail,
  onOpenOrb,
  onOpenCommandPalette,
  onOpenRadialWheel,
}) => {
  const currentConv =
    conversations.find((c) => c.id === activeConversationId) || conversations[0];

  const [inputMessage, setInputMessage] = useState('');

  const handleSelectPromptStarter = useCallback((text: string) => {
    setInputMessage(text);
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.selectionStart = textareaRef.current.value.length;
        textareaRef.current.selectionEnd = textareaRef.current.value.length;
      }
    }, 50);
  }, []);

  const handleCardNavigate = useCallback(
    (targetTab: string) => {
      console.log('%c🚀 [OrchestratorView] Clic Raccourci -> Navigation vers onglet:', 'color: #06b6d4; font-weight: bold;', targetTab);
      if (onNavigateTab) {
        onNavigateTab(targetTab);
      }
      window.dispatchEvent(new CustomEvent('cockpit_navigate_tab', { detail: { tab: targetTab } }));
    },
    [onNavigateTab]
  );
  const [orchestratorLeadModel, setOrchestratorLeadModelState] = useState<string>(() => {
    return getOrchestratorLeadModel(apiKeys);
  });
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    const lead = getOrchestratorLeadModel(apiKeys);
    if (currentConv?.model) {
      const hasGoogle = apiKeys.some(
        (k) => (k.provider === 'google' || k.provider === 'gemini') && k.key?.trim()
      );
      if (!hasGoogle && currentConv.model.includes('gemini')) {
        return lead;
      }
      return currentConv.model;
    }
    return lead;
  });
  const [isChefMenuOpen, setIsChefMenuOpen] = useState(false);
  const [isChefDelegationActive, setIsChefDelegationActive] = useState<boolean>(() => isChefDelegationModeEnabled());
  const [isAutoRouting, setIsAutoRouting] = useState(true);
  const [isWebSearch, setIsWebSearch] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);

  // Live 3.8 Holographic Orb & Google Human Voice State
  const [orchestratorViewMode, setOrchestratorViewMode] = useState<'combined' | 'orb_stage' | 'chat_workspace'>('combined');
  const [orbState, setOrbState] = useState<NexusOrbState>('idle');
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [isOrbBannerOpen, setIsOrbBannerOpen] = useState<boolean>(true);
  const [selectedVoice, setSelectedVoice] = useState<'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr'>(() => {
    try {
      return (localStorage.getItem('nexus_orb_live_voice') as any) || 'Puck';
    } catch {
      return 'Puck';
    }
  });
  const [isAutoTtsEnabled, setIsAutoTtsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('nexus_auto_tts') === 'true';
    } catch {
      return false;
    }
  });
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const synthRef = useRef<NexusSpeechSynthesizer | null>(null);

  // Initialize NexusSpeechSynthesizer and audio level listeners
  useEffect(() => {
    const synth = NexusSpeechSynthesizer.getInstance();
    synthRef.current = synth;
    synth.setCallbacks({
      onStart: () => {
        setOrbState('speaking');
      },
      onEnd: () => {
        setOrbState('idle');
        setPlayingMessageId(null);
        setAudioLevel(0);
      },
      onError: () => {
        setOrbState('idle');
        setPlayingMessageId(null);
        setAudioLevel(0);
      },
      onAudioLevel: (level) => {
        setAudioLevel(level);
      },
    });

    return () => {
      synth.stop();
    };
  }, []);

  const handleSpeakMessage = async (msgId: string, text: string) => {
    const geminiKey = apiKeys.find((k) => (k.provider === 'gemini' || k.provider === 'google') && k.key?.trim())?.key;
    if (playingMessageId === msgId) {
      synthRef.current?.stop();
      setPlayingMessageId(null);
      setOrbState('idle');
      setAudioLevel(0);
      return;
    }
    setPlayingMessageId(msgId);
    setOrbState('speaking');
    try {
      await synthRef.current?.speak(text, {
        voiceName: selectedVoice,
        apiKey: geminiKey,
        userEmail: userEmail,
      });
    } catch (e) {
      console.warn('Erreur lecture vocale Google:', e);
      setPlayingMessageId(null);
      setOrbState('idle');
      setAudioLevel(0);
    }
  };

  const handleSelectVoice = (voice: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr') => {
    setSelectedVoice(voice);
    localStorage.setItem('nexus_orb_live_voice', voice);
  };

  const handleToggleAutoTts = () => {
    const nextVal = !isAutoTtsEnabled;
    setIsAutoTtsEnabled(nextVal);
    localStorage.setItem('nexus_auto_tts', String(nextVal));
  };

  // Synchronisation avec l'indicateur d'activité dans la barre de navigation
  useTaskTracker('orchestrator-chat', isGenerating, {
    label: isWebSearch ? 'Recherche Web & Inférence...' : 'Génération de réponse IA...',
    tabId: 'orchestrator',
    type: isWebSearch ? 'search' : 'ai',
  });
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [systemPrompt, setSystemPrompt] = useState(
    currentConv?.systemPrompt ||
      'Tu es un assistant IA d’élite, précis, concis, bienveillant et expert en développement, analyse et rédaction. Réponds en français soigné.'
  );
  const [showSystemConfig, setShowSystemConfig] = useState(false);
  const [isAgentMode, setIsAgentMode] = useState<boolean>(() => {
    return localStorage.getItem('cockpit_agent_mode') === 'true';
  });

  const toggleAgentMode = () => {
    const nextVal = !isAgentMode;
    setIsAgentMode(nextVal);
    localStorage.setItem('cockpit_agent_mode', String(nextVal));
    if (nextVal) {
      setSystemPrompt(getFormattedAgentSystemPrompt('cockpit-agent-v13', userEmail || 'utilisateur'));
    }
  };
  const [autoRouteReason, setAutoRouteReason] = useState<string | null>(null);
  const [isMobileHistoryOpen, setIsMobileHistoryOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Team Squad & Multi-API Collaboration State
  const [chatExecutionMode, setChatExecutionMode] = useState<ChatExecutionMode>(() => {
    return (localStorage.getItem('cockpit_chat_exec_mode') as ChatExecutionMode) || 'solo';
  });
  const [chatTeamMembers, setChatTeamMembers] = useState<ChatTeamMember[]>(() => {
    try {
      const saved = localStorage.getItem('cockpit_chat_team_members');
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_CHAT_TEAM_PRESETS[0].members;
  });
  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);

  const handleSelectTeamMode = (mode: ChatExecutionMode) => {
    setChatExecutionMode(mode);
    localStorage.setItem('cockpit_chat_exec_mode', mode);
  };

  const handleUpdateTeamMembers = (members: ChatTeamMember[]) => {
    setChatTeamMembers(members);
    localStorage.setItem('cockpit_chat_team_members', JSON.stringify(members));
  };

  // Dynamic Live Catalog & Modal State
  const [isModelModalOpen, setIsModelModalOpen] = useState(false);
  const [starterCategory, setStarterCategory] = useState<'chat' | 'web' | 'media' | 'strategy' | 'audit'>('chat');

  // Anonymity & Telemetry Inspection Modal State
  const [isAnonymityModalOpen, setIsAnonymityModalOpen] = useState(false);
  const [inspectedMessage, setInspectedMessage] = useState<Message | null>(null);
  const [lastRequestTelemetry, setLastRequestTelemetry] = useState<RequestTelemetry | null>(null);
  const [elapsedStreamSeconds, setElapsedStreamSeconds] = useState<number>(0);

  // In-Chat Media Studio & Credits Modal State
  const [isMediaStudioModalOpen, setIsMediaStudioModalOpen] = useState(false);
  const [mediaStudioTab, setMediaStudioTab] = useState<'image' | 'video' | 'credits'>('image');
  const [mediaStudioPrompt, setMediaStudioPrompt] = useState('');
  const [lightboxMedia, setLightboxMedia] = useState<MessageMediaItem | null>(null);

  const handleInsertMediaFromStudio = (
    prompt: string,
    mediaItem: MessageMediaItem,
    assistantText?: string
  ) => {
    const userMsg: Message = {
      id: `msg_${Date.now()}_req`,
      role: 'user',
      content: `${mediaItem.type === 'video' ? '🎬 Vidéo IA' : '🎨 Image IA'} : ${prompt}`,
      time: new Date().toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    const assistantMsg: Message = {
      id: `msg_${Date.now()}_resp`,
      role: 'assistant',
      content: assistantText || `Média généré avec succès avec **${mediaItem.model}**`,
      model: mediaItem.model,
      modelEmoji: mediaItem.type === 'video' ? '🎬' : '🎨',
      media: [mediaItem],
      time: new Date().toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      provider: mediaItem.engine,
    };

    const updated = {
      ...currentConv,
      messages: [...(currentConv.messages || []), userMsg, assistantMsg],
    };
    onUpdateConversation(updated);
  };

  // Unified Live Web Preview & Artifact Studio state
  const [isLivePreviewOpen, setIsLivePreviewOpen] = useState<boolean>(false);
  const [livePreviewFiles, setLivePreviewFiles] = useState<WebProjectFile[]>([]);
  const [livePreviewTitle, setLivePreviewTitle] = useState<string>('Site Web Live Sandbox');
  const [activeMobileWorkspaceTab, setActiveMobileWorkspaceTab] = useState<'chat' | 'preview'>('chat');

  // Automatically find and sync web files from recent messages
  useEffect(() => {
    if (!currentConv?.messages || currentConv.messages.length === 0) return;
    for (let i = currentConv.messages.length - 1; i >= 0; i--) {
      const msg = currentConv.messages[i];
      if (msg.role === 'assistant' && msg.content) {
        const extracted = extractWebFilesFromMessage(msg.content);
        if (extracted.length > 0) {
          setLivePreviewFiles(extracted);
          break;
        }
      }
    }
  }, [currentConv?.id, currentConv?.messages]);

  // Listen for external web code load events (e.g. from code blocks in chat)
  useEffect(() => {
    const handleLoadWebCode = (e: Event) => {
      const customEvt = e as CustomEvent<{ code: string; language?: string; title?: string }>;
      if (customEvt.detail?.code) {
        const extracted = extractWebFilesFromMessage(customEvt.detail.code);
        if (extracted.length > 0) {
          setLivePreviewFiles(extracted);
        } else {
          setLivePreviewFiles([{ path: 'index.html', content: customEvt.detail.code }]);
        }
        if (customEvt.detail.title) {
          setLivePreviewTitle(customEvt.detail.title);
        }
        setIsLivePreviewOpen(true);
        setActiveMobileWorkspaceTab('preview');
      }
    };

    window.addEventListener('cockpit_load_web_code', handleLoadWebCode);
    return () => window.removeEventListener('cockpit_load_web_code', handleLoadWebCode);
  }, []);

  const [generatingMissingImageId, setGeneratingMissingImageId] = useState<string | null>(null);

  const handleGenerateMissingImage = async (msgId: string, customPrompt?: string) => {
    if (!currentConv) return;
    const targetMsg = currentConv.messages?.find((m) => m.id === msgId);
    if (!targetMsg) return;

    let prompt = customPrompt;
    if (!prompt) {
      const match = targetMsg.content.match(/«\s*([^»]+)\s*»/);
      prompt = match ? match[1] : 'chat en 3D 4K';
    }

    setGeneratingMissingImageId(msgId);
    try {
      const customKey = apiKeys.find((k) => (k.provider === 'gemini' || k.provider === 'google') && k.key?.trim())?.key;
      const cleanPrompt = prompt.trim();
      const isVertical = targetMsg.content.includes('9:16') || cleanPrompt.includes('9:16');
      const isHorizontal = targetMsg.content.includes('16:9') || cleanPrompt.includes('16:9');
      const targetAspect = isVertical ? '9:16' : isHorizontal ? '16:9' : '1:1';

      const imgRes = await generateMediaImage(
        {
          prompt: cleanPrompt,
          engine: 'banana',
          aspectRatio: targetAspect,
          customApiKey: customKey,
        },
        abortControllerRef.current?.signal
      );

      const mediaItem: MessageMediaItem = {
        id: `img_${Date.now()}`,
        type: 'image',
        url: imgRes.imageUrl,
        proxyUrl: imgRes.proxyUrl,
        prompt: cleanPrompt,
        engine: imgRes.engine || 'banana',
        model: imgRes.model || 'Gemini Nano Banana / Flux',
        aspectRatio: targetAspect,
        seed: imgRes.seed,
        freeTier: imgRes.freeTier,
        creditInfo: imgRes.creditInfo,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      const updatedMessages = currentConv.messages.map((m) => {
        if (m.id === msgId) {
          return {
            ...m,
            media: [...(m.media || []), mediaItem],
          };
        }
        return m;
      });

      onUpdateConversation({
        ...currentConv,
        messages: updatedMessages,
      });
    } catch (err: any) {
      console.error('Erreur lors de la génération de l’image manquante:', err);
    } finally {
      setGeneratingMissingImageId(null);
    }
  };
  const [customCatalog, setCustomCatalog] = useState<ModelSpec[]>(() => {
    try {
      const saved = localStorage.getItem('cockpit_synced_models_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const existingIds = new Set(parsed.map((m: ModelSpec) => m.id));
          const missingMaster = MASTER_MODELS_CATALOG.filter((m) => !existingIds.has(m.id));
          return [...parsed, ...missingMaster];
        }
      }
    } catch {
      // ignore
    }
    return MASTER_MODELS_CATALOG;
  });
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(() => {
    return localStorage.getItem('cockpit_models_last_sync') || null;
  });
  const [isSyncingModels, setIsSyncingModels] = useState(false);
  const [smartDecision, setSmartDecision] = useState<SmartRouteDecision | null>(null);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [isInputExpanded, setIsInputExpanded] = useState(false);

  // Quick theme selector dropdown & voice input & scroll to bottom state
  const [isQuickThemeOpen, setIsQuickThemeOpen] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceRecorderState>({
    status: 'idle',
    durationSec: 0,
    audioLevel: 0,
    interimText: '',
    errorMessage: null,
    errorActionHint: null,
  });
  const voiceRecorderRef = useRef<VoiceAudioRecorder | null>(null);
  const initialInputTextRef = useRef<string>('');

  const QUICK_THEMES = [
    { id: 'gemini', label: '⭐ Google Gemini 3.8 Flash (Chef Vision)', modelId: 'gemini-3.8-flash', emoji: '⭐' },
    { id: 'free', label: '🆓 100% Gratuit (OpenRouter Free)', modelId: 'openrouter/free', emoji: '🆓' },
    { id: 'fast', label: '🚀 Ultra-Rapide (Groq Llama 3.3)', modelId: 'groq/llama-3.3-70b-versatile', emoji: '🚀' },
    { id: 'code', label: '⚡ Code & Dev (Codestral)', modelId: 'mistral/codestral-latest', emoji: '⚡' },
    { id: 'mistral_large', label: '🇪🇺 Mistral Large 2 (Souverain)', modelId: 'mistral/mistral-large-latest', emoji: '🇪🇺' },
    { id: 'gemini_pro', label: '📚 Gemini 3.1 Pro (2M Tokens & Raisonnement)', modelId: 'gemini-3.1-pro-preview', emoji: '📚' },
    { id: 'groq_mixtral', label: '⚡ Groq Mixtral 8x7B (LPU)', modelId: 'groq/mixtral-8x7b-32768', emoji: '⚡' },
    { id: 'reasoning', label: '🧠 Raisonnement (Claude 3.7)', modelId: 'openrouter/anthropic/claude-3.7-sonnet', emoji: '🧠' },
    { id: 'agnes', label: '🌸 Agnes 2.5 Flash (Zéro Rétention)', modelId: 'agnes/agnes-2.5-flash', emoji: '🌸' },
  ];

  const CHEF_PRESETS = [
    { id: 'gemini-3.8-flash', label: '🌐 Gemini 3.8 Flash (Chef Vision & 1M Tokens)', desc: 'Vision multimodale HD, 1M de contexte et coordination de toutes les API' },
    { id: 'gemini-3.1-pro-preview', label: '👑 Gemini 3.1 Pro (2M Tokens)', desc: 'Contexte XXL 2M tokens, analyse profonde et grand raisonnement' },
    { id: 'openrouter/free', label: '🆓 OpenRouter Free (Routeur Gratuit)', desc: 'Bascule auto gratuite : DeepSeek, Llama 3.3, Qwen' },
    { id: 'groq/llama-3.3-70b-versatile', label: '🚀 Groq Llama 3.3 70B', desc: 'Inférence LPU ultra-rapide 500+ tok/s' },
    { id: 'mistral/codestral-latest', label: '⚡ Mistral Codestral', desc: 'Architecture logicielle & dev 256k' },
    { id: 'mistral/mistral-large-latest', label: '🇪🇺 Mistral Large 2', desc: 'IA souveraine européenne et conformité RGPD' },
    { id: 'groq/mixtral-8x7b-32768', label: '⚡ Groq Mixtral 8x7B', desc: 'MoE haute cadence sur processeur LPU' },
    { id: 'openrouter/anthropic/claude-3.7-sonnet', label: '🧠 Claude 3.7 Sonnet', desc: 'Raisonnement hybride via OpenRouter' },
    { id: 'agnes/agnes-2.5-flash', label: '🌸 Agnes 2.5 Flash', desc: 'Zéro rétention de données & contexte 512k' },
  ];

  const handleSetOrchestratorLead = (modelId: string) => {
    setOrchestratorLeadModel(modelId);
    setOrchestratorLeadModelState(modelId);
    setSelectedModel(modelId);
    setIsAutoRouting(false);
    setIsChefMenuOpen(false);
  };

  const handleApplyQuickTheme = (theme: typeof QUICK_THEMES[0]) => {
    setIsAutoRouting(false);
    setSelectedModel(theme.modelId);
    setIsQuickThemeOpen(false);
  };

  const getGeminiKey = () => {
    const k = apiKeys.find((a) => (a.provider === 'google' || a.provider === 'gemini') && a.key?.trim());
    return k?.key;
  };

  const toggleVoiceInput = async () => {
    // If currently recording or requesting permission, clicking button stops recording and starts transcription
    if (voiceState.status === 'recording' || voiceState.status === 'requesting') {
      if (voiceRecorderRef.current) {
        await voiceRecorderRef.current.stop();
      }
      return;
    }

    if (voiceState.status === 'transcribing') {
      // In progress, ignore duplicate click
      return;
    }

    // Reset any previous error state
    if (voiceRecorderRef.current) {
      voiceRecorderRef.current.clearError();
    }

    const baseText = inputMessage.trim();
    initialInputTextRef.current = baseText;

    if (!voiceRecorderRef.current) {
      voiceRecorderRef.current = new VoiceAudioRecorder({
        getApiKey: getGeminiKey,
        getUserEmail: () => (typeof localStorage !== 'undefined' ? localStorage.getItem('cockpit_last_user_email') || undefined : undefined),
        onStateChange: (st) => {
          setVoiceState(st);
          if (st.status === 'recording') {
            setOrbState('listening');
          } else if (st.status === 'transcribing') {
            setOrbState('processing');
          } else if (st.status === 'idle') {
            setOrbState('idle');
          } else if (st.status === 'error') {
            setOrbState('error');
          }
          // If interim text is received while speaking, update preview in input field
          if (st.status === 'recording' && st.interimText) {
            const currentBase = initialInputTextRef.current;
            setInputMessage(currentBase ? `${currentBase} ${st.interimText}` : st.interimText);
          }
        },
        onTranscriptResult: (text) => {
          const currentBase = initialInputTextRef.current;
          const finalText = text.trim();
          if (finalText) {
            setInputMessage(currentBase ? `${currentBase} ${finalText}` : finalText);
          }
          setOrbState('idle');
        },
      });
    }

    await voiceRecorderRef.current.start();
  };

  const handleCancelVoiceInput = () => {
    if (voiceRecorderRef.current) {
      voiceRecorderRef.current.cancel();
      setInputMessage(initialInputTextRef.current);
    }
  };

  const handleClearVoiceError = () => {
    if (voiceRecorderRef.current) {
      voiceRecorderRef.current.clearError();
    } else {
      setVoiceState((prev) => ({
        ...prev,
        status: 'idle',
        errorMessage: null,
        errorActionHint: null,
      }));
    }
  };

  // Clean up MediaStream and audio resources on component unmount
  useEffect(() => {
    return () => {
      voiceRecorderRef.current?.cancel();
    };
  }, []);

  const handleMessagesScroll = () => {
    if (!messagesContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
    const isUp = scrollHeight - scrollTop - clientHeight > 160;
    setShowScrollBottom(isUp);
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // Dynamic auto-expansion for the input textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const scrollH = textareaRef.current.scrollHeight;
      const maxH = isInputExpanded ? 380 : 180;
      textareaRef.current.style.height = `${Math.min(Math.max(scrollH, 44), maxH)}px`;
    }
  }, [inputMessage, isInputExpanded]);

  // Auto-scroll to bottom of messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentConv?.messages, isGenerating]);

  // Live elapsed generation timer
  useEffect(() => {
    let interval: any;
    if (isGenerating) {
      const start = Date.now();
      interval = setInterval(() => {
        setElapsedStreamSeconds(Math.round((Date.now() - start) / 100) / 10);
      }, 100);
    } else {
      setElapsedStreamSeconds(0);
    }
    return () => clearInterval(interval);
  }, [isGenerating]);

  // Update selected model when conversation changes
  useEffect(() => {
    if (currentConv?.model) {
      const hasGoogle = apiKeys.some(
        (k) => (k.provider === 'google' || k.provider === 'gemini') && k.key?.trim()
      );
      if (!hasGoogle && currentConv.model.includes('gemini')) {
        const lead = getOrchestratorLeadModel(apiKeys);
        setSelectedModel(lead);
      } else {
        setSelectedModel(currentConv.model);
      }
    }
  }, [currentConv?.id, currentConv?.model, apiKeys]);

  // Bascule automatique du Chef selon les clés API configurées :
  // Si l'utilisateur n'a pas de clé Gemini mais possède OpenRouter, Groq, etc.,
  // le Chef bascule immédiatement sans aucune erreur ni blocage !
  useEffect(() => {
    const currentLead = getOrchestratorLeadModel(apiKeys);
    setOrchestratorLeadModelState(currentLead);
    const hasGoogle = apiKeys.some(
      (k) => (k.provider === 'google' || k.provider === 'gemini') && k.key?.trim()
    );
    if (!hasGoogle && selectedModel.includes('gemini')) {
      setSelectedModel(currentLead);
      if (currentConv) {
        onUpdateConversation({ ...currentConv, model: currentLead });
      }
    }
  }, [apiKeys]);

  // Sync Chef lead and delegation mode across the entire app
  useEffect(() => {
    const handleLeadChange = (e: Event) => {
      const customEvt = e as CustomEvent<string>;
      const newLead = customEvt.detail || getOrchestratorLeadModel();
      setOrchestratorLeadModelState(newLead);
      if (isAutoRouting) {
        setSelectedModel(newLead);
      }
    };

    const handleDelegationChange = (e: Event) => {
      const customEvt = e as CustomEvent<boolean>;
      setIsChefDelegationActive(customEvt.detail ?? isChefDelegationModeEnabled());
    };

    window.addEventListener('cockpit_orchestrator_lead_changed', handleLeadChange);
    window.addEventListener('cockpit_chef_delegation_changed', handleDelegationChange);

    return () => {
      window.removeEventListener('cockpit_orchestrator_lead_changed', handleLeadChange);
      window.removeEventListener('cockpit_chef_delegation_changed', handleDelegationChange);
    };
  }, [isAutoRouting]);

  // Handle external prompt injection from Prompts Library, Command Palette, etc.
  useEffect(() => {
    if (injectedPrompt !== undefined && injectedPrompt !== '') {
      setInputMessage(injectedPrompt);
      if (injectedModel) {
        setSelectedModel(injectedModel);
      }
      if (injectedPrompt.length > 180) {
        setIsInputExpanded(true);
      }
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.selectionStart = textareaRef.current.value.length;
          textareaRef.current.selectionEnd = textareaRef.current.value.length;
        }
      }, 100);
      onClearInjectedPrompt?.();
    }

    const handleInjectedEvent = (e: Event) => {
      const customEvt = e as CustomEvent<{
        prompt?: string;
        autoSend?: boolean;
        openLivePreview?: boolean;
        modelId?: string;
      }>;
      if (customEvt.detail?.modelId) {
        setSelectedModel(customEvt.detail.modelId);
      }
      if (customEvt.detail?.openLivePreview) {
        setIsLivePreviewOpen(true);
        setActiveMobileWorkspaceTab('preview');
      }
      if (customEvt.detail?.prompt) {
        const text = customEvt.detail.prompt;
        setInputMessage(text);
        setIsInputExpanded(true);
        if (customEvt.detail?.autoSend) {
          setTimeout(() => {
            handleSendMessage(text, { openPreview: customEvt.detail?.openLivePreview });
          }, 180);
        } else {
          setTimeout(() => {
            if (textareaRef.current) {
              textareaRef.current.focus();
              textareaRef.current.selectionStart = textareaRef.current.value.length;
              textareaRef.current.selectionEnd = textareaRef.current.value.length;
            }
          }, 100);
        }
      }
    };
    window.addEventListener('cockpit_inject_prompt', handleInjectedEvent);

    return () => {
      window.removeEventListener('cockpit_inject_prompt', handleInjectedEvent);
    };
  }, [injectedPrompt, injectedModel, onClearInjectedPrompt]);

  // Live intelligent auto-routing prediction as user types or attaches files
  useEffect(() => {
    if (inputMessage.trim() || attachments.length > 0) {
      const decision = determineSmartAutoRoute(
        inputMessage,
        attachments,
        apiKeys,
        customCatalog,
        orchestratorLeadModel
      );
      setSmartDecision(decision);

      if (isAutoRouting) {
        setSelectedModel(decision.recommendedModelId);
        setAutoRouteReason(`${decision.category} : ${decision.explanation}`);
      }
    } else {
      setSmartDecision(null);
      if (isAutoRouting) {
        setAutoRouteReason(null);
      }
    }
  }, [inputMessage, attachments, isAutoRouting, apiKeys, customCatalog, orchestratorLeadModel]);

  const activeModelSpec =
    customCatalog.find((m) => m.id === selectedModel) ||
    MASTER_MODELS_CATALOG.find((m) => m.id === selectedModel) ||
    MASTER_MODELS_CATALOG[0];

  // Sync models in real-time from all configured independent APIs
  const handleSyncLiveCatalog = async (silent = false) => {
    if (!silent) setIsSyncingModels(true);
    try {
      const res = await syncLiveModelsCatalog(apiKeys, !silent);
      if (res.success && res.models.length > 0) {
        setCustomCatalog(res.models);
        setLastSyncTime(res.timestamp);
        if (!silent) {
          setSyncBanner(`✨ ${res.count} modèles actualisés en direct via les API !`);
          setTimeout(() => setSyncBanner(null), 5000);
        }
      }
    } catch (err) {
      console.error('Error syncing models live:', err);
    } finally {
      if (!silent) setIsSyncingModels(false);
    }
  };

  // Auto-sync models on connection / mount & listen to catalog updates
  useEffect(() => {
    handleSyncLiveCatalog(true);

    const onModelsUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<ModelSpec[]>;
      if (customEvent.detail && Array.isArray(customEvent.detail)) {
        setCustomCatalog(customEvent.detail);
        setLastSyncTime(new Date().toISOString());
      }
    };

    const onModelSwitched = (e: Event) => {
      const customEvent = e as CustomEvent<{ from: string; to: string }>;
      if (customEvent.detail?.to) {
        setSelectedModel(customEvent.detail.to);
      }
    };

    window.addEventListener('cockpit-models-updated', onModelsUpdated);
    window.addEventListener('cockpit-model-switched', onModelSwitched);
    return () => {
      window.removeEventListener('cockpit-models-updated', onModelsUpdated);
      window.removeEventListener('cockpit-model-switched', onModelSwitched);
    };
  }, [apiKeys]);

  // Extract Video Keyframes in Browser
  const extractVideoFrames = async (
    file: File
  ): Promise<{ dataUrl: string; timecode: string }[]> => {
    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      const url = URL.createObjectURL(file);
      video.src = url;

      video.onloadedmetadata = async () => {
        const duration = video.duration || 1;
        const count = 4;
        const frames: { dataUrl: string; timecode: string }[] = [];
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        canvas.width = Math.min(640, video.videoWidth || 640);
        const ratio = (video.videoHeight || 360) / (video.videoWidth || 640);
        canvas.height = Math.round(canvas.width * ratio);

        for (let i = 0; i < count; i++) {
          const time = (duration / (count + 1)) * (i + 1);
          await new Promise<void>((res) => {
            video.currentTime = time;
            video.onseeked = () => {
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const minutes = Math.floor(time / 60);
                const seconds = Math.floor(time % 60);
                const timecode = `${String(minutes).padStart(2, '0')}:${String(
                  seconds
                ).padStart(2, '0')}`;
                frames.push({
                  dataUrl: canvas.toDataURL('image/jpeg', 0.8),
                  timecode,
                });
              }
              res();
            };
          });
        }

        URL.revokeObjectURL(url);
        resolve(frames);
      };

      video.onerror = () => {
        URL.revokeObjectURL(url);
        resolve([]);
      };
    });
  };

  // State for drag & drop visual overlay
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Paste feedback toast
  const [pasteToast, setPasteToast] = useState<string | null>(null);
  const showPasteToast = (msg: string) => {
    setPasteToast(msg);
    setTimeout(() => {
      setPasteToast((cur) => (cur === msg ? null : cur));
    }, 3500);
  };

  // Lock to prevent duplicate processing of the same file/image paste in rapid succession
  const processedFilesLockRef = useRef<Map<string, number>>(new Map());

  // Unified processor for files from file input, clipboard paste, or drag & drop
  const processSingleFile = async (file: File) => {
    // Prevent duplicate processing of the same file within 1200ms
    const signature = `${file.name}_${file.size}_${file.lastModified || 0}_${file.type}`;
    const now = Date.now();
    const lastProcessed = processedFilesLockRef.current.get(signature) || 0;
    if (now - lastProcessed < 1200) {
      return;
    }
    processedFilesLockRef.current.set(signature, now);

    // Clean old entries in lock map
    if (processedFilesLockRef.current.size > 50) {
      for (const [key, time] of processedFilesLockRef.current.entries()) {
        if (now - time > 5000) processedFilesLockRef.current.delete(key);
      }
    }

    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/') || Boolean(file.name && file.name.match(/\.(mp4|webm|mov|mkv)$/i));

    if (isImage) {
      return new Promise<void>((resolve) => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const defaultName = `photo-${new Date().toLocaleTimeString('fr-FR').replace(/:/g, '')}.png`;
          const fileName = file.name || defaultName;
          setAttachments((prev) => [
            ...prev,
            {
              name: fileName,
              type: file.type || 'image/png',
              size: file.size,
              dataUrl: ev.target?.result as string,
              mediaKind: 'image',
            },
          ]);
          showPasteToast(`📸 Photo/Image ajoutée : ${fileName}`);
          resolve();
        };
        reader.onerror = () => resolve();
        reader.readAsDataURL(file);
      });
    } else if (isVideo) {
      try {
        const frames = await extractVideoFrames(file);
        setAttachments((prev) => [
          ...prev,
          {
            name: file.name || 'video-clip.mp4',
            type: file.type || 'video/mp4',
            size: file.size,
            mediaKind: 'video',
            frames: frames.map((f) => f.dataUrl),
            frameTimes: frames.map((f) => f.timecode),
            dataUrl: frames[0]?.dataUrl || null,
          },
        ]);
        showPasteToast(`🎬 Vidéo ajoutée : ${file.name}`);
      } catch (err) {
        console.error('Erreur lors du traitement vidéo :', err);
      }
    } else {
      // PDF, DOCX, XLSX, CSV, TSV, SQL, YAML, SH, TXT, JSON, Code, etc.
      try {
        const doc = await parseUploadedDocument(file);
        const docName = doc.name || file.name;
        setAttachments((prev) => [
          ...prev,
          {
            name: docName,
            type: doc.type || file.type || 'application/octet-stream',
            size: doc.size || file.size,
            text: doc.text,
            dataUrl: doc.dataUrl,
            mediaKind: doc.mediaKind,
          },
        ]);
        showPasteToast(`📄 Document ajouté : ${docName}`);
      } catch (err) {
        console.error('Erreur lors du traitement du document :', err);
      }
    }
  };

  // Handle file uploads from standard input selector
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    if (!files.length) return;

    for (const file of files) {
      await processSingleFile(file);
    }
    e.target.value = '';
  };

  // Handle Clipboard Paste (Images, Screenshots, Documents, Code files)
  const handlePaste = async (e: React.ClipboardEvent) => {
    e.stopPropagation();
    const clipboardData = e.clipboardData;
    if (!clipboardData) return;

    // Check for direct file items in clipboard (Photos, documents, screenshots)
    const items = Array.from(clipboardData.items || []);
    const fileItems = items.filter((item) => item.kind === 'file');

    if (fileItems.length > 0) {
      e.preventDefault();
      for (const item of fileItems) {
        const file = item.getAsFile();
        if (file) {
          await processSingleFile(file);
        }
      }
      return;
    }

    // Also check clipboardData.files directly if items was empty
    if (clipboardData.files && clipboardData.files.length > 0) {
      e.preventDefault();
      for (let i = 0; i < clipboardData.files.length; i++) {
        await processSingleFile(clipboardData.files[i]);
      }
      return;
    }

    // Check for HTML paste with embedded images (copied from web or apps)
    const html = clipboardData.getData('text/html');
    if (html && (html.includes('<img') || html.includes('data:image/'))) {
      const match = html.match(/src=["'](data:image\/[^"']+)["']/i);
      if (match && match[1]) {
        e.preventDefault();
        const dataUrl = match[1];
        const [header] = dataUrl.split(';base64,');
        const mimeType = header.replace('data:', '') || 'image/png';
        const docName = `capture-${Date.now().toString().slice(-4)}.png`;

        const signature = `base64_${dataUrl.length}_${dataUrl.slice(0, 40)}`;
        const now = Date.now();
        if (now - (processedFilesLockRef.current.get(signature) || 0) < 1200) {
          return;
        }
        processedFilesLockRef.current.set(signature, now);

        setAttachments((prev) => [
          ...prev,
          {
            name: docName,
            type: mimeType,
            size: Math.round(dataUrl.length * 0.75),
            dataUrl,
            mediaKind: 'image',
          },
        ]);
        showPasteToast(`📸 Photo collée depuis le presse-papier`);
        return;
      }
    }
  };

  // Global window paste listener: paste images or files even if textarea is not in direct focus
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const activeEl = document.activeElement;
      // Don't intercept if user is typing into an input, textarea or contenteditable element (handled locally)
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          (activeEl as HTMLElement).isContentEditable)
      ) {
        return;
      }
      const clipboardData = e.clipboardData;
      if (!clipboardData) return;

      const items = Array.from(clipboardData.items || []);
      const fileItems = items.filter((item) => item.kind === 'file');
      if (fileItems.length > 0) {
        e.preventDefault();
        for (const item of fileItems) {
          const file = item.getAsFile();
          if (file) processSingleFile(file);
        }
        return;
      }

      if (clipboardData.files && clipboardData.files.length > 0) {
        e.preventDefault();
        for (let i = 0; i < clipboardData.files.length; i++) {
          processSingleFile(clipboardData.files[i]);
        }
        return;
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, []);

  // Drag & Drop Handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDraggingFile(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);

    const files = Array.from(e.dataTransfer.files || []) as File[];
    if (!files.length) return;

    for (const file of files) {
      await processSingleFile(file);
    }
  };

  // Send Message with optional programmatic override and live preview triggering
  const handleSendMessage = async (
    overridePrompt?: string | React.MouseEvent<HTMLButtonElement>,
    options?: { openPreview?: boolean }
  ) => {
    const userText = typeof overridePrompt === 'string' ? overridePrompt.trim() : inputMessage.trim();
    if ((!userText && attachments.length === 0) || isGenerating) return;

    if (options?.openPreview) {
      setIsLivePreviewOpen(true);
      setActiveMobileWorkspaceTab('preview');
    }

    const currentAttachments = [...attachments];

    // Reset input
    setInputMessage('');
    setAttachments([]);

    const newUserMsg: Message = {
      id: `msg_${Date.now()}`,
      role: 'user',
      content: userText,
      attachments: currentAttachments,
      time: new Date().toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    const updatedMessages = [...(currentConv.messages || []), newUserMsg];
    const updatedConv: Conversation = {
      ...currentConv,
      title:
        currentConv.messages.length === 0
          ? userText.slice(0, 40) + (userText.length > 40 ? '...' : '')
          : currentConv.title,
      messages: updatedMessages,
      model: selectedModel,
      systemPrompt,
    };
    onUpdateConversation(updatedConv);

    setIsGenerating(true);
    const t0 = Date.now();

    try {
      abortControllerRef.current = new AbortController();

      // Check for Quick Media Generation Commands or Inquiries in Chat
      const lowerText = userText.toLowerCase().trim();

      // 1. Check Credits / Quotas Command
      if (lowerText === '/credits' || lowerText === '/credit' || lowerText === '/quota' || lowerText === '/solde') {
        const creditsData = await fetchCreditsStatus();
        let creditsSummary = `💳 **Statut des Crédits & Quotas IA en Direct**\n\n`;
        creditsSummary += `> Tous les générateurs gratuits sont **100% opérationnels**.\n\n`;
        creditsData.services.forEach((s) => {
          creditsSummary += `- **${s.name}** : \`${s.quota}\` (${s.creditBalance})\n`;
        });
        creditsSummary += `\n*Cliquez sur le bouton **Crédits & Quotas** dans la barre d'outils pour ouvrir l'inspecteur complet.*`;

        const assistantMsg: Message = {
          id: `msg_${Date.now()}_resp`,
          role: 'assistant',
          content: creditsSummary,
          model: 'Credits Inspector',
          modelEmoji: '💳',
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        };
        onUpdateConversation({
          ...updatedConv,
          messages: [...updatedMessages, assistantMsg],
        });
        setIsGenerating(false);
        return;
      }

      // Check for /pdf or /export-pdf command
      if (lowerText === '/pdf' || lowerText === '/export-pdf') {
        generateConversationPDF(
          updatedConv.title || 'Conversation Cockpit IA',
          updatedConv.messages || [],
          selectedModel
        );

        const assistantMsg: Message = {
          id: `msg_${Date.now()}_resp`,
          role: 'assistant',
          content: '📄 **Export PDF Généré avec succès !** Le document PDF de la conversation complète a été créé et téléchargé.',
          model: 'PDF Exporter',
          modelEmoji: '📄',
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        };
        onUpdateConversation({
          ...updatedConv,
          messages: [...updatedMessages, assistantMsg],
        });
        setIsGenerating(false);
        return;
      }

      // 2. Direct Image Generation Commands (/image, /banana, /flux, /krea, /minimax, /turbo, /h3, 🎨 Image IA, etc.)
      const isImageCommand =
        lowerText.startsWith('/image ') ||
        lowerText.startsWith('/banana ') ||
        lowerText.startsWith('/flux ') ||
        lowerText.startsWith('/krea ') ||
        lowerText.startsWith('/minimax ') ||
        lowerText.startsWith('/turbo ') ||
        lowerText.startsWith('/h3 ') ||
        lowerText.startsWith('🎨 image ia') ||
        lowerText.startsWith('image ia :') ||
        lowerText.startsWith('image ia:') ||
        lowerText.startsWith('image :') ||
        lowerText.startsWith('🎨');

      const isNaturalImageRequest =
        (lowerText.includes('image ia') ||
          lowerText.startsWith('génère une image') ||
          lowerText.startsWith('genere une image') ||
          lowerText.startsWith('générer une image') ||
          lowerText.startsWith('generer une image') ||
          lowerText.startsWith('crée une image') ||
          lowerText.startsWith('cree une image') ||
          lowerText.startsWith('créer une image') ||
          lowerText.startsWith('fais une image') ||
          lowerText.startsWith('fais-moi une image') ||
          lowerText.startsWith('dessine') ||
          lowerText.startsWith('generate an image') ||
          lowerText.startsWith('photo d\'un') ||
          lowerText.startsWith('photo d\'une') ||
          lowerText.startsWith('photo de')) &&
        !lowerText.includes('code') &&
        !lowerText.includes('comment générer') &&
        !lowerText.includes('comment faire') &&
        userText.length < 350;

      if (isImageCommand || isNaturalImageRequest) {
        let cleanPrompt = userText;
        let chosenEngine = 'banana';

        if (lowerText.startsWith('/banana ')) {
          chosenEngine = 'banana';
          cleanPrompt = userText.slice(8).trim();
        } else if (lowerText.startsWith('/flux ')) {
          chosenEngine = 'flux';
          cleanPrompt = userText.slice(6).trim();
        } else if (lowerText.startsWith('/krea ')) {
          chosenEngine = 'krea';
          cleanPrompt = userText.slice(6).trim();
        } else if (lowerText.startsWith('/minimax ')) {
          chosenEngine = 'minimax';
          cleanPrompt = userText.slice(9).trim();
        } else if (lowerText.startsWith('/turbo ')) {
          chosenEngine = 'turbo';
          cleanPrompt = userText.slice(7).trim();
        } else if (lowerText.startsWith('/h3 ')) {
          chosenEngine = 'h3';
          cleanPrompt = userText.slice(4).trim();
        } else if (lowerText.startsWith('/image ')) {
          cleanPrompt = userText.slice(7).trim();
        } else {
          // Clean prefixes like "🎨 Image IA :", "Image IA :", "Génère une image de", etc.
          cleanPrompt = userText
            .replace(/^[🎨🖼️📸\s]*/gu, '')
            .replace(/^(image\s+ia|image)\s*:\s*/i, '')
            .replace(
              /^(génère|genere|générer|generer|crée|cree|créer|dessine|fais(-moi)?\s+(une\s+)?(image|photo|illustration)?|generate\s+an?\s+image\s+of)\s+(une\s+)?(image|photo|illustration)?\s+(de|d'|du|des|of)?\s*/i,
              ''
            )
            .trim();
        }

        if (!cleanPrompt) {
          cleanPrompt = userText.replace(/^[🎨🖼️📸\s]*/gu, '').trim() || 'Art futuriste magnifique 8k';
        }

        // Detect aspect ratio from prompt
        const isVertical = lowerText.includes('9:16') || lowerText.includes('vertical') || lowerText.includes('story');
        const isHorizontal = lowerText.includes('16:9') || lowerText.includes('horizontal') || lowerText.includes('paysage');
        const isFourThree = lowerText.includes('4:3');
        const chosenAspect = isVertical ? '9:16' : isHorizontal ? '16:9' : isFourThree ? '4:3' : '1:1';

        const customKey =
          chosenEngine === 'krea'
            ? apiKeys.find((k) => (k.service.toLowerCase().includes('krea') || k.provider === 'krea') && k.key?.trim())?.key
            : chosenEngine === 'minimax'
            ? apiKeys.find((k) => (k.service.toLowerCase().includes('minimax') || k.provider === 'minimax') && k.key?.trim())?.key
            : apiKeys.find((k) => (k.provider === 'gemini' || k.provider === 'google') && k.key?.trim())?.key;

        const imgRes = await generateMediaImage(
          {
            prompt: cleanPrompt,
            engine: chosenEngine,
            aspectRatio: chosenAspect,
            customApiKey: customKey,
          },
          abortControllerRef.current.signal
        );

        const mediaItem: MessageMediaItem = {
          id: `img_${Date.now()}`,
          type: 'image',
          url: imgRes.imageUrl,
          proxyUrl: imgRes.proxyUrl,
          prompt: cleanPrompt,
          engine: imgRes.engine || chosenEngine,
          model: imgRes.model || 'Gemini Nano Banana / Flux',
          aspectRatio: chosenAspect,
          seed: imgRes.seed,
          freeTier: imgRes.freeTier,
          creditInfo: imgRes.creditInfo,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        const assistantMsg: Message = {
          id: `msg_${Date.now()}_resp`,
          role: 'assistant',
          content: `🎨 **Image IA générée avec succès** via **${mediaItem.model}** :\n\n> *« ${cleanPrompt} »*\n\nFormat : \`${chosenAspect}\` | Crédits : \`${mediaItem.creditInfo || 'Inclus'}\``,
          model: mediaItem.model,
          modelEmoji: '🎨',
          media: [mediaItem],
          provider: mediaItem.engine,
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        };

        onUpdateConversation({
          ...updatedConv,
          messages: [...updatedMessages, assistantMsg],
        });
        setIsGenerating(false);
        return;
      }

      // 3. Direct Video Generation Commands (/video, /veo, /hailuo, /motion)
      const isVideoCommand =
        lowerText.startsWith('/video ') ||
        lowerText.startsWith('/veo ') ||
        lowerText.startsWith('/hailuo ') ||
        lowerText.startsWith('/motion ');

      const isNaturalVideoRequest =
        (lowerText.startsWith('génère une vidéo') ||
          lowerText.startsWith('genere une video') ||
          lowerText.startsWith('crée une vidéo') ||
          lowerText.startsWith('generate a video of')) &&
        userText.length < 250;

      if (isVideoCommand || isNaturalVideoRequest) {
        let cleanPrompt = userText;
        let chosenEngine = 'veo2';

        if (lowerText.startsWith('/veo ')) {
          chosenEngine = 'veo2';
          cleanPrompt = userText.slice(5).trim();
        } else if (lowerText.startsWith('/hailuo ')) {
          chosenEngine = 'minimax-video';
          cleanPrompt = userText.slice(8).trim();
        } else if (lowerText.startsWith('/motion ')) {
          chosenEngine = 'motion';
          cleanPrompt = userText.slice(8).trim();
        } else if (lowerText.startsWith('/video ')) {
          cleanPrompt = userText.slice(7).trim();
        } else {
          cleanPrompt = userText.replace(/^(génère|genere|crée|generate an?)\s+(une\s+)?(vidéo|video|clip)?\s+(de|d'|of)?\s*/i, '').trim();
        }

        const videoApiKey = apiKeys.find(
          (key) => (key.provider === 'minimax' || key.service.toLowerCase().includes('minimax')) && key.key?.trim(),
        )?.key?.trim();
        const vidRes = await generateMediaVideo(
          {
            prompt: cleanPrompt || 'Cinematic drone movement 4k',
            engine: chosenEngine,
            duration: '5s',
            aspectRatio: '16:9',
            customApiKey: videoApiKey,
          },
          abortControllerRef.current.signal
        );

        const mediaItem: MessageMediaItem = {
          id: `vid_${Date.now()}`,
          type: 'video',
          url: vidRes.videoUrl,
          posterUrl: vidRes.posterUrl,
          prompt: cleanPrompt || 'Clip vidéo IA',
          engine: vidRes.engine || chosenEngine,
          model: vidRes.model || 'Google Veo 2 / Motion AI',
          duration: vidRes.duration || '5s',
          aspectRatio: '16:9',
          seed: vidRes.seed,
          freeTier: vidRes.freeTier,
          creditInfo: vidRes.creditInfo,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        const assistantMsg: Message = {
          id: `msg_${Date.now()}_resp`,
          role: 'assistant',
          content: `🎬 **Vidéo IA générée avec succès** via **${mediaItem.model}** :\n\n> *« ${cleanPrompt} »*\n\nDurée : \`${mediaItem.duration || '5s'}\` | Crédits : \`${mediaItem.creditInfo || 'Inclus'}\``,
          model: mediaItem.model,
          modelEmoji: '🎬',
          media: [mediaItem],
          provider: mediaItem.engine,
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        };

        onUpdateConversation({
          ...updatedConv,
          messages: [...updatedMessages, assistantMsg],
        });
        setIsGenerating(false);
        return;
      }

      // Check for Multi-Model Mentions (@equipe, @avengers, @consensus, @gemini, @claude, etc.)
      const mentionResult = parseChatMentions(userText);
      const effectiveMode: ChatExecutionMode =
        mentionResult.hasMentions && mentionResult.targetMode
          ? mentionResult.targetMode
          : chatExecutionMode;

      // Construct effective team members
      let effectiveMembers = [...chatTeamMembers];
      if (mentionResult.targetModels && mentionResult.targetModels.length >= 2) {
        effectiveMembers = mentionResult.targetModels.map((mId, idx) => {
          const prov = mId.includes('/') ? mId.split('/')[0] : 'gemini';
          return {
            id: `adhoc_${idx}`,
            roleName: `IA #${idx + 1} (${mId.split('/').pop()})`,
            modelId: mId,
            provider: prov,
            emoji: '🤖',
          };
        });
      }

      // 1. SQUAD RELAY / AVENGERS PIPELINE EXECUTION IN MAIN CHAT
      if (effectiveMode === 'squad_relay' && effectiveMembers.length > 0) {
        let currentMessages = [...updatedMessages];
        // SECURITY: Toujours utiliser l'email réel de l'utilisateur connecté pour préserver l'isolation multi-tenant BYOK
        await executeChatTeamSquad({
          messages: updatedMessages,
          teamMembers: effectiveMembers,
          apiKeys,
          attachments: currentAttachments,
          signal: abortControllerRef.current.signal,
          userEmail,
          onStepProgress: (stepMsg) => {
            currentMessages = [...currentMessages, stepMsg];
            onUpdateConversation({
              ...updatedConv,
              messages: currentMessages,
            });
          },
        });

        setIsGenerating(false);
        return;
      }

      // 2. CONSENSUS & ARBITRATION COUNCIL
      if (effectiveMode === 'consensus' && effectiveMembers.length > 0) {
        // SECURITY: Isolation multi-tenant BYOK via userEmail
        const consensusMsg = await executeChatTeamConsensus({
          messages: updatedMessages,
          teamMembers: effectiveMembers,
          apiKeys,
          attachments: currentAttachments,
          signal: abortControllerRef.current.signal,
          userEmail,
        });

        onUpdateConversation({
          ...updatedConv,
          messages: [...updatedMessages, consensusMsg],
        });
        setIsGenerating(false);
        return;
      }

      // 3. ARENA COMPARE (Direct Multi-Model Comparison)
      if (effectiveMode === 'arena_compare' && effectiveMembers.length > 0) {
        // SECURITY: Isolation multi-tenant BYOK via userEmail
        const arenaMsg = await executeChatTeamArenaCompare({
          messages: updatedMessages,
          teamMembers: effectiveMembers,
          apiKeys,
          attachments: currentAttachments,
          signal: abortControllerRef.current.signal,
          userEmail,
        });

        onUpdateConversation({
          ...updatedConv,
          messages: [...updatedMessages, arenaMsg],
        });
        setIsGenerating(false);
        return;
      }

      // Chef d'Orchestre Intelligent Dispatch & Worker Delegation:
      // The Conductor (Chef) commands specialized or free worker APIs to write the heavy response,
      // preserving 100% of the Conductor's quota and token pool!
      const activeChefLead = getOrchestratorLeadModel(apiKeys) || 'openrouter/auto';
      const isDelegationActive = isChefDelegationModeEnabled();

      let dispatchDecision: SmartRouteDecision | undefined = undefined;
      let effectiveExecutionModel = selectedModel;

      const hasGoogleKey = apiKeys.some(
        (k) => (k.provider === 'google' || k.provider === 'gemini') && k.key?.trim()
      );
      if (!hasGoogleKey && effectiveExecutionModel.includes('gemini')) {
        effectiveExecutionModel = activeChefLead;
      }

      const shouldChefDelegate =
        isAutoRouting ||
        selectedModel === 'auto' ||
        selectedModel === 'smart-auto' ||
        (isDelegationActive && (selectedModel === activeChefLead || selectedModel === 'gemini-3.8-flash'));

      if (shouldChefDelegate) {
        dispatchDecision = determineSmartAutoRoute(
          userText,
          currentAttachments,
          apiKeys,
          MASTER_MODELS_CATALOG,
          activeChefLead
        );
        effectiveExecutionModel = dispatchDecision.workerModel || dispatchDecision.recommendedModelId;
      }

      const executionModelSpec =
        MASTER_MODELS_CATALOG.find((m) => m.id === effectiveExecutionModel) || activeModelSpec;
      const executionProviderName = (executionModelSpec.provider || 'gemini').toLowerCase();

      // Check if user is asking to build or modify a website/app
      const isWebQuery = isWebBuildingQuery(userText);
      if (isWebQuery) {
        setIsLivePreviewOpen(true);
        if (userText.toLowerCase().includes('banane')) {
          setLivePreviewTitle('🍌 Boutique Bananes Bio Prime');
          setLivePreviewFiles(BANANA_STORE_PROJECT_FILES);
        } else {
          setLivePreviewTitle('🌐 Site Web en Direct');
        }
      }

      const webInstructionAddition = isWebQuery
        ? `\n\n[CRITIQUE - DÉVELOPPEMENT WEB LIVE EN DIRECT STYLE AI STUDIO / LOVABLE / V0] :
L'utilisateur te demande de concevoir, créer ou modifier un site web ou une application web ("${userText}").
Tu DOIS générer le code source COMPLET, SANS TRONCATURE, 100% exécutable dans le bac à sable direct.
Format OBLIGATOIRE du code :
\`\`\`html index.html
<!DOCTYPE html>
<html lang="fr" class="scroll-smooth">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Titre du site</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=Outfit:wght@600;700;800;900&display=swap" rel="stylesheet">
</head>
<body class="bg-[#0b0d14] text-slate-100 min-h-screen">
  ... (Toutes les sections : Header sticky avec logo et panier, Hero percutant, Catalogue produits avec cartes, prix, photos, boutons d'ajout, panier interactif JavaScript, avis clients, contact, footer) ...
  <script>
    // Code JavaScript complet et interactif
  </script>
</body>
</html>
\`\`\`
Règles :
1. Code 100% complet sans "<!-- Reste du code inchangé -->".
2. Utilise Tailwind CSS pour un rendu visuel moderne, raffiné et responsive.
3. Rends les boutons et formulaires interactifs en JavaScript pur (gestion d'état panier, modale, notifications toast).`
        : '';

      const targetSystemPrompt = isAgentMode
        ? getFormattedAgentSystemPrompt('cockpit-agent-v13', userEmail || 'utilisateur') + webInstructionAddition
        : systemPrompt + webInstructionAddition;

      // Try SSE streaming first for sub-second user feedback
      let streamedText = '';
      let isStreamSuccessful = false;
      const placeholderMsgId = `msg_${Date.now()}_resp`;

      if (!isWebSearch && currentAttachments.length === 0) {
        try {
          await streamOrchestratedChat(
            executionProviderName,
            effectiveExecutionModel,
            updatedMessages,
            apiKeys,
            targetSystemPrompt,
            (chunk) => {
              streamedText += chunk;
              isStreamSuccessful = true;
              const streamMsg: Message = {
                id: placeholderMsgId,
                role: 'assistant',
                content: streamedText,
                model: effectiveExecutionModel,
                provider: executionModelSpec.provider as string,
                modelEmoji: PROVIDER_METADATA[executionModelSpec.provider]?.emoji || '⚡',
                time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                latency: Date.now() - t0,
                orchestratorLead: dispatchDecision?.leadModel || activeChefLead,
                workerModel: effectiveExecutionModel,
                isDelegated: dispatchDecision ? dispatchDecision.isDelegated : (effectiveExecutionModel !== activeChefLead),
                delegationReason: dispatchDecision?.explanation,
              };
              onUpdateConversation({
                ...updatedConv,
                messages: [...updatedMessages, streamMsg],
              });

              // Live progressive extraction during stream
              if (streamedText.length > 300 && (streamedText.includes('</html>') || streamedText.includes('```'))) {
                const liveFiles = extractWebFilesFromMessage(streamedText);
                if (liveFiles.length > 0) {
                  setLivePreviewFiles((prev) => mergeProjectFiles(prev, liveFiles));
                  setIsLivePreviewOpen(true);
                }
              }
            },
            (streamErr) => {
              console.warn('[SSE Stream Warning] Repli sur orchestration :', streamErr);
            },
            abortControllerRef.current.signal,
            userEmail,
            (streamTelemetry) => {
              setLastRequestTelemetry(streamTelemetry);
            }
          );
        } catch (streamErr) {
          console.warn('[SSE Stream Exception] Repli sur orchestration parallèle :', streamErr);
        }
      }

      // If streaming didn't produce content or was bypassed, run parallel/sequential orchestration
      let result;
      if (!isStreamSuccessful || !streamedText.trim()) {
        result = await executeOrchestratedChatParallel({
          messages: updatedMessages,
          selectedModel: effectiveExecutionModel,
          apiKeys,
          systemInstruction: targetSystemPrompt,
          webSearch: isWebSearch,
          attachments: currentAttachments,
          signal: abortControllerRef.current.signal,
          userEmail,
        });
      } else {
        result = {
          text: streamedText,
          model: effectiveExecutionModel,
          provider: executionModelSpec.provider as string,
          latency: Date.now() - t0,
        };
      }

      // Extract final website files and update live preview sandbox
      const finalExtracted = extractWebFilesFromMessage(result.text || streamedText);
      if (finalExtracted.length > 0) {
        setLivePreviewFiles((prev) => mergeProjectFiles(prev, finalExtracted));
        setIsLivePreviewOpen(true);
      }

      const latency = result.latency || (Date.now() - t0);
      const promptTokens = result.usage?.promptTokens || Math.round(userText.length / 4);
      const completionTokens =
        result.usage?.candidatesTokens || Math.round((result.text?.length || 0) / 4);
      const costEur = calculateCostEur(
        result.model || effectiveExecutionModel,
        promptTokens,
        completionTokens
      );

      const computedTokensPerSec = result.tokensPerSec || (latency > 0 && completionTokens > 0
        ? Math.round((completionTokens / (latency / 1000)) * 10) / 10
        : undefined);

      const finalTelemetry: RequestTelemetry = result.telemetry || lastRequestTelemetry || {
        latencyMs: latency,
        upstreamLatencyMs: latency,
        totalDurationMs: latency,
        tokensPerSec: computedTokensPerSec,
        anonymityShield: {
          shieldActive: true,
          ipMasked: true,
          zeroRetention: true,
          dataCollection: 'deny',
          serverRelay: 'Bouclier Relais Node.js (Zero-Leak)',
          clientIpHidden: true,
        },
      };

      setLastRequestTelemetry(finalTelemetry);

      const isDelegatedWork = dispatchDecision ? dispatchDecision.isDelegated : ((result as any).isDelegated || (effectiveExecutionModel !== activeChefLead));
      const estimatedSavedTokens = (result as any).tokensSavedOnLead || dispatchDecision?.estimatedTokensSaved || (isDelegatedWork ? Math.max(500, Math.round((result.text?.length || 0) / 4)) : 0);

      const assistantMsg: Message = {
        id: placeholderMsgId,
        role: 'assistant',
        content: result.text || 'Aucune réponse reçue.',
        model: result.model || effectiveExecutionModel,
        provider: (result.provider as string) || (executionModelSpec.provider as string),
        modelEmoji:
          result.cacheHit
            ? '⚡'
            : PROVIDER_METADATA[result.provider as keyof typeof PROVIDER_METADATA]?.emoji ||
              PROVIDER_METADATA[executionModelSpec.provider]?.emoji ||
              '🤖',
        time: new Date().toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        latency,
        tokensPerSec: computedTokensPerSec,
        telemetry: finalTelemetry,
        sources: result.sources,
        switchedFrom: result.switchedFrom,
        fallbackReason: result.cacheHit
          ? '⚡ Réponse instantanée servie depuis le Cache Sémantique Cockpit'
          : result.fallbackReason,
        orchestratorLead: dispatchDecision?.leadModel || (result as any).orchestratorLead || activeChefLead,
        workerModel: dispatchDecision?.workerModel || result.model || effectiveExecutionModel,
        isDelegated: isDelegatedWork,
        delegationReason: dispatchDecision?.explanation || (result as any).delegationReason,
        tokensSavedOnLead: estimatedSavedTokens,
        usage: {
          promptTokens,
          candidatesTokens: completionTokens,
          totalTokens: promptTokens + completionTokens,
          estimatedCostEur: costEur,
        },
      };

      const finalConv: Conversation = {
        ...updatedConv,
        messages: [...updatedMessages, assistantMsg],
      };
      onUpdateConversation(finalConv);

      // Log expense in financial tracker
      if (costEur > 0) {
        onLogExpense(
          costEur,
          `Appel ${result.model || selectedModel}`,
          result.model || selectedModel,
          promptTokens + completionTokens
        );
      }
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : 'Erreur inconnue lors de l’appel';
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      const systemErrorMsg: Message = {
        id: `msg_${Date.now()}_err`,
        role: 'assistant',
        content: `⚠️ **Erreur lors de la génération**\n\n\`${errorMsg}\`\n\n*Conseil : Vérifiez votre connexion ou testez vos clés API dans l'onglet Coffre Clés API.*`,
        model: 'System Error',
        modelEmoji: '⚠️',
        time: new Date().toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      onUpdateConversation({
        ...updatedConv,
        messages: [...updatedMessages, systemErrorMsg],
      });
    } finally {
      setIsGenerating(false);
      abortControllerRef.current = null;
    }
  };

  // In-place Quick Action: Correct & Polish Text
  const [isCorrecting, setIsCorrecting] = useState(false);
  const handleQuickCorrect = async () => {
    if (!inputMessage.trim() || isCorrecting) return;
    setIsCorrecting(true);
    const originalText = inputMessage.trim();
    try {
      const result = await executeOrchestratedChat({
        messages: [
          {
            id: 'qc_req',
            role: 'user',
            content: `Tu es un correcteur orthographique et grammatical français d'élite.
Corrige le texte suivant :
1. Corrige TOUTES les fautes d'orthographe et de grammaire (accords, conjugaisons).
2. Ajoute la ponctuation manquante.
3. Conserve rigoureusement le ton, le style et le vocabulaire d'origine.
4. Réponds UNIQUEMENT avec le texte corrigé, sans guillemets, sans formule d'introduction ni commentaire.

Texte à corriger :
"${originalText}"`,
          },
        ],
        selectedModel,
        apiKeys,
        userEmail,
      });
      if (result.text && result.text.trim()) {
        setInputMessage(result.text.trim());
      }
    } catch {
      // ignore
    } finally {
      setIsCorrecting(false);
    }
  };

  // In-place Quick Action: Optimize Prompt
  const [isOptimizing, setIsOptimizing] = useState(false);
  const handleOptimizePrompt = async () => {
    if (!inputMessage.trim() || isOptimizing) return;
    setIsOptimizing(true);
    const originalText = inputMessage.trim();
    try {
      const result = await executeOrchestratedChat({
        messages: [
          {
            id: 'opt_req',
            role: 'user',
            content: `Tu es un maître expert en Prompt Engineering.
Réécris et sublime l'instruction suivante pour un LLM de pointe :
1. Définis un rôle d'expert clair et précis.
2. Structure le contexte, les contraintes et les étapes de raisonnement.
3. Spécifie un format de sortie structuré (sections, listes, code).
4. Conserve strictement l'intention et le sujet d'origine.
5. Réponds UNIQUEMENT avec le prompt optimisé prêt à l'emploi.

Prompt initial :
"${originalText}"`,
          },
        ],
        selectedModel,
        apiKeys,
        userEmail,
      });
      if (result.text && result.text.trim()) {
        let cleaned = result.text.trim();
        // Remove code block wrapping if LLM returned ```markdown ... ``` or ``` ...
        if (cleaned.startsWith('```') && cleaned.endsWith('```')) {
          cleaned = cleaned.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '').trim();
        }
        // Remove any leading or trailing isolated markdown code fences
        cleaned = cleaned.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '').trim();
        setInputMessage(cleaned);
      }
    } catch {
      // ignore
    } finally {
      setIsOptimizing(false);
    }
  };

  // Compress conversation history
  const [isCompressing, setIsCompressing] = useState(false);
  const handleCompressHistory = async () => {
    if (!currentConv || currentConv.messages.length < 3 || isCompressing) return;
    setIsCompressing(true);
    try {
      const transcript = currentConv.messages
        .map((m) => `${m.role === 'user' ? 'Utilisateur' : 'IA'}: ${m.content}`)
        .join('\n\n');

      const result = await executeOrchestratedChat({
        messages: [
          {
            id: 'comp_req',
            role: 'user',
            content: `Résume cet historique de conversation en un bloc factuel et dense (faits établis, décisions, préférences, code et points clés) pour réduire les tokens consommés tout en conservant tout le contexte utile pour la suite de l'échange.

Historique :
${transcript}`,
          },
        ],
        selectedModel,
        apiKeys,
        userEmail,
      });
      if (result.text && result.text.trim()) {
        const lastMessages = currentConv.messages.slice(-2);
        const summaryMsg: Message = {
          id: `msg_summary_${Date.now()}`,
          role: 'system',
          content: `📎 **Résumé contextuel de la session précédente (historique compressé pour économiser les tokens) :**\n\n${result.text.trim()}`,
          modelEmoji: '🗜️',
          time: new Date().toLocaleTimeString('fr-FR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };
        onUpdateConversation({
          ...currentConv,
          messages: [summaryMsg, ...lastMessages],
        });
      }
    } catch {
      // ignore
    } finally {
      setIsCompressing(false);
    }
  };

  // Message Actions
  const handleSaveToNotes = (msg: Message) => {
    if (!onSaveNote) return;
    const title = `Extrait ${currentConv.title || 'Chat'} (${new Date().toLocaleDateString('fr-FR')})`;
    const content = `> **Modèle:** ${msg.model || 'IA'}\n> **Date:** ${msg.time || ''}\n\n${msg.content}`;
    onSaveNote(title, content);
  };

  const handleEditUserMessage = (msg: Message) => {
    setInputMessage(msg.content);
  };

  const handleRegenerate = async (targetIdx: number) => {
    if (isGenerating || !currentConv) return;
    const messagesSlice = currentConv.messages.slice(0, targetIdx);
    onUpdateConversation({
      ...currentConv,
      messages: messagesSlice,
    });
    // Trigger generation with remaining slice
    const lastUser = [...messagesSlice].reverse().find((m) => m.role === 'user');
    if (lastUser) {
      setInputMessage(lastUser.content);
    }
  };

  // Import file ref
  const importFileRef = useRef<HTMLInputElement>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [importStatusMessage, setImportStatusMessage] = useState<string | null>(null);

  // Copy text helper
  const handleCopy = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  // Export current conversation to Markdown
  const handleExportMarkdown = () => {
    if (!currentConv || currentConv.messages.length === 0) return;
    const md = [
      `# ${currentConv.title}`,
      `Date : ${new Date(currentConv.created).toLocaleDateString('fr-FR')}`,
      `Modèle : ${currentConv.model}`,
      '',
      '---',
      '',
      ...currentConv.messages.map(
        (m) =>
          `### ${m.role === 'user' ? '👤 Utilisateur' : `🤖 ${m.model || 'Assistant'}`} (${m.time || ''})\n\n${m.content}\n`
      ),
    ].join('\n');

    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(currentConv.title || 'conversation').replace(/[^a-z0-9]/gi, '_')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export all conversations to single JSON
  const handleExportAllJSON = () => {
    const dataStr = JSON.stringify(conversations, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cockpit_chat_history_export_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setShowExportModal(false);
  };

  // Export current conversation to JSON
  const handleExportCurrentJSON = () => {
    if (!currentConv) return;
    const dataStr = JSON.stringify(currentConv, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(currentConv.title || 'chat').replace(/[^a-z0-9]/gi, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setShowExportModal(false);
  };

  // Export all conversations to Markdown Archive
  const handleExportAllMarkdown = () => {
    const fullMd = conversations
      .map((conv) => {
        return [
          `# ${conv.title || 'Conversation'}`,
          `Date : ${new Date(conv.created).toLocaleDateString('fr-FR')}`,
          `Modèle : ${conv.model}`,
          '',
          ...conv.messages.map(
            (m) =>
              `### ${m.role === 'user' ? '👤 Utilisateur' : `🤖 ${m.model || 'Assistant'}`} (${m.time || ''})\n\n${m.content}\n`
          ),
          '\n\n=========================================\n\n',
        ].join('\n');
      })
      .join('\n');

    const blob = new Blob([fullMd], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cockpit_all_conversations_${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
    setShowExportModal(false);
  };

  // Import JSON / Markdown conversations handler
  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const fileName = file.name.toLowerCase();

      if (fileName.endsWith('.json')) {
        const parsed = JSON.parse(text);
        let importedList: Conversation[] = [];

        if (Array.isArray(parsed)) {
          importedList = parsed.filter((c) => c && typeof c === 'object' && Array.isArray(c.messages));
        } else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.messages)) {
          importedList = [parsed as Conversation];
        }

        if (importedList.length > 0) {
          // Normalize IDs and profileId to avoid collisions
          const currentProfId = currentConv?.profileId || 'default';
          const normalized: Conversation[] = importedList.map((c) => ({
            ...c,
            id: c.id ? `import_${c.id}_${Date.now().toString().slice(-4)}` : `conv_import_${Date.now()}`,
            title: c.title || 'Conversation importée',
            messages: c.messages || [],
            created: c.created || new Date().toISOString(),
            profileId: c.profileId || currentProfId,
          }));

          if (onImportConversations) {
            onImportConversations(normalized);
          }
          setImportStatusMessage(`✅ ${normalized.length} conversation(s) importée(s) avec succès !`);
          setTimeout(() => setImportStatusMessage(null), 4000);
        } else {
          setImportStatusMessage('❌ Format JSON non reconnu comme historique de chat valide.');
          setTimeout(() => setImportStatusMessage(null), 5000);
        }
      } else if (fileName.endsWith('.md') || fileName.endsWith('.txt')) {
        // Parse raw markdown or text into a conversation
        const lines = text.split('\n');
        const titleMatch = lines.find((l) => l.startsWith('# ')) || lines.find((l) => l.trim().length > 0);
        const title = titleMatch ? titleMatch.replace(/^#+\s*/, '').trim() : file.name.replace(/\.[^/.]+$/, '');
        const currentProfId = currentConv?.profileId || 'default';

        const newImportedConv: Conversation = {
          id: `conv_md_${Date.now()}`,
          title: `Import : ${title.slice(0, 40)}`,
          messages: [
            {
              id: `msg_${Date.now()}`,
              role: 'user',
              content: text,
              time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
            },
          ],
          model: 'gemini-3.7-flash',
          created: new Date().toISOString(),
          profileId: currentProfId,
        };

        if (onImportConversations) {
          onImportConversations([newImportedConv]);
        }
        setImportStatusMessage('✅ Document Markdown importé comme nouvelle conversation !');
        setTimeout(() => setImportStatusMessage(null), 4000);
      }
    } catch (err: any) {
      console.error('Import error:', err);
      setImportStatusMessage(`❌ Erreur lors de l'import : ${err.message || 'Fichier invalide'}`);
      setTimeout(() => setImportStatusMessage(null), 5000);
    } finally {
      if (importFileRef.current) {
        importFileRef.current.value = '';
      }
    }
  };

  // Export current conversation to PDF
  const handleExportPDF = () => {
    if (!currentConv || currentConv.messages.length === 0) return;
    generateConversationPDF(
      currentConv.title || 'Conversation Cockpit IA',
      currentConv.messages || [],
      selectedModel
    );
  };

  // Clear current active conversation messages
  const handleClearCurrentMessages = () => {
    if (!currentConv) return;
    onUpdateConversation({
      ...currentConv,
      messages: [],
    });
    setShowClearConfirm(false);
  };

  // Clear all conversations
  const handleClearAllHistory = () => {
    if (onClearAllConversations) {
      onClearAllConversations();
    }
    setShowClearConfirm(false);
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-7xl gap-0 md:gap-4 p-0 md:p-3 overflow-hidden" id="orchestratorContainer">
      {/* Sidebar: Conversation history (Desktop) */}
      <aside className="hidden w-64 flex-col rounded-2xl border border-white/10 bg-[#0f111a]/80 backdrop-blur-md md:flex">
        <div className="flex items-center justify-between border-b border-white/10 p-3.5">
          <div className="flex items-center gap-2 font-semibold text-white text-sm">
            <Bot className="h-4 w-4 text-violet-400" />
            <span>Historique</span>
          </div>
          <button
            onClick={onNewConversation}
            className="flex h-7 items-center gap-1 rounded-lg bg-violet-600 px-2.5 text-xs font-semibold text-white shadow-md shadow-violet-600/30 hover:bg-violet-500 transition-colors"
            id="newConvBtn"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Nouveau</span>
          </button>
        </div>

        {/* Cloud Isolation Status Indicator */}
        <div className="flex items-center justify-between px-3.5 py-1.5 bg-black/40 border-b border-white/5 text-[10px] text-zinc-400 font-mono">
          <div className="flex items-center gap-1.5 text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-semibold">Cloud Isolé</span>
          </div>
          <span className="text-zinc-500">{conversations.length} session(s)</span>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {conversations.map((conv) => {
            const isCurrent = conv.id === currentConv?.id;
            return (
              <div
                key={conv.id}
                onClick={() => onSelectConversation(conv.id)}
                className={`group flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-xs transition-all ${
                  isCurrent
                    ? 'border border-violet-500/30 bg-violet-600/15 text-violet-200'
                    : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                }`}
              >
                <div className="flex-1 min-w-0 pr-2">
                  <div className="truncate font-medium text-white">
                    {conv.title || 'Nouvelle conversation'}
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    {conv.messages.length} message(s)
                  </div>
                </div>
                {conversations.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteConversation(conv.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-red-400 transition-opacity p-1"
                    title="Supprimer la conversation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Sidebar Footer: Import, Export & Clear Actions */}
        <div className="border-t border-white/10 p-2.5 space-y-1.5 bg-black/30">
          <input
            type="file"
            ref={importFileRef}
            onChange={handleImportFileChange}
            accept=".json,.md,.txt"
            className="hidden"
          />

          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => importFileRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] hover:border-cyan-500/30 py-1.5 text-[11px] font-medium text-zinc-300 transition-all"
              title="Importer un fichier JSON d'historique ou Markdown"
              id="sidebarImportBtn"
            >
              <Upload className="h-3.5 w-3.5 text-cyan-400" />
              <span>Importer</span>
            </button>

            <button
              onClick={() => setShowExportModal(true)}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] hover:border-violet-500/30 py-1.5 text-[11px] font-medium text-zinc-300 transition-all"
              title="Exporter les conversations en JSON, Markdown ou PDF"
              id="sidebarExportBtn"
            >
              <Download className="h-3.5 w-3.5 text-violet-400" />
              <span>Exporter</span>
            </button>
          </div>

          <button
            onClick={() => setShowClearConfirm(true)}
            className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-red-500/20 bg-red-500/5 hover:bg-red-500/15 py-1.5 text-[11px] font-medium text-red-300 transition-all"
            title="Effacer l'historique ou vider la conversation"
            id="sidebarClearBtn"
          >
            <Trash2 className="h-3.5 w-3.5 text-red-400" />
            <span>Effacer l'historique</span>
          </button>
        </div>
      </aside>

      {/* Main Orchestrator Workspace */}
      <main
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className="flex flex-1 flex-col overflow-hidden rounded-none sm:rounded-2xl border-0 sm:border border-white/10 bg-[#0a0b12] sm:bg-[#0c0d14]/90 shadow-2xl backdrop-blur-xl relative"
      >
        {/* Full-Screen Drag & Drop Visual Backdrop */}
        {isDraggingFile && (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-violet-950/80 backdrop-blur-md border-2 border-dashed border-violet-400 p-6 text-center animate-in fade-in">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-600/30 border border-violet-400/50 shadow-2xl mb-3 animate-bounce">
              <Upload className="h-8 w-8 text-violet-200" />
            </div>
            <h3 className="text-lg font-bold text-white mb-1">
              Déposez vos images, photos ou documents ici
            </h3>
            <p className="text-xs text-violet-200 max-w-sm">
              Analysera instantanément vos captures d'écran, fichiers PDF, code, feuilles de calcul ou documents.
            </p>
          </div>
        )}

        {/* MOBILE DEDICATED HEADER (ChatGPT / Gemini Style) */}
        <div className="flex md:hidden items-center justify-between px-3 py-2 border-b border-white/10 bg-[#0e101d] sticky top-0 z-20">
          <div className="flex items-center gap-1.5 min-w-0">
            {/* Open Mobile Drawer with Hamburger Menu Icon */}
            <button
              onClick={() => setIsMobileHistoryOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 border border-white/10 text-zinc-200 hover:text-white active:scale-95 transition-all"
              title="Menu & Historique"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Model Selector Capsule Pill */}
            <button
              onClick={() => setIsModelModalOpen(true)}
              className="flex items-center gap-1.5 rounded-full border border-white/15 bg-[#171929] px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm active:scale-95 transition-all min-w-0"
              title="Sélectionner un modèle"
            >
              <span className="text-sm">{PROVIDER_METADATA[activeModelSpec.provider]?.emoji || '🤖'}</span>
              <span className="max-w-[85px] truncate font-bold text-white">
                {isAutoRouting ? `Auto : ${activeModelSpec.label}` : activeModelSpec.label}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
            </button>

            {/* Mobile Chef d'Orchestre Pill */}
            <button
              onClick={() => setIsChefMenuOpen(true)}
              className={`flex items-center gap-1 rounded-full border px-2 py-1.5 text-[11px] font-bold active:scale-95 transition-all ${
                orchestratorLeadModel === 'openrouter/free'
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-500/50 bg-amber-500/15 text-amber-300'
              }`}
              title="Configurer le Chef d'Orchestre & la Délégation Ouvrière"
            >
              <Crown className="h-3 w-3 text-amber-400" />
              <span className="hidden xs:inline">Chef</span>
              {isChefDelegationActive && (
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" title="Forfait Chef protégé" />
              )}
            </button>

            {/* Mobile Quick Theme Dropdown Pill */}
            <div className="relative">
              <button
                onClick={() => setIsQuickThemeOpen(!isQuickThemeOpen)}
                className="flex items-center gap-1 rounded-full border border-violet-500/40 bg-violet-600/15 px-2 py-1.5 text-[11px] font-bold text-violet-200 active:scale-95 transition-all"
                title="Changer de thème (Rapide, Gratuit, Raisonnement, Code...)"
              >
                <span>{QUICK_THEMES.find((t) => t.modelId === selectedModel)?.emoji || '🎯'}</span>
                <span className="hidden xs:inline">Thème</span>
                <ChevronDown className="h-3 w-3 text-violet-400" />
              </button>

              {isQuickThemeOpen && (
                <div
                  className="absolute left-0 top-full mt-2 w-64 rounded-2xl border border-white/15 bg-[#121424] p-1.5 shadow-2xl backdrop-blur-xl z-40 animate-in fade-in zoom-in-95 duration-150"
                  onClick={() => setIsQuickThemeOpen(false)}
                >
                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400 border-b border-white/10 mb-1">
                    🎯 Thèmes d'IA rapides
                  </div>
                  {QUICK_THEMES.map((theme) => (
                    <button
                      key={theme.id}
                      onClick={() => handleApplyQuickTheme(theme)}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs text-zinc-200 hover:bg-violet-600/20 hover:text-white transition-all text-left"
                    >
                      <span className="text-base shrink-0">{theme.emoji}</span>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold truncate text-white">{theme.label}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1">
            {/* Auto-Route Mobile Toggle */}
            <button
              onClick={() => setIsAutoRouting(!isAutoRouting)}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all ${
                isAutoRouting
                  ? 'border-violet-500/50 bg-violet-600/20 text-violet-300 shadow-sm'
                  : 'border-white/10 bg-white/5 text-zinc-400'
              }`}
              title={isAutoRouting ? 'Auto-Routeur Actif (cliquez pour figer un modèle)' : 'Activer Auto-Routeur'}
            >
              <Compass className={`h-4 w-4 ${isAutoRouting ? 'text-violet-400 animate-spin-slow' : ''}`} />
            </button>

            {/* Web Search Toggle */}
            <button
              onClick={() => setIsWebSearch(!isWebSearch)}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all ${
                isWebSearch
                  ? 'border-cyan-500/50 bg-cyan-500/20 text-cyan-300'
                  : 'border-white/10 bg-white/5 text-zinc-400'
              }`}
              title={isWebSearch ? 'Recherche Web Active' : 'Activer Recherche Web'}
            >
              <Globe className="h-4 w-4" />
            </button>

            {/* Team Multi-AI Mobile Button */}
            <button
              onClick={() => setIsTeamModalOpen(true)}
              className={`flex h-9 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold transition-all ${
                chatExecutionMode !== 'solo'
                  ? 'border-violet-500 bg-gradient-to-r from-violet-600/40 to-indigo-600/40 text-violet-200 shadow-md ring-1 ring-violet-500/50'
                  : 'border-white/10 bg-white/5 text-zinc-300'
              }`}
              title="Configurer l'équipe Multi-IA (Avengers, Consensus, Arène)"
            >
              <Users className="h-3.5 w-3.5 text-violet-400" />
              <span>
                {chatExecutionMode === 'squad_relay'
                  ? '⚡ Relais'
                  : chatExecutionMode === 'consensus'
                  ? '⚖️ Conseil'
                  : chatExecutionMode === 'arena_compare'
                  ? '🥊 Arène'
                  : 'Équipe'}
              </span>
            </button>

            {/* Mode Orb 3D Holographique Mobile Button */}
            {onOpenOrb && (
              <button
                onClick={onOpenOrb}
                className="flex h-9 items-center gap-1 rounded-full border border-cyan-500/50 bg-gradient-to-r from-cyan-600/30 to-blue-600/30 px-2.5 py-1 text-xs font-bold text-cyan-200 shadow-md shadow-cyan-500/20 active:scale-95 transition-all cursor-pointer"
                title="Basculer vers l'Orb 3D Holographique immersif"
              >
                <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                <span>Orb 3D</span>
              </button>
            )}

            {/* Mobile Shield Status Button */}
            <button
              onClick={() => {
                setInspectedMessage(null);
                setIsAnonymityModalOpen(true);
              }}
              className="flex h-9 items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-950/40 px-2.5 py-1 text-xs font-bold text-cyan-300 shadow-sm"
              title="Bouclier d'anonymat actif (IP masquée, zéro rétention)"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden xs:inline">Protégé</span>
            </button>

            {/* Mobile Live Preview Button */}
            <button
              onClick={() => {
                setIsLivePreviewOpen(true);
                setActiveMobileWorkspaceTab(activeMobileWorkspaceTab === 'preview' ? 'chat' : 'preview');
              }}
              className={`flex h-9 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold transition-all ${
                isLivePreviewOpen && activeMobileWorkspaceTab === 'preview'
                  ? 'border-amber-400 bg-amber-400 text-black shadow-md'
                  : livePreviewFiles.length > 0
                  ? 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                  : 'border-white/10 bg-white/5 text-zinc-300'
              }`}
              title="Aperçu Live Direct"
            >
              <MonitorPlay className="h-3.5 w-3.5" />
              <span>Live</span>
            </button>

            {/* New Chat Button */}
            <button
              onClick={onNewConversation}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-600 text-white shadow-md shadow-violet-600/30 active:scale-95 transition-all"
              title="Nouvelle discussion"
            >
              <Plus className="h-4 w-4" />
            </button>

            {/* Mobile Actions Dropdown Menu */}
            <div className="relative">
              <button
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:text-white transition-all"
                title="Options"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {isMobileMenuOpen && (
                <div
                  className="absolute right-0 top-full mt-2 w-56 rounded-2xl border border-white/15 bg-[#121424] p-1.5 shadow-2xl backdrop-blur-xl z-30 animate-in fade-in zoom-in-95 duration-150"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  <button
                    onClick={() => {
                      setInspectedMessage(null);
                      setIsAnonymityModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-cyan-200 hover:bg-cyan-500/10"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
                    <span>Bouclier Anonymat & Métriques</span>
                  </button>

                  <button
                    onClick={() => {
                      handleSyncLiveCatalog();
                    }}
                    disabled={isSyncingModels}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-zinc-200 hover:bg-white/5"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 text-violet-400 ${isSyncingModels ? 'animate-spin' : ''}`} />
                    <span>Synchroniser modèles</span>
                  </button>

                  <button
                    onClick={() => importFileRef.current?.click()}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-zinc-200 hover:bg-white/5"
                  >
                    <Upload className="h-3.5 w-3.5 text-cyan-400" />
                    <span>Importer historique</span>
                  </button>

                  <button
                    onClick={() => setShowExportModal(true)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-zinc-200 hover:bg-white/5"
                  >
                    <Download className="h-3.5 w-3.5 text-violet-400" />
                    <span>Exporter (PDF, JSON)</span>
                  </button>

                  <button
                    onClick={() => setShowSystemConfig(!showSystemConfig)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-zinc-200 hover:bg-white/5"
                  >
                    <Bot className="h-3.5 w-3.5 text-violet-400" />
                    <span>Instructions système</span>
                  </button>

                  <div className="border-t border-white/10 my-1" />

                  <button
                    onClick={() => setShowClearConfirm(true)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-red-300 hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-400" />
                    <span>Vider les messages</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* DESKTOP HEADER TOOLBAR */}
        <div className="hidden md:flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-white/[0.02] px-4 py-3">
          {/* Model Selector & Auto-Router */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Model Hub Trigger Button */}
            <button
              onClick={() => setIsModelModalOpen(true)}
              className="group flex h-9 items-center gap-2 rounded-xl border border-white/15 bg-[#141624] px-3 text-xs font-semibold text-white shadow-sm hover:border-violet-500/50 hover:bg-[#1a1c30] transition-all"
              title="Ouvrir le catalogue des modèles, trier par capacités (Images, PDF, Vidéo, Code)"
              id="openModelModalBtn"
            >
              <div className="flex items-center gap-1.5">
                <span>{PROVIDER_METADATA[activeModelSpec.provider]?.emoji || '🤖'}</span>
                <span className="max-w-[130px] sm:max-w-[170px] truncate font-bold text-white group-hover:text-violet-300">
                  {isAutoRouting ? `🧠 Auto (${activeModelSpec.label})` : activeModelSpec.label}
                </span>
              </div>

              {/* Mini capability chips */}
              <div className="hidden lg:flex items-center gap-1">
                {activeModelSpec.caps.slice(0, 2).map((c) => {
                  const capMeta = CAPABILITY_METADATA[c];
                  if (!capMeta) return null;
                  return (
                    <span
                      key={c}
                      className="rounded bg-black/40 px-1.5 py-0.2 text-[9px] text-zinc-300 border border-white/5"
                    >
                      {capMeta.icon}
                    </span>
                  );
                })}
              </div>

              <ChevronDown className="h-3.5 w-3.5 text-zinc-400 group-hover:text-white transition-transform group-hover:translate-y-0.5" />
            </button>

            {/* Desktop Quick Theme Dropdown */}
            <div className="relative">
              <button
                onClick={() => setIsQuickThemeOpen(!isQuickThemeOpen)}
                className="flex h-9 items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-600/10 px-3 text-xs font-semibold text-violet-200 hover:bg-violet-600/20 transition-all"
                title="Choisir instantanément un thème d'IA (Vitesse, Gratuit, Raisonnement, Code)"
              >
                <span>{QUICK_THEMES.find((t) => t.modelId === selectedModel)?.emoji || '🎯'}</span>
                <span>Thème IA</span>
                <ChevronDown className="h-3 w-3 text-violet-400" />
              </button>

              {isQuickThemeOpen && (
                <div
                  className="absolute left-0 top-full mt-2 w-72 rounded-2xl border border-white/15 bg-[#121424] p-1.5 shadow-2xl backdrop-blur-xl z-40 animate-in fade-in zoom-in-95 duration-150"
                  onClick={() => setIsQuickThemeOpen(false)}
                >
                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400 border-b border-white/10 mb-1">
                    🎯 Thèmes d'IA recommandés
                  </div>
                  {QUICK_THEMES.map((theme) => (
                    <button
                      key={theme.id}
                      onClick={() => handleApplyQuickTheme(theme)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-zinc-200 hover:bg-violet-600/20 hover:text-white transition-all text-left"
                    >
                      <span className="text-base shrink-0">{theme.emoji}</span>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-white">{theme.label}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Speed Profile Quick Switcher */}
            <div className="hidden xl:flex items-center gap-1 rounded-xl border border-white/10 bg-black/40 p-0.5 text-[10px]">
              <button
                onClick={() => setSelectedModel('groq/llama-3.3-70b-versatile')}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg transition-all font-medium ${
                  selectedModel.includes('llama') || selectedModel.includes('groq') || selectedModel.includes('mistral-small')
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title="Mode Ultra-Rapide (< 200ms, idéal chat instantané)"
              >
                <Zap className="h-3 w-3 text-cyan-400" />
                <span>&lt;200ms</span>
              </button>
              <button
                onClick={() => setSelectedModel('anthropic/claude-3.5-haiku')}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg transition-all font-medium ${
                  selectedModel.includes('haiku') || selectedModel.includes('gpt-4o-mini')
                    ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40 font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title="Mode Équilibré (~500ms, code & rédaction pro)"
              >
                <span>⚖️ Équilibré</span>
              </button>
              <button
                onClick={() => setSelectedModel('anthropic/claude-3.7-sonnet')}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg transition-all font-medium ${
                  selectedModel.includes('sonnet') || selectedModel.includes('r1')
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title="Mode Raisonnement Deep (3s-8s, architecture logicielle)"
              >
                <span>🧠 Deep</span>
              </button>
            </div>

            {/* Desktop Chef d'Orchestre Pill */}
            <button
              onClick={() => setIsChefMenuOpen(true)}
              className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all shadow-sm ${
                orchestratorLeadModel === 'openrouter/free'
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
              }`}
              title="Configurer le Chef d'Orchestre & la Délégation Ouvrière"
              id="orchestratorLeadDropdownBtn"
            >
              <Crown className="h-3.5 w-3.5 text-amber-400" />
              <span className="max-w-[150px] truncate">
                Chef : {orchestratorLeadModel === 'openrouter/free' ? 'openrouter/free' : orchestratorLeadModel.split('/').pop()}
              </span>
              {isChefDelegationActive && (
                <span className="flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300 border border-emerald-500/30">
                  🛡️ Protégé
                </span>
              )}
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {/* Auto Routing Toggle */}
            <button
              onClick={() => setIsAutoRouting(!isAutoRouting)}
              className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-all ${
                isAutoRouting
                  ? 'border-violet-500/50 bg-gradient-to-r from-violet-600/30 to-indigo-600/30 text-violet-200 shadow-md shadow-violet-600/20'
                  : 'border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200'
              }`}
              title="Sélectionne automatiquement le modèle le plus adapté à chaque tâche et média joint"
              id="autoRouteToggle"
            >
              <Compass className={`h-3.5 w-3.5 ${isAutoRouting ? 'text-violet-400 animate-spin-slow' : ''}`} />
              <span className="hidden sm:inline">Auto-Route</span>
              <span className={`rounded-full px-1.5 py-0.2 text-[9px] font-mono font-bold ${isAutoRouting ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-white/10 text-zinc-400'}`}>
                {isAutoRouting ? 'ACTIF' : 'OFF'}
              </span>
            </button>

            {/* Web Search Grounding Toggle */}
            <button
              onClick={() => setIsWebSearch(!isWebSearch)}
              className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-all ${
                isWebSearch
                  ? 'border-cyan-500/40 bg-cyan-600/20 text-cyan-300'
                  : 'border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200'
              }`}
              title="Recherche Web en direct avec sources citées"
              id="webSearchToggle"
            >
              <Globe className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Web Search</span>
            </button>

            {/* Anonymity Shield & Live Telemetry Inspector Trigger */}
            <button
              onClick={() => {
                setInspectedMessage(null);
                setIsAnonymityModalOpen(true);
              }}
              className="flex h-9 items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-950/30 px-3 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/40 hover:border-cyan-400 hover:text-white transition-all shadow-sm shadow-cyan-950/50 cursor-pointer"
              title="Bouclier d'anonymat actif : votre IP est masquée, zéro rétention des données (Cliquez pour inspecter la télémétrie)"
              id="anonymityShieldToolbarBtn"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden xl:inline">Bouclier :</span>
              <span className="font-bold text-white">Anonymat Actif</span>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse ml-0.5" />
            </button>

            {/* Live Response Latency & Speed Benchmark */}
            <div
              onClick={() => {
                setInspectedMessage(null);
                setIsAnonymityModalOpen(true);
              }}
              className="hidden 2xl:flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-black/30 px-2.5 text-xs text-zinc-300 font-mono cursor-pointer hover:border-cyan-500/40 transition-colors"
              title="Temps de réponse moyen et débit en direct. Cliquez pour tester le ping en direct."
            >
              <Clock className="h-3 w-3 text-cyan-400" />
              <span className="text-zinc-400 text-[10px]">Latence :</span>
              <span className="text-cyan-300 font-bold text-[11px]">
                {lastRequestTelemetry?.latencyMs ? `${lastRequestTelemetry.latencyMs}ms` : '~240ms'}
              </span>
              {lastRequestTelemetry?.tokensPerSec && (
                <>
                  <span className="text-zinc-600">•</span>
                  <span className="text-amber-300 font-bold text-[11px]">
                    {lastRequestTelemetry.tokensPerSec} tok/s
                  </span>
                </>
              )}
            </div>

            {/* Team Multi-AI Mode Desktop Button */}
            <button
              onClick={() => setIsTeamModalOpen(true)}
              className={`flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-bold transition-all ${
                chatExecutionMode !== 'solo'
                  ? 'border-violet-500/80 bg-gradient-to-r from-violet-600/30 via-indigo-600/30 to-purple-600/30 text-white shadow-lg shadow-violet-600/20 ring-1 ring-violet-500/50'
                  : 'border-white/10 bg-white/5 text-zinc-300 hover:border-violet-500/30 hover:bg-violet-600/10 hover:text-white'
              }`}
              title="Faire collaborer plusieurs APIs simultanément (Avengers, Consensus, Arène)"
              id="chatTeamModeBtn"
            >
              <Users className={`h-3.5 w-3.5 ${chatExecutionMode !== 'solo' ? 'text-violet-300 animate-pulse' : 'text-zinc-400'}`} />
              <span>
                {chatExecutionMode === 'squad_relay'
                  ? `⚡ Escouade Avengers (${chatTeamMembers.length} IA)`
                  : chatExecutionMode === 'consensus'
                  ? `⚖️ Conseil Consensus (${chatTeamMembers.length} IA)`
                  : chatExecutionMode === 'arena_compare'
                  ? `🥊 Arène Multi-IA (${chatTeamMembers.length} IA)`
                  : '👥 Mode Équipe Multi-IA'}
              </span>
              {chatExecutionMode !== 'solo' && (
                <span className="rounded bg-violet-500/30 px-1.5 py-0.2 text-[9px] font-mono text-violet-200 uppercase">
                  Actif
                </span>
              )}
            </button>
          </div>

          {/* Quick Actions & Exports */}
          <div className="flex items-center gap-1.5">
            {/* Mode Orb 3D Holographique Direct Button */}
            {onOpenOrb && (
              <button
                onClick={onOpenOrb}
                className="flex h-8 items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-gradient-to-r from-cyan-600/25 to-blue-600/25 px-2.5 text-xs font-bold text-cyan-200 hover:border-cyan-300 hover:bg-cyan-500/30 transition-all cursor-pointer shadow-sm shadow-cyan-500/20 group"
                title="Basculer vers le mode Orb 3D Holographique immersif plein écran"
                id="topOrb3DToggleBtn"
              >
                <Sparkles className="h-3.5 w-3.5 text-cyan-400 group-hover:rotate-12 transition-transform" />
                <span>Orb 3D</span>
              </button>
            )}

            {/* Live Web Sandbox Direct Toggle Button */}
            <button
              onClick={() => setIsLivePreviewOpen(!isLivePreviewOpen)}
              className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-all cursor-pointer ${
                isLivePreviewOpen
                  ? 'border-amber-400 bg-amber-400/20 text-amber-300 shadow-md shadow-amber-400/20 ring-1 ring-amber-400/50'
                  : livePreviewFiles.length > 0
                  ? 'border-amber-500/50 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 animate-pulse'
                  : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:border-amber-500/30 hover:bg-white/[0.08] hover:text-white'
              }`}
              title={isLivePreviewOpen ? "Masquer le panneau Live" : "Afficher l'Aperçu Live du site web"}
              id="livePreviewToggleBtn"
            >
              <MonitorPlay className={`h-3.5 w-3.5 ${isLivePreviewOpen ? 'text-amber-300' : 'text-amber-400'}`} />
              <span>Aperçu Live</span>
              {livePreviewFiles.length > 0 && (
                <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
              )}
            </button>

            {/* Quick Live Sync button */}
            <button
              onClick={() => handleSyncLiveCatalog(false)}
              disabled={isSyncingModels}
              className="flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 text-xs text-zinc-300 hover:border-violet-500/30 hover:bg-white/[0.08] hover:text-white transition-all disabled:opacity-50"
              title="Actualiser le catalogue des modèles via les API OpenRouter et Groq"
              id="quickSyncCatalogBtn"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-violet-400 ${isSyncingModels ? 'animate-spin' : ''}`} />
              <span className="hidden xl:inline">{isSyncingModels ? 'Sync...' : 'Sync API'}</span>
            </button>

            {/* Import Button */}
            <button
              onClick={() => importFileRef.current?.click()}
              className="flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 text-xs text-zinc-300 hover:border-cyan-500/30 hover:bg-white/[0.08] hover:text-cyan-200 transition-all"
              title="Importer un fichier JSON ou Markdown"
              id="topImportBtn"
            >
              <Upload className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden md:inline">Import</span>
            </button>

            {/* Export Hub Button */}
            <button
              onClick={() => setShowExportModal(true)}
              className="flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 text-xs text-zinc-300 hover:border-violet-500/30 hover:bg-white/[0.08] hover:text-violet-200 transition-all"
              title="Centre d'exportation (JSON, Markdown, PDF)"
              id="topExportBtn"
            >
              <Download className="h-3.5 w-3.5 text-violet-400" />
              <span className="hidden md:inline">Export</span>
            </button>

            {/* Clear Chat Button */}
            <button
              onClick={() => setShowClearConfirm(true)}
              className="flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 text-xs text-zinc-400 hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-300 transition-all"
              title="Effacer les messages ou l'historique"
              id="topClearBtn"
            >
              <Trash2 className="h-3.5 w-3.5 text-red-400" />
              <span className="hidden lg:inline">Effacer</span>
            </button>

            <button
              onClick={() => setShowSystemConfig(!showSystemConfig)}
              className="flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 text-xs text-zinc-300 hover:bg-white/[0.08]"
              title="Configurer les instructions système globales"
            >
              <Bot className="h-3.5 w-3.5 text-violet-400" />
              <span className="hidden lg:inline">Système</span>
            </button>
          </div>
        </div>

        {/* Sync Success Notification Banner */}
        {syncBanner && (
          <div className="flex items-center justify-between border-b border-emerald-500/20 bg-emerald-950/30 px-3 sm:px-4 py-2 text-xs text-emerald-300 animate-in fade-in duration-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span className="truncate">{syncBanner}</span>
            </div>
            <button
              onClick={() => setSyncBanner(null)}
              className="text-emerald-400 hover:text-emerald-200 text-sm leading-none p-1"
            >
              ×
            </button>
          </div>
        )}

        {/* Optional System Prompt Drawer */}
        {showSystemConfig && (
          <div className="border-b border-white/10 bg-[#12131f] p-3 animate-in slide-in-from-top-2">
            <label className="text-[11px] font-semibold uppercase text-zinc-400 mb-1 block">
              Instructions Système (Persona IA)
            </label>
            <textarea
              className="w-full rounded-xl border border-white/10 bg-black/30 p-2.5 text-xs text-zinc-200 placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
              rows={2}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Définissez le comportement, le style et les règles de l'IA..."
            />
          </div>
        )}

        {/* Live Auto-Route Notification Banner */}
        {autoRouteReason && (
          <div
            onClick={() => setIsModelModalOpen(true)}
            className="flex items-center justify-between border-b border-violet-500/20 bg-gradient-to-r from-violet-950/40 to-indigo-950/20 px-3 sm:px-4 py-2 text-xs text-violet-300 cursor-pointer hover:bg-violet-950/60 transition-colors"
            title="Cliquer pour inspecter les règles de routage ou changer de modèle"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="h-4 w-4 text-violet-400 shrink-0 animate-pulse" />
              <span className="truncate">
                <strong className="text-white">Auto-Routeur :</strong> {autoRouteReason}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="rounded-md bg-violet-600/30 px-2 py-0.5 text-[11px] font-semibold text-white border border-violet-500/40">
                {activeModelSpec.label}
              </span>
              <span className="text-[10px] text-zinc-400 underline hidden sm:inline">Détails →</span>
            </div>
          </div>
        )}

        {/* Mobile Workspace Mode Switcher (Chat vs Live Preview) */}
        {isLivePreviewOpen && (
          <div className="flex md:hidden items-center justify-between px-3 py-1.5 bg-[#0c0e1a] border-b border-amber-500/20 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span className="text-xs font-bold text-amber-300 truncate">
                {livePreviewTitle}
              </span>
            </div>
            <div className="inline-flex rounded-xl bg-black/50 p-1 border border-white/10 text-xs shrink-0">
              <button
                type="button"
                onClick={() => setActiveMobileWorkspaceTab('chat')}
                className={`px-3 py-1 rounded-lg font-bold transition-all text-xs cursor-pointer ${
                  activeMobileWorkspaceTab === 'chat'
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                💬 Chat
              </button>
              <button
                type="button"
                onClick={() => setActiveMobileWorkspaceTab('preview')}
                className={`flex items-center gap-1 px-3 py-1 rounded-lg font-bold transition-all text-xs cursor-pointer ${
                  activeMobileWorkspaceTab === 'preview'
                    ? 'bg-amber-400 text-black shadow-sm font-black'
                    : 'text-amber-300 hover:text-white'
                }`}
              >
                <span>🌐 Rendu Live</span>
              </button>
            </div>
          </div>
        )}

        {/* Unified Main Workspace (Split View: Chat + Live Web Sandbox) */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden w-full relative">
          {/* Column 1: Chat Stream + Input Bar */}
          <div
            className={`flex flex-col min-h-0 ${
              isLivePreviewOpen
                ? 'w-full md:w-1/2 lg:w-5/12 border-b md:border-b-0 md:border-r border-white/10'
                : 'w-full'
            } ${isLivePreviewOpen && activeMobileWorkspaceTab === 'preview' ? 'hidden md:flex' : 'flex'}`}
          >
            {/* Live 3.8 Holographic Orb Companion Header */}
            {isOrbBannerOpen && (
              <div className="border-b border-cyan-500/20 bg-gradient-to-r from-[#0a0d18] via-[#0d1224] to-[#0a0d18] px-3 sm:px-4 py-2 shrink-0 flex items-center justify-between gap-3 shadow-inner select-none">
                {/* Left: Mini 3D Holographic Orb + Live Status */}
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    onClick={toggleVoiceInput}
                    className="relative cursor-pointer group shrink-0"
                    title={voiceState.status === 'recording' ? "Cliquez pour arrêter l'écoute" : "Cliquez pour parler à l'Orbe Live 3.8"}
                  >
                    <div className="h-10 w-10 sm:h-11 sm:w-11 rounded-2xl border border-cyan-400/40 bg-black/40 overflow-hidden flex items-center justify-center p-0.5 shadow-md shadow-cyan-950/60 group-hover:scale-105 transition-transform">
                      <NexusHolographicOrb3D
                        orbState={orbState}
                        audioLevel={audioLevel}
                        size={42}
                        className="w-full h-full"
                      />
                    </div>
                    {voiceState.status === 'recording' && (
                      <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-white flex items-center gap-1.5">
                        <span className="text-cyan-400">⚡ Orbe Live 3.8</span>
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        orbState === 'listening'
                          ? 'bg-red-500/20 text-red-300 border-red-500/40 animate-pulse'
                          : orbState === 'speaking'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 animate-pulse'
                          : orbState === 'processing'
                          ? 'bg-violet-500/20 text-violet-300 border-violet-500/40'
                          : 'bg-cyan-500/10 text-cyan-300 border-cyan-500/20'
                      }`}>
                        {orbState === 'listening' ? '🎙️ Écoute active...' : orbState === 'speaking' ? '🔊 Parole fluide...' : orbState === 'processing' ? '⚡ Réflexion...' : 'Prêt'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-zinc-400 mt-0.5">
                      <span>Voix Google :</span>
                      <div className="flex items-center gap-1">
                        {(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'] as const).map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => handleSelectVoice(v)}
                            className={`px-1.5 py-0.2 rounded text-[10px] font-semibold transition-all ${
                              selectedVoice === v
                                ? 'bg-cyan-500/30 text-cyan-200 border border-cyan-400/50 font-bold'
                                : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/5'
                            }`}
                            title={`Sélectionner la voix ${v}`}
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right: Discrete View Switcher, Auto-TTS Toggle & Direct Mic trigger */}
                <div className="flex items-center gap-2 shrink-0">
                  {/* Discrete View Switcher */}
                  <div className="hidden sm:flex items-center gap-0.5 rounded-xl bg-black/40 border border-white/10 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setOrchestratorViewMode('orb_stage')}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                        orchestratorViewMode === 'orb_stage'
                          ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40 shadow-xs'
                          : 'text-zinc-400 hover:text-white hover:bg-white/5'
                      }`}
                      title="Scène Orbe 3D Immersive"
                    >
                      <Sparkles className="h-3 w-3 text-cyan-400" />
                      <span>Orbe 3D</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrchestratorViewMode('combined')}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                        orchestratorViewMode === 'combined'
                          ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40 shadow-xs'
                          : 'text-zinc-400 hover:text-white hover:bg-white/5'
                      }`}
                      title="Vue Combinée (Orbe + Chat)"
                    >
                      <Layers className="h-3 w-3 text-cyan-400" />
                      <span>Combiné</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrchestratorViewMode('chat_workspace')}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                        orchestratorViewMode === 'chat_workspace'
                          ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40 shadow-xs'
                          : 'text-zinc-400 hover:text-white hover:bg-white/5'
                      }`}
                      title="Vue Chat & Code Plein Écran"
                    >
                      <Bot className="h-3 w-3 text-violet-400" />
                      <span>Chat</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleAutoTts}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                      isAutoTtsEnabled
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40 shadow-sm'
                        : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white hover:bg-white/10'
                    }`}
                    title={isAutoTtsEnabled ? 'Auto-TTS Activé (Lecture automatique des réponses)' : 'Activer l\'Auto-TTS (Lecture vocale)'}
                  >
                    {isAutoTtsEnabled ? <Volume2 className="h-3.5 w-3.5 text-emerald-400" /> : <VolumeX className="h-3.5 w-3.5 text-zinc-400" />}
                    <span className="hidden sm:inline">Auto-TTS</span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs shadow-md transition-all cursor-pointer ${
                      voiceState.status === 'recording'
                        ? 'bg-red-500 hover:bg-red-600 text-white animate-pulse'
                        : 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-black'
                    }`}
                    title="Parler à l'Orbe (Microphone direct)"
                  >
                    {voiceState.status === 'recording' ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    <span>{voiceState.status === 'recording' ? 'Arrêter' : 'Parler'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Dedicated Immersive 3D Live Orb Stage View Mode */}
            {orchestratorViewMode === 'orb_stage' && (
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.2 }}
                className="flex-1 overflow-y-auto p-4 sm:p-8 flex flex-col items-center justify-center min-h-full max-w-4xl mx-auto w-full text-center space-y-6 select-none"
              >
                {/* 3D Holographic Parallax Orb */}
                <div className="flex flex-col items-center space-y-4">
                  <ParallaxCard
                    isOrb={true}
                    maxTilt={16}
                    scale={1.05}
                    glowColor="rgba(6, 182, 212, 0.55)"
                    onClick={toggleVoiceInput}
                    className="relative cursor-pointer group"
                    title={voiceState.status === 'recording' ? "Cliquez pour arrêter l'écoute" : "Cliquez pour dialoguer avec l'Orbe Vocal 3D"}
                  >
                    <div className="h-48 w-48 sm:h-64 sm:w-64 rounded-full border-2 border-cyan-400/50 bg-black/70 overflow-hidden flex items-center justify-center shadow-2xl shadow-cyan-500/40 group-hover:border-cyan-300 group-hover:shadow-cyan-400/60 transition-all duration-300">
                      <NexusHolographicOrb3D
                        orbState={orbState}
                        audioLevel={audioLevel}
                        size={230}
                        className="w-full h-full"
                      />
                    </div>
                    <div className="absolute -bottom-2 right-6 flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-tr from-cyan-400 to-blue-500 text-black shadow-xl shadow-cyan-900/70 ring-4 ring-[#090b11] group-hover:scale-110 transition-transform cursor-pointer">
                      {voiceState.status === 'recording' ? <MicOff className="h-5 w-5 text-white" /> : <Mic className="h-5 w-5 text-black fill-black" />}
                    </div>
                  </ParallaxCard>

                  {/* Audio Waveform Visualizer */}
                  <div className="flex items-center gap-1.5 h-6 px-4 py-1 rounded-full bg-black/40 border border-white/10">
                    {[0.3, 0.7, 1.0, 0.5, 0.8, 0.4, 0.9, 0.6, 0.8, 0.4].map((multiplier, i) => {
                      const isActive = orbState === 'listening' || orbState === 'speaking';
                      const height = isActive
                        ? Math.max(4, Math.min(20, audioLevel * 24 * multiplier + (Math.sin(Date.now() / 200 + i) + 1) * 3))
                        : 4;
                      return (
                        <div
                          key={i}
                          style={{ height: `${height}px` }}
                          className={`w-1 rounded-full transition-all duration-75 ${
                            orbState === 'listening'
                              ? 'bg-red-400'
                              : orbState === 'speaking'
                              ? 'bg-cyan-400'
                              : 'bg-zinc-600'
                          }`}
                        />
                      );
                    })}
                  </div>

                  {/* Status & Intent Pill */}
                  <div className="space-y-2 max-w-lg">
                    <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-4 py-1 text-xs font-bold text-cyan-300 shadow-sm shadow-cyan-950/40">
                      <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
                      <span>
                        {orbState === 'listening'
                          ? '🎙️ Écoute active en cours... Parlez naturellement'
                          : orbState === 'speaking'
                          ? '🔊 Synthèse vocale fluide Gemini 24kHz'
                          : orbState === 'processing'
                          ? '⚡ Réflexion cognitive & routage intelligent...'
                          : '⚡ Orbe Vocal 3D Prêt · Dialogue Humain Direct'}
                      </span>
                    </div>

                    <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white font-['Plus_Jakarta_Sans']">
                      L'Orbe est l'Interface. KAI Orchestre Tout.
                    </h2>
                    <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                      Posez vos questions par la voix ou le texte. KAI sélectionne automatiquement le meilleur modèle et les outils adaptés à chaque requête.
                    </p>
                  </div>

                  {/* Voice Selector */}
                  <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1 text-xs">
                    <span className="text-[11px] font-bold text-zinc-400 mr-1 flex items-center gap-1">
                      <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
                      Voix Humaine :
                    </span>
                    {(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'] as const).map((vName) => (
                      <button
                        key={vName}
                        type="button"
                        onClick={() => {
                          setSelectedVoice(vName);
                          try {
                            localStorage.setItem('nexus_orb_live_voice', vName);
                          } catch {}
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                          selectedVoice === vName
                            ? 'bg-cyan-500 text-black font-bold shadow-md shadow-cyan-500/30 ring-1 ring-cyan-300'
                            : 'bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white border border-white/5'
                        }`}
                      >
                        {vName}
                      </button>
                    ))}
                  </div>

                  {/* Switch to Chat & Code Transition Button */}
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setOrchestratorViewMode('combined')}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500/20 to-violet-500/20 hover:from-cyan-500/30 hover:to-violet-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center gap-2 shadow-lg transition-all cursor-pointer group"
                    >
                      <Layers className="h-4 w-4 text-cyan-400 group-hover:scale-110 transition-transform" />
                      <span>Afficher la Vue Combinée (Orbe + Chat)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrchestratorViewMode('chat_workspace')}
                      className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer"
                    >
                      <Bot className="h-4 w-4 text-violet-400" />
                      <span>Historique Complet du Chat &amp; Code</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Messages Stream for Combined and Chat Workspace Modes */}
            {orchestratorViewMode !== 'orb_stage' && (
        <div
          ref={messagesContainerRef}
          onScroll={handleMessagesScroll}
          className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-4 sm:space-y-6"
          id="messagesContainer"
        >
          {(!currentConv?.messages || currentConv.messages.length === 0) && (
            <div className="flex min-h-full flex-col items-center justify-center p-3 sm:p-6 max-w-4xl mx-auto w-full space-y-5 sm:space-y-7 animate-fadeIn">
              {/* Hero Presentation with 3D Holographic Live Orb & Parallax Depth */}
              <div className="flex flex-col items-center text-center space-y-3.5">
                <ParallaxCard
                  isOrb={true}
                  maxTilt={14}
                  scale={1.04}
                  glowColor="rgba(6, 182, 212, 0.45)"
                  onClick={toggleVoiceInput}
                  className="relative cursor-pointer group"
                  title="Touchez ou parlez pour dialoguer naturellement avec l'Orbe Vocal 3D"
                >
                  <div className="h-44 w-44 sm:h-52 sm:w-52 rounded-full border-2 border-cyan-400/40 bg-black/60 overflow-hidden flex items-center justify-center shadow-2xl shadow-cyan-500/30 group-hover:border-cyan-300 group-hover:shadow-cyan-400/50 transition-all duration-300">
                    <NexusHolographicOrb3D
                      orbState={orbState}
                      audioLevel={audioLevel}
                      size={185}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="absolute -bottom-1.5 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-tr from-cyan-400 to-blue-500 text-black shadow-lg shadow-cyan-900/60 ring-4 ring-[#090b11] group-hover:scale-110 transition-transform cursor-pointer" title="Parler à l'Orbe">
                    {voiceState.status === 'recording' ? <MicOff className="h-4 w-4 text-white" /> : <Mic className="h-4 w-4 text-black fill-black" />}
                  </div>
                </ParallaxCard>

                <div className="space-y-1.5 max-w-xl">
                  <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-1 text-xs font-bold text-cyan-300 shadow-sm shadow-cyan-950/40">
                    <Sparkles className="h-3.5 w-3.5 text-cyan-400 animate-pulse" />
                    <span>NEXUS KAI · COCKPIT INTELLIGENCE ORCHESTRATOR</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white font-['Plus_Jakarta_Sans']">
                    L'Orbe est l'Interface. KAI Orchestre Tout.
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed max-w-lg mx-auto">
                    Dialogue humain en temps réel, voix naturelle fluide et chef d'orchestre intelligent adaptant chaque demande : discussion, codage réactif, recherche web ou création média.
                  </p>
                </div>

                {/* Live Voices & Audio Selector */}
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1 text-xs">
                  <span className="text-[11px] font-bold text-zinc-400 mr-1 flex items-center gap-1">
                    <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
                    Voix Humaine :
                  </span>
                  {(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'] as const).map((vName) => (
                    <button
                      key={vName}
                      type="button"
                      onClick={() => {
                        setSelectedVoice(vName);
                        try {
                          localStorage.setItem('nexus_orb_live_voice', vName);
                        } catch {}
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                        selectedVoice === vName
                          ? 'bg-cyan-500 text-black font-bold shadow-md shadow-cyan-500/30 ring-1 ring-cyan-300'
                          : 'bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white border border-white/5'
                      }`}
                    >
                      {vName}
                    </button>
                  ))}
                </div>

                {/* Live Capabilities Chips */}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-[11px]">
                  <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-zinc-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Audio 24kHz Zero-Lag
                  </span>
                  <button
                    type="button"
                    onClick={onOpenVault}
                    className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer"
                  >
                    <KeyRound className="h-3 w-3" />
                    Coffre Multi-Modèles
                  </button>
                  <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-zinc-300">
                    <ShieldCheck className="h-3 w-3 text-cyan-400" />
                    Routage Automatique d'Intention
                  </span>
                </div>
              </div>

              {/* 4 Interactive Quick Hub Cards with Parallax Effect */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 w-full">
                {/* 1. Apps / Web Studio */}
                <ParallaxCard
                  maxTilt={8}
                  scale={1.02}
                  glowColor="rgba(16, 185, 129, 0.3)"
                  onClick={() => handleCardNavigate('project_auditor')}
                  className="cursor-pointer"
                >
                  <div
                    onClick={() => handleCardNavigate('project_auditor')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleCardNavigate('project_auditor');
                      }
                    }}
                    className="w-full h-full group relative flex flex-col justify-between rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent p-3.5 sm:p-4 text-left transition-all duration-200 hover:border-emerald-500/40 hover:bg-emerald-500/5 cursor-pointer"
                  >
                    <div className="space-y-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 transition-transform group-hover:scale-110">
                        <FolderSearch className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white group-hover:text-emerald-300 transition-colors">
                          Usine Apps Web 360
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                          Créer un site React 19, auditer les 5 piliers &amp; exporter en ZIP.
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center gap-1 text-[11px] font-semibold text-emerald-400 group-hover:translate-x-0.5 transition-transform">
                      <span>Ouvrir l'Usine</span>
                      <ArrowRight className="h-3 w-3" />
                    </div>
                  </div>
                </ParallaxCard>

                {/* 2. Audio Suno & Clips LTX */}
                <ParallaxCard
                  maxTilt={8}
                  scale={1.02}
                  glowColor="rgba(245, 158, 11, 0.3)"
                  onClick={() => handleCardNavigate('suno_audio')}
                  className="cursor-pointer"
                >
                  <div
                    onClick={() => handleCardNavigate('suno_audio')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleCardNavigate('suno_audio');
                      }
                    }}
                    className="w-full h-full group relative flex flex-col justify-between rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent p-3.5 sm:p-4 text-left transition-all duration-200 hover:border-amber-500/40 hover:bg-amber-500/5 cursor-pointer"
                  >
                    <div className="space-y-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 transition-transform group-hover:scale-110">
                        <Music className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white group-hover:text-amber-300 transition-colors">
                          Audio Suno &amp; LTX
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                          Anonymisation anti-copyright chunks.md &amp; découpe 20s/30s.
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center gap-1 text-[11px] font-semibold text-amber-400 group-hover:translate-x-0.5 transition-transform">
                      <span>Ouvrir Audio &amp; LTX</span>
                      <ArrowRight className="h-3 w-3" />
                    </div>
                  </div>
                </ParallaxCard>

                {/* 3. Agent Smith */}
                <ParallaxCard
                  maxTilt={8}
                  scale={1.02}
                  glowColor="rgba(139, 92, 246, 0.3)"
                  onClick={() => handleCardNavigate('agent_autonomous')}
                  className="cursor-pointer"
                >
                  <div
                    onClick={() => handleCardNavigate('agent_autonomous')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleCardNavigate('agent_autonomous');
                      }
                    }}
                    className="w-full h-full group relative flex flex-col justify-between rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent p-3.5 sm:p-4 text-left transition-all duration-200 hover:border-violet-500/40 hover:bg-violet-500/5 cursor-pointer"
                  >
                    <div className="space-y-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-500/15 border border-violet-500/30 text-violet-300 transition-transform group-hover:scale-110">
                        <Zap className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white group-hover:text-violet-300 transition-colors">
                          Agent Smith Autonome
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                          Sandbox virtuelle duale PC / Smartphone &amp; dispatch réel.
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center gap-1 text-[11px] font-semibold text-violet-400 group-hover:translate-x-0.5 transition-transform">
                      <span>Lancer l'Agent</span>
                      <ArrowRight className="h-3 w-3" />
                    </div>
                  </div>
                </ParallaxCard>

                {/* 4. Prompts & Académie */}
                <ParallaxCard
                  maxTilt={8}
                  scale={1.02}
                  glowColor="rgba(6, 182, 212, 0.3)"
                  onClick={() => handleCardNavigate('prompts_notes')}
                  className="cursor-pointer"
                >
                  <div
                    onClick={() => handleCardNavigate('prompts_notes')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleCardNavigate('prompts_notes');
                      }
                    }}
                    className="w-full h-full group relative flex flex-col justify-between rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent p-3.5 sm:p-4 text-left transition-all duration-200 hover:border-cyan-500/40 hover:bg-cyan-500/5 cursor-pointer"
                  >
                    <div className="space-y-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 transition-transform group-hover:scale-110">
                        <BookMarked className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white group-hover:text-cyan-300 transition-colors">
                          Prompts &amp; Académie
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                          Fiches de compétences, prompts d'élite &amp; bloc-notes IA.
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center gap-1 text-[11px] font-semibold text-cyan-400 group-hover:translate-x-0.5 transition-transform">
                      <span>Explorer la Base</span>
                      <ArrowRight className="h-3 w-3" />
                    </div>
                  </div>
                </ParallaxCard>
              </div>

              {/* Categorized Prompt Starter Section */}
              <div className="w-full space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 sm:p-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/5 pb-2.5">
                  <span className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                    Prompts d'Inspiration Rapide
                  </span>

                  {/* Category Pills */}
                  <div className="flex flex-wrap gap-1">
                    {[
                      { id: 'chat' as const, label: '💬 Dialogue Live 3.8' },
                      { id: 'web' as const, label: '🌐 Apps Web' },
                      { id: 'media' as const, label: '🎬 Audio & Média' },
                      { id: 'strategy' as const, label: '💼 Stratégie' },
                      { id: 'audit' as const, label: '🛡️ Audit & Code' },
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setStarterCategory(cat.id)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                          starterCategory === cat.id
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                            : 'text-zinc-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Prompt Cards Grid for Selected Category */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                  {starterCategory === 'chat' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSelectPromptStarter('Bonjour KAI ! Faisons un point stratégique sur mes priorités du moment et donne-moi ton analyse directe.')}
                        className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs hover:border-cyan-500/40 hover:bg-cyan-500/5 transition-all text-left group cursor-pointer"
                      >
                        <div className="font-semibold text-zinc-200 group-hover:text-cyan-300 transition-colors flex items-center gap-1.5">
                          <span>💬</span> Dialogue Humain &amp; Réflexion Directe
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 line-clamp-2">
                          Conversation fluide, vivante et empathique avec l'Orbe 3.8 et synthèse vocale naturelle.
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSelectPromptStarter('Je souhaite explorer un nouveau concept de projet. Pose-moi 3 questions clés et percutantes pour affiner mon idée.')}
                        className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs hover:border-cyan-500/40 hover:bg-cyan-500/5 transition-all text-left group cursor-pointer"
                      >
                        <div className="font-semibold text-zinc-200 group-hover:text-cyan-300 transition-colors flex items-center gap-1.5">
                          <span>🧠</span> Brainstorming &amp; Écoute Active
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 line-clamp-2">
                          Challenge constructif de vos hypothèses et co-création guidée en temps réel.
                        </div>
                      </button>
                    </>
                  )}
                  {starterCategory === 'web' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSelectPromptStarter('Crée une application web SaaS moderne en React 19 avec Tailwind CSS, mode sombre/clair, système d’authentification sécurisé et tableau de bord avec KPIs.')}
                        className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs hover:border-amber-500/40 hover:bg-amber-500/5 transition-all text-left group cursor-pointer"
                      >
                        <div className="font-semibold text-zinc-200 group-hover:text-amber-300 transition-colors">
                          Application SaaS React 19 &amp; Dashboard
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 line-clamp-2">
                          Génère une architecture complète avec gestion d'état, widgets analytics et dark mode natif.
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSelectPromptStarter('Génère un composant interactif complet de checkout Stripe avec gestion des paniers, calcul de TVA et validation client/serveur.')}
                        className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs hover:border-amber-500/40 hover:bg-amber-500/5 transition-all text-left group cursor-pointer"
                      >
                        <div className="font-semibold text-zinc-200 group-hover:text-amber-300 transition-colors">
                          Composant Checkout &amp; Paiement
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 line-clamp-2">
                          Tunnel de conversion e-commerce avec validation TypeScript et sécurité anti-manipulation.
                        </div>
                      </button>
                    </>
                  )}

                  {starterCategory === 'media' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSelectPromptStarter('Structure un prompt de musique complet pour Suno v3.5 : Style Synthwave Cyberpunk des années 80, mélodie de synthé analogique entraînante, voix masculine éthérée, couplets avec rimes et refrain puissant.')}
                        className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs hover:border-amber-500/40 hover:bg-amber-500/5 transition-all text-left group cursor-pointer"
                      >
                        <div className="font-semibold text-zinc-200 group-hover:text-amber-300 transition-colors">
                          Composition Musicale Suno v3.5
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 line-clamp-2">
                          Structure complète avec balises [Verse], [Chorus], instrumentation et tags de mixage.
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSelectPromptStarter('Rédige un prompt cinématographique précis pour LTX-Video : Vue aérienne en drone plongeant au-dessus d’une mégalopole futuriste sous la pluie, néons dorés, reflets 4K hyper-réalistes.')}
                        className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs hover:border-amber-500/40 hover:bg-amber-500/5 transition-all text-left group cursor-pointer"
                      >
                        <div className="font-semibold text-zinc-200 group-hover:text-amber-300 transition-colors">
                          Prompt Cinématique Vidéo LTX
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 line-clamp-2">
                          Mouvements de caméra 3D, cadrage optique, éclairage volumétrique et instructions de rendu.
                        </div>
                      </button>
                    </>
                  )}

                  {starterCategory === 'strategy' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSelectPromptStarter('Génère une analyse comparative SWOT complète et une stratégie de mise sur le marché (GTM) pour lancer une solution B2B en 2026.')}
                        className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs hover:border-amber-500/40 hover:bg-amber-500/5 transition-all text-left group cursor-pointer"
                      >
                        <div className="font-semibold text-zinc-200 group-hover:text-amber-300 transition-colors">
                          Plan Go-To-Market &amp; Analyse SWOT
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 line-clamp-2">
                          Positionnement concurrentiel, proposition de valeur, segments cibles et stratégie d’acquisition.
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSelectPromptStarter('Rédige une proposition commerciale d’élite pour une prestation de développement sur-mesure avec grille tarifaire par jalons et garanties de conformité.')}
                        className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs hover:border-amber-500/40 hover:bg-amber-500/5 transition-all text-left group cursor-pointer"
                      >
                        <div className="font-semibold text-zinc-200 group-hover:text-amber-300 transition-colors">
                          Proposition Commerciale &amp; Devis Détaillé
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 line-clamp-2">
                          Contrat type, calendrier de livraison, jalons de validation et termes de garantie.
                        </div>
                      </button>
                    </>
                  )}

                  {starterCategory === 'audit' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSelectPromptStarter('Audite ce code TypeScript selon les normes OWASP Top 10 : Recherche de failles XSS, injections SQL/NoSQL, fuites de clés API et gestion non-sécurisée des sessions.')}
                        className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs hover:border-amber-500/40 hover:bg-amber-500/5 transition-all text-left group cursor-pointer"
                      >
                        <div className="font-semibold text-zinc-200 group-hover:text-amber-300 transition-colors">
                          Audit de Sécurité OWASP Top 10
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 line-clamp-2">
                          Contrôle chirurgical des entrées, validation des types et remédiations concrètes.
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSelectPromptStarter('Analyse ce composant React pour optimiser les performances : Réduction des re-renders inutiles, audit des hooks useEffect, mémoisation et conformité accessibilité RGAA.')}
                        className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs hover:border-amber-500/40 hover:bg-amber-500/5 transition-all text-left group cursor-pointer"
                      >
                        <div className="font-semibold text-zinc-200 group-hover:text-amber-300 transition-colors">
                          Performance React &amp; Accessibilité RGAA
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 line-clamp-2">
                          Détection des fuites de mémoire, audits des dépendances et contrastes colorimétriques.
                        </div>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Keyboard Shortcuts Helper Bar */}
              <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 text-[11px] text-zinc-500 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenCommandPalette) onOpenCommandPalette();
                    else window.dispatchEvent(new CustomEvent('cockpit_open_command_palette'));
                  }}
                  className="flex items-center gap-1 hover:text-cyan-300 transition-colors cursor-pointer group"
                  title="Ouvrir la palette de commandes (Cmd/Ctrl + K)"
                >
                  <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300 group-hover:bg-cyan-500/20 group-hover:text-cyan-200 transition-colors">
                    Cmd/Ctrl + K
                  </kbd>
                  <span>Palette de commandes</span>
                </button>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenRadialWheel) onOpenRadialWheel();
                    else window.dispatchEvent(new CustomEvent('cockpit_open_radial_wheel'));
                  }}
                  className="flex items-center gap-1 hover:text-amber-300 transition-colors cursor-pointer group"
                  title="Ouvrir la roue radiale (Alt + R)"
                >
                  <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300 group-hover:bg-amber-500/20 group-hover:text-amber-200 transition-colors">
                    Alt + R
                  </kbd>
                  <span>Roue radiale</span>
                </button>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => {
                    if (textareaRef.current) textareaRef.current.focus();
                  }}
                  className="flex items-center gap-1 hover:text-emerald-300 transition-colors cursor-pointer group"
                  title="Envoyer le message au modèle IA (Entrée)"
                >
                  <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300 group-hover:bg-emerald-500/20 group-hover:text-emerald-200 transition-colors">
                    Entrée
                  </kbd>
                  <span>Envoyer au modèle</span>
                </button>
              </div>
            </div>
          )}

          {currentConv?.messages?.map((msg, idx) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id || idx}
                className={`flex gap-2.5 sm:gap-4 w-full min-w-0 ${
                  isUser ? 'flex-row-reverse' : 'flex-row'
                }`}
              >
                {/* Avatar */}
                <div
                  className={`flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-2xl text-xs sm:text-sm font-semibold shadow-sm transition-transform hover:scale-105 ${
                    isUser
                      ? 'bg-gradient-to-tr from-violet-600 via-indigo-600 to-indigo-500 text-white shadow-indigo-900/30'
                      : 'border border-white/10 bg-[#161826] text-violet-300 shadow-black/40 ring-1 ring-white/5'
                  }`}
                >
                  {isUser ? '👤' : msg.modelEmoji || '🤖'}
                </div>

                {/* Bubble */}
                <div
                  className={`flex min-w-0 max-w-[94%] sm:max-w-[82%] flex-col space-y-1.5 ${
                    isUser ? 'items-end' : 'items-start'
                  }`}
                >
                  {/* Meta Bar */}
                  <div className="flex items-center gap-1.5 sm:gap-2 px-1 text-[11px] text-zinc-400">
                    <span className="font-semibold text-zinc-300 tracking-tight">
                      {isUser ? 'Vous' : msg.model || 'Assistant'}
                    </span>
                    <span className="text-zinc-600">•</span>
                    <span className="text-zinc-500">{msg.time}</span>
                    {msg.latency && (
                      <>
                        <span className="text-zinc-600">•</span>
                        <span className="flex items-center gap-1 text-cyan-300 font-mono text-[10px] bg-cyan-950/40 border border-cyan-800/40 px-1.5 py-0.2 rounded-md">
                          <Clock className="h-2.5 w-2.5" />
                          {msg.latency}ms
                        </span>
                      </>
                    )}
                    {(msg.tokensPerSec || msg.telemetry?.tokensPerSec) && (
                      <>
                        <span className="text-zinc-600">•</span>
                        <span className="flex items-center gap-1 text-amber-300 font-mono text-[10px] bg-amber-950/30 border border-amber-800/30 px-1.5 py-0.2 rounded-md">
                          <Zap className="h-2.5 w-2.5" />
                          {msg.tokensPerSec || msg.telemetry?.tokensPerSec} tok/s
                        </span>
                      </>
                    )}
                    {!isUser && (
                      <>
                        <span className="text-zinc-600">•</span>
                        <button
                          onClick={() => {
                            setInspectedMessage(msg);
                            setIsAnonymityModalOpen(true);
                          }}
                          className="flex items-center gap-1 text-emerald-400 font-medium text-[10px] bg-emerald-950/30 border border-emerald-800/40 px-1.5 py-0.2 rounded-md hover:bg-emerald-900/40 hover:text-emerald-300 transition-colors cursor-pointer"
                          title="Bouclier d'anonymat vérifié : IP masquée, zéro rétention des données. Cliquez pour inspecter la télémétrie."
                        >
                          <ShieldCheck className="h-2.5 w-2.5 text-emerald-400" />
                          <span className="hidden sm:inline">Anonymat Garanti</span>
                          <span className="sm:hidden">IP Masquée</span>
                        </button>
                      </>
                    )}
                    {msg.usage?.estimatedCostEur !== undefined && (
                      <>
                        <span className="text-zinc-600">•</span>
                        <span className="flex items-center gap-0.5 text-emerald-400 font-mono text-[10px]">
                          <Coins className="h-2.5 w-2.5" />
                          {msg.usage.estimatedCostEur === 0
                            ? 'Gratuit'
                            : `${msg.usage.estimatedCostEur}€`}
                        </span>
                      </>
                    )}
                    {msg.switchedFrom && (
                      <>
                        <span className="text-zinc-600">•</span>
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.2 text-[10px] font-semibold text-amber-300"
                          title={msg.fallbackReason || `Bascule automatique depuis ${msg.switchedFrom}`}
                        >
                          ⚡ Bascule : {msg.switchedFrom} ➔ {msg.model}
                        </span>
                      </>
                    )}
                    {msg.isDelegated && (
                      <>
                        <span className="text-zinc-600">•</span>
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300"
                          title={msg.delegationReason || `Chef : ${msg.orchestratorLead} ➔ Ouvrier : ${msg.workerModel || msg.model}`}
                        >
                          👑 Chef ({msg.orchestratorLead ? msg.orchestratorLead.split('/').pop() : 'Chef'}) ➔ 🛠️ {msg.workerModel ? msg.workerModel.split('/').pop() : msg.model.split('/').pop()}
                        </span>
                        {msg.tokensSavedOnLead ? (
                          <span className="hidden sm:inline-flex items-center gap-0.5 text-[10px] font-mono text-emerald-400">
                            🛡️ +{msg.tokensSavedOnLead} tokens préservés
                          </span>
                        ) : null}
                      </>
                    )}
                  </div>

                  {/* Content Box */}
                  <div
                    className={`rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 text-[14.5px] sm:text-[14px] leading-relaxed shadow-sm min-w-0 break-words w-full transition-all ${
                      isUser
                        ? 'bg-gradient-to-br from-violet-600 via-indigo-600 to-indigo-700 text-white shadow-violet-950/30 border border-violet-400/20'
                        : 'border border-white/10 bg-[#141626]/90 backdrop-blur-sm text-zinc-100 shadow-md ring-1 ring-white/5'
                    }`}
                  >
                    {/* Delegation Notice Banner */}
                    {msg.isDelegated && (
                      <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-2.5 text-xs text-emerald-200 shadow-sm">
                        <Crown className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <div className="font-semibold text-emerald-300 flex items-center gap-1.5 flex-wrap">
                            <span>👑 Commande du Chef : <strong className="text-amber-200">{msg.orchestratorLead || 'Chef d\'Orchestre'}</strong></span>
                            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-mono text-emerald-200 uppercase tracking-wider">
                              Délégation Ouvrière
                            </span>
                          </div>
                          <p className="mt-1 text-emerald-200/90 text-[11px] leading-relaxed">
                            {msg.delegationReason || `Tâche analysée par le Chef et déléguée à l'API ouvrière ${msg.workerModel || msg.model}.`}
                            {msg.tokensSavedOnLead ? (
                              <strong className="text-white ml-1">
                                Vos crédits du Chef sont intacts (~{msg.tokensSavedOnLead} tokens non débités).
                              </strong>
                            ) : null}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Automatic Switching / Failover Banner */}
                    {msg.switchedFrom && (
                      <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200 shadow-sm">
                        <Zap className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                            <span>⚡ Bascule automatique d'orchestration</span>
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-mono text-amber-200 uppercase tracking-wider">
                              Auto-Failover
                            </span>
                          </div>
                          <p className="mt-1 text-amber-200/90 text-[11px] leading-relaxed">
                            Le modèle initial <code className="rounded bg-black/40 px-1.5 py-0.5 text-amber-300 font-mono text-[10px]">{msg.switchedFrom}</code> était indisponible ou sans clé serveur. L'orchestrateur a automatiquement relayé votre requête vers <strong className="text-white font-medium">{msg.model}</strong> sans interruption.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Attachments Display */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="mb-3 flex flex-wrap gap-2">
                        {msg.attachments.map((att, i) => (
                          <div
                            key={i}
                            className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/40 p-1.5 pr-3 text-xs text-zinc-200 shadow-sm"
                          >
                            {att.mediaKind === 'image' && att.dataUrl ? (
                              <img
                                src={att.dataUrl}
                                alt={att.name}
                                className="h-8 w-8 rounded-lg object-cover border border-white/20 shadow-sm cursor-pointer hover:opacity-90"
                                onClick={() =>
                                  setLightboxMedia({
                                    id: `att_${i}`,
                                    type: 'image',
                                    engine: 'clipboard',
                                    prompt: att.name,
                                    url: att.dataUrl!,
                                    model: 'Document / Image',
                                    timestamp: new Date().toISOString(),
                                  })
                                }
                              />
                            ) : att.mediaKind === 'pdf' ? (
                              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold">
                                PDF
                              </span>
                            ) : att.mediaKind === 'sheet' ? (
                              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                                XLS
                              </span>
                            ) : (
                              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600/20 border border-violet-500/30">
                                <Paperclip className="h-4 w-4 text-violet-300" />
                              </div>
                            )}
                            <div className="flex flex-col min-w-0 max-w-[170px]">
                              <span className="truncate font-medium text-white">{att.name}</span>
                              {att.size && (
                                <span className="text-[10px] text-zinc-400 font-mono">
                                  {Math.round(att.size / 1024)} Ko
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Media Attachments (Images & Videos generated in chat) */}
                    {msg.media && msg.media.length > 0 && (
                      <div className="my-2 space-y-2">
                        {msg.media.map((medItem, mIdx) => (
                          <ChatMediaCard
                            key={medItem.id || mIdx}
                            media={medItem}
                            onOpenLightbox={(m) => setLightboxMedia(m)}
                            onSaveNote={onSaveNote}
                            onNavigateTab={onNavigateTab}
                          />
                        ))}
                      </div>
                    )}

                    {/* Unrendered Image Detection Card (Allows 1-Click HD generation if assistant hallucinated text without media) */}
                    {(!msg.media || msg.media.length === 0) && !isUser && (() => {
                      const hasImageMention =
                        msg.content.includes('Image IA générée') ||
                        msg.content.includes('Image IA :') ||
                        msg.content.includes('DALL-E') ||
                        msg.content.includes('Leonardo') ||
                        msg.content.includes('Midjourney') ||
                        (msg.content.includes('🎨') && (msg.content.includes('«') || msg.content.includes('Format :')));

                      if (!hasImageMention) return null;

                      const match = msg.content.match(/«\s*([^»]+)\s*»/);
                      const extractedPrompt = match ? match[1].trim() : 'chat en 3D 4K';

                      return (
                        <div className="my-2.5 p-3.5 rounded-xl border border-violet-500/40 bg-gradient-to-r from-violet-950/40 via-[#121424] to-[#141828] shadow-lg">
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-300">
                              <Sparkles className="h-4 w-4 text-violet-400 animate-pulse" />
                              <span>Image IA Détectée</span>
                            </div>
                            <span className="text-[10px] text-zinc-400 bg-white/5 px-2 py-0.5 rounded-full border border-white/10 font-mono max-w-[200px] truncate">
                              « {extractedPrompt} »
                            </span>
                          </div>
                          <p className="text-xs text-zinc-300 mb-3">
                            Cette réponse contient une description d'image sans visuel attaché. Cliquez pour générer et afficher immédiatement le visuel HD :
                          </p>
                          <button
                            onClick={() => handleGenerateMissingImage(msg.id, extractedPrompt)}
                            disabled={generatingMissingImageId === msg.id}
                            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-md hover:from-violet-500 hover:to-indigo-500 transition-all active:scale-95 disabled:opacity-60"
                          >
                            {generatingMissingImageId === msg.id ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                                <span>Rendu HD en cours de génération...</span>
                              </>
                            ) : (
                              <>
                                <ImageIcon className="h-3.5 w-3.5 text-white" />
                                <span>🎨 Afficher & Générer l'Image HD Maintenant</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })()}

                    {/* Multi-Model Team Collaboration Card (Avengers, Consensus, Arena) */}
                    {!isUser && (msg.teamStep || msg.consensusData || (msg.multiResponses && msg.multiResponses.length > 0)) && (
                      <div className="mb-3">
                        <MultiModelMessageCard message={msg} onSaveNote={onSaveNote} />
                      </div>
                    )}

                    {/* Formatted Markdown Content */}
                    <div className="font-normal w-full min-w-0">
                      <MarkdownRenderer content={msg.content} isUser={isUser} />
                    </div>

                    {/* Live Web Artifact Card if web files are detected in message */}
                    {!isUser && (() => {
                      const webFiles = extractWebFilesFromMessage(msg.content);
                      if (webFiles.length === 0) return null;
                      const isCurrentActiveVersion =
                        livePreviewFiles.length > 0 &&
                        webFiles.length > 0 &&
                        livePreviewFiles[0]?.content === webFiles[0]?.content;

                      return (
                        <div className="mt-3 rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-500/15 via-[#131728] to-amber-950/20 p-3.5 shadow-lg shadow-amber-500/10">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-amber-500 to-yellow-400 text-black flex items-center justify-center font-black text-base shadow-md shadow-amber-400/30 shrink-0">
                                🌐
                              </div>
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-black text-white uppercase tracking-wider">
                                    Site Web &amp; Code Généré
                                  </span>
                                  {isCurrentActiveVersion ? (
                                    <span className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 text-[9px] font-bold flex items-center gap-1">
                                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                      <span>Actif dans l'Aperçu Live</span>
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 text-[9px] font-bold">
                                      {webFiles.length} fichier(s)
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-zinc-300 mt-0.5 font-mono">
                                  {webFiles.map((f) => f.path).join(' • ')}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                onClick={() => {
                                  setLivePreviewFiles(webFiles);
                                  setIsLivePreviewOpen(true);
                                  setActiveMobileWorkspaceTab('preview');
                                }}
                                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer shadow-md active:scale-95 ${
                                  isCurrentActiveVersion
                                    ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/20'
                                    : 'bg-gradient-to-r from-amber-400 to-yellow-500 hover:scale-105 text-black shadow-amber-500/20'
                                }`}
                                title="Charger cette version exacte dans le Bac à Sable Live"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>{isCurrentActiveVersion ? 'Voir dans le Live' : 'Charger dans le Live'}</span>
                              </button>

                              <button
                                onClick={() => {
                                  setLivePreviewFiles(webFiles);
                                  setIsLivePreviewOpen(true);
                                  setActiveMobileWorkspaceTab('preview');
                                }}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs bg-gradient-to-r from-violet-600/30 to-cyan-500/30 hover:from-violet-600/50 hover:to-cyan-500/50 text-cyan-200 border border-cyan-400/40 shadow-sm transition-all cursor-pointer"
                                title="Inspecter le rendu avec la Vision IA et corriger automatiquement"
                              >
                                <Sparkles className="h-3.5 w-3.5 text-cyan-300 animate-pulse" />
                                <span>Vision &amp; Auto-Correction</span>
                              </button>

                              <button
                                onClick={async () => {
                                  const mainHtml = webFiles.find((f) => f.path.endsWith('.html')) || webFiles[0];
                                  if (mainHtml) {
                                    await navigator.clipboard.writeText(mainHtml.content);
                                  }
                                }}
                                className="p-1.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                                title="Copier le code HTML de cette version"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Agent Execution Plan Card if Mode 2 JSON is detected */}
                    {!isUser && (() => {
                      const agentTask = parseAgentExecutionJson(msg.content);
                      if (!agentTask) return null;
                      return (
                        <AgentExecutionCard
                          task={agentTask}
                          onConfirm={() => {
                            setInputMessage('Oui, valide et exécute le plan d\'action.');
                          }}
                          onReject={() => {
                            setInputMessage('Non, annule ce plan d\'action.');
                          }}
                        />
                      );
                    })()}

                    {/* Sources grounding */}
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-3 border-t border-white/10 pt-2 text-xs">
                        <div className="font-semibold text-cyan-300 flex items-center gap-1 mb-1">
                          <Globe className="h-3 w-3" />
                          <span>Sources Web Citées :</span>
                        </div>
                        <div className="flex flex-col gap-1">
                          {msg.sources.map((src, sIdx) => (
                            <a
                              key={sIdx}
                              href={src.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-cyan-400 hover:underline truncate"
                            >
                              [{sIdx + 1}] {src.title || src.url}
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Actions (Copy, Speech, Notes, Regenerate, Edit) */}
                  <div className="flex items-center gap-1.5 px-1 pt-0.5">
                    {!isUser ? (
                      <>
                        <button
                          onClick={() => handleSpeakMessage(msg.id, msg.content)}
                          className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                            playingMessageId === msg.id
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/50 shadow-sm animate-pulse'
                              : 'text-zinc-400 hover:bg-white/5 hover:text-cyan-300'
                          }`}
                          title={`Écouter la réponse avec la voix Google Neural (${selectedVoice})`}
                        >
                          {playingMessageId === msg.id ? (
                            <>
                              <VolumeX className="h-3.5 w-3.5 text-cyan-400" />
                              <span className="text-cyan-300">Stop ({selectedVoice})</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
                              <span>Écouter ({selectedVoice})</span>
                            </>
                          )}
                        </button>
                        <button
                          onClick={() => handleCopy(msg.content, idx)}
                          className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-zinc-400 hover:bg-white/5 hover:text-zinc-200 transition-colors"
                          title="Copier la réponse"
                        >
                          {copiedIndex === idx ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span className="text-emerald-400">Copié</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copier</span>
                            </>
                          )}
                        </button>
                        {onSaveNote && (
                          <button
                            onClick={() => handleSaveToNotes(msg)}
                            className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-zinc-400 hover:bg-white/5 hover:text-violet-300 transition-colors"
                            title="Sauvegarder dans vos Notes"
                          >
                            <FileText className="h-3.5 w-3.5 text-violet-400" />
                            <span>Vers Notes</span>
                          </button>
                        )}
                        <button
                          onClick={() => generateMessagePDF(msg.content, msg.model || 'Assistant IA')}
                          className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-zinc-400 hover:bg-white/5 hover:text-cyan-300 transition-colors"
                          title="Exporter cette réponse en PDF"
                        >
                          <FileDown className="h-3.5 w-3.5 text-cyan-400" />
                          <span>PDF</span>
                        </button>
                        <button
                          onClick={() => {
                            setInspectedMessage(msg);
                            setIsAnonymityModalOpen(true);
                          }}
                          className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-zinc-400 hover:bg-cyan-500/10 hover:text-cyan-300 transition-colors"
                          title="Inspecter le bouclier d'anonymat et la télémétrie de cette réponse"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
                          <span>Télémétrie</span>
                        </button>
                        <button
                          onClick={() => handleRegenerate(idx)}
                          className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-zinc-400 hover:bg-white/5 hover:text-cyan-300 transition-colors"
                          title="Régénérer cette réponse"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Régénérer</span>
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => handleEditUserMessage(msg)}
                        className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-zinc-400 hover:bg-white/5 hover:text-zinc-200 transition-colors"
                        title="Modifier et réécrire ce message"
                      >
                        <span>✏️ Modifier</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Typing / Reasoning / Web Search indicator with live response timer & privacy banner */}
          {isGenerating && (
            <div className="py-2 max-w-xl space-y-2.5 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-cyan-500/40 bg-cyan-950/40 text-xs text-cyan-200 w-fit shadow-sm shadow-cyan-950/50">
                  <Clock className="h-3.5 w-3.5 text-cyan-400 animate-spin" />
                  <span className="font-mono font-bold text-white">{elapsedStreamSeconds}s</span>
                  <span className="text-zinc-500">•</span>
                  <span className="flex items-center gap-1 text-[11px] text-emerald-300 font-medium">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    IP Masquée (Zéro Rétention)
                  </span>
                </div>

                {isWebSearch && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-blue-500/40 bg-blue-950/40 text-[11px] text-blue-200 font-semibold shadow-sm">
                    <Globe className="h-3.5 w-3.5 text-blue-400 animate-pulse" />
                    <span>Recherche Web Active</span>
                  </div>
                )}

                {orchestratorLeadModel && orchestratorLeadModel !== activeModelSpec.id && (
                  <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-amber-500/30 bg-amber-950/30 text-[11px] text-amber-300">
                    <Sparkles className="h-3 w-3 text-amber-400" />
                    <span className="text-zinc-400">Chef :</span>
                    <span className="font-semibold">{orchestratorLeadModel.split('/').pop()}</span>
                  </div>
                )}
              </div>

              <AiActivityProgress
                isActive={isGenerating}
                variant="card"
                label={
                  isWebSearch
                    ? `Recherche Web & Inférence en cours (${elapsedStreamSeconds}s)...`
                    : `Inférence & Réflexion en direct (${elapsedStreamSeconds}s)...`
                }
                modelName={activeModelSpec.label}
                steps={
                  isWebSearch
                    ? [
                        'Interrogation des moteurs et exploration du web en temps réel',
                        'Filtrage des sources, extraction de données et vérification',
                        `Synthèse analytique et rédaction soignée avec ${activeModelSpec.label}`,
                      ]
                    : [
                        'Analyse contextuelle du prompt et de l’historique',
                        `Raisonnement approfondi avec ${activeModelSpec.label}`,
                        'Génération et structuration des tokens en temps réel',
                      ]
                }
              />
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
        )}

        {/* Floating Scroll to Bottom Button */}
        {showScrollBottom && (
          <button
            onClick={scrollToBottom}
            className="absolute bottom-28 right-4 sm:right-6 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-[#181b2e]/95 border border-white/20 text-zinc-200 shadow-2xl backdrop-blur-md hover:bg-violet-600 hover:text-white transition-all active:scale-95 animate-in fade-in"
            title="Faire défiler vers le bas"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        )}

        {/* Bottom Input Area */}
        <div className="border-t border-white/10 bg-[#0f111c] p-2.5 sm:p-4 space-y-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {/* Quick Tools & Prompt Enhancers (Horizontal Scrollbar on Mobile) */}
          <div className="flex items-center justify-between gap-2 overflow-x-auto scrollbar-none pb-0.5">
            <div className="flex items-center gap-1.5 shrink-0">
              {/* Web Search Grounding Toggle */}
              <button
                type="button"
                onClick={() => setIsWebSearch(!isWebSearch)}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all shrink-0 cursor-pointer active:scale-95 ${
                  isWebSearch
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 shadow-sm shadow-cyan-950/50'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.08]'
                }`}
                title={isWebSearch ? "Recherche Web en direct activée (Google Grounding)" : "Activer la recherche d'informations sur le Web (Google Grounding)"}
                id="toggleWebSearchComposerBtn"
              >
                <Globe className={`h-3.5 w-3.5 ${isWebSearch ? 'text-cyan-400 animate-spin-slow' : 'text-zinc-400'}`} />
                <span>{isWebSearch ? 'Web Actif' : 'Recherche Web'}</span>
              </button>

              {/* Image AI Studio Generator Button */}
              <button
                onClick={() => {
                  setMediaStudioTab('image');
                  setMediaStudioPrompt(inputMessage);
                  setIsMediaStudioModalOpen(true);
                }}
                className="flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-xs text-violet-200 hover:border-violet-500/60 hover:bg-violet-500/25 font-semibold transition-all shrink-0 active:scale-95"
                title="Générer des images avec Gemini Banana, Flux, Krea, MiniMax"
                id="openImageStudioModalBtn"
              >
                <ImageIcon className="h-3.5 w-3.5 text-violet-300" />
                <span>Image IA</span>
              </button>

              {/* Video AI Studio Generator Button */}
              <button
                onClick={() => {
                  setMediaStudioTab('video');
                  setMediaStudioPrompt(inputMessage);
                  setIsMediaStudioModalOpen(true);
                }}
                className="flex items-center gap-1 rounded-lg border border-pink-500/40 bg-pink-500/15 px-2.5 py-1 text-xs text-pink-200 hover:border-pink-500/60 hover:bg-pink-500/25 font-semibold transition-all shrink-0 active:scale-95"
                title="Générer des vidéos avec Google Veo 2, Hailuo, Motion"
                id="openVideoStudioModalBtn"
              >
                <Film className="h-3.5 w-3.5 text-pink-300" />
                <span>Vidéo IA</span>
              </button>

              {/* Credits & Quotas Inspector Button */}
              <button
                onClick={() => {
                  setMediaStudioTab('credits');
                  setIsMediaStudioModalOpen(true);
                }}
                className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs text-emerald-300 hover:border-emerald-500/60 hover:bg-emerald-500/25 font-semibold transition-all shrink-0 active:scale-95"
                title="Vérifier le solde de vos crédits et quotas gratuits"
                id="openCreditsModalBtn"
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <span>Crédits IA</span>
              </button>

              <button
                onClick={toggleAgentMode}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all shrink-0 ${
                  isAgentMode
                    ? 'border-violet-500/60 bg-violet-600/20 text-violet-300 shadow-md shadow-violet-600/20 ring-1 ring-violet-500/40'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-violet-500/30 hover:bg-violet-500/10 hover:text-violet-200'
                }`}
                title="Activer/Désactiver le Mode Agent Autonome (Browse, Execute, AI Chat)"
                id="toggleAgentModeToolbarBtn"
              >
                <Bot className={`h-3.5 w-3.5 ${isAgentMode ? 'text-violet-400 animate-pulse' : ''}`} />
                <span>{isAgentMode ? 'Mode Agent ACTIF' : 'Mode Agent'}</span>
              </button>

              {/* Team Multi-AI Collaboration Toolbar Trigger */}
              <button
                onClick={() => setIsTeamModalOpen(true)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all shrink-0 ${
                  chatExecutionMode !== 'solo'
                    ? 'border-violet-500/70 bg-gradient-to-r from-violet-600/30 to-indigo-600/30 text-white shadow-md shadow-violet-600/20 ring-1 ring-violet-500/40'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-violet-500/30 hover:bg-violet-500/10 hover:text-violet-200'
                }`}
                title="Collaborer avec plusieurs IA en équipe (Avengers, Consensus, Arène)"
                id="toolbarTeamMultiAiBtn"
              >
                <Users className={`h-3.5 w-3.5 ${chatExecutionMode !== 'solo' ? 'text-violet-300 animate-pulse' : 'text-zinc-400'}`} />
                <span>
                  {chatExecutionMode === 'squad_relay'
                    ? `⚡ Avengers (${chatTeamMembers.length})`
                    : chatExecutionMode === 'consensus'
                    ? `⚖️ Consensus (${chatTeamMembers.length})`
                    : chatExecutionMode === 'arena_compare'
                    ? `🥊 Arène (${chatTeamMembers.length})`
                    : 'Équipe Multi-IA'}
                </span>
              </button>
              {onOpenPromptsNotes && (
                <button
                  onClick={onOpenPromptsNotes}
                  className="flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs text-cyan-300 hover:border-cyan-500/60 hover:bg-cyan-500/20 font-medium transition-all shrink-0 cursor-pointer"
                  title="Ouvrir la bibliothèque de prompts préinstallés et notes"
                  id="openPromptsNotesToolbarBtn"
                >
                  <BookMarked className="h-3 w-3 text-cyan-400" />
                  <span>Prompts</span>
                </button>
              )}
              <button
                onClick={() => {
                  setIsLivePreviewOpen(true);
                  if (livePreviewFiles.length === 0) {
                    setLivePreviewFiles(BANANA_STORE_PROJECT_FILES);
                  }
                }}
                className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-300 hover:border-amber-400 hover:bg-amber-500/20 font-semibold transition-all shrink-0 cursor-pointer"
                title="Ouvrir le Constructeur Web Pro & Studio Live"
                id="openWebBuilderToolbarBtn"
              >
                <Layout className="h-3 w-3 text-amber-400" />
                <span>Constructeur Web</span>
                {livePreviewFiles.length > 0 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                )}
              </button>
              <button
                onClick={handleQuickCorrect}
                disabled={isCorrecting || !inputMessage.trim()}
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-zinc-300 hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-200 disabled:opacity-40 transition-all shrink-0"
                title="Corriger l'orthographe et la grammaire"
              >
                <CheckCircle2 className={`h-3 w-3 text-emerald-400 ${isCorrecting ? 'animate-spin' : ''}`} />
                <span>{isCorrecting ? 'Correction…' : 'Corriger'}</span>
              </button>
              <button
                onClick={handleOptimizePrompt}
                disabled={isOptimizing || !inputMessage.trim()}
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-zinc-300 hover:border-violet-500/40 hover:bg-violet-500/10 hover:text-violet-200 disabled:opacity-40 transition-all shrink-0"
                title="Transformer le prompt en instruction experte"
              >
                <Sparkles className={`h-3 w-3 text-violet-400 ${isOptimizing ? 'animate-spin' : ''}`} />
                <span>{isOptimizing ? 'Optimisation…' : 'Optimiser'}</span>
              </button>
              {currentConv && currentConv.messages && currentConv.messages.length >= 3 && (
                <button
                  onClick={handleCompressHistory}
                  disabled={isCompressing}
                  className="flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-300 hover:border-amber-500/50 hover:bg-amber-500/20 disabled:opacity-40 transition-all shrink-0"
                  title="Résumer les anciens messages"
                >
                  <RotateCcw className={`h-3 w-3 text-amber-400 ${isCompressing ? 'animate-spin' : ''}`} />
                  <span>Compresser</span>
                </button>
              )}
            </div>

            <div className="text-[10px] sm:text-[11px] text-zinc-500 shrink-0 font-mono hidden sm:block">
              ~{Math.round(inputMessage.length / 4)} tokens
            </div>
          </div>

          {/* Attached files preview */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 rounded-2xl border border-violet-500/30 bg-violet-950/25 p-2 shadow-inner">
              {attachments.map((att, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2 rounded-xl border border-violet-500/40 bg-[#121424] p-1.5 pr-2.5 text-xs text-violet-200 shadow-md animate-in fade-in"
                >
                  {att.mediaKind === 'image' && att.dataUrl ? (
                    <img
                      src={att.dataUrl}
                      alt={att.name}
                      className="h-8 w-8 rounded-lg object-cover border border-white/20 shadow-sm shrink-0"
                    />
                  ) : att.mediaKind === 'pdf' ? (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold">
                      PDF
                    </span>
                  ) : att.mediaKind === 'sheet' ? (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                      XLS
                    </span>
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-600/20 border border-violet-500/30">
                      <Paperclip className="h-4 w-4 text-violet-300" />
                    </div>
                  )}

                  <div className="flex flex-col min-w-0 max-w-[140px] sm:max-w-[180px]">
                    <span className="truncate font-semibold text-white text-xs">{att.name}</span>
                    <span className="text-[10px] text-zinc-400 font-mono">
                      {att.size ? `${Math.round(att.size / 1024)} Ko` : att.mediaKind || 'Fichier'}
                    </span>
                  </div>

                  <button
                    onClick={() =>
                      setAttachments((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="ml-1 rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-red-300 transition-colors"
                    title="Supprimer la pièce jointe"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Active Team Squad Status Banner */}
          {chatExecutionMode !== 'solo' && (
            <div className="flex items-center justify-between rounded-xl border border-violet-500/30 bg-gradient-to-r from-violet-950/40 via-[#131527] to-[#101222] px-3 py-1.5 text-xs text-violet-200 animate-in fade-in">
              <div className="flex items-center gap-2 overflow-x-auto scrollbar-none min-w-0">
                <span className="font-bold flex items-center gap-1 shrink-0 text-white">
                  {chatExecutionMode === 'squad_relay' && '⚡ Relais Avengers :'}
                  {chatExecutionMode === 'consensus' && '⚖️ Conseil Consensus :'}
                  {chatExecutionMode === 'arena_compare' && '🥊 Arène Multi-IA :'}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {chatTeamMembers.map((tm, idx) => (
                    <span
                      key={tm.id || idx}
                      className="flex items-center gap-1 rounded-md bg-black/50 border border-white/10 px-2 py-0.5 text-[11px] text-zinc-300"
                    >
                      <span>{tm.emoji || '🤖'}</span>
                      <span className="font-semibold text-white truncate max-w-[120px]">
                        {tm.roleName}
                      </span>
                      {idx < chatTeamMembers.length - 1 && chatExecutionMode === 'squad_relay' && (
                        <span className="text-violet-400 font-bold ml-0.5">➔</span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 ml-2">
                <button
                  onClick={() => setIsTeamModalOpen(true)}
                  className="text-[11px] font-bold text-violet-300 hover:text-white underline transition-colors"
                >
                  Modifier
                </button>
                <button
                  onClick={() => handleSelectTeamMode('solo')}
                  className="rounded bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10px] text-zinc-300 transition-colors"
                  title="Désactiver et repasser en mode Solo"
                >
                  ✕ Solo
                </button>
              </div>
            </div>
          )}

          {/* Paste Notification Toast */}
          {pasteToast && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-violet-500/40 bg-violet-950/80 px-3 py-1.5 text-xs font-semibold text-violet-200 shadow-lg animate-in fade-in slide-in-from-bottom-2">
              <span className="flex items-center gap-1.5 truncate">
                <span>{pasteToast}</span>
              </span>
              <button
                type="button"
                onClick={() => setPasteToast(null)}
                className="text-violet-400 hover:text-white ml-1 text-xs"
              >
                ✕
              </button>
            </div>
          )}

          {/* Active Voice Listening Banner (Ultra-Reliable Microphone Flow) */}
          {(voiceState.status === 'recording' || voiceState.status === 'requesting') && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-red-500/50 bg-red-950/80 px-3.5 py-2 text-xs text-red-200 shadow-xl shadow-red-950/50 backdrop-blur-md animate-in fade-in duration-150">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="relative flex h-3 w-3 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
                </span>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-red-100">
                      {voiceState.status === 'requesting' ? 'Demande d\'autorisation...' : 'Écoute active en cours...'}
                    </span>
                    <span className="font-mono text-[11px] bg-red-900/80 text-red-200 px-1.5 py-0.5 rounded border border-red-700/50">
                      {Math.floor(voiceState.durationSec / 60).toString().padStart(2, '0')}:
                      {(voiceState.durationSec % 60).toString().padStart(2, '0')}
                    </span>
                    {/* Live VU-meter Audio Activity Indicator */}
                    <div className="flex items-end gap-0.5 h-3.5 px-1 py-0.5 bg-black/40 rounded border border-red-500/30">
                      {[0.2, 0.4, 0.6, 0.8, 1.0].map((threshold, idx) => {
                        const isActive = voiceState.audioLevel >= threshold * 0.7;
                        return (
                          <span
                            key={idx}
                            className={`w-1 rounded-xs transition-all duration-75 ${
                              isActive ? 'bg-red-400 shadow-[0_0_6px_rgba(248,113,113,0.8)]' : 'bg-red-950'
                            }`}
                            style={{
                              height: `${Math.max(20, Math.min(100, (voiceState.audioLevel * 100 * (1 + idx * 0.15))))}%`,
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                  <span className="text-red-300/80 text-[11px] truncate">
                    Parlez librement. Le texte transcrit sera inséré ci-dessous pour relecture avant envoi.
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  className="rounded-lg bg-red-600 hover:bg-red-500 text-white px-3 py-1 text-[11px] font-bold shadow-md shadow-red-900/50 transition-colors cursor-pointer"
                >
                  Arrêter & Transcrire
                </button>
                <button
                  type="button"
                  onClick={handleCancelVoiceInput}
                  className="rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white px-2.5 py-1 text-[11px] border border-white/10 transition-colors cursor-pointer"
                >
                  Annuler
                </button>
              </div>
            </div>
          )}

          {/* Transcribing In-Progress Feedback Banner */}
          {voiceState.status === 'transcribing' && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950/70 px-3.5 py-2 text-xs text-amber-200 shadow-lg shadow-amber-950/40 backdrop-blur-md animate-pulse">
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-amber-400 shrink-0" />
                <span className="font-bold text-amber-100">Transcription vocale haute précision en cours...</span>
                <span className="text-amber-300/80 text-[11px] hidden sm:inline">Conversion du flux audio en texte brut.</span>
              </div>
            </div>
          )}

          {/* Voice Error Actionable Alert Banner */}
          {voiceState.status === 'error' && voiceState.errorMessage && (
            <div className="flex items-start justify-between gap-2 rounded-xl border border-rose-500/50 bg-rose-950/80 px-3.5 py-2 text-xs text-rose-200 shadow-xl shadow-rose-950/50 backdrop-blur-md">
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="flex flex-col min-w-0">
                  <span className="font-bold text-rose-100">{voiceState.errorMessage}</span>
                  {voiceState.errorActionHint && (
                    <span className="text-rose-300/90 text-[11px] mt-0.5 leading-snug">
                      {voiceState.errorActionHint}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {typeof window !== 'undefined' && VoiceAudioRecorder.isPlainHttp() && (
                  <button
                    type="button"
                    onClick={() => VoiceAudioRecorder.redirectToHttps()}
                    className="shrink-0 bg-emerald-500 hover:bg-emerald-400 text-black px-2.5 py-1 rounded text-[11px] font-bold shadow transition-colors cursor-pointer"
                  >
                    Passer en HTTPS
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearVoiceError}
                  className="shrink-0 text-rose-300 hover:text-white bg-rose-900/60 hover:bg-rose-800/80 px-2 py-0.5 rounded text-[11px] font-medium border border-rose-700/50 transition-colors cursor-pointer"
                >
                  Compris
                </button>
              </div>
            </div>
          )}

          {/* Main Input Capsule Bar */}
          <div className="flex items-end gap-1.5 sm:gap-2">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              multiple
              className="hidden"
              accept="image/*,.pdf,.txt,.md,.json,.ts,.js,.py,.tsx,.jsx,.docx,.xlsx,.csv"
            />
            {/* Round '+' button on mobile, Paperclip on desktop */}
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-zinc-300 hover:border-violet-500/40 hover:bg-white/[0.1] active:scale-95 transition-all"
              title="Ajouter un fichier ou photo (Images, PDF, Word, Excel, Code)"
              id="attachFileBtn"
            >
              <Plus className="h-5 w-5 sm:hidden" />
              <Paperclip className="h-4 w-4 hidden sm:block" />
            </button>

            <div className="relative flex-1">
              <textarea
                ref={textareaRef}
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                rows={1}
                placeholder="Message à l'IA... (ou collez une image / document Ctrl+V)"
                className="w-full resize-none rounded-2xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-[15px] sm:text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none transition-all leading-relaxed overflow-y-auto"
                id="orchestratorTextarea"
              />

              {/* Quick resize & clear tools for long prompts */}
              {inputMessage.length > 120 && (
                <div className="absolute right-2 top-2 flex items-center gap-1 bg-black/60 backdrop-blur-md rounded-lg p-0.5 border border-white/10">
                  <button
                    onClick={() => setIsInputExpanded(!isInputExpanded)}
                    className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
                    title={isInputExpanded ? "Réduire la zone" : "Agrandir la zone de texte"}
                  >
                    {isInputExpanded ? (
                      <Minimize2 className="h-3 w-3" />
                    ) : (
                      <Maximize2 className="h-3 w-3" />
                    )}
                  </button>
                  <button
                    onClick={() => setInputMessage('')}
                    className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-red-300 transition-colors"
                    title="Effacer le prompt"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            {/* Holographic 3D Orb Immersive Voice Mode Launcher */}
            {onOpenOrb && (
              <button
                type="button"
                onClick={onOpenOrb}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-cyan-500/40 bg-cyan-500/15 text-cyan-300 hover:border-cyan-300 hover:bg-cyan-500/25 active:scale-95 transition-all cursor-pointer shadow-md shadow-cyan-500/20 group"
                title="Ouvrir le Mode Immersif Orb 3D Holographique plein écran"
                id="voiceOrbInputBtn"
              >
                <Sparkles className="h-4 w-4 text-cyan-400 group-hover:rotate-12 transition-transform" />
              </button>
            )}

            {/* Voice Input Mic Button */}
            <button
              type="button"
              onClick={toggleVoiceInput}
              disabled={voiceState.status === 'transcribing'}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-all active:scale-95 cursor-pointer ${
                voiceState.status === 'recording' || voiceState.status === 'requesting'
                  ? 'border-red-500 bg-red-500/25 text-red-400 shadow-lg shadow-red-500/30 animate-pulse'
                  : voiceState.status === 'transcribing'
                  ? 'border-amber-500/50 bg-amber-500/10 text-amber-400 cursor-wait'
                  : 'border-white/15 bg-white/[0.06] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.1]'
              }`}
              title={
                voiceState.status === 'recording' || voiceState.status === 'requesting'
                  ? 'Arrêter la dictée vocale et transcrire'
                  : voiceState.status === 'transcribing'
                  ? 'Transcription en cours...'
                  : 'Dictée vocale haute fidélité (Microphone)'
              }
              id="voiceInputBtn"
            >
              {voiceState.status === 'recording' || voiceState.status === 'requesting' ? (
                <MicOff className="h-4 w-4" />
              ) : voiceState.status === 'transcribing' ? (
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>

            {isGenerating ? (
              <button
                onClick={() => abortControllerRef.current?.abort()}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-600 text-white shadow-lg shadow-red-600/30 hover:bg-red-500 active:scale-95 transition-all"
                title="Arrêter la génération"
                id="stopGenerationBtn"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            ) : (
              <button
                onClick={handleSendMessage}
                disabled={!inputMessage.trim() && attachments.length === 0}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-violet-600 to-indigo-500 text-white shadow-lg shadow-violet-600/30 hover:from-violet-500 hover:to-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-all"
                title="Envoyer la requête (Entrée)"
                id="sendMessageBtn"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Column 2: Live Web Sandbox & Pro Web Builder Studio Workspace */}
      {isLivePreviewOpen && (
        <div
          className={`flex flex-col min-h-0 w-full md:w-1/2 lg:w-7/12 bg-[#090b14] relative ${
            activeMobileWorkspaceTab === 'chat' ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Pro Web Builder Studio Full Component */}
          <div className="flex-1 min-h-0 w-full overflow-hidden">
            <ProWebBuilderStudio
              files={livePreviewFiles.length > 0 ? livePreviewFiles : BANANA_STORE_PROJECT_FILES}
              onFilesChange={(newFiles) => {
                setLivePreviewFiles(newFiles);
              }}
              projectName={livePreviewTitle}
              onProjectNameChange={setLivePreviewTitle}
              onInjectPromptToChat={(prompt) => {
                setInputMessage(prompt);
                setTimeout(() => {
                  if (textareaRef.current) {
                    textareaRef.current.focus();
                    textareaRef.current.selectionStart = textareaRef.current.value.length;
                    textareaRef.current.selectionEnd = textareaRef.current.value.length;
                  }
                }, 100);
              }}
              onTriggerVisualSelfCorrection={(prompt, attachment) => {
                setAttachments([attachment]);
                setInputMessage(prompt);
                setIsLivePreviewOpen(true);
                setActiveMobileWorkspaceTab('chat');
                setTimeout(() => {
                  handleSendMessage(prompt, { openPreview: true });
                }, 120);
              }}
              onClose={() => setIsLivePreviewOpen(false)}
              isGenerating={isGenerating}
            />
          </div>
        </div>
      )}
    </div>
  </main>

      {/* MOBILE CONVERSATION HISTORY SLIDE-OVER DRAWER (ChatGPT Style) */}
      {isMobileHistoryOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex bg-black/80 backdrop-blur-md animate-in fade-in"
          onClick={() => setIsMobileHistoryOpen(false)}
        >
          <div
            className="w-4/5 max-w-xs h-full bg-[#0d0f1a] border-r border-white/15 flex flex-col p-4 space-y-3 animate-in slide-in-from-left duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-violet-400" />
                <span className="font-bold text-white text-base">Historique</span>
              </div>
              <button
                onClick={() => setIsMobileHistoryOpen(false)}
                className="h-8 w-8 flex items-center justify-center rounded-lg bg-white/10 text-zinc-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* New chat */}
            <button
              onClick={() => {
                onNewConversation();
                setIsMobileHistoryOpen(false);
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-xs shadow-lg shadow-violet-600/30 active:scale-95 transition-all"
            >
              <Plus className="h-4 w-4" />
              <span>Nouveau Chat</span>
            </button>

            {/* Quick Navigation to Other Tabs / Tools */}
            {onNavigateTab && (
              <div className="border-b border-white/10 pb-2.5 space-y-1">
                <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 px-2 py-1">
                  Espaces & Studios
                </div>
                <div className="space-y-0.5">
                  {[
                    { id: 'orchestrator', label: 'Chat Multi-IA', icon: '💬' },
                    { id: 'structured_prompt', label: 'Prompt Structuré (Few-Shot)', icon: '📦' },
                    { id: 'project_auditor', label: 'Apps / Usine Web 360', icon: '⚡' },
                    { id: 'suno_audio', label: 'Audio Suno & Clips LTX', icon: '🎵' },
                    { id: 'agent_autonomous', label: 'Agent Autonome Smith', icon: '🤖' },
                    { id: 'creative_studio', label: 'Studio Image & Docs', icon: '🎨' },
                    { id: 'video_viral', label: 'Analyseur Vidéo Virale', icon: '🎬' },
                    { id: 'api_vault', label: 'Clés API & Coffre', icon: '🔑' },
                    { id: 'settings', label: 'Paramètres & Profils', icon: '⚙️' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        onNavigateTab(item.id);
                        setIsMobileHistoryOpen(false);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-zinc-200 hover:bg-white/10 hover:text-white transition-all text-left min-h-[42px] active:scale-[0.98]"
                    >
                      <span className="text-base">{item.icon}</span>
                      <span className="font-semibold">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Conversations list header */}
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 px-2 pt-1">
              Historique des chats
            </div>

            {/* Conversations list */}
            <div className="flex-1 overflow-y-auto space-y-1.5 py-1">
              {conversations.map((conv) => {
                const isCurrent = conv.id === currentConv?.id;
                return (
                  <div
                    key={conv.id}
                    onClick={() => {
                      onSelectConversation(conv.id);
                      setIsMobileHistoryOpen(false);
                    }}
                    className={`flex items-center justify-between p-3 rounded-xl transition-all ${
                      isCurrent
                        ? 'bg-violet-600/20 border border-violet-500/40 text-violet-200 font-bold'
                        : 'text-zinc-300 hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    <div className="flex-1 min-w-0 pr-2">
                      <p className="truncate text-white text-sm font-semibold">{conv.title || 'Nouvelle conversation'}</p>
                      <p className="text-xs text-zinc-400">{conv.messages.length} message(s)</p>
                    </div>
                    {conversations.length > 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteConversation(conv.id);
                        }}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/15 transition-colors"
                        title="Supprimer la conversation"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Drawer footer */}
            <div className="border-t border-white/10 pt-3 space-y-2">
              <button
                onClick={() => {
                  setIsMobileHistoryOpen(false);
                  setShowExportModal(true);
                }}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-zinc-200 font-medium hover:bg-white/10"
              >
                <Download className="h-4 w-4 text-violet-400" />
                <span>Exporter tout l'historique</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Capability Model Selector & Live Sync Modal */}
      <ModelSelectorModal
        isOpen={isModelModalOpen}
        onClose={() => setIsModelModalOpen(false)}
        selectedModelId={selectedModel}
        onSelectModel={(modelId, autoRoute) => {
          setSelectedModel(modelId);
          if (autoRoute !== undefined) {
            setIsAutoRouting(autoRoute);
          }
        }}
        isAutoRouting={isAutoRouting}
        onToggleAutoRouting={(enabled) => setIsAutoRouting(enabled)}
        catalog={customCatalog}
        onSyncLiveCatalog={handleSyncLiveCatalog}
        isSyncing={isSyncingModels}
        lastSyncTime={lastSyncTime}
        apiKeys={apiKeys}
        orchestratorLeadModel={orchestratorLeadModel}
        onSetOrchestratorLead={handleSetOrchestratorLead}
      />

      {/* Export Hub Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121422] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-violet-600/20 p-2 text-violet-400">
                  <Download className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">Sauvegarder & Exporter l'historique</h3>
                  <p className="text-[11px] text-zinc-400">Sélectionnez le format et la portée de l'export</p>
                </div>
              </div>
              <button
                onClick={() => setShowExportModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                Conversation en cours ({currentConv?.messages.length || 0} messages)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={handleExportCurrentJSON}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-zinc-200 hover:border-violet-500/40 hover:bg-violet-600/10 hover:text-violet-300 transition-all"
                >
                  <FileJson className="h-5 w-5 text-amber-400" />
                  <span className="font-medium">JSON (.json)</span>
                </button>
                <button
                  onClick={() => {
                    handleExportMarkdown();
                    setShowExportModal(false);
                  }}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-zinc-200 hover:border-violet-500/40 hover:bg-violet-600/10 hover:text-violet-300 transition-all"
                >
                  <FileText className="h-5 w-5 text-blue-400" />
                  <span className="font-medium">Markdown (.md)</span>
                </button>
                <button
                  onClick={() => {
                    handleExportPDF();
                    setShowExportModal(false);
                  }}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-zinc-200 hover:border-cyan-500/40 hover:bg-cyan-600/10 hover:text-cyan-300 transition-all"
                >
                  <FileDown className="h-5 w-5 text-cyan-400" />
                  <span className="font-medium">PDF Stylé (.pdf)</span>
                </button>
              </div>

              <div className="pt-2 text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                Tout l'historique ({conversations.length} conversation(s))
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={handleExportAllJSON}
                  className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200 hover:bg-emerald-900/30 transition-all"
                >
                  <FolderDown className="h-5 w-5 text-emerald-400 shrink-0" />
                  <div className="text-left">
                    <div className="font-semibold text-white">Sauvegarde Complète JSON</div>
                    <div className="text-[10px] text-zinc-400">Archive totale réimportable</div>
                  </div>
                </button>

                <button
                  onClick={handleExportAllMarkdown}
                  className="flex items-center gap-3 rounded-xl border border-violet-500/30 bg-violet-950/20 p-3 text-xs text-violet-200 hover:bg-violet-900/30 transition-all"
                >
                  <FileText className="h-5 w-5 text-violet-400 shrink-0" />
                  <div className="text-left">
                    <div className="font-semibold text-white">Archive Markdown</div>
                    <div className="text-[10px] text-zinc-400">Tous les chats concaténés</div>
                  </div>
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-white/10">
              <button
                onClick={() => setShowExportModal(false)}
                className="rounded-lg bg-white/10 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/20 transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Confirmation Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl border border-red-500/30 bg-[#141017] p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 border-b border-white/10 pb-3">
              <div className="rounded-xl bg-red-500/20 p-2.5 text-red-400">
                <AlertCircle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Effacer l'historique</h3>
                <p className="text-[11px] text-zinc-400">Choisissez l'action de nettoyage souhaitée</p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-zinc-300">
              Vous pouvez vider uniquement les messages de cette conversation ou supprimer l'ensemble de l'historique.
            </p>

            <div className="space-y-2">
              <button
                onClick={handleClearCurrentMessages}
                className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-zinc-200 hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300 transition-all text-left"
              >
                <div>
                  <div className="font-semibold text-white">Vider cette conversation</div>
                  <div className="text-[10px] text-zinc-400">Conserve le titre mais supprime les messages</div>
                </div>
                <Trash2 className="h-4 w-4 text-zinc-400" />
              </button>

              <button
                onClick={handleClearAllHistory}
                className="w-full flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/20 p-3 text-xs text-red-200 hover:bg-red-500/30 transition-all text-left"
              >
                <div>
                  <div className="font-bold text-red-300">Tout supprimer (Reset total)</div>
                  <div className="text-[10px] text-red-200/70">Efface toutes les conversations de l'historique</div>
                </div>
                <Trash2 className="h-4 w-4 text-red-400" />
              </button>
            </div>

            <div className="flex justify-end pt-2 border-t border-white/10">
              <button
                onClick={() => setShowClearConfirm(false)}
                className="rounded-lg bg-white/10 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/20 transition-colors"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CHAT MEDIA STUDIO & CREDITS MODAL */}
      <ChatMediaStudioModal
        isOpen={isMediaStudioModalOpen}
        onClose={() => setIsMediaStudioModalOpen(false)}
        onInsertMediaToChat={handleInsertMediaFromStudio}
        apiKeys={apiKeys}
        initialTab={mediaStudioTab}
        initialPrompt={mediaStudioPrompt}
        onNavigateTab={onNavigateTab}
      />

      {/* FULLSCREEN LIGHTBOX FOR CHAT IMAGES */}
      {lightboxMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4 animate-in fade-in"
          onClick={() => setLightboxMedia(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center justify-center space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setLightboxMedia(null)}
              className="absolute top-2 right-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/90 border border-white/20"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={lightboxMedia.proxyUrl || lightboxMedia.url}
              alt={lightboxMedia.prompt}
              referrerPolicy="no-referrer"
              crossOrigin="anonymous"
              className="max-h-[80vh] max-w-full rounded-2xl object-contain shadow-2xl border border-white/20"
            />
            <div className="flex items-center justify-between w-full px-2 text-xs text-zinc-300">
              <span className="font-semibold text-white truncate max-w-[70%]">
                {lightboxMedia.prompt}
              </span>
              <span className="font-mono text-emerald-400">{lightboxMedia.creditInfo}</span>
            </div>
          </div>
        </div>
      )}

      {/* CHEF D'ORCHESTRE & WORKER DELEGATION MODAL */}
      <ChefOrchestratorMenu
        isOpen={isChefMenuOpen}
        onClose={() => setIsChefMenuOpen(false)}
        currentLead={orchestratorLeadModel}
        onSelectLead={(modelId) => {
          handleSetOrchestratorLead(modelId);
        }}
      />

      {/* MULTI-API TEAM COLLABORATION MODAL */}
      <MultiApiTeamModal
        isOpen={isTeamModalOpen}
        onClose={() => setIsTeamModalOpen(false)}
        activeMode={chatExecutionMode}
        onSelectMode={handleSelectTeamMode}
        currentTeam={chatTeamMembers}
        onUpdateTeam={handleUpdateTeamMembers}
        apiKeys={apiKeys}
      />

      {/* ANONYMITY & TELEMETRY INSPECTOR MODAL */}
      <AnonymityTelemetryModal
        isOpen={isAnonymityModalOpen}
        onClose={() => {
          setIsAnonymityModalOpen(false);
          setInspectedMessage(null);
        }}
        selectedMessage={inspectedMessage}
        lastTelemetry={lastRequestTelemetry}
        currentModel={selectedModel}
        onSelectModel={(modelId) => {
          setSelectedModel(modelId);
          setIsAnonymityModalOpen(false);
        }}
      />
    </div>
  );
};
