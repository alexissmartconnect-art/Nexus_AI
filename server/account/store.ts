import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { idTokenCandidateOf, verifyFirebaseIdToken } from '../middleware/auth.ts';

export interface StoredApiKeyItem {
  id: string;
  provider: string;
  service?: string;
  name?: string;
  key: string;
  notes?: string;
  date?: string;
  status?: string;
  [extra: string]: unknown;
}

export interface AccountVaultRecord {
  uid: string;
  updatedAt: number;
  apiKeys: StoredApiKeyItem[];
  settings: Record<string, unknown>;
}

const OFFICIAL_PROVIDERS = new Set([
  'gemini',
  'openrouter',
  'anthropic',
  'openai',
  'deepseek',
  'mistral',
  'groq',
  'qwen',
  'agnes',
]);

function normalizeProvider(rawProvider?: string, rawId?: string): string {
  const p = String(rawProvider || '').trim().toLowerCase();
  const id = String(rawId || '').trim().toLowerCase();
  if (p === 'google' || p === 'gemini' || id === 'k_gemini_server' || id === 'k_gemini') {
    return 'gemini';
  }
  if (p === 'claude' || p === 'anthropic' || id === 'k_anthropic') {
    return 'anthropic';
  }
  if (p === 'dashscope' || p === 'alibaba' || p === 'qwen' || id === 'k_qwen') {
    return 'qwen';
  }
  if (OFFICIAL_PROVIDERS.has(p)) return p;
  for (const official of OFFICIAL_PROVIDERS) {
    if (id === `k_${official}`) return official;
  }
  return p || 'other';
}

function isPlaceholderKey(rawKey?: unknown): boolean {
  if (typeof rawKey !== 'string') return true;
  const trimmed = rawKey.trim();
  if (!trimmed) return true;
  if (trimmed.includes('serveur') || trimmed.includes('Intégré')) return true;
  return false;
}

function sanitizeKeyItem(raw: StoredApiKeyItem): StoredApiKeyItem {
  const provider = normalizeProvider(raw.provider, raw.id);
  const id = OFFICIAL_PROVIDERS.has(provider) ? `k_${provider}` : String(raw.id || `k_${Date.now()}`);
  const key = isPlaceholderKey(raw.key) ? '' : String(raw.key).trim();
  return {
    ...raw,
    id,
    provider,
    key,
  };
}

export function mergeStoredApiKeys(
  existing: StoredApiKeyItem[],
  incoming: StoredApiKeyItem[],
  replaceKeys = false
): StoredApiKeyItem[] {
  if (replaceKeys) {
    const map = new Map<string, StoredApiKeyItem>();
    for (const raw of incoming || []) {
      if (!raw || typeof raw !== 'object') continue;
      const item = sanitizeKeyItem(raw);
      const slot = OFFICIAL_PROVIDERS.has(item.provider) ? `prov:${item.provider}` : `id:${item.id}`;
      const prev = map.get(slot);
      if (!prev || item.key || !prev.key) {
        map.set(slot, item);
      }
    }
    return Array.from(map.values());
  }

  const slotMap = new Map<string, StoredApiKeyItem>();
  for (const raw of existing || []) {
    if (!raw || typeof raw !== 'object') continue;
    const item = sanitizeKeyItem(raw);
    const slot = OFFICIAL_PROVIDERS.has(item.provider) ? `prov:${item.provider}` : `id:${item.id}`;
    slotMap.set(slot, item);
  }

  for (const raw of incoming || []) {
    if (!raw || typeof raw !== 'object') continue;
    const item = sanitizeKeyItem(raw);
    const slot = OFFICIAL_PROVIDERS.has(item.provider) ? `prov:${item.provider}` : `id:${item.id}`;
    const prev = slotMap.get(slot);
    if (!prev) {
      slotMap.set(slot, item);
    } else if (item.key) {
      slotMap.set(slot, { ...prev, ...item, key: item.key });
    } else if (!prev.key) {
      slotMap.set(slot, { ...prev, ...item, key: '' });
    }
  }

  return Array.from(slotMap.values());
}

const memoryStore = new Map<string, AccountVaultRecord>();

function getVaultDir(): string {
  return process.env.ACCOUNT_VAULT_DIR?.trim() || path.join(process.cwd(), '.data', 'accounts');
}

function getVaultSecret(): string {
  return (
    process.env.ACCOUNT_VAULT_SECRET?.trim() ||
    process.env.APP_API_KEY?.trim() ||
    'nexus-local-account-vault-key-v1'
  );
}

function deriveKey(uid: string): Buffer {
  return crypto.scryptSync(getVaultSecret(), `nexus-account-vault:${uid}`, 32);
}

function getFilePathForUid(uid: string): string {
  const hash = crypto.createHash('sha256').update(uid).digest('hex');
  return path.join(getVaultDir(), `${hash}.enc.json`);
}

function readRecordFromDisk(uid: string): AccountVaultRecord | null {
  try {
    const filePath = getFilePathForUid(uid);
    if (!fs.existsSync(filePath)) return null;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      iv?: string;
      tag?: string;
      ciphertext?: string;
    };
    if (!raw?.iv || !raw?.tag || !raw?.ciphertext) return null;
    const key = deriveKey(uid);
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(raw.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(raw.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(raw.ciphertext, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(decrypted) as AccountVaultRecord;
    if (!parsed || parsed.uid !== uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeRecordToDisk(record: AccountVaultRecord): void {
  try {
    const dir = getVaultDir();
    fs.mkdirSync(dir, { recursive: true });
    const key = deriveKey(record.uid);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plaintext = Buffer.from(JSON.stringify(record), 'utf8');
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    const payload = {
      v: 1,
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: ciphertext.toString('base64'),
    };
    fs.writeFileSync(getFilePathForUid(record.uid), JSON.stringify(payload), { mode: 0o600 });
  } catch {
    // En environnement read-only, le cache mémoire prend le relais sans faire échouer la requête.
  }
}

function sanitizeUid(rawUid: unknown): string | null {
  if (typeof rawUid !== 'string') return null;
  const trimmed = rawUid.trim();
  if (!trimmed || trimmed.length > 128) return null;
  if (!/^[a-zA-Z0-9._:@-]+$/.test(trimmed)) return null;
  return trimmed;
}

export async function resolveAuthenticatedUid(req: Request): Promise<string | null> {
  const token = idTokenCandidateOf(req);
  if (token) {
    const verified = await verifyFirebaseIdToken(token);
    if (verified?.sub) {
      return sanitizeUid(verified.sub);
    }
    const isProd = process.env.NODE_ENV === 'production';
    const forceVerify = process.env.FIREBASE_FORCE_VERIFY === 'true';
    if (!isProd && !forceVerify) {
      const parts = token.split('.');
      if (parts.length === 3) {
        try {
          const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
            sub?: string;
            user_id?: string;
          };
          const fallbackSub = sanitizeUid(claims?.sub || claims?.user_id);
          if (fallbackSub) return fallbackSub;
        } catch {}
      }
    }
  }

  const isProd = process.env.NODE_ENV === 'production';
  const forceVerify = process.env.FIREBASE_FORCE_VERIFY === 'true';
  if (!isProd && !forceVerify) {
    const headerUid = sanitizeUid(req.headers?.['x-account-uid'] ?? req.headers?.['x-user-uid']);
    if (headerUid) return headerUid;
    const bodyObj = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    const bodyUid = sanitizeUid(bodyObj?.uid);
    if (bodyUid) return bodyUid;
    const queryUid = sanitizeUid((req.query as Record<string, unknown> | undefined)?.uid);
    if (queryUid) return queryUid;
  }

  return null;
}

export function getAccountState(uid: string): AccountVaultRecord {
  const cached = memoryStore.get(uid);
  if (cached) return cached;
  const disk = readRecordFromDisk(uid);
  if (disk) {
    memoryStore.set(uid, disk);
    return disk;
  }
  const empty: AccountVaultRecord = {
    uid,
    updatedAt: 0,
    apiKeys: [],
    settings: {},
  };
  return empty;
}

export function saveAccountState(
  uid: string,
  input: {
    apiKeys?: StoredApiKeyItem[];
    settings?: Record<string, unknown>;
    replaceKeys?: boolean;
  }
): AccountVaultRecord {
  const current = getAccountState(uid);
  const nextKeys = Array.isArray(input.apiKeys)
    ? mergeStoredApiKeys(current.apiKeys, input.apiKeys, Boolean(input.replaceKeys))
    : current.apiKeys;
  const nextSettings =
    input.settings && typeof input.settings === 'object'
      ? { ...current.settings, ...input.settings, updatedAt: Date.now() }
      : current.settings;

  const updated: AccountVaultRecord = {
    uid,
    updatedAt: Date.now(),
    apiKeys: nextKeys,
    settings: nextSettings,
  };
  memoryStore.set(uid, updated);
  writeRecordToDisk(updated);
  return updated;
}

export function deleteAccountState(uid: string): boolean {
  memoryStore.delete(uid);
  try {
    const filePath = getFilePathForUid(uid);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return true;
  } catch {
    return false;
  }
}

export function clearAccountMemoryStoreForTests(): void {
  memoryStore.clear();
}

export function getAccountApiKeysMap(uid: string): Record<string, string> {
  const record = getAccountState(uid);
  const map: Record<string, string> = {};
  for (const item of record.apiKeys) {
    if (!item || isPlaceholderKey(item.key)) continue;
    const prov = normalizeProvider(item.provider, item.id);
    if (prov && !map[prov]) {
      map[prov] = item.key.trim();
    }
  }
  return map;
}

export function resolveRequestAccountKeysSync(req?: Request): Record<string, string> {
  if (!req) return {};
  const token = idTokenCandidateOf(req);
  let uid: string | null = null;
  if (token) {
    const parts = token.split('.');
    if (parts.length === 3) {
      try {
        const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
          sub?: string;
          user_id?: string;
        };
        uid = sanitizeUid(claims?.sub || claims?.user_id);
      } catch {}
    }
  }
  if (!uid) {
    const isProd = process.env.NODE_ENV === 'production';
    const forceVerify = process.env.FIREBASE_FORCE_VERIFY === 'true';
    if (!isProd && !forceVerify) {
      uid =
        sanitizeUid(req.headers?.['x-account-uid'] ?? req.headers?.['x-user-uid']) ||
        sanitizeUid((req.body as Record<string, unknown> | undefined)?.uid) ||
        sanitizeUid((req.query as Record<string, unknown> | undefined)?.uid);
    }
  }
  if (!uid) return {};
  return getAccountApiKeysMap(uid);
}

export async function resolveRequestAccountContext(req: Request): Promise<{
  uid: string | null;
  apiKeys: Record<string, string>;
  settings: Record<string, unknown>;
}> {
  const uid = await resolveAuthenticatedUid(req);
  if (!uid) {
    return { uid: null, apiKeys: {}, settings: {} };
  }
  const state = getAccountState(uid);
  return {
    uid,
    apiKeys: getAccountApiKeysMap(uid),
    settings: state.settings || {},
  };
}

export function registerAccountRoutes(app: Express): void {
  app.get('/api/account/state', async (req: Request, res: Response) => {
    const uid = await resolveAuthenticatedUid(req);
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Authentification du compte requise.' });
      return;
    }
    const state = getAccountState(uid);
    res.json({
      ok: true,
      uid: state.uid,
      updatedAt: state.updatedAt,
      apiKeys: state.apiKeys,
      settings: state.settings,
      state,
    });
  });

  const handleSave = async (req: Request, res: Response) => {
    const uid = await resolveAuthenticatedUid(req);
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Authentification du compte requise.' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const apiKeys = Array.isArray(body.apiKeys) ? (body.apiKeys as StoredApiKeyItem[]) : undefined;
    const settings =
      body.settings && typeof body.settings === 'object'
        ? (body.settings as Record<string, unknown>)
        : undefined;
    const replaceKeys = Boolean(body.replaceKeys);

    const updated = saveAccountState(uid, { apiKeys, settings, replaceKeys });
    res.json({
      ok: true,
      uid: updated.uid,
      updatedAt: updated.updatedAt,
      apiKeys: updated.apiKeys,
      settings: updated.settings,
      state: updated,
    });
  };

  app.put('/api/account/state', handleSave);
  app.post('/api/account/state', handleSave);

  app.delete('/api/account/state', async (req: Request, res: Response) => {
    const uid = await resolveAuthenticatedUid(req);
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Authentification du compte requise.' });
      return;
    }
    deleteAccountState(uid);
    res.json({ ok: true, uid });
  });
}
