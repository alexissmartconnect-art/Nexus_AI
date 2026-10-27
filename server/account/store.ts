import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { getVerifiedUid, idTokenCandidateOf, verifyFirebaseIdToken } from '../middleware/auth.ts';
import { isProductionMode } from '../runtime/mode.ts';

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
  // Masque d'affichage (« sk-c••••4735 ») : jamais une vraie clé, ne doit pas écraser ni être envoyé à un fournisseur.
  if (/[\u2022\u25CF\u2026\u2217]/.test(trimmed) || /\*{3,}/.test(trimmed)) return true;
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

/** Plafond du cache mémoire (clés déchiffrées) : les comptes les moins récents sont évincés. */
const MEMORY_STORE_MAX = 200;
const memoryStore = new Map<string, AccountVaultRecord>();

function rememberRecord(uid: string, record: AccountVaultRecord): void {
  memoryStore.delete(uid);
  memoryStore.set(uid, record);
  while (memoryStore.size > MEMORY_STORE_MAX) {
    const oldest = memoryStore.keys().next().value;
    if (oldest === undefined) break;
    memoryStore.delete(oldest);
  }
}

/** Copie profonde : un appelant ne doit jamais pouvoir muter l'enregistrement mis en cache. */
function cloneRecord(record: AccountVaultRecord): AccountVaultRecord {
  return structuredClone(record);
}

function getVaultDir(): string {
  return process.env.ACCOUNT_VAULT_DIR?.trim() || path.join(process.cwd(), '.data', 'accounts');
}

/** Longueur minimale du secret en production (un secret court se devine par force brute sur un fichier volé). */
export const MIN_PROD_VAULT_SECRET_LENGTH = 24;

export class VaultSecretMissingError extends Error {
  readonly code = 'VAULT_SECRET_MISSING';
  constructor(reason: 'missing' | 'too-short' = 'missing') {
    super(
      (reason === 'too-short'
        ? `Coffre de comptes indisponible : ACCOUNT_VAULT_SECRET est trop court (minimum ${MIN_PROD_VAULT_SECRET_LENGTH} caractères). `
        : "Coffre de comptes indisponible : ACCOUNT_VAULT_SECRET n'est pas défini. ") +
        'Définissez un secret long et aléatoire (ex. `openssl rand -base64 48`), puis redémarrez le serveur. Ne le changez jamais ensuite.'
    );
    this.name = 'VaultSecretMissingError';
  }
}

/**
 * Le fichier du coffre existe mais ne peut pas être déchiffré : ACCOUNT_VAULT_SECRET a changé,
 * ou le fichier est corrompu / falsifié / appartient à un autre compte.
 * On NE répond PAS « coffre vide » et on n'écrase RIEN : l'ancien secret permet encore de tout récupérer.
 */
export class VaultUnreadableError extends Error {
  readonly code = 'VAULT_UNREADABLE';
  constructor() {
    super(
      'Le coffre de ce compte ne peut pas être déchiffré : ACCOUNT_VAULT_SECRET a changé depuis l’enregistrement, ' +
        'ou le fichier est corrompu. Remettez le secret d’origine pour retrouver vos clés (rien n’a été écrasé). ' +
        'Sinon, réinitialisez le coffre (DELETE /api/account/state) et ressaisissez vos clés.'
    );
    this.name = 'VaultUnreadableError';
  }
}

let devSecretCache: { dir: string; secret: string } | null = null;

/**
 * Hors production uniquement : secret aléatoire généré une fois et conservé
 * (0600) à côté du coffre, pour que le développement local survive aux
 * redémarrages sans qu'aucun secret ne soit écrit en dur dans le code.
 */
function getOrCreateDevSecret(): string {
  const dir = getVaultDir();
  if (devSecretCache?.dir === dir) return devSecretCache.secret;
  const file = path.join(dir, '.vault-secret');
  let secret = '';
  try {
    secret = fs.readFileSync(file, 'utf8').trim();
  } catch {
    // Pas encore de fichier : on en crée un ci-dessous.
  }
  if (!secret) {
    secret = crypto.randomBytes(48).toString('base64');
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(file, secret, { mode: 0o600 });
    } catch {
      // Dossier en lecture seule : le secret reste valable pour ce processus (cache mémoire).
    }
  }
  devSecretCache = { dir, secret };
  return secret;
}

/**
 * Jamais de secret codé en dur, et jamais APP_API_KEY (clé de scripts, partagée et susceptible
 * d'être tournée : la réutiliser rendrait tous les coffres illisibles). En production, le secret
 * est obligatoire.
 */
export function getVaultSecret(): string {
  const configured = process.env.ACCOUNT_VAULT_SECRET?.trim();
  if (isProductionMode()) {
    if (!configured) throw new VaultSecretMissingError('missing');
    if (configured.length < MIN_PROD_VAULT_SECRET_LENGTH) throw new VaultSecretMissingError('too-short');
    return configured;
  }
  return configured || getOrCreateDevSecret();
}

/** Clé AES par compte : HKDF-SHA256(secret, info = uid). Rapide (le secret est déjà à forte entropie) et distincte par uid. */
function deriveKey(uid: string): Buffer {
  return Buffer.from(
    crypto.hkdfSync('sha256', Buffer.from(getVaultSecret(), 'utf8'), Buffer.from('nexus-account-vault-v2'), Buffer.from(`key:${uid}`), 32),
  );
}

/** Ancienne dérivation (v1), conservée uniquement pour migrer les fichiers existants. */
function deriveLegacyKey(uid: string): Buffer {
  return crypto.scryptSync(getVaultSecret(), `nexus-account-vault:${uid}`, 32);
}

/**
 * Nom de fichier = HMAC(secret, uid) : non prédictible sans le secret (l'ancien sha256(uid)
 * permettait de savoir quel fichier appartient à quel compte à partir d'un simple uid),
 * toujours de la forme [0-9a-f]{64} : aucune traversée de chemin possible via l'uid.
 */
function getFilePathForUid(uid: string): string {
  const name = crypto.createHmac('sha256', getVaultSecret()).update(`nexus-vault-file:${uid}`).digest('hex');
  return path.join(getVaultDir(), `${name}.enc.json`);
}

function getLegacyFilePathForUid(uid: string): string {
  const hash = crypto.createHash('sha256').update(uid).digest('hex');
  return path.join(getVaultDir(), `${hash}.enc.json`);
}

function aadFor(uid: string): Buffer {
  return Buffer.from(`nexus-vault:v2:${uid}`, 'utf8');
}

function decryptFile(filePath: string, uid: string, legacy: boolean): AccountVaultRecord {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { iv?: string; tag?: string; ciphertext?: string };
  if (!raw?.iv || !raw?.tag || !raw?.ciphertext) throw new VaultUnreadableError();
  const decipher = crypto.createDecipheriv('aes-256-gcm', legacy ? deriveLegacyKey(uid) : deriveKey(uid), Buffer.from(raw.iv, 'base64'));
  if (!legacy) decipher.setAAD(aadFor(uid));
  decipher.setAuthTag(Buffer.from(raw.tag, 'base64'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(raw.ciphertext, 'base64')), decipher.final()]).toString('utf8');
  const parsed = JSON.parse(decrypted) as AccountVaultRecord;
  if (!parsed || parsed.uid !== uid) throw new VaultUnreadableError();
  return parsed;
}

const CANARY_FILE = '.vault-check';
const CANARY_TEXT = 'nexus-vault-canary-v1';
let canaryVerified: { dir: string; secret: string } | null = null;

/**
 * Le nom de fichier d'un compte dépend du secret : si ACCOUNT_VAULT_SECRET change, aucun fichier n'est
 * retrouvé et le coffre aurait l'air VIDE (puis serait recréé à côté, ancien fichier orphelin).
 * Un fichier témoin chiffré avec le secret courant détecte ce cas : erreur claire, rien n'est écrit.
 */
function assertSecretMatchesVault(create: boolean): void {
  const dir = getVaultDir();
  const secret = getVaultSecret();
  if (canaryVerified?.dir === dir && canaryVerified.secret === secret) return;
  const file = path.join(dir, CANARY_FILE);
  const key = deriveKey('__canary__');
  const aad = Buffer.from('nexus-vault:canary', 'utf8');
  if (fs.existsSync(file)) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { iv: string; tag: string; ciphertext: string };
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(raw.iv, 'base64'));
      decipher.setAAD(aad);
      decipher.setAuthTag(Buffer.from(raw.tag, 'base64'));
      const text = Buffer.concat([decipher.update(Buffer.from(raw.ciphertext, 'base64')), decipher.final()]).toString('utf8');
      if (text !== CANARY_TEXT) throw new Error('canary');
    } catch {
      throw new VaultUnreadableError();
    }
    canaryVerified = { dir, secret };
    return;
  }
  if (!create) return;
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(aad);
    const ciphertext = Buffer.concat([cipher.update(CANARY_TEXT, 'utf8'), cipher.final()]);
    const tmp = `${file}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') }), { mode: 0o600 });
    fs.renameSync(tmp, file);
    canaryVerified = { dir, secret };
  } catch {
    // Dossier en lecture seule : le cache mémoire prend le relais (déjà signalé à l'écriture).
  }
}

function readRecordFromDisk(uid: string): AccountVaultRecord | null {
  // Hors des try : un secret manquant ou changé doit remonter, pas ressembler à « coffre vide ».
  assertSecretMatchesVault(false);
  const filePath = getFilePathForUid(uid);
  if (fs.existsSync(filePath)) {
    try {
      return decryptFile(filePath, uid, false);
    } catch (err) {
      if (err instanceof VaultSecretMissingError) throw err;
      throw new VaultUnreadableError();
    }
  }
  const legacyPath = getLegacyFilePathForUid(uid);
  if (fs.existsSync(legacyPath)) {
    let record: AccountVaultRecord;
    try {
      record = decryptFile(legacyPath, uid, true);
    } catch {
      throw new VaultUnreadableError();
    }
    // Migration : réécriture au format v2 puis suppression de l'ancien fichier.
    if (writeRecordToDisk(record)) {
      try { fs.unlinkSync(legacyPath); } catch { /* sera réessayé à la prochaine lecture */ }
    }
    return record;
  }
  return null;
}

function writeRecordToDisk(record: AccountVaultRecord): boolean {
  // Hors du try : sans secret on refuse d'enregistrer, au lieu de chiffrer avec une valeur connue.
  assertSecretMatchesVault(true);
  const key = deriveKey(record.uid);
  const target = getFilePathForUid(record.uid);
  try {
    const dir = getVaultDir();
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(aadFor(record.uid));
    const plaintext = Buffer.from(JSON.stringify(record), 'utf8');
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    const payload = { v: 2, iv: iv.toString('base64'), tag: tag.toString('base64'), ciphertext: ciphertext.toString('base64') };
    // Écriture atomique : un crash au milieu ne laisse jamais un coffre tronqué (donc « illisible »).
    const tmp = `${target}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload), { mode: 0o600 });
    fs.renameSync(tmp, target);
    return true;
  } catch {
    // En environnement read-only, le cache mémoire prend le relais sans faire échouer la requête.
    console.error('[vault] écriture disque impossible : les clés ne survivront pas à un redémarrage (dossier en lecture seule ?).');
    return false;
  }
}

function sanitizeUid(rawUid: unknown): string | null {
  if (typeof rawUid !== 'string') return null;
  const trimmed = rawUid.trim();
  if (!trimmed || trimmed.length > 128) return null;
  if (!/^[a-zA-Z0-9._:@-]+$/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Identité du compte : uniquement un Firebase ID token dont la signature a été vérifiée.
 * Jamais le body, la query ni un en-tête libre en production. Les raccourcis non vérifiés
 * (JWT décodé sans signature, x-account-uid…) n'existent qu'en développement/test explicite.
 */
export async function resolveAuthenticatedUid(req: Request): Promise<string | null> {
  const already = getVerifiedUid(req);
  if (already) return sanitizeUid(already);
  const token = idTokenCandidateOf(req);
  if (token) {
    const verified = await verifyFirebaseIdToken(token);
    if (verified?.sub) return sanitizeUid(verified.sub);
  }

  const allowUnverified = !isProductionMode() && process.env.FIREBASE_FORCE_VERIFY !== 'true';
  if (!allowUnverified) return null;

  if (token) {
    const parts = token.split('.');
    if (parts.length === 3) {
      try {
        const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { sub?: string; user_id?: string };
        const fallbackSub = sanitizeUid(claims?.sub || claims?.user_id);
        if (fallbackSub) return fallbackSub;
      } catch { /* token illisible : on essaie les en-têtes de développement */ }
    }
  }
  const headerUid = sanitizeUid(req.headers?.['x-account-uid'] ?? req.headers?.['x-user-uid']);
  if (headerUid) return headerUid;
  const bodyObj = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
  const bodyUid = sanitizeUid(bodyObj?.uid);
  if (bodyUid) return bodyUid;
  return sanitizeUid((req.query as Record<string, unknown> | undefined)?.uid);
}

export function getAccountState(uid: string): AccountVaultRecord {
  const cached = memoryStore.get(uid);
  if (cached) return cloneRecord(cached);
  const disk = readRecordFromDisk(uid);
  if (disk) {
    rememberRecord(uid, disk);
    return cloneRecord(disk);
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
  writeRecordToDisk(updated);
  rememberRecord(uid, updated);
  return cloneRecord(updated);
}

export function deleteAccountState(uid: string): boolean {
  memoryStore.delete(uid);
  try {
    for (const filePath of [getFilePathForUid(uid), getLegacyFilePathForUid(uid)]) {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
    return true;
  } catch {
    return false;
  }
}

export function clearAccountMemoryStoreForTests(): void {
  memoryStore.clear();
  canaryVerified = null;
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

/**
 * Resolve account keys only after the account identity has been verified.
 * In production, never select a vault record from an unverified JWT payload.
 */
export async function resolveRequestAccountKeys(req?: Request): Promise<Record<string, string>> {
  if (!req) return {};
  const uid = await resolveAuthenticatedUid(req);
  if (!uid) return {};
  try {
    return getAccountApiKeysMap(uid);
  } catch (err) {
    if (err instanceof VaultSecretMissingError || err instanceof VaultUnreadableError) return {};
    throw err;
  }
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
  try {
    const state = getAccountState(uid);
    return { uid, apiKeys: getAccountApiKeysMap(uid), settings: state.settings || {} };
  } catch (err) {
    if (err instanceof VaultSecretMissingError || err instanceof VaultUnreadableError) {
      return { uid, apiKeys: {}, settings: {} };
    }
    throw err;
  }
}

/** Erreur réelle et claire (503 si le secret du coffre manque), jamais un faux succès. */
export function sendVaultError(res: Response, err: unknown): void {
  if (err instanceof VaultSecretMissingError || err instanceof VaultUnreadableError) {
    res.status(503).json({ ok: false, code: err.code, error: err.message });
    return;
  }
  console.error('[vault] erreur interne :', (err as Error)?.message);
  res.status(500).json({
    ok: false,
    error: isProductionMode() ? 'Coffre de comptes : erreur interne.' : `Coffre de comptes : ${(err as Error)?.message || 'erreur interne'}`,
  });
}

export function registerAccountRoutes(app: Express): void {
  app.get('/api/account/state', async (req: Request, res: Response) => {
    const uid = await resolveAuthenticatedUid(req);
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Authentification du compte requise.' });
      return;
    }
    let state: AccountVaultRecord;
    try {
      state = getAccountState(uid);
    } catch (err) {
      sendVaultError(res, err);
      return;
    }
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

    let updated: AccountVaultRecord;
    try {
      updated = saveAccountState(uid, { apiKeys, settings, replaceKeys });
    } catch (err) {
      sendVaultError(res, err);
      return;
    }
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
    if (!deleteAccountState(uid)) {
      res.status(500).json({ ok: false, error: 'Coffre de comptes : suppression impossible.' });
      return;
    }
    res.json({ ok: true, uid });
  });
}
