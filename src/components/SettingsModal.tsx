import { interpretKeyHealth } from '../lib/keyHealthClient';
import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  KeyRound,
  Shield,
  Lock,
  Unlock,
  User,
  Brain,
  History,
  Scale,
  CreditCard,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Database,
  Cloud,
  Layers,
  Sparkles,
  Sliders,
  PieChart,
  Bot,
  Zap,
  Trash2,
  AlertTriangle,
  Smartphone,
  Download,
  Wifi,
  Share,
  Cpu,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Crown,
  Eye,
  EyeOff,
  Save,
  RefreshCw,
  Check,
  Copy,
  Globe,
  Sun,
  Moon,
  Plug,
  Play,
  Server,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import { ApiKeyRecord, Profile, AIProviderId } from '../types';
import { UserSubscriptionData, isUserAdmin } from '../types/subscription';
import { useLaptekTheme } from '../context/LaptekThemeContext';
import {
  MASTER_MODELS_CATALOG,
  getCustomModelPriorityOrder,
  saveCustomModelPriorityOrder,
  getOrchestratorLeadModel,
  setOrchestratorLeadModel,
  isChefDelegationModeEnabled,
  setChefDelegationMode,
  getChefFallbackModel,
  setChefFallbackModel,
} from '../lib/pricing';
import { usePWAInstall, useOnlineStatus } from '../hooks/usePWAInstall';
import {
  findProviderKeyRecord,
  loadLocalAccountSettings,
  saveLocalAccountSettings,
  syncAccountStateToServer,
} from '../lib/accountState';
import {
  isZeroRetentionActive,
  setZeroRetentionActive,
  isDlpScrubbingActive,
  setDlpScrubbingActive,
} from '../lib/zeroRetention';
import {
  MCP_PRESETS_CATALOG,
  getStoredMcpServers,
  upsertMcpServer,
  deleteMcpServer,
  discoverMcpServerTools,
  executeMcpToolCall,
  type McpPreset,
  type McpServerConfig,
  type McpToolDefinition,
} from '../lib/mcpConnectors';
import {
  providerKeyUrl,
  healKeyUrl,
  providerHasRegions,
  listProviderRegions,
  defaultProviderRegion,
  normalizeProviderRegion,
  regionLabel,
  CLOUDFLARE_TOKEN_HELP_URL,
  CLOUDFLARE_ACCOUNT_ID_HELP_URL,
  regionNeedsWorkspaceId,
  type ProviderRegionId,
} from '../lib/providerUrls';
import type { ProviderRegionsState } from '../lib/accountState';
import { PROVIDER_METADATA } from '../lib/pricing';

export interface OfficialProviderItem {
  id: AIProviderId;
  name: string;
  badge: string;
  emoji: string;
  color: string;
  borderColor: string;
  bgLight: string;
  keyUrl: string;
  tagline: string;
  modelsSummary: string;
  placeholder: string;
  isServerCapable?: boolean;
}

export const OFFICIAL_PROVIDERS: OfficialProviderItem[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    badge: 'Serveur ou Clé Perso',
    emoji: '✨',
    color: 'text-cyan-400',
    borderColor: 'border-cyan-500/30',
    bgLight: 'bg-cyan-500/10',
    keyUrl: providerKeyUrl('gemini'),
    tagline: 'Inférence multimodale native (Vision, Audio, Vidéo, Code, PDF) avec contexte 1M à 2M tokens.',
    modelsSummary: 'Gemini 3.5 Flash, Gemini 3.1 Pro, Gemini 3.5 Flash',
    placeholder: 'AIzaSy... (laissez vide pour utiliser le serveur natif)',
    isServerCapable: true,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    badge: 'Catalogue Multi-IA 300+',
    emoji: '🔀',
    color: 'text-violet-400',
    borderColor: 'border-violet-500/30',
    bgLight: 'bg-violet-500/10',
    keyUrl: providerKeyUrl('openrouter'),
    tagline: 'Passerelle universelle donnant accès à 300+ modèles IA et au Routeur Gratuit via une seule clé.',
    modelsSummary: 'Routeur Gratuit (:free), Claude Sonnet 5.5, DeepSeek V4 Pro, GPT-4o, GPT-OSS',
    placeholder: 'sk-or-v1-...',
    isServerCapable: false,
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    badge: 'Claude Sonnet 5.5 & Haiku',
    emoji: '🧠',
    color: 'text-amber-400',
    borderColor: 'border-amber-500/30',
    bgLight: 'bg-amber-500/10',
    keyUrl: providerKeyUrl('anthropic'),
    tagline: 'Modèles de raisonnement avancé et codage fluide avec Claude Sonnet 5.5.',
    modelsSummary: 'Claude Sonnet 5.5, Claude Haiku 5.5',
    placeholder: 'sk-ant-api...',
    isServerCapable: false,
  },
  {
    id: 'openai',
    name: 'OpenAI',
    badge: 'GPT-4o & o3-mini',
    emoji: '🟢',
    color: 'text-emerald-400',
    borderColor: 'border-emerald-500/30',
    bgLight: 'bg-emerald-500/10',
    keyUrl: providerKeyUrl('openai'),
    tagline: 'Génération de texte et raisonnement scientifique avec GPT-4o et o3-mini.',
    modelsSummary: 'GPT-4o, GPT-4o-mini, o3-mini',
    placeholder: 'sk-proj-... ou sk-...',
    isServerCapable: false,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    badge: 'DeepSeek V4.1 Flash & V4 Pro',
    emoji: '🐳',
    color: 'text-blue-400',
    borderColor: 'border-blue-500/30',
    bgLight: 'bg-blue-500/10',
    keyUrl: providerKeyUrl('deepseek'),
    tagline: 'Raisonnement CoT ouvert et codage haute précision à très bas coût.',
    modelsSummary: 'DeepSeek V4.1 Flash, DeepSeek V4 Pro',
    placeholder: 'sk-...',
    isServerCapable: false,
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    badge: 'Large & Codestral (Souverain)',
    emoji: '🌬️',
    color: 'text-amber-400',
    borderColor: 'border-amber-500/30',
    bgLight: 'bg-amber-500/10',
    keyUrl: providerKeyUrl('mistral'),
    tagline: 'IA souveraine européenne et conformité RGPD. Modèles d’élite pour le code 256k et le raisonnement.',
    modelsSummary: 'Mistral Large 2, Codestral 256k, Ministral 8B',
    placeholder: 'mis_...',
    isServerCapable: false,
  },
  {
    id: 'groq',
    name: 'Groq Cloud',
    badge: 'GPT-OSS 120B & Qwen3.8 27B (LPU)',
    emoji: '⚡',
    color: 'text-rose-400',
    borderColor: 'border-rose-500/30',
    bgLight: 'bg-rose-500/10',
    keyUrl: providerKeyUrl('groq'),
    tagline: 'Inférence ultra-rapide (>500 tokens/s) sur processeur LPU avec quotas gratuits généreux.',
    modelsSummary: 'GPT-OSS 120B, Qwen3.8 27B 8x7B (Temps Réel)',
    placeholder: 'gsk_...',
    isServerCapable: false,
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    badge: 'Modèles ouverts (routeur HF)',
    emoji: '🤗',
    color: 'text-yellow-400',
    borderColor: 'border-yellow-500/30',
    bgLight: 'bg-yellow-500/10',
    keyUrl: providerKeyUrl('huggingface'),
    tagline: 'Des centaines de modèles ouverts via un seul jeton. Compte gratuit : 0 crédit inclus ; PRO : 2 $/mois. Toujours le fournisseur le moins cher, avec alerte de coût avant tout appel payant.',
    modelsSummary: 'Liste à jour en direct (GPT-OSS, Qwen, Llama, GLM…)',
    placeholder: 'hf_...',
    isServerCapable: false,
  },
  {
    id: 'qwen',
    name: 'Qwen / DashScope',
    badge: 'Qwen 2.5 Coder & Max',
    emoji: '🌐',
    color: 'text-teal-400',
    borderColor: 'border-teal-500/30',
    bgLight: 'bg-teal-500/10',
    keyUrl: providerKeyUrl('qwen'),
    tagline: 'Modèles spécialisés dans le code et la logique mathématique.',
    modelsSummary: 'Qwen 2.5 Coder 32B, Qwen Max',
    placeholder: 'sk-...',
    isServerCapable: false,
  },
  {
    id: 'agnes',
    name: 'Agnes AI',
    badge: 'Agent Intelligent & Multimodal',
    emoji: '🌸',
    color: 'text-pink-400',
    borderColor: 'border-pink-500/30',
    bgLight: 'bg-pink-500/10',
    keyUrl: providerKeyUrl('agnes'),
    tagline: 'Inférence anonymisée zéro rétention de données, contexte 512k, co-édition et agents d’élite.',
    modelsSummary: 'Agnes 2.5 Flash (512k), Agnes 3.0 Flash, Agnes 2.0 Flash',
    placeholder: 'agn_... ou clé API Agnes AI',
    isServerCapable: false,
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    badge: 'Images & Vidéo Hailuo',
    emoji: '🎬',
    color: 'text-orange-400',
    borderColor: 'border-orange-500/30',
    bgLight: 'bg-orange-500/10',
    keyUrl: providerKeyUrl('minimax'),
    tagline: 'Génération d’images (image-01) et de vidéos (Hailuo). Console et clés distinctes pour l’International et la Chine.',
    modelsSummary: 'image-01, Hailuo 02, MiniMax-M2',
    placeholder: 'eyJ... ou clé API MiniMax',
    isServerCapable: false,
  },
  {
    id: 'krea',
    name: 'Krea',
    badge: 'Images (Krea 3, FLUX, Nano Banana)',
    emoji: '🖌️',
    color: 'text-fuchsia-400',
    borderColor: 'border-fuchsia-500/30',
    bgLight: 'bg-fuchsia-500/10',
    keyUrl: providerKeyUrl('krea'),
    tagline: 'API de génération d’images asynchrone (jobs) : jeton à créer dans Réglages > API tokens.',
    modelsSummary: 'Krea 3, FLUX.1 dev, Nano Banana',
    placeholder: 'Jeton API Krea',
    isServerCapable: false,
  },
];

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiKeys: ApiKeyRecord[];
  isVaultLocked: boolean;
  onToggleVaultLock: () => void;
  onOpenVaultTab: () => void;
  onSaveKey?: (keyRecord: ApiKeyRecord) => void;
  onDeleteKey?: (id: string) => void;
  currentProfile: Profile;
  onOpenProfileModal: () => void;
  onOpenMemory: () => void;
  onOpenChangelog: () => void;
  onOpenLegal: (tab?: any) => void;
  currentUser?: FirebaseUser | null;
  onOpenAuthModal?: () => void;
  onOpenAdminSubscriptions?: () => void;
  userSubscription?: UserSubscriptionData | null;
  onNavigateTab: (tabId: string) => void;
  onOpenAccountDeletion?: () => void;
  onOpenCloudDiagnostic?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  apiKeys,
  isVaultLocked,
  onToggleVaultLock,
  onOpenVaultTab,
  onSaveKey,
  onDeleteKey,
  currentProfile,
  onOpenProfileModal,
  onOpenMemory,
  onOpenChangelog,
  onOpenLegal,
  currentUser,
  onOpenAuthModal,
  onOpenAdminSubscriptions,
  userSubscription,
  onNavigateTab,
  onOpenAccountDeletion,
  onOpenCloudDiagnostic,
}) => {
  const { isDark, toggleTheme } = useLaptekTheme();
  const isAdmin = isUserAdmin(currentUser?.email);
  const [activeSettingsTab, setActiveSettingsTab] = useState<
    'api' | 'router' | 'mcp' | 'pwa' | 'workspace' | 'subscription' | 'legal'
  >('api');

  // Key Drafts State
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>(() => {
    const drafts: Record<string, string> = {};
    OFFICIAL_PROVIDERS.forEach((p) => {
      const rec = findProviderKeyRecord(apiKeys, p.id);
      drafts[p.id] = rec?.key || '';
    });
    return drafts;
  });

  const [showKeyMask, setShowKeyMask] = useState<Record<string, boolean>>({});
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [isTestingAll, setIsTestingAll] = useState(false);
  const [testResults, setTestResults] = useState<
    Record<
      string,
      {
        ok: boolean;
        message: string;
        latency?: number;
        remainingCredits?: number | null;
        error?: string;
        timestamp: number;
      }
    >
  >({});
  const [saveFeedback, setSaveFeedback] = useState<Record<string, boolean>>({});
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);

  // Personal Account Settings (Privacy, Budget, Optional Media Keys)
  const [zeroRetention, setZeroRetention] = useState<boolean>(() => isZeroRetentionActive());
  const [dlpScrubbing, setDlpScrubbing] = useState<boolean>(() => isDlpScrubbingActive());
  const [dailyBudgetEur, setDailyBudgetEur] = useState<number>(() => {
    const s = loadLocalAccountSettings(currentUser?.uid);
    return typeof s.dailyBudgetEur === 'number' ? s.dailyBudgetEur : 10;
  });
  const [monthlyBudgetEur, setMonthlyBudgetEur] = useState<number>(() => {
    const s = loadLocalAccountSettings(currentUser?.uid);
    return typeof s.monthlyBudgetEur === 'number' ? s.monthlyBudgetEur : 20;
  });
  const [cloudflareAccountId, setCloudflareAccountId] = useState<string>(() => {
    const s = loadLocalAccountSettings(currentUser?.uid);
    return s.cloudflareAccountId || '';
  });
  const [cloudflareApiToken, setCloudflareApiToken] = useState<string>(() => {
    const s = loadLocalAccountSettings(currentUser?.uid);
    return s.cloudflareApiToken || '';
  });
  const [falApiKey, setFalApiKey] = useState<string>(() => {
    const s = loadLocalAccountSettings(currentUser?.uid);
    return s.falApiKey || '';
  });
  // Secrets de réglages déjà présents à l'ouverture : les vider explicitement doit aussi les effacer côté serveur
  // (une valeur vide seule ne les efface pas, elle peut venir d'un appareil qui ne les a jamais vus).
  const initialSecretSettingsRef = useRef({ cloudflareApiToken: cloudflareApiToken.trim(), falApiKey: falApiKey.trim() });
  const [accountSettingsSaved, setAccountSettingsSaved] = useState(false);
  const [providerRegions, setProviderRegions] = useState<ProviderRegionsState>(() =>
    loadLocalAccountSettings(currentUser?.uid).providerRegions || {}
  );

  const regionFor = (providerId: string): ProviderRegionId | undefined =>
    normalizeProviderRegion(providerId, providerRegions[providerId]?.region) || defaultProviderRegion(providerId);

  /** Enregistre immédiatement la région (par compte) : les clés ne sont pas interchangeables entre régions. */
  const updateProviderRegion = (providerId: string, patch: { region?: string; workspaceId?: string }) => {
    const next: ProviderRegionsState = {
      ...providerRegions,
      [providerId]: { ...(providerRegions[providerId] || {}), ...patch },
    };
    setProviderRegions(next);
    const updated = saveLocalAccountSettings(currentUser?.uid, { providerRegions: next });
    if (currentUser?.uid) {
      void syncAccountStateToServer(currentUser.uid, { settings: updated });
    }
  };

  // ===== Connecteurs MCP (Model Context Protocol) — isolation par compte =====
  const [mcpServers, setMcpServers] = useState<McpServerConfig[]>(() =>
    getStoredMcpServers(currentUser?.uid)
  );
  const [mcpPresetId, setMcpPresetId] = useState<string>('custom');
  const [mcpName, setMcpName] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpToken, setMcpToken] = useState('');
  const [showMcpToken, setShowMcpToken] = useState(false);
  const [mcpDiscovering, setMcpDiscovering] = useState(false);
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [mcpLastDiscovery, setMcpLastDiscovery] = useState<{
    serverId: string;
    tools: McpToolDefinition[];
  } | null>(null);
  const [mcpToolArgs, setMcpToolArgs] = useState<Record<string, string>>({});
  const [mcpToolResults, setMcpToolResults] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [mcpTestingTool, setMcpTestingTool] = useState<string | null>(null);

  const refreshMcpServers = () => {
    setMcpServers(getStoredMcpServers(currentUser?.uid));
  };

  const handleSelectMcpPreset = (preset: McpPreset) => {
    setMcpPresetId(preset.id);
    setMcpName(preset.custom ? '' : preset.name);
    setMcpUrl(preset.defaultUrl);
    setMcpError(null);
  };

  const handleDiscoverMcp = async () => {
    if (!mcpUrl.trim()) {
      setMcpError('URL du serveur MCP requise.');
      return;
    }
    setMcpDiscovering(true);
    setMcpError(null);
    try {
      const { server, tools } = await discoverMcpServerTools(currentUser?.uid, {
        name: mcpName.trim() || undefined,
        url: mcpUrl.trim(),
        authToken: mcpToken.trim() || undefined,
        presetId: mcpPresetId,
      });
      setMcpLastDiscovery({ serverId: server.id, tools });
      refreshMcpServers();
    } catch (err: any) {
      setMcpError(err?.message || 'Échec de la découverte du serveur MCP.');
    } finally {
      setMcpDiscovering(false);
    }
  };

  const handleTestMcpTool = async (serverId: string, toolName: string) => {
    const toolKey = `${serverId}:${toolName}`;
    setMcpTestingTool(toolKey);
    try {
      let args: Record<string, unknown> = {};
      const raw = (mcpToolArgs[toolKey] || '').trim();
      if (raw) {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('Les arguments doivent être un objet JSON.');
        }
        args = parsed as Record<string, unknown>;
      }
      const outcome = await executeMcpToolCall(currentUser?.uid, {
        serverId,
        tool: toolName,
        args,
      });
      setMcpToolResults((prev) => ({
        ...prev,
        [toolKey]: {
          ok: outcome.ok,
          text: outcome.ok
            ? JSON.stringify(outcome.result, null, 2).slice(0, 4000)
            : outcome.error || 'Échec de l’appel MCP.',
        },
      }));
    } catch (err: any) {
      setMcpToolResults((prev) => ({
        ...prev,
        [toolKey]: { ok: false, text: err?.message || 'Arguments JSON invalides.' },
      }));
    } finally {
      setMcpTestingTool(null);
    }
  };

  const handleToggleMcpServer = (serverId: string) => {
    const next = mcpServers.map((s) =>
      s.id === serverId ? { ...s, enabled: s.enabled === false } : s
    );
    const updated = next.find((s) => s.id === serverId);
    if (updated && currentUser?.uid) {
      upsertMcpServer(currentUser.uid, updated);
    } else {
      setMcpServers(next);
    }
    setMcpServers(getStoredMcpServers(currentUser?.uid));
  };

  const handleDeleteMcpServer = (serverId: string) => {
    deleteMcpServer(currentUser?.uid, serverId);
    refreshMcpServers();
    if (mcpLastDiscovery?.serverId === serverId) setMcpLastDiscovery(null);
  };

  useEffect(() => {
    if (isOpen) {
      setMcpServers(getStoredMcpServers(currentUser?.uid));
    }
  }, [isOpen, currentUser?.uid]);

  useEffect(() => {
    const drafts: Record<string, string> = {};
    OFFICIAL_PROVIDERS.forEach((p) => {
      const rec = findProviderKeyRecord(apiKeys, p.id);
      drafts[p.id] = rec?.key || '';
    });
    setKeyDrafts(drafts);
    const s = loadLocalAccountSettings(currentUser?.uid);
    setZeroRetention(typeof s.zeroRetentionEnabled === 'boolean' ? s.zeroRetentionEnabled : isZeroRetentionActive());
    setDlpScrubbing(typeof s.dlpScrubbingEnabled === 'boolean' ? s.dlpScrubbingEnabled : isDlpScrubbingActive());
    if (typeof s.dailyBudgetEur === 'number') setDailyBudgetEur(s.dailyBudgetEur);
    if (typeof s.monthlyBudgetEur === 'number') setMonthlyBudgetEur(s.monthlyBudgetEur);
    setCloudflareAccountId(s.cloudflareAccountId || '');
    setCloudflareApiToken(s.cloudflareApiToken || '');
    setFalApiKey(s.falApiKey || '');
    setProviderRegions(s.providerRegions || {});
  }, [apiKeys, isOpen, currentUser?.uid]);

  const cleanKeyInput = (val: string): string => {
    let clean = (val || '').trim();
    if (/^[\u2022\u25CF\*\.\-\s_]+$/.test(clean) || clean === '••••••••••••') {
      return '';
    }
    clean = clean.replace(/[\u200B-\u200D\uFEFF\u00A0\r\n\t\f\v]/g, '').trim();
    clean = clean.replace(/^(export\s+)?[a-zA-Z0-9_-]+\s*=\s*/i, '');
    clean = clean.replace(/^(Authorization:\s*)?(Bearer|Token)\s+/i, '');
    clean = clean.replace(/^["'`“”«»]+|["'`“”«»]+$/g, '').trim();
    clean = clean.replace(/[;,]+$/, '').trim();
    if (/^[\u2022\u25CF\*\.\-\s_]+$/.test(clean)) return '';
    return clean;
  };

  const handleTestKey = async (providerId: string) => {
    const rawKey = (keyDrafts[providerId] || '').trim();
    const apiKey = cleanKeyInput(rawKey);
    if (apiKey) {
      handleSaveProviderKey(providerId);
    }
    setTestingProvider(providerId);
    try {
      const res = await fetch('/api/health/provider', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(currentUser?.email ? { 'x-user-email': currentUser.email } : {}),
        },
        body: JSON.stringify({
          provider: providerId,
          apiKey: apiKey || undefined,
          region: providerHasRegions(providerId) ? regionFor(providerId) : undefined,
          workspaceId: providerRegions[providerId]?.workspaceId || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      const verdict = interpretKeyHealth({ httpStatus: res.status, data });
      setTestResults((prev) => ({
        ...prev,
        [providerId]: {
          ok: verdict.ok,
          message: verdict.ok
            ? (data?.message || 'Clé validée avec succès')
            : verdict.state === 'rejected' ? 'Clé refusée par le fournisseur'
            : verdict.state === 'no_balance' ? 'Clé valide • solde insuffisant'
            : 'Clé non testée',
          latency: verdict.latency,
          remainingCredits: data?.remainingCredits,
          error: verdict.ok ? undefined : verdict.message,
          timestamp: Date.now(),
        },
      }));
    } catch (err: any) {
      setTestResults((prev) => ({
        ...prev,
        [providerId]: {
          ok: false,
          message: 'Erreur de connexion',
          error: err?.message || 'Impossible de joindre le serveur',
          timestamp: Date.now(),
        },
      }));
    } finally {
      setTestingProvider(null);
    }
  };

  const handleTestAllKeys = async () => {
    setIsTestingAll(true);
    await Promise.all(OFFICIAL_PROVIDERS.map((p) => handleTestKey(p.id)));
    setIsTestingAll(false);
  };

  const handleSaveProviderKey = (providerId: string) => {
    const draft = cleanKeyInput(keyDrafts[providerId] || '');
    const existing = findProviderKeyRecord(apiKeys, providerId);
    const meta = OFFICIAL_PROVIDERS.find((p) => p.id === providerId);
    const rec: ApiKeyRecord = {
      id: `k_${providerId}`,
      provider: providerId as any,
      service: existing?.service || meta?.name || providerId,
      key: draft,
      notes: existing?.notes || meta?.tagline,
      date: new Date().toLocaleDateString('fr-FR'),
      providerUrl: healKeyUrl(providerId, existing?.providerUrl, regionFor(providerId)) || meta?.keyUrl,
    };
    onSaveKey?.(rec);
    setSaveFeedback((prev) => ({ ...prev, [providerId]: true }));
    setTimeout(() => {
      setSaveFeedback((prev) => ({ ...prev, [providerId]: false }));
    }, 2000);
  };

  const handleSaveAllModifiedKeys = () => {
    OFFICIAL_PROVIDERS.forEach((p) => {
      const draft = cleanKeyInput(keyDrafts[p.id] || '');
      const existing = findProviderKeyRecord(apiKeys, p.id);
      const savedKey = (existing?.key || '').trim();
      if (draft && draft !== savedKey) {
        handleSaveProviderKey(p.id);
      }
    });
  };

  const handleSaveAccountPersonalSettings = () => {
    setZeroRetentionActive(zeroRetention);
    setDlpScrubbingActive(dlpScrubbing);
    const updated = saveLocalAccountSettings(currentUser?.uid, {
      zeroRetentionEnabled: zeroRetention,
      dlpScrubbingEnabled: dlpScrubbing,
      dailyBudgetEur: Number(dailyBudgetEur) || 10,
      monthlyBudgetEur: Number(monthlyBudgetEur) || 20,
      cloudflareAccountId: cloudflareAccountId.trim(),
      cloudflareApiToken: cleanKeyInput(cloudflareApiToken),
      falApiKey: cleanKeyInput(falApiKey),
    });
    if (currentUser?.uid) {
      const clearSecretSettings = (['cloudflareApiToken', 'falApiKey'] as const).filter(
        (k) => initialSecretSettingsRef.current[k] && !String(updated[k] || '').trim()
      );
      void syncAccountStateToServer(currentUser.uid, {
        settings: updated,
        ...(clearSecretSettings.length ? { clearSecretSettings } : {}),
      });
      initialSecretSettingsRef.current = {
        cloudflareApiToken: String(updated.cloudflareApiToken || '').trim(),
        falApiKey: String(updated.falApiKey || '').trim(),
      };
    }
    window.dispatchEvent(new CustomEvent('cockpit_account_settings_changed', { detail: updated }));
    setAccountSettingsSaved(true);
    setTimeout(() => setAccountSettingsSaved(false), 2000);
  };

  const handleCloseModal = () => {
    handleSaveAllModifiedKeys();
    onClose();
  };

  const handleClearProviderKey = (providerId: string) => {
    setKeyDrafts((prev) => ({ ...prev, [providerId]: '' }));
    const existing = findProviderKeyRecord(apiKeys, providerId);
    const meta = OFFICIAL_PROVIDERS.find((p) => p.id === providerId);
    const rec: ApiKeyRecord = {
      id: `k_${providerId}`,
      provider: providerId as any,
      service: existing?.service || meta?.name || providerId,
      key: '',
      notes: existing?.notes || meta?.tagline,
      date: new Date().toLocaleDateString('fr-FR'),
      providerUrl: healKeyUrl(providerId, existing?.providerUrl, regionFor(providerId)) || meta?.keyUrl,
    };
    onSaveKey?.(rec);
    setTestResults((prev) => {
      const next = { ...prev };
      delete next[providerId];
      return next;
    });
  };

  const handleCopyKey = (providerId: string) => {
    const val = keyDrafts[providerId] || '';
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKeyId(providerId);
    setTimeout(() => setCopiedKeyId(null), 2000);
  };

  const [customPriority, setCustomPriority] = useState<string[]>(() => getCustomModelPriorityOrder());
  const [orchestratorLead, setOrchestratorLead] = useState<string>(() => getOrchestratorLeadModel());
  const [isDelegationActive, setIsDelegationActive] = useState<boolean>(() => isChefDelegationModeEnabled());
  const [fallbackModel, setFallbackModelState] = useState<string>(() => getChefFallbackModel());

  const handleLeadChange = (newLead: string) => {
    setOrchestratorLead(newLead);
    setOrchestratorLeadModel(newLead);
  };

  const handleToggleDelegation = () => {
    const nextVal = !isDelegationActive;
    setChefDelegationMode(nextVal);
    setIsDelegationActive(nextVal);
  };

  const handleFallbackChange = (newFallback: string) => {
    setFallbackModelState(newFallback);
    setChefFallbackModel(newFallback);
  };

  const moveModelPriority = (index: number, direction: 'up' | 'down') => {
    const newOrder = [...customPriority];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= newOrder.length) return;
    const temp = newOrder[index];
    newOrder[index] = newOrder[targetIdx];
    newOrder[targetIdx] = temp;
    setCustomPriority(newOrder);
    saveCustomModelPriorityOrder(newOrder);
  };

  const resetModelPriority = () => {
    const defaultOrder = [
      'gemini-3.5-flash',
      'groq/openai/gpt-oss-120b',
      'mistral/codestral-latest',
      'openrouter/free',
      'openrouter/anthropic/claude-sonnet-4.5',
      'gemini-3.1-pro-preview',
      'mistral/mistral-large-latest',
      'groq/openai/gpt-oss-20b',
      'agnes/agnes-2.5-flash',
    ];
    setCustomPriority(defaultOrder);
    saveCustomModelPriorityOrder(defaultOrder);
  };

  const { isInstallable, isInstalled, isStandalone, isIOS, isMobile, isServiceWorkerReady, browserInfo, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (!isOpen) return null;

  const activeConfiguredKeysCount = OFFICIAL_PROVIDERS.filter((p) => {
    const val = (keyDrafts[p.id] || '').trim();
    return val.length > 0 || p.id === 'gemini';
  }).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 backdrop-blur-md bg-black/70 animate-in fade-in duration-200">
      <div
        className={`relative flex flex-col w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-3xl border shadow-2xl transition-colors ${
          isDark
            ? 'border-white/15 bg-[#0b0d17] shadow-violet-950/50 text-slate-100'
            : 'border-slate-200 bg-white shadow-slate-300/40 text-slate-800'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          className={`flex items-center justify-between border-b px-5 py-4 ${
            isDark ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-600 shadow-md shadow-violet-500/20 text-white">
              <Sliders className="h-5 w-5" />
            </div>
            <div>
              <h2
                className={`text-base font-bold tracking-tight flex items-center gap-2 ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                Réglages & Configuration
                <span className="rounded-full bg-violet-500/20 border border-violet-500/30 px-2 py-0.5 text-[10px] font-semibold text-violet-400">
                  Cockpit IA
                </span>
              </h2>
              <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                Gestion des clés API, mode PWA, profils et préférences
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Theme Toggle Button inside Settings Modal */}
            <button
              onClick={toggleTheme}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                isDark
                  ? 'border-white/10 bg-white/5 text-amber-300 hover:bg-white/10'
                  : 'border-slate-200 bg-white text-indigo-600 hover:bg-slate-100 shadow-xs'
              }`}
              title={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
            >
              {isDark ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Clair</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">Sombre</span>
                </>
              )}
            </button>
            <button
              onClick={handleCloseModal}
              className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
                isDark
                  ? 'bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white'
                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-900'
              }`}
              title="Fermer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          className={`flex border-b px-5 pt-2 gap-2 overflow-x-auto scrollbar-none ${
            isDark ? 'border-white/10 bg-black/30' : 'border-slate-200 bg-slate-100/70'
          }`}
        >
          <button
            onClick={() => setActiveSettingsTab('api')}
            className={`flex items-center gap-2 pb-3 px-2 text-xs font-semibold border-b-2 transition-all shrink-0 ${
              activeSettingsTab === 'api'
                ? 'border-violet-500 text-violet-400 dark:text-violet-300'
                : isDark
                ? 'border-transparent text-zinc-400 hover:text-zinc-200'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>Clés API ({activeConfiguredKeysCount})</span>
          </button>
          <button
            onClick={() => setActiveSettingsTab('mcp')}
            className={`flex items-center gap-2 pb-3 px-2 text-xs font-semibold border-b-2 transition-all shrink-0 ${
              activeSettingsTab === 'mcp'
                ? 'border-teal-500 text-teal-400 dark:text-teal-300'
                : isDark
                ? 'border-transparent text-zinc-400 hover:text-zinc-200'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Plug className="h-3.5 w-3.5 text-teal-400" />
            <span>Connecteurs MCP</span>
          </button>
          <button
            onClick={() => setActiveSettingsTab('router')}
            className={`flex items-center gap-2 pb-3 px-2 text-xs font-semibold border-b-2 transition-all shrink-0 ${
              activeSettingsTab === 'router'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-300'
                : isDark
                ? 'border-transparent text-zinc-400 hover:text-zinc-200'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Cpu className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
            <span>Routeur & Priorités IA</span>
          </button>
          <button
            onClick={() => setActiveSettingsTab('pwa')}
            className={`flex items-center gap-2 pb-3 px-2 text-xs font-semibold border-b-2 transition-all shrink-0 ${
              activeSettingsTab === 'pwa'
                ? 'border-cyan-500 text-cyan-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5 text-cyan-400" />
            <span>Mode App PWA</span>
          </button>
          <button
            onClick={() => setActiveSettingsTab('workspace')}
            className={`flex items-center gap-2 pb-3 px-2 text-xs font-semibold border-b-2 transition-all shrink-0 ${
              activeSettingsTab === 'workspace'
                ? 'border-violet-500 text-violet-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Profils & Mémoire</span>
          </button>
          <button
            onClick={() => setActiveSettingsTab('subscription')}
            className={`flex items-center gap-2 pb-3 px-2 text-xs font-semibold border-b-2 transition-all shrink-0 ${
              activeSettingsTab === 'subscription'
                ? 'border-violet-500 text-violet-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <CreditCard className="h-3.5 w-3.5" />
            <span>Abonnement</span>
          </button>
          <button
            onClick={() => setActiveSettingsTab('legal')}
            className={`flex items-center gap-2 pb-3 px-2 text-xs font-semibold border-b-2 transition-all shrink-0 ${
              activeSettingsTab === 'legal'
                ? 'border-violet-500 text-violet-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            <span>RGPD & Journal</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* TAB: ROUTEUR & MODÈLES IA */}
          {activeSettingsTab === 'router' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/20 via-[#0b0d17] to-violet-950/20 p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      <Cpu className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        Système de Routage Dynamique & Priorités IA
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          Routeur V3
                        </span>
                      </h3>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Réordonnez dynamiquement la chaîne de repli et consultez les quotas vs fenêtres de contexte.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={resetModelPriority}
                    className="flex items-center gap-1.5 rounded-xl bg-white/5 border border-white/10 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10 transition-colors"
                    title="Réinitialiser la priorité par défaut"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-zinc-400" />
                    <span className="hidden sm:inline">Réinitialiser</span>
                  </button>
                </div>

                {/* Capacity vs Quota Notice Box */}
                <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-200/90 leading-relaxed">
                  <div className="flex items-center gap-2 font-bold text-amber-300 mb-1">
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
                    <span>Rappel Important : Capacité vs Quota</span>
                  </div>
                  Une fenêtre de contexte de <strong>1M tokens</strong> ou <strong>2M tokens</strong> exprime la taille maximale d'un prompt unique, mais ne garantit pas un quota gratuit illimité par jour. Le routeur bascule automatiquement sur les modèles suivants en cas de limite atteinte (HTTP 429/503).
                </div>
              </div>

              {/* Chef d'Orchestre Principal Control Card */}
              <div className="rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-950/30 via-[#131525] to-indigo-950/30 p-4 sm:p-5 shadow-lg">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-sm">
                      <Crown className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-bold text-white">Chef d'Orchestre par Défaut</h4>
                        <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          {orchestratorLead}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Ce modèle initialise et dirige vos requêtes par défaut sans monopole forcé.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                    <select
                      value={orchestratorLead}
                      onChange={(e) => handleLeadChange(e.target.value)}
                      className="rounded-xl border border-amber-500/40 bg-[#16192a] px-3 py-2 text-xs font-bold text-amber-200 focus:border-amber-400 focus:outline-none"
                      id="settingsChefLeadSelect"
                    >
                      <option value="gemini-3.5-flash">🌐 Google Gemini 3.5 Flash (Chef Vision & 1M Tokens · Gratuit)</option>
                      <option value="gemini-3.1-pro-preview">👑 Google Gemini 3.1 Pro (Contexte 2M XXL & Raisonnement)</option>
                      <option value="gemini-3.5-flash-lite">⚡ Google Gemini 3.5 Flash Lite (Ultra-Rapide 1M)</option>
                      <option value="openrouter/free">🆓 OpenRouter Free (Catalogue Gratuit)</option>
                      <option value="groq/openai/gpt-oss-120b">🚀 Groq GPT-OSS 120B (Ultra-Rapide LPU)</option>
                      <option value="mistral/codestral-latest">⚡ Mistral Codestral (Code & Architecture 256k)</option>
                      <option value="mistral/mistral-large-latest">🇪🇺 Mistral Large 2 (Souveraineté & RGPD)</option>
                      <option value="groq/openai/gpt-oss-20b">⚡ Groq GPT-OSS 20B (MoE Temps Réel)</option>
                      <option value="openrouter/anthropic/claude-sonnet-4.5">🧠 Claude Sonnet 4.5 (via OpenRouter)</option>
                      <option value="agnes/agnes-2.5-flash">🌸 Agnes AI 2.5 Flash (Zéro Rétention 512k)</option>
                      {MASTER_MODELS_CATALOG.filter(
                        (m) =>
                          ['gemini', 'google', 'openrouter', 'mistral', 'groq', 'agnes'].includes(m.provider) &&
                          ![
                            'gemini-3.5-flash',
                            'gemini-3.1-pro-preview',
                            'gemini-3.5-flash-lite',
                            'openrouter/free',
                            'groq/openai/gpt-oss-120b',
                            'mistral/codestral-latest',
                            'mistral/mistral-large-latest',
                            'groq/openai/gpt-oss-20b',
                            'openrouter/anthropic/claude-sonnet-4.5',
                            'agnes/agnes-2.5-flash',
                          ].includes(m.id)
                      ).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} ({m.provider})
                        </option>
                      ))}
                    </select>

                    {orchestratorLead !== 'gemini-3.5-flash' && (
                      <button
                        onClick={() => handleLeadChange('gemini-3.5-flash')}
                        className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-2.5 py-2 text-xs font-bold text-cyan-300 transition-all shrink-0"
                        title="Basculer instantanément sur Gemini 3.5 Flash (Chef Suprême Vision)"
                      >
                        ✨ Gemini 3.5 Flash
                      </button>
                    )}
                  </div>
                </div>

                {/* Delegation and Fallback Controls */}
                <div className="mt-4 pt-4 border-t border-amber-500/20 grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Delegation Switch */}
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">
                          🛡️ Délégation Ouvrière
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                            isDelegationActive
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-zinc-700/50 text-zinc-400'
                          }`}
                        >
                          {isDelegationActive ? 'FORFAIT CHEF PROTÉGÉ' : 'OFF'}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug">
                        Délègue l'exécution lourde aux API ouvrières pour épargner vos tokens Chef.
                      </p>
                    </div>
                    <button
                      onClick={handleToggleDelegation}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        isDelegationActive ? 'bg-emerald-500' : 'bg-zinc-700'
                      }`}
                      id="settingsToggleDelegationBtn"
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          isDelegationActive ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Fallback Chef Selector */}
                  <div className="flex flex-col justify-center rounded-xl border border-white/10 bg-black/20 p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">
                        ⚡ Chef de Secours (Fallback 429)
                      </span>
                      <span className="text-[10px] text-cyan-300 font-mono">
                        Auto-Failover
                      </span>
                    </div>
                    <select
                      value={fallbackModel}
                      onChange={(e) => handleFallbackChange(e.target.value)}
                      className="rounded-lg border border-white/10 bg-[#121422] px-2.5 py-1.5 text-xs font-semibold text-zinc-200 focus:border-cyan-400 focus:outline-none"
                      id="settingsFallbackSelect"
                    >
                      <option value="groq/openai/gpt-oss-120b">
                        ⚡ Groq GPT-OSS 120B (Ultra-Rapide & Quota généreux)
                      </option>
                      <option value="openrouter/free">
                        🆓 OpenRouter Free Cascade (100% Zéro token payant)
                      </option>
                      <option value="gemini-3.5-flash">
                        🤖 Gemini 3.5 Flash (Vision & Raisonnement 1M)
                      </option>
                      <option value="mistral/codestral-latest">
                        🌪️ Mistral Codestral (Code 256k)
                      </option>
                      <option value="agnes/agnes-2.5-flash">
                        🌸 Agnes AI 2.5 Flash (512k Zéro Rétention)
                      </option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Models Priority Reordering List */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center justify-between">
                  <span>Ordre de Priorité Dynamique ({customPriority.length} modèles)</span>
                  <span className="text-[10px] text-zinc-400 normal-case">Modifiez l'ordre avec les flèches</span>
                </h4>

                <div className="space-y-2">
                  {customPriority.map((modelId, idx) => {
                    const isCurrentLead = modelId === orchestratorLead;
                    const model = MASTER_MODELS_CATALOG.find((m) => m.id === modelId) || {
                      id: modelId,
                      label: modelId,
                      provider: 'openrouter',
                      contextWindow: '128K tokens',
                      maxOutputTokens: 8192,
                      status: 'available',
                      freeTier: true,
                      description: 'Modèle IA spécialisé',
                    };

                    const statusColor =
                      model.status === 'unavailable'
                        ? 'bg-red-500/20 text-red-400 border-red-500/30'
                        : model.status === 'limited'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';

                    const statusLabel =
                      model.status === 'unavailable'
                        ? '🔴 INDISPONIBLE'
                        : model.status === 'limited'
                        ? '🟡 QUOTA LIMITÉ'
                        : '🟢 DISPONIBLE';

                    return (
                      <div
                        key={modelId}
                        className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border p-3 transition-all ${
                          isCurrentLead
                            ? 'border-amber-500/50 bg-amber-950/20'
                            : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-white/5 text-xs font-bold text-violet-300 border border-white/10">
                            #{idx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-white truncate">{model.label}</span>
                              {isCurrentLead && (
                                <span className="flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[9px] font-bold text-amber-300">
                                  <Crown className="h-3 w-3 text-amber-400" />
                                  Chef d'Orchestre
                                </span>
                              )}
                              <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold border ${statusColor}`}>
                                {statusLabel}
                              </span>
                              <span className="rounded-md bg-white/5 px-1.5 py-0.5 text-[9px] font-medium text-zinc-400 border border-white/10">
                                {model.freeTier ? 'Gratuit' : 'Payant'}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-[10px] text-zinc-400 mt-1 flex-wrap">
                              <span>Ctx Max: <strong className="text-zinc-200">{model.contextWindow}</strong></span>
                              <span>Out Max: <strong className="text-zinc-200">{model.maxOutputTokens || 8192} tok</strong></span>
                              {(model as any).quota?.rpm && <span>RPM: <strong className="text-zinc-200">{(model as any).quota.rpm}</strong></span>}
                              {(model as any).quota?.rpd && <span>RPD: <strong className="text-zinc-200">{(model as any).quota.rpd}</strong></span>}
                            </div>
                          </div>
                        </div>

                        {/* Reorder Action Buttons & Make Chef */}
                        <div className="flex items-center gap-2 self-end sm:self-center">
                          {!isCurrentLead && (
                            <button
                              onClick={() => handleLeadChange(modelId)}
                              className="flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 px-2 py-1 text-[10px] font-bold text-amber-300 transition-colors"
                              title="Désigner ce modèle comme Chef d'Orchestre"
                            >
                              <Crown className="h-3 w-3 text-amber-400" />
                              <span>Mettre Chef</span>
                            </button>
                          )}
                          <button
                            onClick={() => moveModelPriority(idx, 'up')}
                            disabled={idx === 0}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 text-zinc-300 hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-white/5 transition-colors border border-white/10"
                            title="Monter en priorité"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => moveModelPriority(idx, 'down')}
                            disabled={idx === customPriority.length - 1}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 text-zinc-300 hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-white/5 transition-colors border border-white/10"
                            title="Descendre en priorité"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB: PWA & MOBILE APP */}
          {activeSettingsTab === 'pwa' && (
            <div className="space-y-4">
              {/* Main Status Card */}
              <div className="rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-cyan-950/30 via-[#0c0e18] to-violet-950/30 p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
                      <Smartphone className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-white">Mode Application PWA</h3>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${isStandalone || isInstalled ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'}`}>
                          {isStandalone || isInstalled ? 'Installée (Natif)' : 'Disponible'}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {isStandalone || isInstalled
                          ? 'Vous utilisez l’application en mode plein écran autonome'
                          : 'Installez le Cockpit sur votre écran d’accueil sans passer par l’App Store'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Diagnostics Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-4 pt-4 border-t border-white/10">
                  <div className="rounded-xl border border-white/5 bg-black/40 p-3">
                    <div className="text-[11px] text-zinc-400 font-medium">Affichage Actuel</div>
                    <div className="text-xs font-bold text-white mt-1 flex items-center gap-1.5">
                      <span className={`h-2 w-2 rounded-full ${isStandalone ? 'bg-emerald-400' : 'bg-cyan-400'}`} />
                      {isStandalone ? 'Plein Écran (Standalone)' : 'Navigateur Web'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/5 bg-black/40 p-3">
                    <div className="text-[11px] text-zinc-400 font-medium">Service Worker & Cache</div>
                    <div className="text-xs font-bold text-emerald-300 mt-1 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      {isServiceWorkerReady ? 'Actif & Opérationnel' : 'Enregistré'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/5 bg-black/40 p-3">
                    <div className="text-[11px] text-zinc-400 font-medium">Réseau & Hors-Ligne</div>
                    <div className="text-xs font-bold text-white mt-1 flex items-center gap-1.5">
                      <Wifi className={`h-3.5 w-3.5 ${isOnline ? 'text-emerald-400' : 'text-amber-400'}`} />
                      {isOnline ? 'En ligne (Cloud Sync)' : 'Hors ligne (Cache Local)'}
                    </div>
                  </div>
                </div>

                {/* Install Button Trigger */}
                {!isStandalone && (
                  <div className="mt-4 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-zinc-300">
                      Navigateur détecté : <strong className="text-white">{browserInfo.name}</strong>
                    </span>

                    {isInstallable ? (
                      <button
                        onClick={install}
                        className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-cyan-600/30 hover:scale-105 active:scale-95 transition-all"
                      >
                        <Download className="h-4 w-4" />
                        <span>Installer l'App (1-Clic)</span>
                      </button>
                    ) : isIOS ? (
                      <button
                        onClick={() => setShowIOSGuide(!showIOSGuide)}
                        className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:scale-105 transition-all"
                      >
                        <Share className="h-4 w-4 text-cyan-300" />
                        <span>Guide iPhone / iPad Safari</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => setShowIOSGuide(!showIOSGuide)}
                        className="flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-500 transition-all"
                      >
                        <Smartphone className="h-4 w-4" />
                        <span>Instructions d'Installation</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* iOS Safari Guided Steps */}
              {showIOSGuide && (
                <div className="rounded-2xl border border-violet-500/30 bg-[#0e101d] p-4 text-xs space-y-3 animate-in fade-in">
                  <div className="font-bold text-white flex items-center gap-2">
                    <Share className="h-4 w-4 text-cyan-400" />
                    <span>Comment installer sur iPhone & iPad (Safari) :</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-zinc-300">
                    <li>Dans Safari, appuyez sur le bouton <strong>Partager</strong> (icône carrée avec flèche vers le haut).</li>
                    <li>Faites défiler le menu et appuyez sur <strong className="text-cyan-300">"Sur l'écran d'accueil"</strong>.</li>
                    <li>Appuyez sur <strong>Ajouter</strong> en haut à droite. L'icône de l'app s'affiche sur votre téléphone !</li>
                  </ol>
                </div>
              )}
            </div>
          )}

          {/* TAB 1: API KEYS & CENTRALIZED PROVIDER MANAGEMENT */}
          {activeSettingsTab === 'api' && (
            <div className="space-y-4">
              {/* Vault & Master Actions Bar */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                      isVaultLocked
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    }`}
                  >
                    {isVaultLocked ? <Lock className="h-5 w-5" /> : <Unlock className="h-5 w-5" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-white">
                        {isVaultLocked ? 'Coffre Masqué' : 'Coffre Déverrouillé'}
                      </h3>
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        AES-GCM 256
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400">
                      {isVaultLocked
                        ? 'Affichage masqué par sécurité • Cliquez pour révéler'
                        : 'Gestion directe des 5 APIs officielles du Cockpit'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
                  <button
                    onClick={onToggleVaultLock}
                    className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                      isVaultLocked
                        ? 'border-amber-500/50 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                        : 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                    }`}
                    title={isVaultLocked ? 'Révéler les clés masquées' : 'Masquer les clés'}
                  >
                    {isVaultLocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                    <span>{isVaultLocked ? 'Révéler' : 'Masquer'}</span>
                  </button>

                  <button
                    onClick={handleTestAllKeys}
                    disabled={isTestingAll}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-3 py-2 text-xs font-bold text-cyan-200 transition-all disabled:opacity-50"
                    title="Tester la validité et latence de tous les fournisseurs"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isTestingAll ? 'animate-spin' : ''}`} />
                    <span>{isTestingAll ? 'Test en cours...' : 'Tester Tout (1-Clic)'}</span>
                  </button>

                  <button
                    onClick={() => {
                      onClose();
                      onOpenVaultTab();
                    }}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3 py-2 text-xs font-semibold text-white shadow-md shadow-violet-600/30 hover:bg-violet-500 transition-all"
                    title="Ouvrir le Coffre complet (Import/Export JSON, Diagnostics avancés)"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Coffre Complet</span>
                  </button>
                </div>
              </div>

              {/* Instructions banner */}
              <div className="rounded-xl border border-violet-500/20 bg-gradient-to-r from-violet-950/20 via-[#0d0f1c] to-indigo-950/20 p-3 text-xs text-zinc-300">
                <div className="flex items-center gap-2 font-bold text-white mb-0.5">
                  <Sparkles className="h-4 w-4 text-violet-400" />
                  <span>Fournisseurs Officiels Pris en Charge (9 APIs Directes)</span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Google Gemini fonctionne immédiatement via le serveur natif ou votre clé API. OpenRouter offre l’accès à 300+ modèles IA. Anthropic Claude, OpenAI, DeepSeek, Mistral, Groq, Qwen et Agnes AI sont gérés nativement et synchronisés avec le Coffre.
                </p>
              </div>

              {/* 5 Official Providers Configuration Cards */}
              <div className="space-y-3.5">
                {OFFICIAL_PROVIDERS.map((provider) => {
                  const draftVal = keyDrafts[provider.id] || '';
                  const hasKey = draftVal.trim().length > 0;
                  const testRes = testResults[provider.id];
                  const isTesting = testingProvider === provider.id;
                  const isSaved = Boolean(saveFeedback[provider.id]);
                  const isVisible = showKeyMask[provider.id] || !isVaultLocked;
                  const isCopied = copiedKeyId === provider.id;

                  // Overall configuration status badge
                  let statusBadge = (
                    <span className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-zinc-800 text-zinc-400 border border-white/10">
                      Non configuré
                    </span>
                  );

                  if (isTesting) {
                    statusBadge = (
                      <span className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                        <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                        Test en cours...
                      </span>
                    );
                  } else if (testRes) {
                    if (testRes.ok) {
                      statusBadge = (
                        <span className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          <CheckCircle2 className="h-3 w-3" />
                          Opérationnel {testRes.latency ? `(${testRes.latency} ms)` : ''}
                        </span>
                      );
                    } else {
                      statusBadge = (
                        <span className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-500/40">
                          <AlertCircle className="h-3 w-3" />
                          Erreur de validation
                        </span>
                      );
                    }
                  } else if (provider.id === 'gemini' && !hasKey) {
                    statusBadge = (
                      <span className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                        <CheckCircle2 className="h-3 w-3" />
                        Actif via Serveur
                      </span>
                    );
                  } else if (hasKey) {
                    statusBadge = (
                      <span className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        <CheckCircle2 className="h-3 w-3" />
                        Configuré
                      </span>
                    );
                  }

                  return (
                    <div
                      key={provider.id}
                      className={`rounded-2xl border ${provider.borderColor} bg-white/[0.02] p-4 space-y-3 transition-all hover:bg-white/[0.03]`}
                    >
                      {/* Provider Header */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-xl shrink-0">{provider.emoji}</span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-sm font-bold text-white">{provider.name}</h4>
                              <span className={`rounded-full px-2 py-0.2 text-[10px] font-bold ${provider.bgLight} ${provider.color} border ${provider.borderColor}`}>
                                {provider.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                              {provider.modelsSummary}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                          {statusBadge}
                          <a
                            href={providerKeyUrl(provider.id, regionFor(provider.id)) || provider.keyUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 text-[11px] font-semibold text-zinc-300 hover:text-white transition-colors"
                            title="Ouvrir la console du fournisseur"
                          >
                            <span>Obtenir clé</span>
                            <ExternalLink className="h-3 w-3 text-zinc-400" />
                          </a>
                        </div>
                      </div>

                      {/* Tagline / Explanatory sentence */}
                      <div className="text-[11px] text-zinc-400 leading-relaxed">
                        {provider.tagline}
                      </div>
                      {PROVIDER_METADATA[provider.id]?.description && (
                        <div className="text-[11px] text-emerald-300/80" data-testid={`provider-description-${provider.id}`}>
                          {PROVIDER_METADATA[provider.id]?.description}
                        </div>
                      )}
                      {providerHasRegions(provider.id) && (
                        <div className="space-y-1.5 rounded-lg border border-white/10 bg-black/30 p-2" data-testid={`provider-region-${provider.id}`}>
                          <label className="flex items-center gap-2 text-[11px] text-zinc-300">
                            <span className="shrink-0">Région :</span>
                            <select
                              value={regionFor(provider.id)}
                              onChange={(e) => updateProviderRegion(provider.id, { region: e.target.value })}
                              className="flex-1 rounded-md border border-white/15 bg-black/50 px-2 py-1 text-xs text-white"
                            >
                              {listProviderRegions(provider.id).map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          {regionNeedsWorkspaceId(provider.id, regionFor(provider.id)) && (
                            <input
                              type="text"
                              value={providerRegions[provider.id]?.workspaceId || ''}
                              onChange={(e) => updateProviderRegion(provider.id, { workspaceId: e.target.value.trim() })}
                              placeholder="Workspace ID (Model Studio Europe)"
                              className="w-full rounded-md border border-white/15 bg-black/50 px-2 py-1 text-xs font-mono text-white placeholder-zinc-500"
                            />
                          )}
                          <p className="text-[10px] text-amber-300/80">
                            Les clés ne sont pas interchangeables d’une région à l’autre : crée la clé dans la console de « {regionLabel(provider.id, regionFor(provider.id))} ».
                          </p>
                        </div>
                      )}

                      {/* Key Input & Controls */}
                      <div className="space-y-1.5">
                        <div className="relative flex items-center">
                          <input
                            type={isVisible ? 'text' : 'password'}
                            value={draftVal}
                            onChange={(e) => {
                              const val = e.target.value;
                              setKeyDrafts((prev) => ({ ...prev, [provider.id]: val }));
                            }}
                            placeholder={provider.placeholder}
                            className="w-full rounded-xl border border-white/15 bg-black/40 pl-3 pr-24 py-2 text-xs font-mono text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
                          />

                          <div className="absolute right-1.5 flex items-center gap-1">
                            {hasKey && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleCopyKey(provider.id)}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
                                  title="Copier la clé"
                                >
                                  {isCopied ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleClearProviderKey(provider.id)}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-500/20 hover:text-red-300 transition-colors"
                                  title="Effacer la clé"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setShowKeyMask((prev) => ({ ...prev, [provider.id]: !prev[provider.id] }))
                              }
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
                              title={isVisible ? 'Masquer la clé' : 'Afficher la clé'}
                            >
                              {isVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                          </div>
                        </div>

                        {/* Action buttons row */}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div className="text-[10px] text-zinc-500 font-mono truncate">
                            {provider.id === 'gemini' && !hasKey
                              ? 'Prêt à l’emploi via le serveur natif • Clé perso facultative'
                              : hasKey
                              ? `Format: ${draftVal.slice(0, 4)}••••${draftVal.slice(-3)}`
                              : 'Clé non renseignée'}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleTestKey(provider.id)}
                              disabled={isTesting}
                              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                                testRes?.ok
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                                  : testRes && !testRes.ok
                                  ? 'border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                                  : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20'
                              } disabled:opacity-50`}
                              title="Tester la connectivité de cette API"
                            >
                              <RefreshCw className={`h-3 w-3 ${isTesting ? 'animate-spin' : ''}`} />
                              <span>{isTesting ? 'Test...' : 'Tester / Valider'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSaveProviderKey(provider.id)}
                              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                                isSaved
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-violet-600 hover:bg-violet-500 text-white shadow-sm'
                              }`}
                              title="Enregistrer cette clé dans votre profil"
                            >
                              {isSaved ? <Check className="h-3 w-3" /> : <Save className="h-3 w-3" />}
                              <span>{isSaved ? 'Enregistré !' : 'Enregistrer'}</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Live Validation Result Box */}
                      {testRes && (
                        <div
                          className={`rounded-xl border p-2.5 text-xs animate-in fade-in duration-200 ${
                            testRes.ok
                              ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200'
                              : 'border-red-500/30 bg-red-950/20 text-red-200'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            {testRes.ok ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                            ) : (
                              <AlertCircle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
                            )}
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="font-semibold text-white flex items-center gap-2 flex-wrap">
                                <span>{testRes.message}</span>
                                {testRes.latency && (
                                  <span className="rounded bg-black/40 px-1.5 py-0.2 text-[10px] font-mono text-zinc-300">
                                    {testRes.latency} ms
                                  </span>
                                )}
                                {testRes.remainingCredits !== undefined && testRes.remainingCredits !== null && (
                                  <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.2 text-[10px] font-mono text-emerald-300 font-bold">
                                    Solde : ${testRes.remainingCredits.toFixed(2)}
                                  </span>
                                )}
                              </div>
                              {testRes.error && (
                                <p className="text-[11px] text-red-300/90 leading-snug">
                                  {testRes.error}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB: CONNECTEURS MCP (Model Context Protocol) */}
          {activeSettingsTab === 'mcp' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-teal-500/30 bg-gradient-to-br from-teal-950/20 via-[#0b0d17] to-emerald-950/20 p-4 sm:p-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-500/20 text-teal-300 border border-teal-500/30">
                    <Plug className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Connecteurs MCP · Catalogue 1-Clic</h3>
                    <p className="text-xs text-zinc-400">
                      Branchez GitHub, Notion, Slack, Supabase, Google Drive, Linear ou un serveur MCP personnalisé.
                      Les outils découverts sont exposés automatiquement à l’Orchestrateur IA.
                      Configuration et jetons isolés dans votre coffre serveur chiffré.
                    </p>
                  </div>
                </div>
              </div>

              {/* Catalogue de presets 1 clic */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                <h4 className="text-xs font-bold text-teal-300 uppercase tracking-wider">Catalogue de connecteurs</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {MCP_PRESETS_CATALOG.map((preset) => (
                    <button
                      key={preset.id}
                      onClick={() => handleSelectMcpPreset(preset)}
                      className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                        mcpPresetId === preset.id
                          ? 'border-teal-500/60 bg-teal-500/10'
                          : isDark
                          ? 'border-white/10 bg-white/[0.02] hover:border-teal-500/40'
                          : 'border-slate-200 bg-white hover:border-teal-400'
                      }`}
                    >
                      <span className="text-lg">{preset.emoji}</span>
                      <span className={`text-[11px] font-bold ${isDark ? 'text-white' : 'text-slate-800'}`}>
                        {preset.name}
                      </span>
                      <span className={`text-[9px] leading-tight ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                        {preset.description}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Formulaire : URL + jeton personnel */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                <h4 className="text-xs font-bold text-teal-300 uppercase tracking-wider">Tester & connecter</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-zinc-400 mb-1">Nom du connecteur</label>
                    <input
                      value={mcpName}
                      onChange={(e) => setMcpName(e.target.value)}
                      placeholder="Mon serveur MCP"
                      className={`w-full rounded-xl border px-3 py-2 text-xs ${
                        isDark
                          ? 'border-white/10 bg-black/30 text-white placeholder:text-zinc-600'
                          : 'border-slate-200 bg-white text-slate-800'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-zinc-400 mb-1">URL du serveur MCP (Streamable HTTP / SSE)</label>
                    <input
                      value={mcpUrl}
                      onChange={(e) => setMcpUrl(e.target.value)}
                      placeholder="https://mcp.exemple.com/mcp"
                      className={`w-full rounded-xl border px-3 py-2 text-xs font-mono ${
                        isDark
                          ? 'border-white/10 bg-black/30 text-white placeholder:text-zinc-600'
                          : 'border-slate-200 bg-white text-slate-800'
                      }`}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-zinc-400 mb-1">
                    Jeton personnel (masqué par défaut)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type={showMcpToken ? 'text' : 'password'}
                      value={mcpToken}
                      onChange={(e) => setMcpToken(e.target.value)}
                      placeholder="ghp_… / xoxp-… / sk-…"
                      className={`flex-1 rounded-xl border px-3 py-2 text-xs font-mono ${
                        isDark
                          ? 'border-white/10 bg-black/30 text-white placeholder:text-zinc-600'
                          : 'border-slate-200 bg-white text-slate-800'
                      }`}
                    />
                    <button
                      onClick={() => setShowMcpToken((v) => !v)}
                      className="rounded-xl border border-white/10 px-3 py-2 text-xs text-zinc-300 hover:bg-white/5"
                      title={showMcpToken ? 'Masquer le jeton' : 'Afficher le jeton'}
                    >
                      {showMcpToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      onClick={handleDiscoverMcp}
                      disabled={mcpDiscovering || !mcpUrl.trim()}
                      className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {mcpDiscovering ? (
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Zap className="h-3.5 w-3.5" />
                      )}
                      Tester &amp; Découvrir
                    </button>
                  </div>
                  <p className="mt-1 text-[9px] text-zinc-500">
                    {(MCP_PRESETS_CATALOG.find((p) => p.id === mcpPresetId) || MCP_PRESETS_CATALOG[MCP_PRESETS_CATALOG.length - 1]).authHint}
                    {' '}— URL publiques uniquement : localhost et IP internes sont bloqués (protection anti-SSRF).
                  </p>
                  {mcpError && (
                    <div className="mt-2 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300">
                      <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                      <span>{mcpError}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Serveurs MCP enregistrés pour ce compte */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-teal-300 uppercase tracking-wider">
                    Mes serveurs MCP ({mcpServers.length})
                  </h4>
                  <button
                    onClick={refreshMcpServers}
                    className="flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-[10px] text-zinc-300 hover:bg-white/5"
                  >
                    <RefreshCw className="h-3 w-3" /> Actualiser
                  </button>
                </div>
                {mcpServers.length === 0 && (
                  <p className="text-xs text-zinc-500">
                    Aucun serveur MCP enregistré pour ce compte. Ajoutez un connecteur depuis le catalogue ci-dessus.
                  </p>
                )}
                {mcpServers.map((server) => {
                  const tools = (mcpLastDiscovery?.serverId === server.id
                    ? mcpLastDiscovery.tools
                    : server.tools) || [];
                  return (
                    <div key={server.id} className="rounded-xl border border-white/10 bg-black/20 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Server className="h-4 w-4 text-teal-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-white truncate">{server.name}</span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${
                                  server.enabled !== false
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-zinc-500/20 text-zinc-400'
                                }`}
                              >
                                {server.enabled !== false ? 'Actif' : 'Inactif'}
                              </span>
                            </div>
                            <p className="text-[9px] text-zinc-500 font-mono truncate">{server.url}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleToggleMcpServer(server.id)}
                            className="rounded-lg border border-white/10 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/5"
                          >
                            {server.enabled !== false ? 'Désactiver' : 'Activer'}
                          </button>
                          <button
                            onClick={() => handleDeleteMcpServer(server.id)}
                            className="flex items-center gap-1 rounded-lg border border-red-500/30 px-2 py-1 text-[10px] text-red-300 hover:bg-red-500/10"
                          >
                            <Trash2 className="h-3 w-3" /> Supprimer
                          </button>
                        </div>
                      </div>
                      {tools.length > 0 ? (
                        <div className="space-y-2">
                          <p className="text-[10px] font-semibold text-zinc-400">
                            Outils MCP exposés ({tools.length}) — testez-les en direct :
                          </p>
                          {tools.map((tool) => {
                            const toolKey = `${server.id}:${tool.name}`;
                            return (
                              <div key={toolKey} className="rounded-lg border border-white/5 bg-white/[0.02] p-2 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <span className="text-[11px] font-mono font-bold text-emerald-300">{tool.name}</span>
                                    {tool.description && (
                                      <p className="text-[9px] text-zinc-500 truncate">{tool.description}</p>
                                    )}
                                  </div>
                                  <button
                                    onClick={() => handleTestMcpTool(server.id, tool.name)}
                                    disabled={mcpTestingTool === toolKey}
                                    className="flex items-center gap-1 rounded-lg bg-teal-500/20 border border-teal-500/30 px-2 py-1 text-[10px] font-bold text-teal-300 disabled:opacity-50 shrink-0"
                                  >
                                    {mcpTestingTool === toolKey ? (
                                      <RefreshCw className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Play className="h-3 w-3" />
                                    )}
                                    Exécuter
                                  </button>
                                </div>
                                <textarea
                                  value={mcpToolArgs[toolKey] || ''}
                                  onChange={(e) =>
                                    setMcpToolArgs((prev) => ({ ...prev, [toolKey]: e.target.value }))
                                  }
                                  placeholder='{"param": "valeur"}'
                                  rows={2}
                                  className={`w-full rounded-lg border px-2 py-1.5 text-[10px] font-mono ${
                                    isDark
                                      ? 'border-white/10 bg-black/30 text-white placeholder:text-zinc-600'
                                      : 'border-slate-200 bg-white text-slate-800'
                                  }`}
                                />
                                {mcpToolResults[toolKey] && (
                                  <pre
                                    className={`max-h-40 overflow-auto rounded-lg border p-2 text-[9px] font-mono whitespace-pre-wrap ${
                                      mcpToolResults[toolKey].ok
                                        ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-200'
                                        : 'border-red-500/20 bg-red-500/5 text-red-300'
                                    }`}
                                  >
                                    {mcpToolResults[toolKey].text}
                                  </pre>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-[10px] text-zinc-500">
                          Aucun outil découvert pour l’instant — cliquez sur « Tester &amp; Découvrir » pour lister les outils MCP.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: WORKSPACE & PROFILES */}
          {activeSettingsTab === 'workspace' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 rounded-2xl border border-white/10 bg-white/[0.02]">
                <div className="flex items-center gap-3">
                  <div className="text-2xl">{currentProfile.emoji || '👤'}</div>
                  <div>
                    <h4 className="text-sm font-bold text-white">{currentProfile.name}</h4>
                    <p className="text-xs text-zinc-400">
                      Espace de travail actif ({currentProfile.role === 'guest' ? 'Invité' : 'Utilisateur'})
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    onClose();
                    onOpenProfileModal();
                  }}
                  className="rounded-xl border border-violet-500/40 bg-violet-500/10 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/20"
                >
                  Changer de Profil
                </button>
              </div>

              <div className="flex items-center justify-between p-4 rounded-2xl border border-white/10 bg-white/[0.02]">
                <div className="flex items-center gap-3">
                  <Brain className="h-5 w-5 text-indigo-400" />
                  <div>
                    <h4 className="text-xs font-bold text-white">Mémoire Persistante de l'IA</h4>
                    <p className="text-[11px] text-zinc-400">
                      Faits et préférences mémorisés pour personnaliser vos réponses
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    onClose();
                    onOpenMemory();
                  }}
                  className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/20"
                >
                  Gérer la Mémoire
                </button>
              </div>

              {/* Paramètres Personnels du Compte (Confidentialité, Budget & Médias) */}
              <div className="p-4 rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/20 via-black/40 to-indigo-950/20 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck className="h-5 w-5 text-emerald-400" />
                    <div>
                      <h4 className="text-sm font-bold text-white">
                        Paramètres Personnels du Compte (Sans fichier .env)
                      </h4>
                      <p className="text-[11px] text-zinc-400">
                        Mémorisés automatiquement avec votre compte sur le serveur et dans le Cloud
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveAccountPersonalSettings}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold text-white transition-all cursor-pointer ${
                      accountSettingsSaved ? 'bg-emerald-600' : 'bg-violet-600 hover:bg-violet-500'
                    }`}
                  >
                    {accountSettingsSaved ? 'Enregistré !' : 'Enregistrer mes paramètres'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <label className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 p-2.5 text-xs cursor-pointer">
                    <span className="text-zinc-200 font-medium">Bouclier Zéro Rétention</span>
                    <input
                      type="checkbox"
                      checked={zeroRetention}
                      onChange={(e) => setZeroRetention(e.target.checked)}
                      className="h-4 w-4 accent-emerald-500"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 p-2.5 text-xs cursor-pointer">
                    <span className="text-zinc-200 font-medium">Filtrage DLP (Anti-fuite PII)</span>
                    <input
                      type="checkbox"
                      checked={dlpScrubbing}
                      onChange={(e) => setDlpScrubbing(e.target.checked)}
                      className="h-4 w-4 accent-cyan-500"
                    />
                  </label>
                  <div className="rounded-xl border border-white/10 bg-black/30 p-2.5 space-y-1">
                    <label className="block text-[11px] text-zinc-400">Budget Quotidien IA (€/jour)</label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={dailyBudgetEur}
                      onChange={(e) => setDailyBudgetEur(Number(e.target.value))}
                      className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-1 text-xs text-white font-mono"
                    />
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/30 p-2.5 space-y-1">
                    <label className="block text-[11px] text-zinc-400">Plafond Mensuel (€/mois)</label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={monthlyBudgetEur}
                      onChange={(e) => setMonthlyBudgetEur(Number(e.target.value))}
                      className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-1 text-xs text-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-zinc-400">Cloudflare Account ID (Images)</label>
                    <a href={CLOUDFLARE_ACCOUNT_ID_HELP_URL} target="_blank" rel="noreferrer" className="block text-[10px] text-cyan-300 hover:underline">Où trouver l’Account ID ?</a>
                    <input
                      type="text"
                      value={cloudflareAccountId}
                      onChange={(e) => setCloudflareAccountId(e.target.value)}
                      placeholder="Optionnel..."
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-white font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-zinc-400">Cloudflare API Token (Images)</label>
                    <a href={providerKeyUrl('cloudflare')} target="_blank" rel="noreferrer" className="block text-[10px] text-cyan-300 hover:underline">Créer le jeton (permission Workers AI)</a>
                    <input
                      type="password"
                      value={cloudflareApiToken}
                      onChange={(e) => setCloudflareApiToken(e.target.value)}
                      placeholder="Optionnel..."
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-white font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-zinc-400">Clé API fal.ai (Vidéo Kling)</label>
                    <a href={providerKeyUrl('fal')} target="_blank" rel="noreferrer" className="block text-[10px] text-cyan-300 hover:underline">Obtenir la clé fal.ai</a>
                    <input
                      type="password"
                      value={falApiKey}
                      onChange={(e) => setFalApiKey(e.target.value)}
                      placeholder="Optionnel..."
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-white font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Cloud Firestore Sessions Isolation & Diagnostic */}
              <div className="p-4 rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-cyan-950/20 via-black/40 to-violet-950/20 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
                      <Cloud className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-white">Sessions Cloud Firestore</h4>
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.2 text-[9px] font-bold text-emerald-300">
                          Isolé & Privé
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Chaque session et clé API est hermétiquement chiffrée et isolée par compte
                      </p>
                    </div>
                  </div>
                  {onOpenCloudDiagnostic && (
                    <button
                      onClick={() => {
                        onClose();
                        onOpenCloudDiagnostic();
                      }}
                      className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      <span>Tester le Cloud</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SUBSCRIPTION & BILLING */}
          {activeSettingsTab === 'subscription' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-violet-500/30 bg-violet-950/20 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-white">
                      Formule : {userSubscription?.planName || 'Cockpit Pro / Développeur'}
                    </h4>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Statut :{' '}
                      <strong className="text-emerald-400">
                        {userSubscription?.status === 'active' || isAdmin ? 'Actif & Illimité' : 'Standard'}
                      </strong>
                    </p>
                  </div>
                  {isAdmin && (
                    <span className="rounded-full bg-violet-500/20 border border-violet-500/40 px-2 py-0.5 text-[10px] font-bold text-violet-300">
                      Administrateur
                    </span>
                  )}
                </div>

                {isAdmin && onOpenAdminSubscriptions && (
                  <button
                    onClick={() => {
                      onClose();
                      onOpenAdminSubscriptions();
                    }}
                    className="mt-3 w-full rounded-xl bg-violet-600 py-2 text-xs font-bold text-white hover:bg-violet-500"
                  >
                    Ouvrir le Panneau Admin de Gestion des Abonnements
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: LEGAL & RGPD */}
          {activeSettingsTab === 'legal' && (
            <div className="space-y-3">
              <div
                onClick={() => {
                  onClose();
                  onOpenChangelog();
                }}
                className="flex items-center justify-between p-4 rounded-2xl border border-white/10 bg-white/[0.02] hover:bg-white/5 cursor-pointer transition-all"
              >
                <div className="flex items-center gap-3">
                  <History className="h-5 w-5 text-violet-400" />
                  <div>
                    <h4 className="text-xs font-bold text-white">Journal des Mises à Jour & Blog</h4>
                    <p className="text-[11px] text-zinc-400">
                      Historique des versions, nouvelles fonctionnalités et articles d'experts
                    </p>
                  </div>
                </div>
                <ExternalLink className="h-4 w-4 text-zinc-500" />
              </div>

              <div
                onClick={() => {
                  onClose();
                  onOpenLegal('cgu');
                }}
                className="flex items-center justify-between p-4 rounded-2xl border border-white/10 bg-white/[0.02] hover:bg-white/5 cursor-pointer transition-all"
              >
                <div className="flex items-center gap-3">
                  <Scale className="h-5 w-5 text-zinc-400" />
                  <div>
                    <h4 className="text-xs font-bold text-white">Conditions Générales d'Utilisation</h4>
                    <p className="text-[11px] text-zinc-400">
                      Modalités de service, responsabilité et règles de bonne conduite
                    </p>
                  </div>
                </div>
                <ExternalLink className="h-4 w-4 text-zinc-500" />
              </div>

              <div
                onClick={() => {
                  onClose();
                  onOpenLegal('privacy');
                }}
                className="flex items-center justify-between p-4 rounded-2xl border border-white/10 bg-white/[0.02] hover:bg-white/5 cursor-pointer transition-all"
              >
                <div className="flex items-center gap-3">
                  <ShieldCheck className="h-5 w-5 text-emerald-400" />
                  <div>
                    <h4 className="text-xs font-bold text-white">Politique de Confidentialité RGPD</h4>
                    <p className="text-[11px] text-zinc-400">
                      Protection des données privées, pas de revente ni entraînement tiers
                    </p>
                  </div>
                </div>
                <ExternalLink className="h-4 w-4 text-zinc-500" />
              </div>

              <div
                onClick={() => {
                  onClose();
                  onOpenLegal('deletion');
                }}
                className="flex items-center justify-between p-4 rounded-2xl border border-red-500/20 bg-red-950/10 hover:bg-red-950/20 cursor-pointer transition-all"
              >
                <div className="flex items-center gap-3">
                  <Trash2 className="h-5 w-5 text-red-400" />
                  <div>
                    <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                      Droit à l'Oubli & Suppression de Compte
                      <span className="rounded-full bg-red-500/20 px-1.5 py-0.2 text-[9px] font-bold text-red-300">
                        Art. 17
                      </span>
                    </h4>
                    <p className="text-[11px] text-zinc-400">
                      Procédure légale d'effacement intégral et coordonnées directes du DPO
                    </p>
                  </div>
                </div>
                <ExternalLink className="h-4 w-4 text-red-400" />
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="border-t border-white/10 bg-black/40 px-5 py-3 flex items-center justify-between text-xs text-zinc-400">
          <span>Cockpit Multi-IA v2.4 • Sauvegarde automatique par compte</span>
          <button
            onClick={handleCloseModal}
            className="rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 px-4 py-1.5 text-xs font-semibold text-white transition-all"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
