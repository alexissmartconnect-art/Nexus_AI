import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { getVerifiedClaims, getVerifiedUid, hasRecentSignIn, idTokenCandidateOf, verifyFirebaseIdToken } from '../middleware/auth.ts';
import { isProductionMode } from '../runtime/mode.ts';
import type { SkillBoxItem } from '../../src/lib/skillBoxCore.ts';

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
  /** Boîte à skills du compte (consignes réutilisables, sans aucun secret) : chiffrée avec le reste du coffre. */
  skills?: SkillBoxItem[];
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
  'huggingface',
  'ifm',
  'zai',
  'meta',
  'cloudflare',
  'pollinations',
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
  if (p === 'hf' || p === 'hugging face' || p === 'hugging-face' || id === 'k_hf') return 'huggingface';
  if (p === 'ifm' || p === 'k2' || p === 'k2-horizon' || p === 'k2horizon' || id === 'k_ifm') return 'ifm';
  if (p === 'meta' || p === 'meta ai' || p === 'muse' || p === 'meta muse' || id === 'k_meta') return 'meta';
  if (p === 'zai' || p === 'z.ai' || p === 'z-ai' || p === 'zhipu' || p === 'glm' || id === 'k_zai') return 'zai';
  if (p === 'cloudflare' || p === 'workers-ai' || p === 'workersai' || id === 'k_cloudflare') return 'cloudflare';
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

/** Métadonnées de masquage ajoutées aux réponses GET : jamais enregistrées dans le coffre. */
const MASK_META_FIELDS = ['hasKey', 'keyHint', 'masked'] as const;

/**
 * Une valeur de clé qui ressemble à un masque d'affichage (« •••• », « …a1b2 », « ****1234 »)
 * n'est JAMAIS une vraie clé : elle ne doit jamais écraser la clé enregistrée.
 */
export function looksMaskedKey(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (!v) return false;
  return /[\u2022\u25CF\u2026]/.test(v) || /\*{3,}/.test(v);
}

function sanitizeKeyItem(raw: StoredApiKeyItem): StoredApiKeyItem {
  const provider = normalizeProvider(raw.provider, raw.id);
  const id = OFFICIAL_PROVIDERS.has(provider) ? `k_${provider}` : String(raw.id || `k_${Date.now()}`);
  const key = isPlaceholderKey(raw.key) || looksMaskedKey(raw.key) ? '' : String(raw.key).trim();
  const clean: StoredApiKeyItem = { ...raw, id, provider, key };
  // Le client renvoie l'indicateur « clé présente côté serveur » : il se traduit par « ne touche pas à cette clé ».
  for (const f of MASK_META_FIELDS) delete (clean as Record<string, unknown>)[f];
  return clean;
}

/** Vrai quand le client signale « clé inchangée, présente côté serveur » (réponse masquée renvoyée telle quelle). */
function isKeepMarker(raw: StoredApiKeyItem): boolean {
  return (raw as Record<string, unknown>).hasKey === true && (isPlaceholderKey(raw.key) || looksMaskedKey(raw.key));
}

export function mergeStoredApiKeys(
  existing: StoredApiKeyItem[],
  incoming: StoredApiKeyItem[],
  replaceKeys = false
): StoredApiKeyItem[] {
  if (replaceKeys) {
    const map = new Map<string, StoredApiKeyItem>();
    const previousBySlot = new Map<string, StoredApiKeyItem>();
    for (const raw of existing || []) {
      if (!raw || typeof raw !== 'object') continue;
      const prev = sanitizeKeyItem(raw);
      previousBySlot.set(OFFICIAL_PROVIDERS.has(prev.provider) ? `prov:${prev.provider}` : `id:${prev.id}`, prev);
    }
    for (const raw of incoming || []) {
      if (!raw || typeof raw !== 'object') continue;
      let item = sanitizeKeyItem(raw);
      const slot = OFFICIAL_PROVIDERS.has(item.provider) ? `prov:${item.provider}` : `id:${item.id}`;
      // Version masquée renvoyée par le client : la clé enregistrée est conservée, jamais effacée ni remplacée par le masque.
      if (isKeepMarker(raw) && !item.key) {
        const prev = previousBySlot.get(slot);
        if (prev?.key) item = { ...item, key: prev.key };
      }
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
  const fromEnv = process.env.ACCOUNT_VAULT_DIR?.trim();
  if (fromEnv) return fromEnv;
  // Hébergement « versions + current » (Hostinger et équivalents) : la racine de l'application
  // est une version qui sera remplacée au prochain déploiement. Le coffre est alors ancré dans
  // le répertoire parent stable (ex. hbuilds/vault-data/accounts) pour que les clés enregistrées
  // survivent aux déploiements au lieu d'être orphelines dans l'ancienne version.
  const base = path.resolve(process.cwd(), '..', '..');
  if (fs.existsSync(path.join(base, 'versions')) && fs.existsSync(path.join(base, 'current'))) {
    return path.join(base, 'vault-data', 'accounts');
  }
  return path.join(process.cwd(), '.data', 'accounts');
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

let hostSecretCache: { dir: string; secret: string } | null = null;

/**
 * Secret long auto-généré (48 octets aléatoires, base64 → 64 caractères), persisté (0600)
 * à côté du coffre (.vault-secret), partagé par développement et production (auto-réparation).
 * Jamais codé en dur, jamais dérivé d'APP_API_KEY (clé de scripts, partagée et susceptible
 * d'être tournée : la réutiliser rendrait tous les coffres illisibles).
 */
function getOrCreateHostSecret(dir: string): string {
  if (hostSecretCache?.dir === dir) return hostSecretCache.secret;
  const file = path.join(dir, '.vault-secret');
  let secret = '';
  try {
    const raw = fs.readFileSync(file, 'utf8').trim();
    if (raw.length >= MIN_PROD_VAULT_SECRET_LENGTH) secret = raw;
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
  hostSecretCache = { dir, secret };
  return secret;
}

/** Dérivation pure de la clé d'un compte pour un secret donné (testable sans état global). */
export function deriveKeyForSecret(uid: string, secret: string): Buffer {
  return Buffer.from(
    crypto.hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.from('nexus-account-vault-v2'), Buffer.from(`key:${uid}`), 32),
  );
}

/**
 * Vrai si le fichier témoin du coffre (.vault-check) se déchiffre avec ce secret :
 * c'est lui qui prouve qu'un secret est le « bon » pour un coffre existant.
 */
function canaryDecryptsWith(secret: string, dir: string): boolean {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, CANARY_FILE), 'utf8')) as { iv: string; tag: string; ciphertext: string };
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKeyForSecret('__canary__', secret), Buffer.from(raw.iv, 'base64'));
    decipher.setAAD(Buffer.from('nexus-vault:canary', 'utf8'));
    decipher.setAuthTag(Buffer.from(raw.tag, 'base64'));
    const text = Buffer.concat([decipher.update(Buffer.from(raw.ciphertext, 'base64')), decipher.final()]).toString('utf8');
    return text === CANARY_TEXT;
  } catch {
    return false;
  }
}

/**
 * Sélection du secret du coffre, auto-réparatrice : plus jamais d'erreur 503 « secret manquant ».
 * - Coffre existant (fichier témoin) : seuls les secrets capables de le déchiffrer sont acceptés
 *   (ACCOUNT_VAULT_SECRET d'abord, puis le secret hôte persisté). Aucun des deux → VaultUnreadableError
 *   (échec fermé, rien n'est écrasé ; remettre l'ancien secret restaure tout).
 * - Coffre neuf : ACCOUNT_VAULT_SECRET valide (≥ 24 caractères) s'il est fourni ; sinon un secret
 *   long aléatoire est généré et persisté à côté du coffre (.vault-secret).
 */
export function getVaultSecret(): string {
  const dir = getVaultDir();
  const configured = (process.env.ACCOUNT_VAULT_SECRET ?? '').trim();
  if (fs.existsSync(path.join(dir, CANARY_FILE))) {
    if (configured && canaryDecryptsWith(configured, dir)) return configured;
    const host = getOrCreateHostSecret(dir);
    if (canaryDecryptsWith(host, dir)) return host;
    throw new VaultUnreadableError();
  }
  if (configured.length >= MIN_PROD_VAULT_SECRET_LENGTH) {
    return configured;
  }
  const host = getOrCreateHostSecret(dir);
  console.warn(
    `[vault] ${configured ? `ACCOUNT_VAULT_SECRET trop court (< ${MIN_PROD_VAULT_SECRET_LENGTH} caractères) : ignoré.` : 'ACCOUNT_VAULT_SECRET absent :'}` +
      ' un secret long aléatoire a été généré et persisté dans le dossier du coffre (.vault-secret). ' +
      'Pour le contrôler explicitement, définissez ACCOUNT_VAULT_SECRET (≥ 24 caractères, aléatoire, ex. `openssl rand -base64 48`) puis redémarrez — ne le changez jamais ensuite.',
  );
  return host;
}

/** Clé AES par compte : HKDF-SHA256(secret, info = uid). Rapide (le secret est déjà à forte entropie) et distincte par uid. */
function deriveKey(uid: string): Buffer {
  return deriveKeyForSecret(uid, getVaultSecret());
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
    if (!canaryDecryptsWith(secret, dir)) throw new VaultUnreadableError();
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
    /** Secrets de réglages à effacer explicitement (une chaîne vide seule ne les efface pas : elle peut venir d'une copie masquée). */
    clearSecretSettings?: string[];
    /** Écriture faite par le serveur MCP lui-même (jetons OAuth inclus) : pas de filtrage navigateur. */
    trustedMcpWrite?: boolean;
    /** Boîte à skills complète (déjà nettoyée par `sanitizeSkillList`) ; absent = inchangée. */
    skills?: SkillBoxItem[];
  }
): AccountVaultRecord {
  const current = getAccountState(uid);
  const nextKeys = Array.isArray(input.apiKeys)
    ? mergeStoredApiKeys(current.apiKeys, input.apiKeys, Boolean(input.replaceKeys))
    : current.apiKeys;
  let nextSettings: Record<string, unknown> = current.settings;
  if (input.settings && typeof input.settings === 'object') {
    const incoming: Record<string, unknown> = { ...input.settings };
    delete incoming.secretHints;
    const toClear = new Set((input.clearSecretSettings || []).filter((k) => (SECRET_SETTING_KEYS as readonly string[]).includes(k)));
    for (const k of SECRET_SETTING_KEYS) {
      const v = incoming[k];
      if (toClear.has(k)) {
        incoming[k] = '';
      } else if (typeof v !== 'string' || !v.trim() || looksMaskedKey(v)) {
        // Vide, masque ou absent : le secret déjà enregistré est conservé.
        delete incoming[k];
      }
    }
    if (Array.isArray(incoming.mcpServers)) {
      // Une copie masquée (sans authToken) ne doit pas effacer le jeton déjà enregistré.
      const prev = new Map<string, Record<string, unknown>>();
      for (const m of (Array.isArray(current.settings?.mcpServers) ? current.settings.mcpServers : []) as any[]) {
        if (m && typeof m.id === 'string') prev.set(m.id, m);
      }
      incoming.mcpServers = (incoming.mcpServers as unknown[]).map((m) => {
        if (!m || typeof m !== 'object') return m;
        const r = { ...(m as Record<string, unknown>) };
        delete r.hasAuthToken;
        const old = typeof r.id === 'string' ? prev.get(r.id) : undefined;
        const t = r.authToken;
        if ((typeof t !== 'string' || !t.trim() || looksMaskedKey(t)) && typeof old?.authToken === 'string') r.authToken = old.authToken;
        // Données OAuth : uniquement écrites par le serveur, jamais acceptées depuis le navigateur.
        if (!input.trustedMcpWrite) for (const k of ['refreshToken', 'oauthClient', 'expiresAt', 'authKind']) {
          if (old && old[k] !== undefined) r[k] = old[k];
          else delete r[k];
        }
        return r;
      });
    }
    nextSettings = { ...current.settings, ...incoming, updatedAt: Date.now() };
  } else if (input.clearSecretSettings?.length) {
    nextSettings = { ...current.settings };
    for (const k of input.clearSecretSettings) if ((SECRET_SETTING_KEYS as readonly string[]).includes(k)) nextSettings[k] = '';
  }

  const updated: AccountVaultRecord = {
    uid,
    updatedAt: Date.now(),
    apiKeys: nextKeys,
    settings: nextSettings,
    ...((input.skills ?? current.skills) ? { skills: input.skills ?? current.skills } : {}),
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
  hostSecretCache = null;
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
    if (err instanceof VaultSecretMissingError) {
      return { uid, apiKeys: {}, settings: {} };
    }
    if (err instanceof VaultUnreadableError) {
      // Échec fermé côté confidentialité : un coffre illisible ne doit jamais désactiver la rétention zéro.
      return { uid, apiKeys: {}, settings: { zeroRetentionEnabled: true } };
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

/** Réglages qui contiennent un secret (jamais renvoyés en clair par défaut). */
export const SECRET_SETTING_KEYS = ['cloudflareApiToken', 'falApiKey', 'githubToken'] as const;

/** Indice d'affichage d'un secret : 4 derniers caractères seulement si la clé est assez longue pour que ce soit anodin. */
export function secretHint(secret: string): string {
  const s = secret.trim();
  return s.length >= 16 ? `…${s.slice(-4)}` : '••••';
}

/** Copie sans aucune clé en clair : `key` vide, `hasKey` et `keyHint` à la place. */
export function maskStoredApiKeys(items: StoredApiKeyItem[]): StoredApiKeyItem[] {
  return (items || []).map((item) => {
    const present = !isPlaceholderKey(item.key);
    return { ...item, key: '', hasKey: present, keyHint: present ? secretHint(item.key) : '', masked: true };
  });
}

/** Réglages sans secret : les champs secrets sont retirés (le client garde sa copie locale) et résumés dans `secretHints`. */
export function maskAccountSettings(settings: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(settings || {}) };
  const hints: Record<string, string> = {};
  for (const k of SECRET_SETTING_KEYS) {
    const v = out[k];
    if (typeof v === 'string' && v.trim()) hints[k] = secretHint(v);
    delete out[k];
  }
  if (Array.isArray(out.mcpServers)) {
    // Jetons des serveurs MCP : jamais renvoyés au navigateur.
    out.mcpServers = (out.mcpServers as unknown[]).map((m) => {
      if (!m || typeof m !== 'object') return m;
      const { authToken, refreshToken: _r, oauthClient: _c, ...rest } = m as Record<string, unknown>;
      return { ...rest, hasAuthToken: typeof authToken === 'string' && authToken.trim().length > 0 };
    });
  }
  if (Object.keys(hints).length) out.secretHints = hints;
  else delete out.secretHints;
  return out;
}

/** Enregistrement prêt à être renvoyé au navigateur : aucun secret en clair. */
export function maskAccountRecord(record: AccountVaultRecord): AccountVaultRecord {
  return { ...record, apiKeys: maskStoredApiKeys(record.apiKeys), settings: maskAccountSettings(record.settings) };
}

/** Durée pendant laquelle une connexion toute neuve peut relire ses clés (restauration sur un nouvel appareil). */
export const REVEAL_MAX_AGE_SEC = 300;

function wantsReveal(req: Request): boolean {
  const q = (req.query as Record<string, unknown> | undefined)?.reveal;
  return q === '1' || q === 'true' || q === 'keys';
}

function accountPayload(record: AccountVaultRecord, reveal: boolean, revealRequested = false) {
  // Les skills ont leur propre route (/api/skills) : jamais dupliqués dans la réponse du coffre.
  const { skills: _skills, ...withoutSkills } = record;
  const shown = reveal ? withoutSkills : maskAccountRecord(withoutSkills);
  return {
    ok: true,
    uid: shown.uid,
    updatedAt: shown.updatedAt,
    apiKeys: shown.apiKeys,
    settings: shown.settings,
    state: shown,
    masked: !reveal,
    // Lecture en clair demandée mais refusée (connexion trop ancienne) : le client doit demander une ré-authentification.
    ...(revealRequested && !reveal ? { revealDenied: 'reauth_required' as const, revealMaxAgeSec: REVEAL_MAX_AGE_SEC } : {}),
  };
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
    // Clés masquées par défaut. Lecture en clair uniquement pour une connexion de moins de 5 min
    // (nouvel appareil : le client restaure alors ses clés) ; un jeton volé plus tard ne révèle rien.
    const revealRequested = wantsReveal(req);
    const reveal = revealRequested && hasRecentSignIn(getVerifiedClaims(req), REVEAL_MAX_AGE_SEC);
    res.setHeader('Cache-Control', 'no-store');
    res.json(accountPayload(state, reveal, revealRequested));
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
    const clearSecretSettings = Array.isArray(body.clearSecretSettings)
      ? (body.clearSecretSettings as unknown[]).filter((k): k is string => typeof k === 'string').slice(0, 10)
      : undefined;

    let updated: AccountVaultRecord;
    try {
      updated = saveAccountState(uid, { apiKeys, settings, replaceKeys, clearSecretSettings });
    } catch (err) {
      sendVaultError(res, err);
      return;
    }
    // La réponse d'écriture ne renvoie jamais les clés en clair.
    res.setHeader('Cache-Control', 'no-store');
    res.json(accountPayload(updated, false));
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
