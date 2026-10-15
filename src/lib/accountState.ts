import type { AIProviderId, ApiKeyRecord } from '../types';
import { getUserApiKeyStorageKey, getUserStorageKey } from './userStorageKeys';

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
] as const;

export type OfficialProviderId = (typeof OFFICIAL_PROVIDER_IDS)[number];

export interface UserAccountSettings {
  orchestratorLead?: string;
  chefDelegationMode?: 'economical_free' | 'balanced' | 'lead_only';
  chefFallbackModel?: string;
  customPriorityOrder?: string[];
  zeroRetentionEnabled?: boolean;
  dlpScrubbingEnabled?: boolean;
  dailyBudgetEur?: number;
  monthlyBudgetEur?: number;
  aiTimeoutMs?: number;
  cloudflareAccountId?: string;
  cloudflareApiToken?: string;
  falApiKey?: string;
  studioParams?: {
    temperature: number;
    topP: number;
    maxTokens: number;
    systemPrompt: string;
    modelId: string;
  };
  theme?: 'dark' | 'light';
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
  return false;
}

export function sanitizeApiKeyRecord(record: ApiKeyRecord): ApiKeyRecord {
  const provider = normalizeProviderId(record.provider, record.id);
  const canonicalId = isOfficialProvider(provider) ? `k_${provider}` : record.id || `k_${Date.now()}`;
  const cleanKey = isPlaceholderSecret(record.key) ? '' : record.key.trim();

  return {
    ...record,
    id: canonicalId,
    provider,
    key: cleanKey,
  };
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
            officialMap.set(sanitized.provider, {
              ...existing,
              ...sanitized,
              id: `k_${sanitized.provider}`,
              provider: sanitized.provider,
              key: sanitized.key.trim(),
            });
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
          customMap.set(sanitized.id, {
            ...existing,
            ...sanitized,
            key: nextKey,
          });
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
  const sanitized = sanitizeApiKeyRecord(record);
  const normalizedList = normalizeAndMergeApiKeys([], currentKeys);

  if (isOfficialProvider(sanitized.provider)) {
    let matched = false;
    const updated = normalizedList.map((item) => {
      if (normalizeProviderId(item.provider, item.id) === sanitized.provider) {
        matched = true;
        return {
          ...item,
          ...sanitized,
          id: `k_${sanitized.provider}`,
          provider: sanitized.provider,
        };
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
    copy[idx] = { ...copy[idx], ...sanitized };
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

export function collectRuntimeAccountSettings(uid?: string | null): UserAccountSettings {
  const existing = loadLocalAccountSettings(uid);
  try {
    if (typeof localStorage === 'undefined') return existing;
    const lead = localStorage.getItem('cockpit_orchestrator_lead_model');
    const delegation = localStorage.getItem('cockpit_chef_delegation_mode') as
      | 'economical_free'
      | 'balanced'
      | 'lead_only'
      | null;
    const fallback = localStorage.getItem('cockpit_chef_fallback_model');
    const priorityRaw = localStorage.getItem('cockpit_model_priority_order');
    const zdrRaw = localStorage.getItem('cockpit_zero_retention_enabled');
    const dlpRaw = localStorage.getItem('cockpit_dlp_scrubbing_enabled');
    const monthlyRaw =
      localStorage.getItem(getUserStorageKey(uid, 'monthly_budget')) ||
      localStorage.getItem('cockpit_monthly_budget');
    const dailyRaw = localStorage.getItem(getUserStorageKey(uid, 'daily_budget_eur'));
    const themeRaw = localStorage.getItem('nexus_theme_mode') as 'dark' | 'light' | null;

    let customPriorityOrder = existing.customPriorityOrder;
    if (priorityRaw) {
      try {
        const parsed = JSON.parse(priorityRaw);
        if (Array.isArray(parsed)) customPriorityOrder = parsed;
      } catch {}
    }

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
      ...(monthlyRaw && !Number.isNaN(Number(monthlyRaw))
        ? { monthlyBudgetEur: Number(monthlyRaw) }
        : {}),
      ...(dailyRaw && !Number.isNaN(Number(dailyRaw))
        ? { dailyBudgetEur: Number(dailyRaw) }
        : {}),
      ...(themeRaw === 'dark' || themeRaw === 'light' ? { theme: themeRaw } : {}),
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
    if (settings.theme === 'dark' || settings.theme === 'light') {
      localStorage.setItem('nexus_theme_mode', settings.theme);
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
}

export async function loadAccountStateFromServer(
  uid: string
): Promise<ServerAccountStateResponse | null> {
  if (!uid || typeof fetch === 'undefined') return null;
  try {
    const res = await fetch('/api/account/state', {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-account-uid': uid,
      },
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
  }
): Promise<ServerAccountStateResponse | null> {
  if (!uid || typeof fetch === 'undefined') return null;
  try {
    const res = await fetch('/api/account/state', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-account-uid': uid,
      },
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
