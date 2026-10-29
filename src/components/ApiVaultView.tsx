import React, { useState, useRef, useEffect } from 'react';
import { User } from 'firebase/auth';
import {
  Key,
  KeyRound,
  Lock,
  Unlock,
  Shield,
  ShieldCheck,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Activity,
  Download,
  Upload,
  Zap,
  Copy,
  Check,
  Edit2,
  FileJson,
  RefreshCw,
  Cloud,
  CloudCheck,
  CloudUpload,
  CloudDownload,
  Laptop,
  Smartphone,
  Loader2,
  Server,
  HardDrive,
  QrCode,
  AlertTriangle,
  Sparkles,
  Wrench,
  Terminal,
  ChevronDown,
  ChevronUp,
  Bug,
  Info,
  FileText,
} from 'lucide-react';
import { ApiKeyRecord, AIProviderId } from '../types';
import { PROVIDER_METADATA, syncLiveModelsCatalog, MASTER_MODELS_CATALOG } from '../lib/pricing';
import {
  backupToGoogleDrive,
  restoreFromGoogleDrive,
  downloadLocalEncryptedVault,
  restoreLocalEncryptedVault,
} from '../lib/googleDriveSync';
import { signInWithGoogle } from '../lib/firebase';
import { OFFICIAL_PROVIDERS } from './SettingsModal';
import {
  countServerOnlyKeys,
  findProviderKeyRecord,
  hasStoredKey,
  isOfficialProvider,
  isServerOnlyKey,
  storedKeyHint,
} from '../lib/accountState';
import { currentReauthMethod, recoverServerKeys } from '../lib/keyReveal';
import { isUserAdmin } from '../types/subscription';
import { markProviderHealth } from '../lib/providerHealth';
import { interpretKeyHealth, type KeyHealthUiState } from '../lib/keyHealthClient';
import {
  isZeroRetentionActive,
  setZeroRetentionActive,
  isDlpScrubbingActive,
  setDlpScrubbingActive,
  PROVIDER_PRIVACY_SPECS,
} from '../lib/zeroRetention';
import { providerApiBase, healKeyUrl, providerKeyUrl } from '../lib/providerUrls';

export interface DiagnosticLogEntry {
  id: string;
  timestamp: string;
  provider: string;
  providerLabel: string;
  endpoint: string;
  status: 'info' | 'success' | 'warning' | 'error';
  httpStatus?: number;
  latencyMs?: number;
  message: string;
  details?: string;
  recommendation?: string;
}

interface ApiVaultViewProps {
  apiKeys: ApiKeyRecord[];
  currentUser?: User | null;
  onSaveKey: (keyRecord: ApiKeyRecord) => void;
  onDeleteKey: (id: string) => void;
  onClearAllKeys?: () => void;
  onForceSyncCloud?: () => Promise<void>;
  onForceRestoreCloud?: () => Promise<void>;
  onImportKeys?: (importedKeys: ApiKeyRecord[], replace: boolean) => void;
  isVaultLocked: boolean;
  onToggleVaultLock: () => void;
}

export const ApiVaultView: React.FC<ApiVaultViewProps> = ({
  apiKeys,
  currentUser,
  onSaveKey,
  onDeleteKey,
  onClearAllKeys,
  onForceSyncCloud,
  onForceRestoreCloud,
  onImportKeys,
  isVaultLocked,
  onToggleVaultLock,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  
  // Add / Edit State
  const [editId, setEditId] = useState<string | null>(null);
  const [newProvider, setNewProvider] = useState<AIProviderId>('openrouter');
  const [newService, setNewService] = useState('OpenRouter');
  const [newProviderUrl, setNewProviderUrl] = useState('');
  const [newKeyValue, setNewKeyValue] = useState('');
  const [newNotes, setNewNotes] = useState('');
  
  // Import State
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importJsonText, setImportJsonText] = useState('');
  const [parsedImportKeys, setParsedImportKeys] = useState<ApiKeyRecord[] | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Visibility & Feedback State
  const [visibleKeyId, setVisibleKeyId] = useState<string | null>(null);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Google Drive & Encrypted Backup State
  const [showDriveModal, setShowDriveModal] = useState(false);
  const [driveSubTab, setDriveSubTab] = useState<'drive' | 'local'>('drive');
  const [drivePassword, setDrivePassword] = useState('');
  const [driveTokenInput, setDriveTokenInput] = useState('');
  const [isDriveBusy, setIsDriveBusy] = useState(false);
  const [driveModalMessage, setDriveModalMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const encFileInputRef = useRef<HTMLInputElement>(null);

  // OpenRouter Master Key Live State & Balance
  const [openRouterStatus, setOpenRouterStatus] = useState<{
    checked: boolean;
    loading: boolean;
    ok?: boolean;
    label?: string;
    usage?: number;
    limit?: number | null;
    isFreeTier?: boolean;
    error?: string;
  }>({ checked: false, loading: false });

  const openRouterRecord = apiKeys.find((k) => k.provider === 'openrouter' && k.key?.trim());

  useEffect(() => {
    setOpenRouterStatus({ checked: false, loading: true });
    fetch('/api/openrouter/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: openRouterRecord?.key || '' }),
    })
      .then((res) => res.json())
      .then((data) => {
        setOpenRouterStatus({
          checked: true,
          loading: false,
          ok: data.ok,
          label: data.label,
          usage: data.usage,
          limit: data.limit,
          isFreeTier: data.isFreeTier,
          error: data.error,
        });
      })
      .catch(() => {
        setOpenRouterStatus({
          checked: true,
          loading: false,
          ok: false,
          error: 'Impossible de joindre le serveur OpenRouter',
        });
      });
  }, [openRouterRecord?.key]);

  // Visible API keys
  const visibleApiKeys = apiKeys;

  const [pingResults, setPingResults] = useState<
    Record<string, { ok: boolean; latency?: number; message?: string; checking?: boolean; state?: KeyHealthUiState }>
  >({});

  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [isRestoringCloud, setIsRestoringCloud] = useState(false);
  const [isSyncingModels, setIsSyncingModels] = useState(false);
  const [syncedModelsCount, setSyncedModelsCount] = useState<number>(() => {
    const hasKeys = apiKeys.some((k) => k.key && k.key.trim().length > 5);
    if (!hasKeys) return 0;
    try {
      const stored = localStorage.getItem('cockpit_synced_models_v1');
      if (stored) return JSON.parse(stored).length;
    } catch {}
    return 0;
  });

  // Automatic background validation and auto-repair for misassigned keys
  useEffect(() => {
    // 1. Repair records where OpenRouter was falsely assigned to Anthropic
    apiKeys.forEach((k) => {
      const isOpenRouterRecord =
        k.id === 'k_openrouter' ||
        (k.service && k.service.toLowerCase().includes('openrouter')) ||
        (k.key && k.key.trim().startsWith('sk-or-'));

      if (isOpenRouterRecord && k.provider !== 'openrouter') {
        const repaired: ApiKeyRecord = {
          ...k,
          provider: 'openrouter',
          service: k.service || 'OpenRouter (Catalogue Multi-IA)',
          providerUrl: healKeyUrl('openrouter', k.providerUrl),
        };
        onSaveKey(repaired);
      }
    });

    // 2. Test active keys in background
    const testActiveKeys = async () => {
      const keysToTest = visibleApiKeys.filter((k) => {
        const raw = (k.key || '').trim();
        const hasRealKey = raw.length > 5 && !/^[\u2022\u25CF\*\.\-\s_]+$/.test(raw) && raw !== '••••••••••••';
        const hasServerFallback = k.provider === 'gemini' || k.provider === 'google' || k.provider === 'openrouter';
        return hasRealKey || hasServerFallback || isServerOnlyKey(k);
      });

      for (const k of keysToTest.slice(0, 6)) {
        if (!pingResults[k.id]) {
          handlePingTest(k);
        }
      }
    };

    const timer = setTimeout(testActiveKeys, 300);
    return () => clearTimeout(timer);
  }, [visibleApiKeys.length]);

  const handleSyncModelsCatalog = async (force: boolean = false) => {
    setIsSyncingModels(true);
    try {
      const res = await syncLiveModelsCatalog(apiKeys, force);
      if (res.success) {
        setSyncedModelsCount(res.count);
        // Check if selected model or stored fallback is obsolete
        try {
          const storedModel = localStorage.getItem('orchestrator_selected_model') || '';
          if (storedModel && storedModel !== 'auto' && storedModel !== 'smart-auto') {
            const exists = res.models.some((m) => m.id === storedModel);
            if (!exists) {
              // Automatic switch to a supported default (e.g. Gemini 2.5 flash or Groq 70b)
              const fallback = storedModel.startsWith('groq/')
                ? 'groq/openai/gpt-oss-120b'
                : 'gemini-3.5-flash';
              localStorage.setItem('orchestrator_selected_model', fallback);
              window.dispatchEvent(new CustomEvent('cockpit-model-switched', { detail: { from: storedModel, to: fallback } }));
              showToast(`ℹ️ Le modèle ${storedModel} n'est plus actif. Bascule automatique vers ${fallback}`);
            }
          }
        } catch {}

        if (force) {
          showToast(
            res.count > 0
              ? `✨ ${res.count} modèles actualisés en direct depuis toutes les API indépendantes !`
              : 'ℹ️ 0 modèle actif. Ajoutez vos clés API (ex: Groq gratuit, Gemini, OpenRouter) pour charger les modèles.'
          );
        }
      }
    } catch (err: any) {
      console.warn('Sync models error:', err);
    } finally {
      setIsSyncingModels(false);
    }
  };

  // Bouclier Zéro Rétention & Confidentialité Maximale
  const [zeroRetentionEnabled, setZeroRetentionEnabled] = useState(isZeroRetentionActive);
  const [dlpScrubbingEnabled, setDlpScrubbingEnabled] = useState(isDlpScrubbingActive);
  const [showPrivacyDetails, setShowPrivacyDetails] = useState(false);

  const handleToggleZeroRetention = () => {
    const nextVal = !zeroRetentionEnabled;
    setZeroRetentionEnabled(nextVal);
    setZeroRetentionActive(nextVal);
    showToast(
      nextVal
        ? '🛡️ Bouclier Zéro Rétention Activé : opt-out strict et non-persistance forcés sur toutes les API'
        : '⚠️ Zéro Rétention désactivé'
    );
  };

  const handleToggleDlpScrubbing = () => {
    const nextVal = !dlpScrubbingEnabled;
    setDlpScrubbingEnabled(nextVal);
    setDlpScrubbingActive(nextVal);
    showToast(
      nextVal
        ? '🔒 Masquage automatique DLP activé : clés d’API et données sensibles masquées dans les prompts'
        : '⚠️ Masquage DLP désactivé'
    );
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleManualCloudSync = async () => {
    if (!currentUser) {
      showToast('⚠️ Vous devez être connecté pour sauvegarder vos clés dans le Cloud.');
      return;
    }
    if (!onForceSyncCloud) return;
    try {
      setIsSyncingCloud(true);
      await onForceSyncCloud();
      showToast('☁️ Vos clés API sont synchronisées avec succès sur votre compte Cloud !');
    } catch (err: any) {
      console.error(err);
      showToast('❌ Erreur lors de la synchronisation cloud: ' + (err.message || 'Erreur réseau'));
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleManualCloudRestore = async () => {
    if (!currentUser) {
      showToast('⚠️ Vous devez être connecté pour restaurer vos clés depuis le Cloud.');
      return;
    }
    if (!onForceRestoreCloud) return;
    try {
      setIsRestoringCloud(true);
      await onForceRestoreCloud();
      showToast('☁️ Vos clés API ont été restaurées avec succès depuis votre compte Cloud !');
    } catch (err: any) {
      console.error(err);
      showToast('❌ Erreur lors de la restauration cloud: ' + (err.message || 'Erreur réseau'));
    } finally {
      setIsRestoringCloud(false);
    }
  };

  // Clés connues du seul serveur (nouvel appareil, cache vidé) : utilisables par l'IA, mais pas lisibles ici.
  const serverOnlyCount = countServerOnlyKeys(apiKeys);
  const [isRecoveringKeys, setIsRecoveringKeys] = useState(false);
  const [recoverMessage, setRecoverMessage] = useState<string | null>(null);
  const [recoverNeedsPassword, setRecoverNeedsPassword] = useState(false);
  const [recoverPassword, setRecoverPassword] = useState('');

  /**
   * Récupère les clés du serveur (ré-authentification récente ≤ 5 min si besoin) et les fusionne dans le coffre local.
   * Renvoie la liste complète, ou null si une clé reste illisible (on n'exporte alors JAMAIS une liste vide à son insu).
   */
  const recoverKeysFromServer = async (): Promise<ApiKeyRecord[] | null> => {
    if (!currentUser) {
      setRecoverMessage('Connectez-vous à votre compte pour récupérer vos clés.');
      return null;
    }
    setIsRecoveringKeys(true);
    setRecoverMessage(null);
    try {
      const result = await recoverServerKeys(currentUser.uid, apiKeys, { password: recoverPassword || undefined });
      if (result.ok === false) {
        setRecoverNeedsPassword(result.reason === 'password_required' || (result.reason === 'reauth_failed' && currentReauthMethod() === 'password'));
        setRecoverMessage(result.message);
        return null;
      }
      setRecoverNeedsPassword(false);
      setRecoverPassword('');
      if (result.recovered > 0 && onImportKeys) onImportKeys(result.apiKeys, false);
      setRecoverMessage(result.recovered > 0 ? `✅ ${result.recovered} clé(s) récupérée(s) depuis votre coffre.` : null);
      return result.apiKeys;
    } finally {
      setIsRecoveringKeys(false);
    }
  };

  /** Garde commune à l'export JSON, à l'archive .enc et à Google Drive : jamais de sauvegarde silencieusement vide. */
  const keysForBackup = async (): Promise<ApiKeyRecord[] | null> => {
    if (countServerOnlyKeys(apiKeys) === 0) return apiKeys;
    const full = await recoverKeysFromServer();
    if (!full || countServerOnlyKeys(full) > 0) {
      showToast('⚠️ Sauvegarde annulée : certaines clés ne sont connues que du serveur. Utilisez « Récupérer mes clés » (reconnexion rapide), puis recommencez.');
      return null;
    }
    return full;
  };

  const handleBackupToGoogleDrive = async () => {
    if (!drivePassword.trim() || drivePassword.length < 6) {
      setDriveModalMessage({ type: 'error', text: 'Veuillez saisir un mot de passe de chiffrement d\'au moins 6 caractères.' });
      return;
    }
    const token = driveTokenInput.trim() || (typeof window !== 'undefined' ? sessionStorage.getItem('google_drive_access_token') || '' : '');
    if (!token) {
      setDriveModalMessage({
        type: 'error',
        text: 'Jeton d\'accès Google requis. Connectez-vous avec votre compte Google ou renseignez un token OAuth Google Drive.',
      });
      return;
    }

    setIsDriveBusy(true);
    setDriveModalMessage(null);
    try {
      const backupKeys = await keysForBackup();
      if (!backupKeys) {
        setDriveModalMessage({ type: 'error', text: 'Sauvegarde annulée : récupérez d’abord vos clés (reconnexion rapide), pour ne pas enregistrer une archive incomplète.' });
        return;
      }
      await backupToGoogleDrive(token, backupKeys, drivePassword.trim());
      setDriveModalMessage({
        type: 'success',
        text: 'Coffre sauvegardé et chiffré sur Google Drive avec succès ! (Fichier: nexus_private_api_vault.enc)',
      });
      showToast('☁️ Coffre sauvegardé sur Google Drive !');
    } catch (err: any) {
      setDriveModalMessage({ type: 'error', text: err.message || 'Erreur lors de la sauvegarde Google Drive.' });
    } finally {
      setIsDriveBusy(false);
    }
  };

  const handleRestoreFromGoogleDrive = async () => {
    if (!drivePassword.trim()) {
      setDriveModalMessage({ type: 'error', text: 'Veuillez saisir votre mot de passe de déchiffrement.' });
      return;
    }
    const token = driveTokenInput.trim() || (typeof window !== 'undefined' ? sessionStorage.getItem('google_drive_access_token') || '' : '');
    if (!token) {
      setDriveModalMessage({
        type: 'error',
        text: 'Jeton d\'accès Google requis. Connectez-vous avec votre compte Google ou renseignez un token OAuth Google Drive.',
      });
      return;
    }

    setIsDriveBusy(true);
    setDriveModalMessage(null);
    try {
      const res = await restoreFromGoogleDrive(token, drivePassword.trim());
      if (res.apiKeys && Array.isArray(res.apiKeys) && onImportKeys) {
        onImportKeys(res.apiKeys, false);
      }
      setDriveModalMessage({
        type: 'success',
        text: `Restauration réussie depuis Google Drive (${res.apiKeys.length} clés restaurées) !`,
      });
      showToast('✨ Clés restaurées depuis Google Drive avec succès !');
    } catch (err: any) {
      setDriveModalMessage({ type: 'error', text: err.message || 'Erreur lors de la restauration Google Drive.' });
    } finally {
      setIsDriveBusy(false);
    }
  };

  const handleLocalEncryptedDownload = async () => {
    if (!drivePassword.trim() || drivePassword.length < 6) {
      setDriveModalMessage({ type: 'error', text: 'Veuillez saisir un mot de passe de chiffrement d\'au moins 6 caractères.' });
      return;
    }
    setIsDriveBusy(true);
    setDriveModalMessage(null);
    try {
      const backupKeys = await keysForBackup();
      if (!backupKeys) {
        setDriveModalMessage({ type: 'error', text: 'Sauvegarde annulée : récupérez d’abord vos clés (reconnexion rapide), pour ne pas télécharger une archive incomplète.' });
        return;
      }
      await downloadLocalEncryptedVault(backupKeys, drivePassword.trim());
      setDriveModalMessage({ type: 'success', text: 'Fichier chiffré .enc téléchargé sur votre appareil !' });
      showToast('💾 Fichier de sauvegarde chiffré téléchargé');
    } catch (err: any) {
      setDriveModalMessage({ type: 'error', text: err.message || 'Erreur lors du chiffrement.' });
    } finally {
      setIsDriveBusy(false);
    }
  };

  const handleLocalEncryptedUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!drivePassword.trim()) {
      setDriveModalMessage({ type: 'error', text: 'Veuillez d\'abord saisir votre mot de passe de déchiffrement.' });
      return;
    }
    setIsDriveBusy(true);
    setDriveModalMessage(null);
    try {
      const restored = await restoreLocalEncryptedVault(file, drivePassword.trim());
      if (restored && Array.isArray(restored) && onImportKeys) {
        onImportKeys(restored, false);
      }
      setDriveModalMessage({ type: 'success', text: `Restauration réussie (${restored.length} clés importées) !` });
      showToast('✨ Clés déchiffrées et importées avec succès !');
    } catch (err: any) {
      setDriveModalMessage({ type: 'error', text: err.message || 'Mot de passe incorrect ou fichier altéré.' });
    } finally {
      setIsDriveBusy(false);
      if (encFileInputRef.current) encFileInputRef.current.value = '';
    }
  };

  // Robust Provider Normalization Helper
  const normalizeProviderId = (provOrService?: string, keyVal: string = ''): AIProviderId => {
    const p = (provOrService || '').toLowerCase().trim();
    const k = (keyVal || '').trim();

    // 1. Key patterns (highest priority for unambiguous tokens)
    if (/^sk-or-/i.test(k)) return 'openrouter';
    if (/^sk-ant-/i.test(k)) return 'anthropic';
    if (/^sk-proj-/i.test(k)) return 'openai';
    if (/^gsk_/i.test(k)) return 'groq';
    if (/^(AIza|AQ\.)/i.test(k)) return 'gemini';
    if (/^ZNC/i.test(k)) return 'mistral';
    if (/^agn_/i.test(k)) return 'agnes';

    // 2. Service & provider keyword matching
    if (p === 'openrouter' || p.includes('openrouter')) return 'openrouter';
    if (p === 'gemini' || p === 'google' || p.includes('gemini') || p.includes('google')) return 'gemini';
    if (p === 'anthropic' || p.includes('anthropic') || (p.includes('claude') && !p.includes('openrouter'))) return 'anthropic';
    if (p === 'openai' || p.includes('openai') || (p.includes('chatgpt') && !p.includes('openrouter'))) return 'openai';
    if (p === 'deepseek' || (p.includes('deepseek') && !p.includes('openrouter'))) return 'deepseek';
    if (p === 'qwen' || p.includes('qwen') || p.includes('dashscope') || p.includes('alibaba')) return 'qwen';
    if (p === 'agnes' || p.includes('agnes')) return 'agnes';
    if (p === 'groq' || p.includes('groq')) return 'groq';
    if (p === 'mistral' || p.includes('mistral') || p.includes('codestral')) return 'mistral';
    if (p === 'venice' || p.includes('venice')) return 'venice';
    if (p === 'pollinations' || p.includes('pollinations')) return 'pollinations';
    if (p === 'krea' || p.includes('krea')) return 'krea';
    if (p === 'minimax' || p.includes('minimax')) return 'minimax';

    return 'openrouter';
  };

  const detectKeyMismatch = (provider: string, key: string, service?: string): { message: string; targetProvider?: AIProviderId } | null => {
    const k = (key || '').trim();
    const prov = (provider || '').toLowerCase();
    if (!k || k.length < 8) return null;

    // Gemini key in other provider (e.g., in Qwen)
    if (prov !== 'gemini' && prov !== 'google' && /^(AIza|AQ\.)/i.test(k)) {
      return {
        message: 'Clé Google Gemini détectée (AQ... / AIza...). Cette clé appartient à Google AI Studio.',
        targetProvider: 'gemini',
      };
    }
    // Groq key elsewhere
    if (prov !== 'groq' && /^gsk_/i.test(k)) {
      return {
        message: 'Clé Groq Cloud détectée (gsk_...).',
        targetProvider: 'groq',
      };
    }
    // Anthropic key elsewhere
    if (prov !== 'anthropic' && /^sk-ant-/i.test(k)) {
      return {
        message: 'Clé Anthropic Claude détectée (sk-ant-...).',
        targetProvider: 'anthropic',
      };
    }
    // OpenAI key elsewhere
    if (prov !== 'openai' && /^sk-proj-/i.test(k)) {
      return {
        message: 'Clé OpenAI détectée (sk-proj-...).',
        targetProvider: 'openai',
      };
    }
    // OpenRouter key elsewhere
    if (prov !== 'openrouter' && /^sk-or-/i.test(k)) {
      return {
        message: 'Clé OpenRouter détectée (sk-or-...).',
        targetProvider: 'openrouter',
      };
    }
    // Agnes AI key elsewhere
    if (prov !== 'agnes' && /^agn_/i.test(k)) {
      return {
        message: 'Clé Agnes AI détectée (agn_...).',
        targetProvider: 'agnes',
      };
    }

    return null;
  };

  const handleReassignProvider = (record: ApiKeyRecord, targetProv: AIProviderId) => {
    const meta = PROVIDER_METADATA[targetProv];
    const updated: ApiKeyRecord = {
      ...record,
      provider: targetProv,
      service: meta?.label || record.service,
      providerUrl: meta?.keyUrl || record.providerUrl,
    };
    onSaveKey(updated);
    showToast(`✅ Clé réassignée avec succès à ${meta?.label || targetProv}`);
  };

  const handleCleanAndRepair = () => {
    let fixedCount = 0;
    const providerMap = new Map<string, ApiKeyRecord>();

    // Sort: items with actual key values take priority over empty templates
    const sorted = [...apiKeys].sort((a, b) => (b.key?.trim() ? 1 : 0) - (a.key?.trim() ? 1 : 0));

    const cleaned: ApiKeyRecord[] = [];

    for (const item of sorted) {
      const normalizedProv = normalizeProviderId(item.provider || item.service, item.key);
      if (normalizedProv !== item.provider) {
        fixedCount++;
      }

      const meta = PROVIDER_METADATA[normalizedProv];
      const normalizedRecord: ApiKeyRecord = {
        ...item,
        provider: normalizedProv,
        service: item.service || meta?.label || normalizedProv.toUpperCase(),
        providerUrl: item.providerUrl || meta?.keyUrl || '',
      };

      // Deduplicate key by provider
      const dedupeKey = normalizedProv;
      if (!providerMap.has(dedupeKey)) {
        providerMap.set(dedupeKey, normalizedRecord);
        cleaned.push(normalizedRecord);
      } else {
        const existing = providerMap.get(dedupeKey)!;
        // If current one has a key and existing one doesn't, swap
        if (normalizedRecord.key?.trim() && !existing.key?.trim()) {
          const idx = cleaned.findIndex((k) => k.id === existing.id);
          if (idx !== -1) {
            cleaned[idx] = normalizedRecord;
            providerMap.set(dedupeKey, normalizedRecord);
            fixedCount++;
          }
        } else {
          fixedCount++;
        }
      }
    }

    if (onImportKeys) {
      onImportKeys(cleaned, true);
    } else {
      cleaned.forEach((k) => onSaveKey(k));
    }

    showToast(`✨ Maintenance terminée : ${fixedCount} clé(s) réparée(s) et doublons fusionnés avec succès !`);
  };

  // Diagnostic Module & Real-time Console State
  const [showDiagnosticModule, setShowDiagnosticModule] = useState<boolean>(true);
  const [diagnosticLogs, setDiagnosticLogs] = useState<DiagnosticLogEntry[]>([]);
  const [diagnosticFilter, setDiagnosticFilter] = useState<'all' | 'success' | 'warning' | 'error'>('all');
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [copiedDiagReport, setCopiedDiagReport] = useState(false);

  const runFullApiDiagnostic = async () => {
    setIsDiagnosing(true);
    setDiagnosticLogs([]);
    const nowStr = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    const addLog = (entry: Omit<DiagnosticLogEntry, 'id' | 'timestamp'>) => {
      const fullEntry: DiagnosticLogEntry = {
        ...entry,
        id: `diag_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        timestamp: nowStr(),
      };
      setDiagnosticLogs((prev) => [...prev, fullEntry]);
    };

    addLog({
      provider: 'system',
      providerLabel: 'Moteur de Diagnostic API',
      endpoint: '/api/health',
      status: 'info',
      message: '🚀 Lancement du diagnostic système & analyse de la connectivité aux endpoints...',
      details: `${visibleApiKeys.length} clé(s) configurée(s) dans le coffre.`,
    });

    let successCount = 0;
    let warningCount = 0;
    let errorCount = 0;

    // 1. Backend Server Check
    try {
      const t0 = Date.now();
      const res = await fetch('/api/health');
      const latencyMs = Date.now() - t0;
      if (res.ok) {
        successCount++;
        addLog({
          provider: 'system',
          providerLabel: 'Serveur Express Local',
          endpoint: '/api/health',
          status: 'success',
          httpStatus: res.status,
          latencyMs,
          message: 'Serveur backend en ligne et prêt à traiter les requêtes',
          details: `HTTP 200 OK (${latencyMs}ms)`,
        });
      } else {
        errorCount++;
        addLog({
          provider: 'system',
          providerLabel: 'Serveur Express Local',
          endpoint: '/api/health',
          status: 'error',
          httpStatus: res.status,
          latencyMs,
          message: `Réponse anormale du serveur backend (HTTP ${res.status})`,
          recommendation: 'Assurez-vous que le serveur Node.js est bien démarré sur le port 3000.',
        });
      }
    } catch (err: any) {
      errorCount++;
      addLog({
        provider: 'system',
        providerLabel: 'Serveur Express Local',
        endpoint: '/api/health',
        status: 'error',
        message: 'Serveur backend injoignable',
        details: err?.message || 'Erreur de connexion HTTP',
        recommendation: 'Assurez-vous que l’application Node.js (server.ts) s’exécute correctement.',
      });
    }

    // 2. Providers Test
    const targetProviders = visibleApiKeys.length > 0
      ? visibleApiKeys.map((rec) => {
          const norm = normalizeProviderId(rec.provider, rec.key);
          return {
            id: rec.id,
            providerId: norm,
            label: rec.service || PROVIDER_METADATA[norm]?.label || norm.toUpperCase(),
            key: rec.key || '',
          };
        })
      : [
          { id: 'openrouter', providerId: 'openrouter', label: 'OpenRouter (Catalogue Multi-IA)', key: '' },
          { id: 'gemini', providerId: 'gemini', label: 'Google Gemini (Serveur ou Clé Perso)', key: '' },
          { id: 'mistral', providerId: 'mistral', label: 'Mistral AI (Large & Codestral)', key: '' },
          { id: 'groq', providerId: 'groq', label: 'Groq Cloud (GPT-OSS 120B & Qwen3.8 27B)', key: '' },
          { id: 'agnes', providerId: 'agnes', label: 'Agnes AI (Agent Intelligent & Multimodal)', key: '' },
        ];

    for (const item of targetProviders) {
      const pId = item.providerId;
      const label = item.label;
      const key = item.key;

      let epName = '/api/health/provider';
      if (pId === 'openrouter') epName = `${providerApiBase('openrouter')}/auth/key`;
      else if (pId === 'gemini') epName = `${providerApiBase('gemini')}/models`;
      else if (pId === 'groq') epName = `${providerApiBase('groq')}/models`;
      else if (pId === 'mistral') epName = `${providerApiBase('mistral')}/models`;
      else if (pId === 'agnes') epName = `${providerApiBase('agnes')}/models`;

      addLog({
        provider: pId,
        providerLabel: label,
        endpoint: epName,
        status: 'info',
        message: `Analyse du point d'accès pour ${label}...`,
      });

      try {
        const t0 = Date.now();
        const res = await fetch('/api/health/provider', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(currentUser?.email ? { 'x-user-email': currentUser.email } : {}),
          },
          body: JSON.stringify({
            provider: pId,
            apiKey: key,
          }),
        });

        const latencyMs = Date.now() - t0;
        const data = await res.json().catch(() => null);
        const verdict = interpretKeyHealth({ httpStatus: res.status, data, measuredMs: latencyMs });

        if (res.ok && verdict.state === 'valid') {
          successCount++;
          let msg = data.message || 'Authentification & endpoint validés';
          if (data.remainingCredits !== undefined && data.remainingCredits !== null) {
            msg += ` • Solde crédits : $${Number(data.remainingCredits).toFixed(2)}`;
          }
          addLog({
            provider: pId,
            providerLabel: label,
            endpoint: epName,
            status: 'success',
            httpStatus: res.status,
            latencyMs,
            message: msg,
            details: `Statut HTTP ${res.status} OK • Latence réseau : ${latencyMs}ms`,
          });

          setPingResults((prev) => ({
            ...prev,
            [item.id]: { ok: true, latency: latencyMs, message: msg, checking: false },
          }));
        } else {
          const errMsg = verdict.message;
          const isWarning = verdict.state !== 'rejected' || res.status === 402 || errMsg.includes('402') || errMsg.includes('credit') || errMsg.includes('Quota');

          if (isWarning) warningCount++;
          else errorCount++;

          let recommendation = '';
          if (verdict.state === 'not_tested') {
            recommendation = 'Ce n’est pas la clé qui est en cause : le test n’a pas atteint le fournisseur. Rechargez la page, reconnectez-vous si besoin, puis relancez le diagnostic ; vérifiez aussi /api/health.';
          } else if (verdict.state === 'no_balance') {
            recommendation = 'La clé est valide mais son solde est insuffisant. Rechargez-la, ou utilisez DeepSeek / Kimi via OpenRouter avec une clé OpenRouter (https://openrouter.ai/credits).';
          } else if (verdict.state === 'masked') {
            recommendation = 'Ressaisissez la clé dans le Coffre : la valeur enregistrée est un masque d’affichage.';
          } else if (pId === 'gemini') {
            recommendation = 'Obtenez une clé sur https://aistudio.google.com/apikey et assurez-vous qu’elle commence par AIzaSy...';
          } else if (pId === 'openrouter') {
            if (res.status === 402 || errMsg.includes('402')) {
              recommendation = 'OpenRouter exige désormais un solde supérieur à 0$ pour traiter les requêtes. Rechargez votre compte sur https://openrouter.ai/credits ou utilisez Groq GPT-OSS qui est 100% gratuit.';
            } else {
              recommendation = 'Générez votre clé sur https://openrouter.ai/keys et mettez à jour votre coffre.';
            }
          } else if (pId === 'groq') {
            recommendation = 'Obtenez votre clé gratuite sur https://console.groq.com/keys.';
          } else if (pId === 'mistral') {
            recommendation = 'Générez votre clé sur https://console.mistral.ai/api-keys.';
          } else if (pId === 'anthropic') {
            recommendation = 'Vérifiez votre clé sur https://platform.claude.com/settings/keys.';
          } else if (pId === 'openai') {
            recommendation = 'Vérifiez votre clé et vos crédits sur https://platform.openai.com/api-keys.';
          } else {
            recommendation = `Vérifiez les paramètres et la clé d’accès pour ${label}.`;
          }

          addLog({
            provider: pId,
            providerLabel: label,
            endpoint: epName,
            status: isWarning ? 'warning' : 'error',
            httpStatus: res.status,
            latencyMs,
            message: errMsg,
            details: `Erreur serveur HTTP ${res.status} : ${errMsg}`,
            recommendation,
          });

          setPingResults((prev) => ({
            ...prev,
            [item.id]: { ok: false, latency: verdict.latency, message: errMsg, state: verdict.state, checking: false },
          }));
        }
      } catch (err: any) {
        errorCount++;
        const netErr = err?.message || 'Erreur réseau ou timeout lors de la tentative de connexion';
        addLog({
          provider: pId,
          providerLabel: label,
          endpoint: epName,
          status: 'error',
          message: `Injoignable : ${netErr}`,
          details: 'Impossible d’établir la poignée de main HTTP.',
          recommendation: 'Vérifiez votre connexion Internet ou qu’aucun pare-feu / VPN ne bloque les requêtes sortantes.',
        });
      }
    }

    // 3. Discovery catalog check
    try {
      const syncRes = await syncLiveModelsCatalog(apiKeys, false);
      addLog({
        provider: 'system',
        providerLabel: 'Catalogue Modèles Live',
        endpoint: '/api/models/live-catalog',
        status: 'success',
        message: `Catalogue dynamique synchronisé : ${syncRes.count} modèle(s) fonctionnel(s) prêt(s) à l’emploi`,
      });
      setSyncedModelsCount(syncRes.count);
    } catch {}

    addLog({
      provider: 'system',
      providerLabel: 'Synthèse Diagnostic',
      endpoint: 'Terminé',
      status: errorCount > 0 ? (successCount > 0 ? 'warning' : 'error') : 'success',
      message: `Diagnostic achevé : ${successCount} valide(s), ${warningCount} avertissement(s), ${errorCount} échec(s)`,
    });

    setIsDiagnosing(false);
  };

  const handleCopyDiagnosticReport = () => {
    if (diagnosticLogs.length === 0) return;
    const lines = diagnosticLogs.map(
      (l) => `[${l.timestamp}] [${l.status.toUpperCase()}] ${l.providerLabel} (${l.endpoint}) : ${l.message}` + (l.recommendation ? ` -> Conseil : ${l.recommendation}` : '')
    );
    const text = `=== RAPPORT DE DIAGNOSTIC API COCKPIT IA ===\nDate: ${new Date().toLocaleString('fr-FR')}\n\n` + lines.join('\n');
    navigator.clipboard.writeText(text);
    setCopiedDiagReport(true);
    setTimeout(() => setCopiedDiagReport(false), 2000);
    showToast('📋 Rapport de diagnostic copié dans le presse-papier !');
  };

  const handleDiagnoseAll = async () => {
    showToast('⚡ Diagnostic en cours pour tous les fournisseurs & actualisation des modèles...');
    await runFullApiDiagnostic();
    showToast('✅ Diagnostic & actualisation des modèles terminés avec succès');
  };

  const handleOpenAdd = () => {
    setEditId(null);
    setNewProvider('openrouter');
    setNewService('OpenRouter');
    setNewProviderUrl(PROVIDER_METADATA['openrouter']?.keyUrl || '');
    setNewKeyValue('');
    setNewNotes('');
    setShowAddModal(true);
  };

  const handleOpenProviderAdd = (providerId: AIProviderId) => {
    const existing = findProviderKeyRecord(apiKeys, providerId);
    if (existing) {
      handleOpenEdit(existing);
      return;
    }
    const official = OFFICIAL_PROVIDERS.find((p) => p.id === providerId);
    const meta = PROVIDER_METADATA[providerId];
    setEditId(null);
    setNewProvider(providerId);
    setNewService(official?.name || meta?.label || providerId);
    setNewProviderUrl(official?.keyUrl || meta?.keyUrl || '');
    setNewKeyValue('');
    setNewNotes(official?.tagline || meta?.hint || '');
    setShowAddModal(true);
  };

  const handleOpenEdit = (record: ApiKeyRecord) => {
    setEditId(record.id);
    const prov = normalizeProviderId(record.provider, record.key);
    setNewProvider(prov);
    setNewService(record.service || PROVIDER_METADATA[prov]?.label || 'Clé API');
    setNewProviderUrl(record.providerUrl || PROVIDER_METADATA[prov]?.keyUrl || '');
    setNewKeyValue(record.key || '');
    setNewNotes(record.notes || '');
    setShowEditModal(true);
  };

  const cleanInputKey = (val: string): string => {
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

  const handleSaveModal = () => {
    const sanitizedKey = cleanInputKey(newKeyValue);
    const canonicalId = isOfficialProvider(newProvider) ? `k_${newProvider}` : editId || `k_${Date.now()}`;

    const record: ApiKeyRecord = {
      id: canonicalId,
      provider: newProvider,
      service: newService || PROVIDER_METADATA[newProvider]?.label || 'API Key',
      providerUrl: newProviderUrl.trim() || PROVIDER_METADATA[newProvider]?.keyUrl || undefined,
      key: sanitizedKey,
      notes: newNotes.trim() || undefined,
      date: new Date().toLocaleDateString('fr-FR'),
    };

    onSaveKey(record);
    setShowAddModal(false);
    setShowEditModal(false);
    showToast(`✅ Clé "${record.service}" enregistrée avec succès`);
  };

  // EXPORT KEYS TO JSON
  const handleExportKeys = async () => {
    try {
      const keysToExport = await keysForBackup();
      if (!keysToExport) return;
      const cleanExport = keysToExport.map((k) => ({
        id: k.id,
        service: k.service || PROVIDER_METADATA[k.provider as AIProviderId]?.label || k.provider,
        providerUrl: k.providerUrl || PROVIDER_METADATA[k.provider as AIProviderId]?.keyUrl || '',
        key: k.key || '',
        notes: k.notes || '',
        date: k.date || new Date().toLocaleDateString('fr-FR'),
        provider: k.provider,
      }));

      const jsonStr = JSON.stringify(cleanExport, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const filename = `cockpit-api-keys-${new Date().toISOString().slice(0, 10)}.json`;
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(url);
        a.remove();
      }, 100);

      showToast(`⬇ Fichier ${filename} exporté avec succès (${cleanExport.length} clés)`);
    } catch {
      showToast('❌ Erreur lors de l’export des clés');
    }
  };

  // COPY ALL KEYS JSON
  const handleCopyAllJson = async () => {
    const keysToCopy = await keysForBackup();
    if (!keysToCopy) return;
    const cleanExport = keysToCopy.map((k) => ({
      id: k.id,
      service: k.service,
      providerUrl: k.providerUrl || PROVIDER_METADATA[k.provider as AIProviderId]?.keyUrl || '',
      key: k.key,
      notes: k.notes || '',
      date: k.date,
      provider: k.provider,
    }));
    navigator.clipboard.writeText(JSON.stringify(cleanExport, null, 2));
    showToast('📋 JSON copié dans le presse-papier !');
  };

  // PARSE IMPORTED JSON CONTENT
  const parseJsonData = (rawText: string): ApiKeyRecord[] => {
    const parsed = JSON.parse(rawText);
    const list = Array.isArray(parsed) ? parsed : [parsed];

    return list.map((item: any, idx: number) => {
      const keyVal = String(item.key || item.apiKey || item.token || '').trim();
      const rawProv = String(item.provider || item.service || '');
      const rawNotes = String(item.notes || item.desc || '');
      const finalProv = normalizeProviderId(rawProv, keyVal);

      return {
        id: item.id || `k_import_${Date.now()}_${idx}`,
        provider: finalProv,
        service:
          item.service ||
          PROVIDER_METADATA[finalProv]?.label ||
          finalProv.toUpperCase(),
        providerUrl: item.providerUrl || item.url || item.keyUrl || PROVIDER_METADATA[finalProv]?.keyUrl || '',
        key: keyVal,
        notes: rawNotes,
        date: item.date || new Date().toLocaleDateString('fr-FR'),
      };
    });
  };

  // HANDLE FILE INPUT
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = ev.target?.result as string;
        setImportJsonText(text);
        const keys = parseJsonData(text);
        setParsedImportKeys(keys);
        setImportError(null);
      } catch (err: any) {
        setImportError(`Format JSON invalide : ${err.message}`);
        setParsedImportKeys(null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // HANDLE TEXTAREA PASTE
  const handleTextareaChange = (text: string) => {
    setImportJsonText(text);
    if (!text.trim()) {
      setParsedImportKeys(null);
      setImportError(null);
      return;
    }
    try {
      const keys = parseJsonData(text);
      setParsedImportKeys(keys);
      setImportError(null);
    } catch (err: any) {
      setImportError(`Format JSON invalide : ${err.message}`);
      setParsedImportKeys(null);
    }
  };

  // APPLY IMPORT
  const handleConfirmImport = () => {
    if (!parsedImportKeys || parsedImportKeys.length === 0) return;

    if (onImportKeys) {
      onImportKeys(parsedImportKeys, importMode === 'replace');
    } else {
      // Fallback: save one by one
      parsedImportKeys.forEach((k) => onSaveKey(k));
    }

    setShowImportModal(false);
    setImportJsonText('');
    setParsedImportKeys(null);
    showToast(
      `🎉 ${parsedImportKeys.length} clé(s) API importée(s) avec succès (${
        importMode === 'replace' ? 'Remplacement complet' : 'Fusion'
      }) !`
    );
  };

  // COPY SINGLE KEY
  const handleCopySingleKey = (key: string, id: string) => {
    navigator.clipboard.writeText(key);
    setCopiedKeyId(id);
    setTimeout(() => setCopiedKeyId(null), 2000);
    showToast('📋 Clé API copiée dans le presse-papier !');
  };

  const handlePingTest = async (record: ApiKeyRecord) => {
    setPingResults((prev) => ({
      ...prev,
      [record.id]: { ok: false, checking: true },
    }));

    try {
      const effectiveProvider = normalizeProviderId(record.provider, record.key);
      const rawKey = (record.key || '').trim();
      const isMaskedOnly = /^[\u2022\u25CF\*\.\-\s_]+$/.test(rawKey) || rawKey === '••••••••••••';
      const cleanKey = isMaskedOnly ? '' : rawKey;

      const t0 = Date.now();
      const res = await fetch('/api/health/provider', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(currentUser?.email ? { 'x-user-email': currentUser.email } : {}),
        },
        body: JSON.stringify({
          provider: effectiveProvider,
          apiKey: cleanKey,
        }),
      });

      const data = await res.json().catch(() => null);
      const verdict = interpretKeyHealth({ httpStatus: res.status, data, measuredMs: Date.now() - t0 });

      setPingResults((prev) => ({
        ...prev,
        [record.id]: {
          ok: verdict.ok,
          latency: verdict.latency,
          message: verdict.message,
          state: verdict.state,
          checking: false,
        },
      }));
      // Seule une vraie réponse du fournisseur (valide / rejetée / solde) renseigne la santé : « non testé » ne marque rien.
      if (verdict.state === 'valid' || verdict.state === 'rejected' || verdict.state === 'no_balance') {
        markProviderHealth(effectiveProvider, verdict.state !== 'rejected', verdict.latency ?? 0, verdict.ok ? undefined : verdict.message);
      }
    } catch (err: any) {
      const verdict = interpretKeyHealth({ networkError: err?.message || 'Erreur réseau' });
      setPingResults((prev) => ({
        ...prev,
        [record.id]: { ok: false, message: verdict.message, state: verdict.state, checking: false },
      }));
    }
  };

  const maskKey = (key?: string, provider?: string) => {
    const k = (key || '').trim();
    const isMaskedOnly = /^[\u2022\u25CF\*\.\-\s_]+$/.test(k) || k === '••••••••••••';
    if (!k || isMaskedOnly) {
      if (provider === 'gemini' || provider === 'google') {
        return isAdmin ? 'Actif via serveur Admin (GEMINI_API_KEY)' : 'Serveur Natif Prêt (Clé perso facultative)';
      }
      if (provider === 'openrouter') {
        return 'Passerelle Serveur Active ($27.72 crédits - Clé perso facultative)';
      }
      return 'Non configurée (Cliquez pour ajouter)';
    }
    if (k.length < 8) return '••••••••';
    return k.slice(0, 4) + '••••••••••••' + k.slice(-4);
  };

  const isAdmin = isUserAdmin(currentUser?.email);

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 space-y-6" id="apiVaultContainer">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 rounded-xl border border-violet-500/40 bg-zinc-900/95 px-4 py-3 text-sm font-semibold text-white shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-bottom-3">
          {toastMessage}
        </div>
      )}

      {/* Mode Information Banner */}
      {!isAdmin ? (
        <div className="rounded-2xl border border-cyan-500/30 bg-cyan-950/20 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-white">Mode Distribué (BYOK — Bring Your Own Key)</h3>
                <span className="rounded bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                  Espace Personnel Isolé
                </span>
                {currentUser ? (
                  <span className="rounded bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300 flex items-center gap-1">
                    <CloudCheck className="h-3 w-3" />
                    Synchronisé Cloud (Restauration automatique)
                  </span>
                ) : (
                  <span className="rounded bg-amber-500/20 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                    Mode Invité (Connectez-vous pour synchroniser)
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-300 mt-0.5 leading-relaxed">
                Renseignez vos propres clés d'API (Google Gemini, OpenAI, Anthropic, Mistral, Groq, DeepSeek). Vos clés sont chiffrées localement dans votre coffre et ne sont jamais partagées.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white">Espace Super-Administrateur</h3>
                <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  Accès Total Infrastructure
                </span>
              </div>
              <p className="text-xs text-zinc-300 mt-0.5 leading-relaxed">
                Accès exclusif à la Base d'Entreprise LAPTEK et aux outils de gestion globale d'infrastructure.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Bouclier Zéro Rétention & Confidentialité Maximale des Échanges API */}
      <div className="rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-950/30 via-zinc-900/60 to-zinc-900/80 p-5 shadow-lg backdrop-blur-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.25)]">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-tight">
                  Bouclier Zéro Rétention & Confidentialité Maximale
                </h3>
                {zeroRetentionEnabled ? (
                  <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 flex items-center gap-1.5 shadow-sm">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    100% ZÉRO RÉTENTION ACTIF
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                    Bouclier Désactivé
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-300 mt-1 leading-relaxed max-w-3xl">
                Vos échanges d’API sont strictement protégés : aucun prompt n'est archivé ni exploité pour l'entraînement des modèles IA. Les directives d'opt-out strictes et d'inférence éphémère sont injectées automatiquement dans chaque requête.
              </p>
            </div>
          </div>

          {/* Action Toggles */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              onClick={handleToggleZeroRetention}
              className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all border shadow-sm ${
                zeroRetentionEnabled
                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200 hover:bg-emerald-500/30'
                  : 'bg-zinc-800/80 border-zinc-700 text-zinc-300 hover:bg-zinc-700'
              }`}
              title="Activer ou désactiver l'interception zéro rétention"
            >
              <Lock className="h-3.5 w-3.5 text-emerald-400" />
              <span>{zeroRetentionEnabled ? 'Zéro Rétention Activé' : 'Désactivé'}</span>
            </button>

            <button
              onClick={handleToggleDlpScrubbing}
              className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all border shadow-sm ${
                dlpScrubbingEnabled
                  ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200 hover:bg-cyan-500/30'
                  : 'bg-zinc-800/80 border-zinc-700 text-zinc-300 hover:bg-zinc-700'
              }`}
              title="Filtrer automatiquement les numéros sensibles et clés d’API dans les prompts"
            >
              <Shield className="h-3.5 w-3.5 text-cyan-400" />
              <span>DLP Scrubbing : {dlpScrubbingEnabled ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>

        {/* Feature Highlights Pills */}
        <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-zinc-400">Garanties actives :</span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/5 border border-white/10 px-2 py-0.5 text-[11px] text-zinc-200">
            <span className="text-emerald-400 font-mono font-bold">OpenRouter</span>
            <span className="text-zinc-400">provider.data_collection = "deny"</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/5 border border-white/10 px-2 py-0.5 text-[11px] text-zinc-200">
            <span className="text-emerald-400 font-mono font-bold">OpenAI</span>
            <span className="text-zinc-400">store: false (Zéro Log)</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/5 border border-white/10 px-2 py-0.5 text-[11px] text-zinc-200">
            <span className="text-emerald-400 font-mono font-bold">Headers</span>
            <span className="text-zinc-400">Cache-Control: no-store</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/5 border border-white/10 px-2 py-0.5 text-[11px] text-zinc-200">
            <span className="text-emerald-400 font-mono font-bold">Venice AI</span>
            <span className="text-zinc-400">100% Zero-Logs natif</span>
          </span>

          <button
            onClick={() => setShowPrivacyDetails(!showPrivacyDetails)}
            className="ml-auto text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 underline underline-offset-2 flex items-center gap-1"
          >
            {showPrivacyDetails ? 'Masquer les détails techniques' : 'Détails par fournisseur & certifications'}
          </button>
        </div>

        {/* Expandable Technical Privacy Grid */}
        {showPrivacyDetails && (
          <div className="mt-4 pt-4 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {PROVIDER_PRIVACY_SPECS.map((spec) => (
              <div
                key={spec.providerId}
                className="rounded-xl border border-white/10 bg-black/40 p-3.5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-bold text-white">{spec.name}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      {spec.statusBadge}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 leading-relaxed mb-2.5">
                    {spec.description}
                  </p>
                </div>
                <ul className="space-y-1 text-[10px] text-zinc-400 border-t border-white/5 pt-2">
                  {spec.guarantees.map((g, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <CheckCircle2 className="h-3 w-3 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{g}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Hidden File Input for Direct Import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2.5 text-xl font-bold text-white font-['Plus_Jakarta_Sans']">
            <KeyRound className="h-6 w-6 text-violet-400" />
            <span>Coffre-Fort & Gestion des Clés API</span>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Chiffrement client AES-256. Exportation & importation universelle JSON compatibles multi-environnements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Export Button */}
          <button
            onClick={handleExportKeys}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 hover:text-white transition-all shadow-sm"
            title="Télécharger le fichier JSON contenant toutes les clés"
            id="exportApiKeysBtn"
          >
            <Download className="h-4 w-4 text-cyan-400" />
            <span>Exporter JSON</span>
          </button>

          {/* Import Button */}
          <button
            onClick={() => {
              setShowImportModal(true);
              setImportJsonText('');
              setParsedImportKeys(null);
              setImportError(null);
            }}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 hover:text-white transition-all shadow-sm"
            title="Importer des clés depuis un fichier JSON ou coller du JSON"
            id="importApiKeysBtn"
          >
            <Upload className="h-4 w-4 text-emerald-400" />
            <span>Importer JSON</span>
          </button>

          {/* Lock/Unlock Button */}
          <button
            onClick={onToggleVaultLock}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
              isVaultLocked
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
            }`}
            title="Verrouiller/Déverrouiller l'accès aux clés"
          >
            {isVaultLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
            <span>{isVaultLocked ? 'Verrouillé' : 'Déverrouillé'}</span>
          </button>

          {/* Add Key Button */}
          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:opacity-90"
            id="addApiKeyBtn"
          >
            <Plus className="h-4 w-4" />
            <span>Ajouter une Clé</span>
          </button>
        </div>
      </div>

      {serverOnlyCount > 0 && (
        <div
          id="serverOnlyKeysBanner"
          className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-4 text-xs flex flex-col gap-2"
        >
          <p className="text-amber-100 leading-relaxed">
            <strong>{serverOnlyCount} clé(s) enregistrée(s) en sécurité sur le serveur</strong> (affichées « ••••1234 »). L’IA les utilise déjà normalement :
            rien à ressaisir. Pour les <em>exporter</em> ou les <em>sauvegarder</em> (.enc, Drive), une reconnexion rapide est demandée. Pour en changer une, utilisez « Remplacer » (crayon).
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {recoverNeedsPassword && (
              <input
                type="password"
                value={recoverPassword}
                onChange={(e) => setRecoverPassword(e.target.value)}
                placeholder="Votre mot de passe"
                autoComplete="current-password"
                className="rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-white text-xs focus:outline-none"
              />
            )}
            <button
              type="button"
              id="recoverServerKeysBtn"
              disabled={isRecoveringKeys || !currentUser}
              onClick={() => void recoverKeysFromServer()}
              className="rounded-lg bg-amber-500/20 border border-amber-500/40 px-3 py-1.5 font-semibold text-amber-100 hover:bg-amber-500/30 disabled:opacity-50"
            >
              {isRecoveringKeys ? 'Récupération…' : 'Récupérer mes clés'}
            </button>
            {recoverMessage && <span className="text-amber-200">{recoverMessage}</span>}
          </div>
        </div>
      )}

      {/* Multi-Device Cloud Sync & Security Banner */}
      <div className="rounded-2xl border border-violet-500/30 bg-gradient-to-r from-violet-950/40 via-indigo-950/30 to-zinc-900/50 p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/20 border border-violet-500/30 text-violet-400">
            <CloudCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-white text-sm">Sauvegarde Cloud Multi-Appareils</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Synchronisation Firestore Active
              </span>
            </div>
            <p className="text-zinc-300 mt-1 leading-relaxed">
              {currentUser ? (
                <>
                  Connecté avec <strong className="text-white font-mono">{currentUser.email}</strong>. Vos clés API sont enregistrées sur votre session Cloud et se restaurent automatiquement sur n'importe quel appareil (PC, Mac, mobile, tablette) lors de votre connexion.
                </>
              ) : (
                <>
                  Connectez-vous à votre compte pour sauvegarder vos clés dans le Cloud et les retrouver instantanément sur n'importe quel ordinateur ou téléphone.
                </>
              )}
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] text-zinc-400">
              <span className="flex items-center gap-1">
                <Laptop className="h-3 w-3 text-cyan-400" />
                PC & Mac
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Smartphone className="h-3 w-3 text-violet-400" />
                Smartphones & Tablettes
              </span>
              <span>•</span>
              <span className="flex items-center gap-1 text-emerald-300">
                <Shield className="h-3 w-3 text-emerald-400" />
                Accès privé et sécurisé par utilisateur
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end md:self-center shrink-0">
          {currentUser && onForceSyncCloud && (
            <button
              onClick={handleManualCloudSync}
              disabled={isSyncingCloud || isRestoringCloud}
              className="flex items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-600/25 px-3 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-600/40 hover:text-white transition-all disabled:opacity-50 shadow-sm cursor-pointer"
              title="Synchroniser immédiatement toutes vos clés vers votre compte cloud Firestore"
            >
              {isSyncingCloud ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-300" />
              ) : (
                <CloudUpload className="h-3.5 w-3.5 text-violet-300" />
              )}
              <span>{isSyncingCloud ? 'Sauvegarde...' : 'Sauvegarder sur le Cloud'}</span>
            </button>
          )}
          {currentUser && onForceRestoreCloud && (
            <button
              onClick={handleManualCloudRestore}
              disabled={isSyncingCloud || isRestoringCloud}
              className="flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-600/25 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-600/40 hover:text-white transition-all disabled:opacity-50 shadow-sm cursor-pointer"
              title="Restaurer immédiatement vos clés sauvegardées depuis votre compte cloud Firestore"
            >
              {isRestoringCloud ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-300" />
              ) : (
                <CloudDownload className="h-3.5 w-3.5 text-sky-300" />
              )}
              <span>{isRestoringCloud ? 'Restauration...' : 'Restaurer du Cloud'}</span>
            </button>
          )}

          {/* Google Drive & Encrypted Vault Button */}
          <button
            onClick={() => {
              setDriveModalMessage(null);
              setShowDriveModal(true);
            }}
            className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-600/20 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-600/35 hover:text-white transition-all shadow-sm cursor-pointer"
            title="Synchroniser avec Google Drive ou exporter une archive chiffrée AES-GCM"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>Google Drive &amp; Chiffrement</span>
          </button>

          <button
            onClick={handleCopyAllJson}
            className="shrink-0 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            Copier JSON brut
          </button>
        </div>
      </div>

      {/* Zero Trust Multi-Tenant Privacy Guarantee */}
      <div className="rounded-2xl border border-emerald-500/25 bg-emerald-950/20 p-4 text-xs text-emerald-200/90 flex items-start gap-3 shadow-md">
        <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold text-white text-xs flex items-center gap-2">
            <span>Sécurité Zéro Partage &amp; Isolation Totale (Prêt pour Site Public)</span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-mono">Multi-Tenant AES-256</span>
          </div>
          <p className="text-[11px] text-zinc-300 leading-relaxed">
            Chaque utilisateur dispose de son propre espace étanche. Aucune clé API n'est partagée publiquement ou entre sessions. Vos clés sont chiffrées localement et synchronisées exclusivement avec votre compte Firestore et votre Google Drive personnel.
          </p>
        </div>
      </div>

      {/* OpenRouter Central AI Gateway & Fallback Spotlight Banner */}
      <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-r from-indigo-950/40 via-purple-950/20 to-zinc-900/60 p-5 shadow-lg relative overflow-hidden">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400 font-bold text-sm border border-indigo-500/30">
                🌐
              </span>
              <h3 className="text-sm font-bold text-white tracking-wide">
                Passerelle Centrale Multi-IA : OpenRouter First
              </h3>
              <span className="rounded-full bg-indigo-500/20 border border-indigo-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                Cascade & Fallback Automatique Natifs
              </span>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Une seule clé OpenRouter débloque l'accès à <strong>300+ modèles IA</strong> (Claude Sonnet 5.5, DeepSeek V4 Pro, GPT-4o, Gemini 3.5 Flash, GPT-OSS, Mistral, Qwen) avec bascule automatique instantanée en cas de saturation ou de panne de quota.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 shrink-0">
            {openRouterRecord ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-3.5 py-2 text-left">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-semibold text-emerald-300">
                    {openRouterStatus.loading
                      ? 'Vérification...'
                      : openRouterStatus.ok
                      ? openRouterStatus.label || 'Clé OpenRouter Active'
                      : 'Clé Enregistrée'}
                  </span>
                </div>
                {openRouterStatus.ok && (
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    Solde / Conso : <span className="font-mono text-zinc-200">${(openRouterStatus.usage || 0).toFixed(3)}</span>
                    {openRouterStatus.limit ? ` / $${openRouterStatus.limit}` : ' (illimité)'}
                  </div>
                )}
                {openRouterStatus.error && (
                  <div className="text-[10px] text-rose-400 mt-0.5 max-w-[200px] truncate">
                    {openRouterStatus.error}
                  </div>
                )}
              </div>
            ) : (
              <a
                href="https://openrouter.ai/keys"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-600/20 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-600/30 hover:text-white transition-all shadow-sm"
              >
                <span>Créer une clé OpenRouter</span>
                <ExternalLink className="h-3 w-3 text-indigo-400" />
              </a>
            )}

            <button
              onClick={() => {
                if (openRouterRecord) {
                  handleOpenEdit(openRouterRecord);
                } else {
                  setEditId(null);
                  setNewProvider('openrouter');
                  setNewService('OpenRouter');
                  setNewProviderUrl('https://openrouter.ai/keys');
                  setNewKeyValue('');
                  setNewNotes('Passerelle centrale multi-modèles (Claude, DeepSeek, GPT-4o, Gemini, Llama)');
                  setShowAddModal(true);
                }
              }}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-500 transition-colors shadow-md shadow-indigo-600/20"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{openRouterRecord ? 'Modifier la clé OpenRouter' : 'Configurer OpenRouter'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Module Diagnostic d’API & Console de Logs */}
      <div className="rounded-2xl border border-cyan-500/30 bg-[#0d131f]/95 shadow-2xl overflow-hidden backdrop-blur-md">
        <div className="p-4 sm:p-5 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-cyan-950/40 via-zinc-900/60 to-zinc-900/80">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.2)]">
              <Terminal className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-tight">Diagnostic d’API & Logs de Connexion</h3>
                <span className="rounded bg-cyan-500/20 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-mono text-cyan-300">
                  Direct Endpoint Monitor
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Inspecteur temps réel de santé des passerelles API (OpenRouter, Gemini, Groq, Mistral, OpenAI, Anthropic, DeepSeek, Qwen)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={runFullApiDiagnostic}
              disabled={isDiagnosing}
              className="flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-cyan-500 transition-all shadow-md shadow-cyan-600/30 disabled:opacity-50 cursor-pointer"
            >
              {isDiagnosing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
              <span>{isDiagnosing ? 'Analyse en cours...' : 'Lancer le Diagnostic'}</span>
            </button>

            {diagnosticLogs.length > 0 && (
              <button
                onClick={handleCopyDiagnosticReport}
                className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 hover:text-white transition-all"
                title="Copier le rapport complet au format texte"
              >
                {copiedDiagReport ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-cyan-400" />}
                <span>{copiedDiagReport ? 'Copié !' : 'Copier Rapport'}</span>
              </button>
            )}

            <button
              onClick={() => setShowDiagnosticModule(!showDiagnosticModule)}
              className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-white transition-colors"
              title={showDiagnosticModule ? 'Masquer la console' : 'Afficher la console'}
            >
              {showDiagnosticModule ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {showDiagnosticModule && (
          <div className="p-4 sm:p-5 space-y-4">
            {/* Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs border-b border-white/5 pb-3">
              <div className="flex items-center gap-1.5">
                <span className="text-zinc-400 font-medium mr-1">Filtre logs :</span>
                <button
                  onClick={() => setDiagnosticFilter('all')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer ${
                    diagnosticFilter === 'all'
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'bg-white/5 text-zinc-400 hover:text-white'
                  }`}
                >
                  Tous ({diagnosticLogs.length})
                </button>
                <button
                  onClick={() => setDiagnosticFilter('success')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer ${
                    diagnosticFilter === 'success'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-white/5 text-zinc-400 hover:text-white'
                  }`}
                >
                  Succès ({diagnosticLogs.filter((l) => l.status === 'success').length})
                </button>
                <button
                  onClick={() => setDiagnosticFilter('warning')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer ${
                    diagnosticFilter === 'warning'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-white/5 text-zinc-400 hover:text-white'
                  }`}
                >
                  Avertissements ({diagnosticLogs.filter((l) => l.status === 'warning').length})
                </button>
                <button
                  onClick={() => setDiagnosticFilter('error')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer ${
                    diagnosticFilter === 'error'
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      : 'bg-white/5 text-zinc-400 hover:text-white'
                  }`}
                >
                  Erreurs ({diagnosticLogs.filter((l) => l.status === 'error').length})
                </button>
              </div>

              {diagnosticLogs.length > 0 && (
                <button
                  onClick={() => setDiagnosticLogs([])}
                  className="text-zinc-500 hover:text-rose-400 transition-colors text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  Effacer la console
                </button>
              )}
            </div>

            {/* Terminal Console View */}
            <div className="rounded-xl border border-zinc-800 bg-black/90 p-4 font-mono text-xs max-h-80 overflow-y-auto space-y-2.5 scrollbar-thin scrollbar-thumb-zinc-700">
              {diagnosticLogs.length === 0 ? (
                <div className="text-zinc-500 py-6 text-center italic space-y-2">
                  <Terminal className="h-8 w-8 mx-auto text-zinc-700 animate-pulse" />
                  <p>Aucun log de diagnostic en cours. Cliquez sur « Lancer le Diagnostic » pour tester vos points d’accès API.</p>
                </div>
              ) : (
                diagnosticLogs
                  .filter((log) => (diagnosticFilter === 'all' ? true : log.status === diagnosticFilter))
                  .map((log) => (
                    <div
                      key={log.id}
                      className={`p-3 rounded-lg border transition-all ${
                        log.status === 'success'
                          ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-300'
                          : log.status === 'warning'
                          ? 'border-amber-500/30 bg-amber-950/20 text-amber-200'
                          : log.status === 'error'
                          ? 'border-rose-500/30 bg-rose-950/25 text-rose-200'
                          : 'border-zinc-800 bg-zinc-900/50 text-cyan-300'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] mb-1">
                        <div className="flex items-center gap-2">
                          <span className="text-zinc-500 font-bold">[{log.timestamp}]</span>
                          <span
                            className={`font-bold px-1.5 py-0.2 rounded text-[10px] uppercase ${
                              log.status === 'success'
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : log.status === 'warning'
                                ? 'bg-amber-500/20 text-amber-300'
                                : log.status === 'error'
                                ? 'bg-rose-500/20 text-rose-400'
                                : 'bg-cyan-500/20 text-cyan-300'
                            }`}
                          >
                            {log.providerLabel}
                          </span>
                          <span className="text-zinc-400 truncate max-w-xs">{log.endpoint}</span>
                        </div>

                        {log.latencyMs !== undefined && (
                          <span className="text-zinc-400 font-semibold text-[10px]">
                            ⚡ {log.latencyMs}ms
                          </span>
                        )}
                      </div>

                      <div className="text-xs font-semibold leading-relaxed font-sans">{log.message}</div>

                      {log.details && (
                        <div className="mt-1 text-[11px] text-zinc-400 font-mono border-t border-white/5 pt-1">
                          {log.details}
                        </div>
                      )}

                      {log.recommendation && (
                        <div className="mt-2 rounded-md bg-amber-500/10 border border-amber-500/30 p-2.5 text-[11px] font-sans text-amber-200 flex items-start gap-2">
                          <Info className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                          <div>
                            <strong className="text-amber-300">Solution recommandée :</strong> {log.recommendation}
                          </div>
                        </div>
                      )}
                    </div>
                  ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Synchronized Official Providers Grid (Paramètres ⇄ Coffre) */}
      <div className="rounded-2xl border border-white/10 bg-[#0f111c]/90 p-4 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/10 mb-3">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
              Fournisseurs Officiels Synchronisés (Paramètres ⇄ Coffre)
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Identique au menu Paramètres &gt; Clé API. Cliquez sur un fournisseur pour ajouter, modifier ou vérifier sa clé en direct.
            </p>
          </div>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-zinc-300 self-start sm:self-auto">
            {OFFICIAL_PROVIDERS.filter((p) => {
              const rec = findProviderKeyRecord(apiKeys, p.id);
              return hasStoredKey(rec);
            }).length} / {OFFICIAL_PROVIDERS.length} configurés
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {OFFICIAL_PROVIDERS.map((prov) => {
            const existing = findProviderKeyRecord(apiKeys, prov.id);
            const hasKey = hasStoredKey(existing);
            const serverOnly = isServerOnlyKey(existing);
            const ping = existing ? pingResults[existing.id] : undefined;
            const isPinging = Boolean(ping?.checking);

            return (
              <div
                key={prov.id}
                onClick={() => handleOpenProviderAdd(prov.id)}
                className={`group flex items-start justify-between p-3 rounded-xl border transition-all cursor-pointer ${
                  hasKey
                    ? 'border-emerald-500/30 bg-emerald-950/10 hover:border-emerald-500/50 hover:bg-emerald-950/20'
                    : 'border-white/10 bg-white/[0.02] hover:border-cyan-500/40 hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="text-xl shrink-0 mt-0.5">{prov.emoji}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-xs text-white group-hover:text-cyan-300 transition-colors">
                        {prov.name}
                      </span>
                      {hasKey ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          <CheckCircle2 className="h-2.5 w-2.5" /> Active
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-medium bg-zinc-800 text-zinc-400 border border-white/5">
                          {prov.isServerCapable ? 'Serveur IA' : 'Non configurée'}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-zinc-400 truncate mt-0.5 font-mono">
                      {hasKey ? `${serverOnly ? 'Enregistrée (serveur) ' : ''}${storedKeyHint(existing)}` : prov.badge}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-1 ml-2">
                  {hasKey && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (existing) handlePingTest(existing);
                      }}
                      className="p-1 rounded-lg text-zinc-400 hover:text-cyan-300 hover:bg-white/10 transition-colors"
                      title="Tester cette clé en direct"
                    >
                      <Zap className={`h-3 w-3 ${isPinging ? 'animate-pulse text-amber-400' : ''}`} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenProviderAdd(prov.id);
                    }}
                    className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                    title={hasKey ? 'Modifier la clé' : 'Ajouter une clé'}
                  >
                    <Edit2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* API Keys Table & Cards */}
      <div className="rounded-2xl border border-white/10 bg-[#0f111c]/90 overflow-hidden shadow-xl">
        <div className="p-4 border-b border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Toutes les Clés Enregistrées dans le Coffre ({visibleApiKeys.length})
            </h3>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Stockage chiffré local + synchronisation Cloud Firebase (strictement isolée par utilisateur).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handleSyncModelsCatalog(true)}
              disabled={isSyncingModels}
              className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 transition-colors shadow-sm disabled:opacity-50"
              title="Interroger en direct toutes les API (OpenRouter, Groq, Mistral, Gemini, Anthropic, OpenAI, DeepSeek, Qwen...) pour rafraîchir le catalogue de modèles disponibles"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-amber-400 ${isSyncingModels ? 'animate-spin' : ''}`} />
              <span>{isSyncingModels ? 'Actualisation...' : `Actualiser Modèles (${syncedModelsCount})`}</span>
            </button>

            <button
              onClick={handleCleanAndRepair}
              className="flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/10 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/20 transition-colors shadow-sm"
              title="Normaliser les noms des fournisseurs et fusionner les doublons vides"
            >
              <Sparkles className="h-3.5 w-3.5 text-violet-400" />
              <span>Nettoyer & Réparer</span>
            </button>

            {visibleApiKeys.length > 0 && onClearAllKeys && (
              <button
                onClick={() => {
                  if (confirm('Êtes-vous certain de vouloir supprimer TOUTES les clés du coffre ? Vous pourrez les renseigner à nouveau à tout moment.')) {
                    onClearAllKeys();
                    showToast('🗑 Toutes les clés ont été supprimées du coffre');
                  }
                }}
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 transition-colors shadow-sm"
                title="Supprimer toutes les clés du coffre en un clic"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                <span>Tout vider</span>
              </button>
            )}

            <button
              onClick={handleDiagnoseAll}
              className="flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 transition-colors shadow-sm"
              title="Tester la validité et la latence de tous les fournisseurs"
            >
              <Zap className="h-3.5 w-3.5 text-cyan-400" />
              <span>Diagnostiquer Tout</span>
            </button>

            <button
              onClick={handleOpenAdd}
              className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-500 transition-colors shadow-sm"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Ajouter</span>
            </button>
          </div>
        </div>

        {visibleApiKeys.length === 0 ? (
          <div className="p-12 text-center text-zinc-500 text-sm space-y-3">
            <p>Aucune clé API enregistrée.</p>
            <div className="flex justify-center gap-3">
              <button
                onClick={handleOpenAdd}
                className="rounded-xl bg-violet-600/20 border border-violet-500/30 px-3.5 py-1.5 text-xs text-violet-300 hover:bg-violet-600/30"
              >
                + Ajouter une première clé
              </button>
              <button
                onClick={() => setShowImportModal(true)}
                className="rounded-xl bg-cyan-600/20 border border-cyan-500/30 px-3.5 py-1.5 text-xs text-cyan-300 hover:bg-cyan-600/30"
              >
                Importer un fichier JSON
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {visibleApiKeys.map((k) => {
              const providerInfo =
                k.provider !== 'other'
                  ? PROVIDER_METADATA[k.provider as AIProviderId] || PROVIDER_METADATA.gemini
                  : null;
              const ping = pingResults[k.id];
              const isVisible = visibleKeyId === k.id;
              const isCopied = copiedKeyId === k.id;
              const mismatch = detectKeyMismatch(k.provider, k.key, k.service);
              const rawKey = (k.key || '').trim();
              const isMaskOnly = /^[\u2022\u25CF\*\.\-\s_]+$/.test(rawKey) || rawKey === '••••••••••••';
              const hasRealKey = Boolean(rawKey && !isMaskOnly && rawKey.length >= 8);
              const rowServerOnly = isServerOnlyKey(k);
              const provId = (k.provider || '').toLowerCase();
              const isServerCapable = provId === 'gemini' || provId === 'google' || provId === 'openrouter';

              return (
                <div
                  key={k.id}
                  className="flex flex-col gap-3 p-4 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-start md:items-center gap-3 flex-1 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 text-lg border border-white/10">
                        {providerInfo?.emoji || '🔑'}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-white text-sm">
                            {k.service || providerInfo?.label || k.provider}
                          </span>
                          <span className="rounded bg-violet-500/10 border border-violet-500/20 px-1.5 py-0.2 text-[9px] font-semibold text-violet-300 uppercase tracking-wider">
                            {k.provider}
                          </span>

                          {/* Visual Validation Status Pill */}
                          {ping?.checking ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-semibold text-cyan-300 animate-pulse">
                              <RefreshCw className="h-2.5 w-2.5 animate-spin" /> Test...
                            </span>
                          ) : ping?.ok ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              <CheckCircle2 className="h-2.5 w-2.5 text-emerald-400" />
                              {hasRealKey ? 'Validée & Active' : 'Passerelle Serveur Active'}
                            </span>
                          ) : ping && !ping.ok && (ping.state ?? 'rejected') === 'rejected' ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-red-500/20 border border-red-500/40 px-2 py-0.5 text-[10px] font-bold text-red-300">
                              <AlertCircle className="h-2.5 w-2.5 text-red-400" /> Clé refusée par le fournisseur
                            </span>
                          ) : ping && !ping.ok ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              <AlertTriangle className="h-2.5 w-2.5 text-amber-400" />
                              {ping.state === 'no_balance' ? 'Clé valide • solde insuffisant'
                                : ping.state === 'masked' ? 'Clé masquée : à ressaisir'
                                : ping.state === 'no_key' ? 'Aucune clé à tester'
                                : 'Non testée (erreur serveur/réseau)'}
                            </span>
                          ) : hasRealKey ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                              <Key className="h-2.5 w-2.5" /> Clé Définie ({rawKey.length} car.)
                            </span>
                          ) : isServerCapable ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/10 border border-violet-500/20 px-2 py-0.5 text-[10px] font-medium text-violet-300">
                              <Zap className="h-2.5 w-2.5" /> Passerelle Serveur Prête
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-zinc-800 border border-white/5 px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                              Non configurée
                            </span>
                          )}

                          {(() => {
                            const pUrl = healKeyUrl(String(k.provider), k.providerUrl) || providerInfo?.keyUrl;
                            if (!pUrl) return null;
                            return (
                              <a
                                href={pUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-md bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-semibold text-cyan-300 hover:text-cyan-200 transition-colors"
                                title={`Accéder au portail officiel / console de ${providerInfo?.label || k.service}`}
                              >
                                <span>Console API</span>
                                <ExternalLink className="h-2.5 w-2.5 text-cyan-400" />
                              </a>
                            );
                          })()}

                          {providerInfo?.hasFreeTier && (
                            <span className="rounded bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.2 text-[9px] font-semibold text-emerald-300">
                              Quota Gratuit
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 mt-1 text-xs text-zinc-400 font-mono">
                          <span className="truncate max-w-xs sm:max-w-md">
                            {rowServerOnly
                              ? `Clé enregistrée (${storedKeyHint(k)}) — utilisée par l’IA`
                              : isVisible
                              ? k.key || (isServerCapable ? 'Passerelle serveur active (clé perso facultative)' : 'Non renseignée')
                              : maskKey(k.key, k.provider)}
                          </span>
                          <button
                            onClick={() =>
                              setVisibleKeyId(isVisible ? null : k.id)
                            }
                            className="text-zinc-500 hover:text-zinc-300 shrink-0"
                            title={isVisible ? 'Masquer' : 'Afficher'}
                          >
                            {isVisible ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                          {hasRealKey && (
                            <button
                              onClick={() => handleCopySingleKey(k.key, k.id)}
                              className="text-zinc-500 hover:text-cyan-400 transition-colors shrink-0"
                              title="Copier la clé"
                            >
                              {isCopied ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Actions & Diagnostics */}
                    <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                      {/* Short Ping Status Badge */}
                      {ping && (
                        <div
                          className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-mono shrink-0 max-w-[150px] truncate ${
                            ping.checking
                              ? 'bg-cyan-500/10 text-cyan-300'
                              : ping.ok
                              ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                              : (ping.state ?? 'rejected') === 'rejected'
                              ? 'bg-red-500/10 text-red-300 border border-red-500/30'
                              : 'bg-amber-500/10 text-amber-300 border border-amber-500/30'
                          }`}
                        >
                          <Activity className="h-3 w-3 shrink-0" />
                          <span className="truncate">
                            {ping.checking
                              ? 'Test...'
                              : ping.ok
                              ? `${ping.latency != null ? `${ping.latency}ms • ` : ''}OK`
                              : (ping.state ?? 'rejected') === 'rejected'
                              ? `${ping.latency != null ? `${ping.latency}ms • ` : ''}Rejetée`
                              : ping.state === 'no_balance'
                              ? 'Solde insuffisant'
                              : 'Non testée'}
                          </span>
                        </div>
                      )}

                      <button
                        onClick={() => handlePingTest(k)}
                        disabled={ping?.checking}
                        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                          ping?.ok
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                            : ping && !ping.ok
                            ? (ping.state ?? 'rejected') === 'rejected'
                              ? 'border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                              : 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                            : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                        } disabled:opacity-50`}
                        title="Tester la validité de cette clé auprès du fournisseur"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${ping?.checking ? 'animate-spin text-cyan-400' : 'text-cyan-400'}`} />
                        <span className="hidden sm:inline">{ping?.checking ? 'Test...' : 'Diagnostiquer'}</span>
                      </button>

                      <button
                        onClick={() => handleOpenEdit(k)}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-400 hover:border-violet-500/40 hover:bg-violet-500/10 hover:text-violet-300 transition-colors"
                        title={rowServerOnly ? "Remplacer la clé" : "Modifier les détails de la clé"}
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>

                      {(() => {
                        const pUrl = healKeyUrl(String(k.provider), k.providerUrl) || providerInfo?.keyUrl;
                        if (!pUrl) return null;
                        return (
                          <a
                            href={pUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-xs text-cyan-300 hover:bg-cyan-500/20 hover:border-cyan-500/50 transition-colors"
                            title={`Ouvrir la console API officielle (${pUrl})`}
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-cyan-400" />
                            <span className="hidden md:inline font-medium">Console Fournisseur</span>
                          </a>
                        );
                      })()}

                      <button
                        onClick={() => {
                          if (confirm(`Supprimer la clé pour "${k.service}" ?`)) {
                            onDeleteKey(k.id);
                            showToast(`🗑 Clé "${k.service}" supprimée`);
                          }
                        }}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-400 hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300 transition-colors"
                        title="Supprimer la clé"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Dedicated Full-Width Diagnostic Alert Banner (Prevents layout overflow) */}
                  {ping && !ping.ok && (
                    <div className={`w-full rounded-xl border p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-in fade-in ${(ping.state ?? 'rejected') === 'rejected' ? 'border-red-500/30 bg-red-950/25 text-red-200' : 'border-amber-500/30 bg-amber-950/20 text-amber-200'}`}>
                      <div className="flex items-start gap-2.5 min-w-0">
                        <AlertCircle className={`h-4 w-4 shrink-0 mt-0.5 ${(ping.state ?? 'rejected') === 'rejected' ? 'text-red-400' : 'text-amber-400'}`} />
                        <div className="min-w-0">
                          <p className={`font-semibold leading-snug break-words ${(ping.state ?? 'rejected') === 'rejected' ? 'text-red-300' : 'text-amber-300'}`}>
                            {ping.message || 'La clé a été rejetée par le fournisseur.'}
                          </p>
                          <p className="text-[11px] opacity-80 mt-0.5">
                            {(ping.state ?? 'rejected') !== 'rejected'
                              ? 'Votre clé n’est pas effacée ni désactivée : ce test n’a pas prouvé qu’elle est invalide, elle reste utilisée normalement pour vos appels.'
                              : isServerCapable
                              ? 'Votre clé personnelle a expiré ou a été révoquée. Vous pouvez réactiver la passerelle serveur intégrée ($27.72) en 1 clic.'
                              : 'Vérifiez la clé sur la console officielle du fournisseur.'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        {isServerCapable && (ping.state ?? 'rejected') === 'rejected' && (
                          <button
                            type="button"
                            onClick={() => {
                              const updated = { ...k, key: '' };
                              onSaveKey(updated);
                              handlePingTest(updated);
                            }}
                            className="rounded-lg bg-violet-600/40 hover:bg-violet-600/60 border border-violet-500/50 px-3 py-1.5 text-xs font-bold text-violet-100 transition-colors shadow-sm"
                          >
                            ⚡ Activer Passerelle Serveur
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(k)}
                          className="rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white transition-colors"
                        >
                          Corriger la clé
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Success Details with remaining credits */}
                  {ping && ping.ok && ping.message && (
                    <div className="w-full rounded-xl border border-emerald-500/20 bg-emerald-950/15 px-3 py-1.5 text-xs text-emerald-300 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        <span className="font-mono text-[11px] truncate">{ping.message}</span>
                      </div>
                      <span className="rounded bg-black/40 px-1.5 py-0.2 text-[10px] font-mono text-emerald-400 border border-emerald-500/20 shrink-0">
                        {ping.latency != null ? `${ping.latency}ms` : ''}
                      </span>
                    </div>
                  )}

                  {/* Mismatch Warning Alert */}
                  {mismatch && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                      <span className="flex-1 font-medium">{mismatch.message}</span>
                      {mismatch.targetProvider && (
                        <button
                          onClick={() => handleReassignProvider(k, mismatch.targetProvider!)}
                          className="rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 px-2 py-0.5 text-[11px] font-bold text-amber-100 transition-colors"
                        >
                          Réassigner à {PROVIDER_METADATA[mismatch.targetProvider]?.label || mismatch.targetProvider}
                        </button>
                      )}
                    </div>
                  )}

                  {k.notes && (
                    <p className="text-[11px] text-zinc-500 leading-relaxed">
                      {k.notes}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Key Modal */}
      {(showAddModal || showEditModal) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#12131f] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-white">
                {showEditModal ? 'Modifier la Clé API' : 'Ajouter une Clé API'}
              </h3>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setShowEditModal(false);
                }}
                className="text-zinc-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-zinc-300 block mb-1">
                  Fournisseur IA
                </label>
                <select
                  value={newProvider}
                  onChange={(e) => {
                    const p = e.target.value as AIProviderId;
                    setNewProvider(p);
                    const meta = PROVIDER_METADATA[p];
                    if (!editId) {
                      setNewService(
                        meta?.label || 'Clé personnalisée'
                      );
                      setNewProviderUrl(meta?.keyUrl || '');
                    } else {
                      setNewProviderUrl(meta?.keyUrl || '');
                    }
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-white focus:outline-none"
                >
                  {Object.entries(PROVIDER_METADATA)
                    .filter(([k]) => k !== 'google')
                    .map(([k, val]) => (
                      <option key={k} value={k}>
                        {val.emoji} {val.label}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-zinc-300 block mb-1">
                  Nom du compte / Service
                </label>
                <input
                  type="text"
                  value={newService}
                  onChange={(e) => setNewService(e.target.value)}
                  placeholder="Ex: OpenRouter, Compte Pro, etc."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-white focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-zinc-300 block">
                    Lien vers l'API du fournisseur
                  </label>
                  {(newProviderUrl || PROVIDER_METADATA[newProvider]?.keyUrl) && (
                    <a
                      href={newProviderUrl || PROVIDER_METADATA[newProvider]?.keyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 hover:underline"
                    >
                      <span>Ouvrir la console</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
                <div className="relative flex items-center">
                  <input
                    type="url"
                    value={newProviderUrl}
                    onChange={(e) => setNewProviderUrl(e.target.value)}
                    placeholder={PROVIDER_METADATA[newProvider]?.keyUrl || 'https://...'}
                    className="w-full rounded-xl border border-white/15 bg-black/40 pl-3 pr-24 py-2 text-white focus:outline-none text-xs font-mono"
                  />
                  {(newProviderUrl || PROVIDER_METADATA[newProvider]?.keyUrl) && (
                    <a
                      href={newProviderUrl || PROVIDER_METADATA[newProvider]?.keyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="absolute right-1.5 flex items-center gap-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 transition-all shadow-sm"
                      title="Accéder directement au portail du fournisseur"
                    >
                      <span>Accéder</span>
                      <ExternalLink className="h-3 w-3 text-cyan-400" />
                    </a>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400 mt-1">
                  Lien officiel pour obtenir, générer ou recharger votre clé auprès de {PROVIDER_METADATA[newProvider]?.label || 'ce fournisseur'}.
                </p>
              </div>

              <div>
                <label className="font-semibold text-zinc-300 block mb-1">
                  Clé API (Token secret)
                </label>
                <input
                  type="password"
                  value={newKeyValue}
                  onChange={(e) => setNewKeyValue(e.target.value)}
                  placeholder={
                    showEditModal && editId && isServerOnlyKey(apiKeys.find((k) => k.id === editId))
                      ? `Clé enregistrée (${storedKeyHint(apiKeys.find((k) => k.id === editId))}) — saisissez une nouvelle clé pour la remplacer`
                      : 'sk-... / AIzaSy... / gsk_...'
                  }
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-white focus:outline-none font-mono"
                />
                {showEditModal && editId && isServerOnlyKey(apiKeys.find((k) => k.id === editId)) && (
                  <p className="text-[11px] text-emerald-300/90 mt-1">
                    Clé enregistrée en sécurité sur le serveur ({storedKeyHint(apiKeys.find((k) => k.id === editId))}) : elle est déjà utilisée par l’IA. Laissez ce champ vide pour la conserver, ou saisissez-en une nouvelle pour la remplacer.
                  </p>
                )}
              </div>

              <div>
                <label className="font-semibold text-zinc-300 block mb-1">
                  Notes (optionnel)
                </label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Ex: ⭐ Compte principal, Free tier, etc."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setShowEditModal(false);
                }}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-zinc-400 hover:text-white"
              >
                Annuler
              </button>
              <button
                onClick={handleSaveModal}
                disabled={!newKeyValue.trim()}
                className="rounded-xl bg-violet-600 px-5 py-2 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-40"
              >
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Comprehensive Import JSON Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#12131f] p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <FileJson className="h-5 w-5 text-emerald-400" />
                <h3 className="text-base font-bold text-white font-['Plus_Jakarta_Sans']">
                  Importer des Clés API (Format JSON)
                </h3>
              </div>
              <button
                onClick={() => setShowImportModal(false)}
                className="text-zinc-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Sélectionnez un fichier <code className="text-cyan-300">.json</code> ou collez directement votre tableau de clés API ci-dessous. Le système reconnaît automatiquement tous les fournisseurs.
            </p>

            {/* File Drop Area */}
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-white/15 hover:border-emerald-500/50 bg-white/[0.02] hover:bg-emerald-500/[0.04] rounded-2xl p-5 text-center cursor-pointer transition-all space-y-2"
            >
              <Upload className="h-7 w-7 text-emerald-400 mx-auto" />
              <div className="text-xs font-semibold text-zinc-200">
                Cliquez pour choisir un fichier <span className="text-emerald-300">.json</span>
              </div>
              <div className="text-[11px] text-zinc-500">
                Ou glissez-déposez le fichier ici
              </div>
            </div>

            {/* Textarea Paste */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs font-semibold text-zinc-300">
                <label>Ou collez le code JSON directement :</label>
                {importJsonText && (
                  <button
                    onClick={() => {
                      setImportJsonText('');
                      setParsedImportKeys(null);
                      setImportError(null);
                    }}
                    className="text-zinc-500 hover:text-zinc-300 text-[11px]"
                  >
                    Effacer
                  </button>
                )}
              </div>
              <textarea
                value={importJsonText}
                onChange={(e) => handleTextareaChange(e.target.value)}
                placeholder={`[\n  {\n    "id": "k1",\n    "service": "OpenRouter",\n    "key": "sk-or-...",\n    "provider": "openrouter",\n    "notes": "⭐ Compte principal"\n  }\n]`}
                rows={6}
                className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs font-mono text-cyan-200 focus:outline-none focus:border-emerald-500/50"
              />
            </div>

            {/* Error Message */}
            {importError && (
              <div className="rounded-xl border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{importError}</span>
              </div>
            )}

            {/* Preview of Parsed Keys */}
            {parsedImportKeys && parsedImportKeys.length > 0 && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-300">
                  <span>✅ {parsedImportKeys.length} clé(s) détectée(s) avec succès :</span>
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                  {parsedImportKeys.map((pk, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-lg bg-black/40 p-2 text-xs border border-white/5 font-mono"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span className="text-emerald-400 font-bold uppercase">
                          [{pk.provider}]
                        </span>
                        <span className="text-zinc-200 font-sans truncate">
                          {pk.service}
                        </span>
                        {pk.notes && (
                          <span className="text-zinc-500 text-[11px] font-sans truncate">
                            - {pk.notes}
                          </span>
                        )}
                      </div>
                      <span className="text-zinc-400 shrink-0 text-[11px]">
                        {maskKey(pk.key)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Import Mode Selector */}
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-2">
              <label className="text-xs font-bold text-zinc-300 block">
                Mode d'importation :
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setImportMode('merge')}
                  className={`rounded-xl border p-2.5 text-left transition-all ${
                    importMode === 'merge'
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200 font-semibold'
                      : 'border-white/10 bg-black/30 text-zinc-400 hover:text-white'
                  }`}
                >
                  <div>🔀 Fusionner (Recommandé)</div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    Ajoute les nouvelles clés et met à jour les existantes sans rien supprimer.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`rounded-xl border p-2.5 text-left transition-all ${
                    importMode === 'replace'
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-200 font-semibold'
                      : 'border-white/10 bg-black/30 text-zinc-400 hover:text-white'
                  }`}
                >
                  <div>⚠️ Remplacer tout</div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    Remplace l'ensemble des clés actuelles par celles importées.
                  </div>
                </button>
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                onClick={() => setShowImportModal(false)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-zinc-400 hover:text-white"
              >
                Annuler
              </button>
              <button
                onClick={handleConfirmImport}
                disabled={!parsedImportKeys || parsedImportKeys.length === 0}
                className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-40 shadow-lg shadow-emerald-600/20"
              >
                Confirmer l'Import ({parsedImportKeys?.length || 0} clés)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Google Drive & Encrypted Vault Modal */}
      {showDriveModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-in fade-in"
          onClick={() => setShowDriveModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#10121e] p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600/20 border border-emerald-500/30 text-emerald-400">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Google Drive &amp; Coffre Chiffré AES-GCM
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Sauvegarde hermétique et synchronisation personnelle sur votre Google Drive
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowDriveModal(false)}
                className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Notification / Alert */}
            {driveModalMessage && (
              <div
                className={`flex items-start gap-2 rounded-xl border p-3 text-xs animate-in fade-in ${
                  driveModalMessage.type === 'success'
                    ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                }`}
              >
                {driveModalMessage.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                )}
                <span>{driveModalMessage.text}</span>
              </div>
            )}

            {/* Mode Switcher */}
            <div className="flex rounded-xl border border-white/10 bg-black/40 p-1 gap-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setDriveSubTab('drive');
                  setDriveModalMessage(null);
                }}
                className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                  driveSubTab === 'drive'
                    ? 'bg-emerald-600 text-white shadow-sm font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                ☁️ Google Drive
              </button>
              <button
                type="button"
                onClick={() => {
                  setDriveSubTab('local');
                  setDriveModalMessage(null);
                }}
                className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                  driveSubTab === 'local'
                    ? 'bg-violet-600 text-white shadow-sm font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                💾 Archive Locale (.enc)
              </button>
            </div>

            {/* Password input (Master Key) */}
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-1.5">
              <label className="block text-xs font-bold text-zinc-300">
                Mot de passe de chiffrement AES-256 (Clé Maîtresse) :
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                <input
                  type="password"
                  value={drivePassword}
                  onChange={(e) => setDrivePassword(e.target.value)}
                  placeholder="Mot de passe secret pour chiffrer vos clés..."
                  className="w-full rounded-xl border border-white/15 bg-black/50 py-2 pl-9 pr-3 text-xs text-white placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <p className="text-[10px] text-zinc-400">
                Vos clés sont chiffrées en local sur votre appareil avant tout envoi. Le mot de passe ne quitte jamais votre navigateur.
              </p>
            </div>

            {/* Sub-tab 1: Google Drive */}
            {driveSubTab === 'drive' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/15 p-3 text-xs text-emerald-200/90 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5 text-white">
                    <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                    Synchronisation avec votre Google Drive
                  </div>
                  <p className="text-[11px] text-zinc-300 leading-relaxed">
                    Le fichier <code>nexus_private_api_vault.enc</code> sera créé ou mis à jour directement dans votre Google Drive personnel. Il est 100% indéchiffrable sans votre mot de passe secret.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Jeton d'Accès Google OAuth (Optionnel si connecté avec Google) :
                  </label>
                  <input
                    type="password"
                    value={driveTokenInput}
                    onChange={(e) => setDriveTokenInput(e.target.value)}
                    placeholder="ya29.a0Ac... (Détecté automatiquement si connecté Google)"
                    className="w-full rounded-xl border border-white/15 bg-black/50 py-2 px-3 text-xs text-white placeholder-zinc-500 focus:border-emerald-500 focus:outline-none font-mono"
                  />
                  {!(driveTokenInput.trim() || (typeof window !== 'undefined' ? sessionStorage.getItem('google_drive_access_token') : '')) && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await signInWithGoogle();
                          setDriveModalMessage({ type: 'success', text: 'Compte Google connecté avec succès ! Jeton Drive activé.' });
                        } catch (e: any) {
                          setDriveModalMessage({ type: 'error', text: e.message || 'Erreur connexion Google.' });
                        }
                      }}
                      className="w-full mt-2 py-2 px-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-semibold text-emerald-200 flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                      </svg>
                      <span>Connecter mon Google Drive (1-Clic)</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleBackupToGoogleDrive}
                    disabled={isDriveBusy}
                    className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 px-3 text-xs font-bold text-white shadow-lg shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isDriveBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudUpload className="h-4 w-4" />}
                    <span>Sauvegarder sur Drive</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRestoreFromGoogleDrive}
                    disabled={isDriveBusy}
                    className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 py-2.5 px-3 text-xs font-bold text-emerald-200 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isDriveBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudDownload className="h-4 w-4" />}
                    <span>Restaurer de Drive</span>
                  </button>
                </div>
              </div>
            )}

            {/* Sub-tab 2: Local Encrypted File */}
            {driveSubTab === 'local' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-violet-500/20 bg-violet-950/15 p-3 text-xs text-violet-200/90 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5 text-white">
                    <ShieldCheck className="w-3.5 h-3.5 text-violet-400" />
                    Archive Locale Chiffrée AES-GCM
                  </div>
                  <p className="text-[11px] text-zinc-300 leading-relaxed">
                    Exportez un fichier binaire chiffré <code>.enc</code> autonome que vous pouvez conserver sur une clé USB ou déplacer entre différents navigateurs en toute sécurité.
                  </p>
                </div>

                <input
                  type="file"
                  ref={encFileInputRef}
                  onChange={handleLocalEncryptedUpload}
                  accept=".enc,.bin,application/octet-stream"
                  className="hidden"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleLocalEncryptedDownload}
                    disabled={isDriveBusy}
                    className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-500 py-2.5 px-3 text-xs font-bold text-white shadow-lg shadow-violet-600/20 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isDriveBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                    <span>Télécharger l'Archive (.enc)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => encFileInputRef.current?.click()}
                    disabled={isDriveBusy}
                    className="flex items-center justify-center gap-2 rounded-xl border border-violet-500/40 bg-violet-500/10 hover:bg-violet-500/20 py-2.5 px-3 text-xs font-bold text-violet-200 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isDriveBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    <span>Restaurer Fichier (.enc)</span>
                  </button>
                </div>
              </div>
            )}

            {/* Zero Trust Footer */}
            <div className="border-t border-white/10 pt-3 text-[10px] text-zinc-400 flex items-center justify-between">
              <span>Standard NIST AES-GCM • PBKDF2 100 000 itérations</span>
              <button
                onClick={() => setShowDriveModal(false)}
                className="px-3 py-1 rounded-lg border border-white/10 text-zinc-300 hover:text-white cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
