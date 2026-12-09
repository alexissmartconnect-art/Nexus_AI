import { getServerIdToken, ID_TOKEN_HEADER } from './serverIdentity';
import { applyCloudUserMemory, readUserMemory } from './userMemory';
import { localThemeChoice } from './studioTheme';
import type { AIProviderId, ApiKeyRecord } from '../types';
import { getSubscriptionPrefsStorageKey, mergePrefs, sanitizePrefs, type SubscriptionPrefs } from './subscriptionArbitrage';
import {
  internModelStorageKey,
  migrateLegacySkillsStorage,
  normalizeSkills,
  skillsInChatStorageKey,
  skillsStorageKey,
  writeInternModel,
  writeSkillsInChat,
  writeSkillsSilently,
} from './skillsStorage';
import {
  ACTIVE_USER_UID_STORAGE_KEY,
  getMcpServersStorageKey,
  getUserApiKeyStorageKey,
  getUserStorageKey,
} from './userStorageKeys';

export const RUNTIME_SETTINGS_OWNER_KEY = 'cockpit_runtime_settings_owner_uid';

const GLOBAL_RUNTIME_MIRROR_KEYS = [
  'cockpit_orchestrator_lead_model',
  'cockpit_chef_delegation_mode',
  'cockpit_chef_fallback_model',
  'cockpit_model_priority_order',
  'cockpit_zero_retention_enabled',
  'cockpit_dlp_scrubbing_enabled',
  'cockpit_privacy_cloak_enabled',
  'cockpit_monthly_budget',
  'cockpit_budget_killswitch_active',
  'cockpit_budget_hard_limit',
  'laptek_studio_params',
  'nexus_orb_engine_mode',
  'nexus_orb_live_voice',
  'nexus_orb_live_thinking',
  'nexus_orb_voice_tts',
  'nexus_orb_continuous',
  'cockpit_brand_kit_v1',
  'cockpit_laptek_knowledge_base',
  'nexus_tools_favorites_v1',
  'nexus_tools_layout_v1',
] as const;

/** Nettoie les clés de runtime globales afin qu'aucun réglage (ZDR, DLP, Brand Kit, Budget) ne fuie vers un autre compte. */
export function clearRuntimeAccountMirror(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    for (const k of GLOBAL_RUNTIME_MIRROR_KEYS) {
      localStorage.removeItem(k);
    }
    localStorage.removeItem(RUNTIME_SETTINGS_OWNER_KEY);
  } catch {}
}

export const OFFICIAL_PROVIDER_IDS = [
  'gemini',
  'openrouter',
  'anthropic',
  'openai',
  'deepseek',
  'mistral',
  'groq',
  'qwen',
  'agnes',
  'ifm',
  'zai',
  'meta',
  'cloudflare',
  'pollinations',
] as const;

export type OfficialProviderId = (typeof OFFICIAL_PROVIDER_IDS)[number];

/** Région choisie par fournisseur (clés NON interchangeables entre régions). */
export type ProviderRegionsState = Record<string, { region?: string; workspaceId?: string }>;

export interface UserAccountSettings {
  providerRegions?: ProviderRegionsState;
  orchestratorLead?: string;
  chefDelegationMode?: 'economical_free' | 'balanced' | 'lead_only';
  chefFallbackModel?: string;
  customPriorityOrder?: string[];
  zeroRetentionEnabled?: boolean;
  dlpScrubbingEnabled?: boolean;
  privacyCloakEnabled?: boolean;
  dailyBudgetEur?: number;
  monthlyBudgetEur?: number;
  budgetKillSwitchActive?: boolean;
  budgetHardLimitEur?: number;
  aiTimeoutMs?: number;
  cloudflareAccountId?: string;
  cloudflareApiToken?: string;
  falApiKey?: string;
  /** Renvoyé par le serveur à la place des secrets de réglages (indice d'affichage seulement). */
  secretHints?: Partial<Record<'cloudflareApiToken' | 'falApiKey', string>>;
  mainInternModel?: string;
  /** Appliquer mes méthodes actives dans le chat (désactivé par défaut). */
  aiSkillsInChat?: boolean;
  studioParams?: {
    temperature: number;
    topP: number;
    maxTokens: number;
    systemPrompt: string;
    modelId: string;
  };
  theme?: 'dark' | 'light';
  /** Préférences Voice Orb (isolation par compte). */
  voiceOrbEngineMode?: string;
  voiceOrbLiveVoice?: string;
  voiceOrbLiveThinking?: boolean;
  voiceOrbVoiceTts?: boolean;
  voiceOrbContinuous?: boolean;
  /** Grosses structures JSON synchronisées telles quelles (Local + Coffre Serveur + Firestore). */
  brandKit?: Record<string, unknown>;
  enterpriseKnowledge?: unknown;
  aiSkills?: unknown;
  /** Ancienne mémoire de profil (lecture seule : importée une fois dans userMemory). */
  persistentMemories?: unknown;
  /** Mémoire du compte (faits durables), rangée par uid. */
  userMemory?: unknown;
  toolFavorites?: unknown;
  toolLayout?: unknown;
  mcpServers?: unknown[];
  /** Arbitrage abonnements : abonnements cochés et prix saisis à la main (par compte). */
  subscriptionPrefs?: SubscriptionPrefs;
  updatedAt?: number;
}

const OFFICIAL_PROVIDER_SET = new Set<string>(OFFICIAL_PROVIDER_IDS);

export function normalizeProviderId(rawProvider?: string, rawId?: string): AIProviderId | 'other' {
  const p = (rawProvider || '').trim().toLowerCase();
  const id = (rawId || '').trim().toLowerCase();

  if (p === 'google' || p === 'gemini' || id === 'k_gemini_server' || id === 'k_gemini') {
    return 'gemini';
  }
  if (p === 'claude' || p === 'anthropic' || id === 'k_anthropic') {
    return 'anthropic';
  }
  if (p === 'dashscope' || p === 'alibaba' || p === 'qwen' || id === 'k_qwen') {
    return 'qwen';
  }
  if (p === 'ifm' || p === 'k2' || p === 'k2-horizon' || p === 'k2horizon' || id === 'k_ifm') {
    return 'ifm';
  }
  if (p === 'meta' || p === 'meta ai' || p === 'muse' || p === 'meta muse' || id === 'k_meta') {
    return 'meta';
  }
  if (p === 'zai' || p === 'z.ai' || p === 'z-ai' || p === 'zhipu' || p === 'glm' || id === 'k_zai') {
    return 'zai';
  }
  if (p === 'cloudflare' || p === 'workers-ai' || p === 'workersai' || id === 'k_cloudflare') {
    return 'cloudflare';
  }
  if (OFFICIAL_PROVIDER_SET.has(p)) {
    return p as OfficialProviderId;
  }
  for (const official of OFFICIAL_PROVIDER_IDS) {
    if (id === `k_${official}`) {
      return official;
    }
  }
  return (p || 'other') as AIProviderId | 'other';
}

export function isOfficialProvider(provider?: string): provider is OfficialProviderId {
  return Boolean(provider && OFFICIAL_PROVIDER_SET.has(provider));
}

export function isPlaceholderSecret(rawKey?: string): boolean {
  if (!rawKey || typeof rawKey !== 'string') return true;
  const trimmed = rawKey.trim();
  if (!trimmed) return true;
  if (trimmed.includes('serveur') || trimmed.includes('Intégré')) return true;
  // Masque d'affichage (« sk-c••••4735 ») : jamais une vraie clé, ne doit jamais écraser une clé réelle.
  if (/[\u2022\u25CF\u2026\u2217]/.test(trimmed) || /\*{3,}/.test(trimmed)) return true;
  return false;
}

export function sanitizeApiKeyRecord(record: ApiKeyRecord): ApiKeyRecord {
  const provider = normalizeProviderId(record.provider, record.id);
  const canonicalId = isOfficialProvider(provider) ? `k_${provider}` : record.id || `k_${Date.now()}`;
  const cleanKey = isPlaceholderSecret(record.key) ? '' : record.key.trim();
  const base: ApiKeyRecord = { ...record, id: canonicalId, provider, key: cleanKey };
  // Une vraie clé présente localement rend les métadonnées de masquage du serveur sans objet.
  if (cleanKey) {
    delete base.hasKey;
    delete base.keyHint;
    delete base.masked;
  }
  return base;
}

/** Retire les métadonnées « clé masquée par le serveur » (édition explicite par l'utilisateur, écriture Firestore). */
export function stripKeyMaskMeta<T extends Partial<ApiKeyRecord>>(record: T): T {
  const copy = { ...record };
  delete copy.hasKey;
  delete copy.keyHint;
  delete copy.masked;
  return copy;
}

/**
 * Normalizes and merges multiple API key lists into a single canonical list.
 * - Official providers are deduplicated into canonical `k_<provider>` slots.
 * - An empty template key NEVER overwrites a non-empty user key.
 * - When two sources both have a non-empty key for the same provider, the later source wins.
 */
export function normalizeAndMergeApiKeys(
  baseTemplate: ApiKeyRecord[],
  ...sources: Array<ApiKeyRecord[] | null | undefined>
): ApiKeyRecord[] {
  const officialMap = new Map<OfficialProviderId, ApiKeyRecord>();
  const customMap = new Map<string, ApiKeyRecord>();

  for (const item of baseTemplate || []) {
    if (!item) continue;
    const sanitized = sanitizeApiKeyRecord(item);
    if (isOfficialProvider(sanitized.provider)) {
      officialMap.set(sanitized.provider, sanitized);
    } else if (sanitized.id) {
      customMap.set(sanitized.id, sanitized);
    }
  }

  for (const list of sources) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const sanitized = sanitizeApiKeyRecord(raw);
      if (isOfficialProvider(sanitized.provider)) {
        const existing = officialMap.get(sanitized.provider);
        if (!existing) {
          officialMap.set(sanitized.provider, sanitized);
        } else {
          const hasNewSecret = Boolean(sanitized.key.trim());
          const hasExistingSecret = Boolean(existing.key.trim());
          if (hasNewSecret) {
            // Une vraie clé arrive : les métadonnées de masque de l'ancien enregistrement n'ont plus lieu d'être.
            officialMap.set(sanitized.provider, stripKeyMaskMeta({
              ...existing,
              ...sanitized,
              id: `k_${sanitized.provider}`,
              provider: sanitized.provider,
              key: sanitized.key.trim(),
            }));
          } else if (!hasExistingSecret) {
            officialMap.set(sanitized.provider, {
              ...existing,
              ...sanitized,
              id: `k_${sanitized.provider}`,
              provider: sanitized.provider,
              key: '',
            });
          }
        }
      } else if (sanitized.id) {
        const existing = customMap.get(sanitized.id);
        if (!existing) {
          customMap.set(sanitized.id, sanitized);
        } else {
          const nextKey = sanitized.key.trim() || existing.key.trim();
          const mergedCustom = { ...existing, ...sanitized, key: nextKey };
          customMap.set(sanitized.id, nextKey ? stripKeyMaskMeta(mergedCustom) : mergedCustom);
        }
      }
    }
  }

  const orderedOfficial: ApiKeyRecord[] = OFFICIAL_PROVIDER_IDS.map((prov) => {
    const found = officialMap.get(prov);
    if (found) return found;
    return {
      id: `k_${prov}`,
      provider: prov,
      service: prov.toUpperCase(),
      key: '',
      date: new Date().toLocaleDateString('fr-FR'),
    };
  });

  return [...orderedOfficial, ...Array.from(customMap.values())];
}

/**
 * Updates or inserts a single API key record into `currentKeys`,
 * deduplicating official providers so empty duplicate slots never shadow the saved key.
 */
export function upsertApiKeyRecord(
  currentKeys: ApiKeyRecord[],
  record: ApiKeyRecord
): ApiKeyRecord[] {
  // Édition explicite : si l'utilisateur vide la clé, ce n'est PAS « conserver la clé masquée du serveur ».
  const sanitized = sanitizeApiKeyRecord(stripKeyMaskMeta(record));
  const normalizedList = normalizeAndMergeApiKeys([], currentKeys);

  if (isOfficialProvider(sanitized.provider)) {
    let matched = false;
    const updated = normalizedList.map((item) => {
      if (normalizeProviderId(item.provider, item.id) === sanitized.provider) {
        matched = true;
        return stripKeyMaskMeta({
          ...item,
          ...sanitized,
          id: `k_${sanitized.provider}`,
          provider: sanitized.provider,
        });
      }
      return item;
    });
    if (!matched) {
      return [sanitized, ...updated];
    }
    return updated;
  }

  const idx = normalizedList.findIndex((item) => item.id === sanitized.id);
  if (idx > -1) {
    const copy = [...normalizedList];
    copy[idx] = stripKeyMaskMeta({ ...copy[idx], ...sanitized });
    return copy;
  }
  return [...normalizedList, sanitized];
}

/**
 * Finds the best matching API key record for a given provider.
 * Always prioritizes a record with a non-empty `key.trim()` over an empty template slot.
 */
export function findProviderKeyRecord(
  apiKeys: ApiKeyRecord[] | null | undefined,
  provider: string
): ApiKeyRecord | undefined {
  if (!Array.isArray(apiKeys) || apiKeys.length === 0) return undefined;
  const target = normalizeProviderId(provider);

  const matching = apiKeys.filter(
    (k) => k && normalizeProviderId(k.provider, k.id) === target
  );
  if (matching.length === 0) return undefined;

  const withSecret = matching.find((k) => !isPlaceholderSecret(k.key));
  return withSecret || matching[0];
}

/**
 * Converts an array of ApiKeyRecord into a simple `{ [provider]: key }` map of non-empty keys.
 */
export function apiKeyRecordsToMap(
  apiKeys: ApiKeyRecord[] | null | undefined
): Record<string, string> {
  const map: Record<string, string> = {};
  if (!Array.isArray(apiKeys)) return map;
  for (const item of apiKeys) {
    if (!item || isPlaceholderSecret(item.key)) continue;
    const prov = normalizeProviderId(item.provider, item.id);
    if (prov && !map[prov]) {
      map[prov] = item.key.trim();
    }
  }
  return map;
}

export function getAccountSettingsStorageKey(uid?: string | null): string {
  return getUserStorageKey(uid, 'account_settings');
}

export function loadLocalAccountSettings(uid?: string | null): UserAccountSettings {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(getAccountSettingsStorageKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as UserAccountSettings) : {};
  } catch {
    return {};
  }
}

export function getMcpServersSettingsKey(uid?: string | null): string {
  return getMcpServersStorageKey(uid);
}

function parseJsonSetting(raw: string | null): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function collectRuntimeAccountSettings(uid?: string | null): UserAccountSettings {
  const existing = loadLocalAccountSettings(uid);
  try {
    if (typeof localStorage === 'undefined') return existing;
    const runtimeOwner =
      localStorage.getItem(RUNTIME_SETTINGS_OWNER_KEY) ||
      localStorage.getItem(ACTIVE_USER_UID_STORAGE_KEY);
    const allowGlobalMirror = !uid || !runtimeOwner || runtimeOwner === uid;
    const readMirror = (key: string): string | null =>
      allowGlobalMirror ? localStorage.getItem(key) : null;

    const lead = readMirror('cockpit_orchestrator_lead_model');
    const delegation = readMirror('cockpit_chef_delegation_mode') as
      | 'economical_free'
      | 'balanced'
      | 'lead_only'
      | null;
    const fallback = readMirror('cockpit_chef_fallback_model');
    const priorityRaw = readMirror('cockpit_model_priority_order');
    const zdrRaw = readMirror('cockpit_zero_retention_enabled');
    const dlpRaw = readMirror('cockpit_dlp_scrubbing_enabled');
    const cloakRaw = readMirror('cockpit_privacy_cloak_enabled');
    const monthlyRaw =
      localStorage.getItem(getUserStorageKey(uid, 'monthly_budget')) ||
      readMirror('cockpit_monthly_budget');
    const dailyRaw = localStorage.getItem(getUserStorageKey(uid, 'daily_budget_eur'));
    const killSwitchRaw = readMirror('cockpit_budget_killswitch_active');
    const hardLimitRaw = readMirror('cockpit_budget_hard_limit');
    const themeRaw = (readMirror('laptek_studio_theme') ||
      readMirror('nexus_theme_mode')) as 'dark' | 'light' | null;
    // Méthodes IA : stockage PAR COMPTE (l'ancien contenu global n'est repris que par le premier compte connecté).
    if (uid) migrateLegacySkillsStorage(uid);
    const mainInternRaw = uid ? localStorage.getItem(internModelStorageKey(uid)) : null;
    const studioParamsRaw = readMirror('laptek_studio_params');
    const orbEngineRaw = readMirror('nexus_orb_engine_mode');
    const orbVoiceRaw = readMirror('nexus_orb_live_voice');
    const orbThinkingRaw = readMirror('nexus_orb_live_thinking');
    const orbTtsRaw = readMirror('nexus_orb_voice_tts');
    const orbContinuousRaw = readMirror('nexus_orb_continuous');
    const brandKitRaw = readMirror('cockpit_brand_kit_v1');
    const knowledgeRaw = readMirror('cockpit_laptek_knowledge_base');
    const skillsRaw = uid ? localStorage.getItem(skillsStorageKey(uid)) : null;
    const skillsInChatRaw = uid ? localStorage.getItem(skillsInChatStorageKey(uid)) : null;
    const favoritesRaw = readMirror('nexus_tools_favorites_v1');
    const layoutRaw = readMirror('nexus_tools_layout_v1');
    const mcpRaw = localStorage.getItem(getMcpServersStorageKey(uid));
    // Le plus récent entre le choix local et celui déjà présent dans le cliché de réglages.
    const subscriptionPrefsLocal = mergePrefs(
      existing.subscriptionPrefs,
      parseJsonSetting(localStorage.getItem(getSubscriptionPrefsStorageKey(uid)))
    );

    let customPriorityOrder = existing.customPriorityOrder;
    if (priorityRaw) {
      try {
        const parsed = JSON.parse(priorityRaw);
        if (Array.isArray(parsed)) customPriorityOrder = parsed;
      } catch {}
    }

    const studioParamsParsed = parseJsonSetting(studioParamsRaw);
    const brandKitParsed = parseJsonSetting(brandKitRaw);
    const knowledgeParsed = parseJsonSetting(knowledgeRaw);
    const skillsParsed = parseJsonSetting(skillsRaw);
    const userMemoryState = uid ? readUserMemory(uid) : null;
    const favoritesParsed = parseJsonSetting(favoritesRaw);
    const layoutParsed = parseJsonSetting(layoutRaw);
    const mcpParsed = parseJsonSetting(mcpRaw);

    return {
      ...existing,
      ...(lead ? { orchestratorLead: lead } : {}),
      ...(delegation ? { chefDelegationMode: delegation } : {}),
      ...(fallback ? { chefFallbackModel: fallback } : {}),
      ...(customPriorityOrder ? { customPriorityOrder } : {}),
      zeroRetentionEnabled:
        zdrRaw !== null ? zdrRaw !== 'false' : (existing.zeroRetentionEnabled ?? true),
      dlpScrubbingEnabled:
        dlpRaw !== null ? dlpRaw !== 'false' : (existing.dlpScrubbingEnabled ?? true),
      ...(cloakRaw !== null
        ? { privacyCloakEnabled: cloakRaw === 'true' }
        : existing.privacyCloakEnabled !== undefined
        ? { privacyCloakEnabled: existing.privacyCloakEnabled }
        : {}),
      ...(monthlyRaw && !Number.isNaN(Number(monthlyRaw))
        ? { monthlyBudgetEur: Number(monthlyRaw) }
        : {}),
      ...(dailyRaw && !Number.isNaN(Number(dailyRaw))
        ? { dailyBudgetEur: Number(dailyRaw) }
        : {}),
      ...(killSwitchRaw !== null
        ? { budgetKillSwitchActive: killSwitchRaw === 'true' }
        : existing.budgetKillSwitchActive !== undefined
        ? { budgetKillSwitchActive: existing.budgetKillSwitchActive }
        : {}),
      ...(hardLimitRaw && !Number.isNaN(Number(hardLimitRaw))
        ? { budgetHardLimitEur: Number(hardLimitRaw) }
        : {}),
      ...(themeRaw === 'dark' || themeRaw === 'light' ? { theme: themeRaw } : {}),
      ...(mainInternRaw ? { mainInternModel: mainInternRaw } : {}),
      ...(studioParamsParsed && typeof studioParamsParsed === 'object'
        ? { studioParams: studioParamsParsed as UserAccountSettings['studioParams'] }
        : {}),
      ...(orbEngineRaw ? { voiceOrbEngineMode: orbEngineRaw } : {}),
      ...(orbVoiceRaw ? { voiceOrbLiveVoice: orbVoiceRaw } : {}),
      ...(orbThinkingRaw !== null ? { voiceOrbLiveThinking: orbThinkingRaw === 'true' } : {}),
      ...(orbTtsRaw !== null ? { voiceOrbVoiceTts: orbTtsRaw !== 'false' } : {}),
      ...(orbContinuousRaw !== null ? { voiceOrbContinuous: orbContinuousRaw === 'true' } : {}),
      ...(brandKitParsed && typeof brandKitParsed === 'object'
        ? { brandKit: brandKitParsed as Record<string, unknown> }
        : {}),
      ...(knowledgeParsed !== undefined ? { enterpriseKnowledge: knowledgeParsed } : {}),
      ...(skillsParsed !== undefined ? { aiSkills: normalizeSkills(skillsParsed) } : {}),
      ...(skillsInChatRaw !== null ? { aiSkillsInChat: skillsInChatRaw === 'true' } : {}),
      ...(userMemoryState && (userMemoryState.facts.length || userMemoryState.updatedAt) ? { userMemory: userMemoryState } : {}),
      ...(favoritesParsed !== undefined ? { toolFavorites: favoritesParsed } : {}),
      ...(layoutParsed !== undefined ? { toolLayout: layoutParsed } : {}),
      ...(Array.isArray(mcpParsed) ? { mcpServers: mcpParsed } : {}),
      ...(subscriptionPrefsLocal.updatedAt > 0 ? { subscriptionPrefs: subscriptionPrefsLocal } : {}),
      updatedAt: existing.updatedAt || Date.now(),
    };
  } catch {
    return existing;
  }
}

export function saveLocalAccountSettings(
  uid: string | null | undefined,
  partial: Partial<UserAccountSettings>
): UserAccountSettings {
  const current = collectRuntimeAccountSettings(uid);
  const merged: UserAccountSettings = {
    ...current,
    ...partial,
    updatedAt: Date.now(),
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getAccountSettingsStorageKey(uid), JSON.stringify(merged));
    }
  } catch {}
  applyAccountSettingsToRuntime(uid, merged, false);
  return merged;
}

export function applyAccountSettingsToRuntime(
  uid: string | null | undefined,
  settings: UserAccountSettings | null | undefined,
  persistSnapshot = true
): void {
  if (!settings || typeof settings !== 'object') return;
  try {
    if (typeof localStorage === 'undefined') return;
    const targetOwner = uid || 'guest';
    const prevOwner = localStorage.getItem(RUNTIME_SETTINGS_OWNER_KEY);
    if (prevOwner && prevOwner !== targetOwner) {
      clearRuntimeAccountMirror();
    }
    localStorage.setItem(RUNTIME_SETTINGS_OWNER_KEY, targetOwner);

    if (typeof settings.orchestratorLead === 'string' && settings.orchestratorLead) {
      localStorage.setItem('cockpit_orchestrator_lead_model', settings.orchestratorLead);
    }
    if (
      settings.chefDelegationMode === 'economical_free' ||
      settings.chefDelegationMode === 'balanced' ||
      settings.chefDelegationMode === 'lead_only'
    ) {
      localStorage.setItem('cockpit_chef_delegation_mode', settings.chefDelegationMode);
    }
    if (typeof settings.chefFallbackModel === 'string' && settings.chefFallbackModel) {
      localStorage.setItem('cockpit_chef_fallback_model', settings.chefFallbackModel);
    }
    if (Array.isArray(settings.customPriorityOrder) && settings.customPriorityOrder.length > 0) {
      localStorage.setItem(
        'cockpit_model_priority_order',
        JSON.stringify(settings.customPriorityOrder)
      );
    }
    if (typeof settings.zeroRetentionEnabled === 'boolean') {
      localStorage.setItem(
        'cockpit_zero_retention_enabled',
        settings.zeroRetentionEnabled ? 'true' : 'false'
      );
    }
    if (typeof settings.dlpScrubbingEnabled === 'boolean') {
      localStorage.setItem(
        'cockpit_dlp_scrubbing_enabled',
        settings.dlpScrubbingEnabled ? 'true' : 'false'
      );
    }
    if (typeof settings.privacyCloakEnabled === 'boolean') {
      localStorage.setItem(
        'cockpit_privacy_cloak_enabled',
        settings.privacyCloakEnabled ? 'true' : 'false'
      );
    }
    if (typeof settings.monthlyBudgetEur === 'number' && Number.isFinite(settings.monthlyBudgetEur)) {
      localStorage.setItem(
        getUserStorageKey(uid, 'monthly_budget'),
        String(settings.monthlyBudgetEur)
      );
      localStorage.setItem('cockpit_monthly_budget', String(settings.monthlyBudgetEur));
    }
    if (typeof settings.dailyBudgetEur === 'number' && Number.isFinite(settings.dailyBudgetEur)) {
      localStorage.setItem(
        getUserStorageKey(uid, 'daily_budget_eur'),
        String(settings.dailyBudgetEur)
      );
    }
    if (typeof settings.budgetKillSwitchActive === 'boolean') {
      localStorage.setItem(
        'cockpit_budget_killswitch_active',
        settings.budgetKillSwitchActive ? 'true' : 'false'
      );
    }
    if (typeof settings.budgetHardLimitEur === 'number' && Number.isFinite(settings.budgetHardLimitEur)) {
      localStorage.setItem('cockpit_budget_hard_limit', String(settings.budgetHardLimitEur));
    }
    if (settings.theme === 'dark' || settings.theme === 'light') {
      const restoredTheme = localThemeChoice() ?? settings.theme;
      localStorage.setItem('nexus_theme_mode', restoredTheme);
      localStorage.setItem('laptek_studio_theme', restoredTheme);
      try {
        window.dispatchEvent(new CustomEvent('nexus_theme_restored', { detail: { theme: restoredTheme } }));
      } catch {}
    }
    if (uid && typeof settings.mainInternModel === 'string' && settings.mainInternModel) {
      writeInternModel(uid, settings.mainInternModel, undefined, true);
    }
    if (settings.studioParams && typeof settings.studioParams === 'object') {
      localStorage.setItem('laptek_studio_params', JSON.stringify(settings.studioParams));
    }
    if (typeof settings.voiceOrbEngineMode === 'string' && settings.voiceOrbEngineMode) {
      localStorage.setItem('nexus_orb_engine_mode', settings.voiceOrbEngineMode);
    }
    if (typeof settings.voiceOrbLiveVoice === 'string' && settings.voiceOrbLiveVoice) {
      localStorage.setItem('nexus_orb_live_voice', settings.voiceOrbLiveVoice);
    }
    if (typeof settings.voiceOrbLiveThinking === 'boolean') {
      localStorage.setItem('nexus_orb_live_thinking', String(settings.voiceOrbLiveThinking));
    }
    if (typeof settings.voiceOrbVoiceTts === 'boolean') {
      localStorage.setItem('nexus_orb_voice_tts', String(settings.voiceOrbVoiceTts));
    }
    if (typeof settings.voiceOrbContinuous === 'boolean') {
      localStorage.setItem('nexus_orb_continuous', String(settings.voiceOrbContinuous));
    }
    if (settings.brandKit && typeof settings.brandKit === 'object') {
      localStorage.setItem('cockpit_brand_kit_v1', JSON.stringify(settings.brandKit));
    }
    if (settings.enterpriseKnowledge !== undefined) {
      localStorage.setItem('cockpit_laptek_knowledge_base', JSON.stringify(settings.enterpriseKnowledge));
    }
    if (uid && (Array.isArray(settings.aiSkills) || (settings.aiSkills && typeof settings.aiSkills === 'object' && Array.isArray((settings.aiSkills as { skills?: unknown }).skills)))) {
      // Toujours normalisé (un cloud ancien ou corrompu ne doit jamais faire planter l'écran) et rangé sous CE compte.
      writeSkillsSilently(uid, settings.aiSkills);
    }
    if (uid && typeof settings.aiSkillsInChat === 'boolean') {
      writeSkillsInChat(uid, settings.aiSkillsInChat, undefined, true);
    }
    if (uid && (settings.userMemory !== undefined || settings.persistentMemories !== undefined)) {
      // Jamais de clé globale : tout est rangé sous CE compte.
      applyCloudUserMemory(uid, settings);
    }
    if (settings.toolFavorites !== undefined) {
      localStorage.setItem('nexus_tools_favorites_v1', JSON.stringify(settings.toolFavorites));
    }
    if (settings.toolLayout !== undefined) {
      localStorage.setItem('nexus_tools_layout_v1', JSON.stringify(settings.toolLayout));
    }
    if (Array.isArray(settings.mcpServers)) {
      localStorage.setItem(getMcpServersStorageKey(uid), JSON.stringify(settings.mcpServers));
    }
    if (settings.subscriptionPrefs !== undefined) {
      const key = getSubscriptionPrefsStorageKey(uid);
      const local = parseJsonSetting(localStorage.getItem(key));
      const winner = mergePrefs(local, sanitizePrefs(settings.subscriptionPrefs));
      if (winner.updatedAt > 0) localStorage.setItem(key, JSON.stringify(winner));
    }
    if (persistSnapshot) {
      const current = loadLocalAccountSettings(uid);
      localStorage.setItem(
        getAccountSettingsStorageKey(uid),
        JSON.stringify({
          ...current,
          ...settings,
          updatedAt: settings.updatedAt || Date.now(),
        })
      );
    }
  } catch {}
}

export interface ServerAccountStateResponse {
  ok: boolean;
  uid: string;
  updatedAt: number;
  apiKeys: ApiKeyRecord[];
  settings: UserAccountSettings;
  /** Vrai quand le serveur a masqué les clés (`key` vide + `hasKey`/`keyHint`). */
  masked?: boolean;
  /** Lecture en clair demandée mais refusée : la connexion date de plus de 5 min (ré-authentification requise). */
  revealDenied?: 'reauth_required';
  revealMaxAgeSec?: number;
}

/** Clé connue du seul serveur (coffre) : `key` vide mais `hasKey` posé par le serveur. Utilisable par l'IA, invisible au client. */
export function isServerOnlyKey(record: Partial<ApiKeyRecord> | null | undefined): boolean {
  return Boolean(record && record.hasKey && isPlaceholderSecret(record.key));
}

export function countServerOnlyKeys(records: ApiKeyRecord[] | null | undefined): number {
  return Array.isArray(records) ? records.filter((k) => isServerOnlyKey(k)).length : 0;
}

/** Une clé existe-t-elle pour cet enregistrement (chez nous ou dans le coffre serveur) ? */
export function hasStoredKey(record: Partial<ApiKeyRecord> | null | undefined): boolean {
  return Boolean(record && (!isPlaceholderSecret(record.key) || record.hasKey));
}

/** Texte d'affichage d'une clé enregistrée : « ••••1234 » (locale) ou l'indice fourni par le serveur. Jamais la clé entière. */
export function storedKeyHint(record: Partial<ApiKeyRecord> | null | undefined): string {
  if (!record) return '';
  if (!isPlaceholderSecret(record.key)) return `••••${record.key!.trim().slice(-4)}`;
  if (record.hasKey) {
    const hint = (record.keyHint || '').replace(/^[\u2026.]+/, '').trim();
    return `••••${hint.replace(/[^A-Za-z0-9_-]/g, '')}`;
  }
  return '';
}

export type RevealResult =
  | { status: 'revealed'; apiKeys: ApiKeyRecord[] }
  | { status: 'reauth_required' }
  | { status: 'unavailable' };

/**
 * Relit les clés EN CLAIR depuis le coffre serveur (`?reveal=1`). Le serveur ne les donne qu'à une connexion de
 * moins de 5 min : sinon `reauth_required` (il faut se ré-authentifier puis réessayer). Aucune écriture ici.
 */
export async function revealAccountKeysFromServer(
  uid: string,
  fetchImpl: typeof fetch = typeof fetch !== 'undefined' ? fetch : (undefined as never)
): Promise<RevealResult> {
  if (!uid || !fetchImpl) return { status: 'unavailable' };
  try {
    const res = await fetchImpl('/api/account/state?reveal=1', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json', 'x-account-uid': uid },
    });
    if (!res.ok) return { status: 'unavailable' };
    const data = (await res.json()) as ServerAccountStateResponse;
    if (!data?.ok || !Array.isArray(data.apiKeys)) return { status: 'unavailable' };
    if (data.revealDenied === 'reauth_required' || data.masked) return { status: 'reauth_required' };
    return { status: 'revealed', apiKeys: data.apiKeys };
  } catch {
    return { status: 'unavailable' };
  }
}

/**
 * Fusionne les clés révélées dans la liste actuelle : une clé réelle remplace toujours un masque ou un vide,
 * un masque ne remplace jamais une clé réelle, les clés locales absentes du serveur sont conservées.
 */
export function mergeRevealedKeys(current: ApiKeyRecord[], revealed: ApiKeyRecord[]): ApiKeyRecord[] {
  return normalizeAndMergeApiKeys([], current, revealed);
}

export async function loadAccountStateFromServer(
  uid: string
): Promise<ServerAccountStateResponse | null> {
  if (!uid || typeof fetch === 'undefined') return null;
  try {
    // `reveal=1` : le serveur ne renvoie les clés en clair que pour une connexion de moins de 5 min (nouvel appareil).
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-account-uid': uid,
    };
    const idToken = await getServerIdToken();
    if (idToken) headers[ID_TOKEN_HEADER] = idToken;
    const res = await fetch('/api/account/state?reveal=1', {
      method: 'GET',
      headers,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.ok) return null;
    return data as ServerAccountStateResponse;
  } catch {
    return null;
  }
}

export async function syncAccountStateToServer(
  uid: string | null | undefined,
  payload: {
    apiKeys?: ApiKeyRecord[];
    settings?: Partial<UserAccountSettings>;
    replaceKeys?: boolean;
    /** Secrets de réglages à effacer explicitement côté serveur (« cloudflareApiToken », « falApiKey »). */
    clearSecretSettings?: Array<'cloudflareApiToken' | 'falApiKey'>;
  }
): Promise<ServerAccountStateResponse | null> {
  if (!uid || typeof fetch === 'undefined') return null;
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-account-uid': uid,
    };
    const idToken = await getServerIdToken();
    if (idToken) headers[ID_TOKEN_HEADER] = idToken;
    const res = await fetch('/api/account/state', {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        uid,
        ...payload,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.ok) return null;
    return data as ServerAccountStateResponse;
  } catch {
    return null;
  }
}

export function persistUserApiKeysEverywhere(
  uid: string | null | undefined,
  apiKeys: ApiKeyRecord[],
  options?: { replaceKeys?: boolean }
): void {
  try {
    if (typeof localStorage !== 'undefined') {
      const storageKey = getUserApiKeyStorageKey(uid);
      localStorage.setItem(storageKey, JSON.stringify(apiKeys));
    }
  } catch {}
  if (uid) {
    void syncAccountStateToServer(uid, {
      apiKeys,
      replaceKeys: options?.replaceKeys,
    });
  }
}
