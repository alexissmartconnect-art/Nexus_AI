import { ApiKeyRecord } from '../types';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

export interface EncryptedVaultPayload {
  version: number;
  cipherText: string; // Base64
  iv: string;         // Base64
  salt: string;       // Base64
  exportedAt: string;
  fingerprint: string;
}

// 1. Web Crypto API: Derives AES-GCM 256-bit key from user password using PBKDF2
async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as any,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

// Base64 helpers
function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBuffer(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// 2. Encrypt API Keys Vault into AES-GCM Base64 payload
export async function encryptVault(apiKeys: ApiKeyRecord[], password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);

  const rawJson = JSON.stringify({
    version: 1,
    exportedAt: new Date().toISOString(),
    apiKeys,
  });

  const encoded = new TextEncoder().encode(rawJson);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );

  const payload: EncryptedVaultPayload = {
    version: 1,
    cipherText: bufferToBase64(encrypted),
    iv: bufferToBase64(iv),
    salt: bufferToBase64(salt),
    exportedAt: new Date().toISOString(),
    fingerprint: 'NEXUS_AES_GCM_V1',
  };

  return JSON.stringify(payload, null, 2);
}

// 3. Decrypt API Keys Vault from AES-GCM Base64 payload
export async function decryptVault(encryptedString: string, password: string): Promise<ApiKeyRecord[]> {
  try {
    const payload: EncryptedVaultPayload = JSON.parse(encryptedString);
    if (!payload.cipherText || !payload.iv || !payload.salt) {
      throw new Error('Format de fichier de sauvegarde invalide.');
    }

    const salt = base64ToBuffer(payload.salt);
    const iv = base64ToBuffer(payload.iv);
    const cipherData = base64ToBuffer(payload.cipherText);

    const key = await deriveKey(password, salt);
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as any },
      key,
      cipherData as any
    );

    const decoded = new TextDecoder().decode(decryptedBuffer);
    const parsed = JSON.parse(decoded);
    if (parsed && Array.isArray(parsed.apiKeys)) {
      return parsed.apiKeys;
    }
    throw new Error('Données déchiffrées corrompues ou incomplètes.');
  } catch (err: any) {
    if (err.name === 'OperationError' || err.message?.includes('operation')) {
      throw new Error('Mot de passe incorrect ou sauvegarde altérée.');
    }
    throw err;
  }
}

// 4. Download local encrypted backup file
export async function downloadLocalEncryptedVault(apiKeys: ApiKeyRecord[], password: string): Promise<void> {
  const encrypted = await encryptVault(apiKeys, password);
  const blob = new Blob([encrypted], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const dateStr = new Date().toISOString().slice(0, 10);
  a.download = `nexus_vault_backup_${dateStr}.enc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// 5. Restore from local encrypted backup file
export async function restoreLocalEncryptedVault(file: File, password: string): Promise<ApiKeyRecord[]> {
  const text = await file.text();
  return decryptVault(text, password);
}

// 6. Google Drive Sync Operations via REST API
const DRIVE_VAULT_FILENAME = 'nexus_private_api_vault.enc';
export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export type DriveErrorKind = 'reconnect' | 'scope' | 'api_disabled' | 'quota' | 'not_found' | 'other';

/** Erreur Drive lisible : `kind` dit à l'interface quoi proposer (reconnexion, activer l'API…). */
export class DriveError extends Error {
  constructor(public status: number, public kind: DriveErrorKind, message: string, public reason?: string) {
    super(message);
    this.name = 'DriveError';
  }
}

/** Traduit une réponse d'erreur Google Drive (statut + corps JSON) en message clair. */
export function parseDriveError(status: number, bodyText: string): DriveError {
  let reason = '';
  let detailReason = '';
  let message = '';
  try {
    const j = JSON.parse(bodyText || '{}');
    reason = j?.error?.errors?.[0]?.reason || j?.error?.status || '';
    message = j?.error?.message || '';
    detailReason = (j?.error?.details || []).map((d: any) => d?.reason).filter(Boolean).join(',');
  } catch { /* corps non JSON */ }
  const all = `${reason} ${detailReason} ${message}`.toLowerCase();
  if (status === 401) {
    return new DriveError(status, 'reconnect', 'Accès Google Drive expiré : cliquez sur « Reconnecter Google Drive ».', reason);
  }
  if (status === 403) {
    if (all.includes('accessnotconfigured') || all.includes('service_disabled') || all.includes('has not been used') || all.includes('is disabled')) {
      return new DriveError(status, 'api_disabled', "L'API Google Drive n'est pas activée pour ce projet Google Cloud (console Google Cloud > API et services > activer « Google Drive API »).", reason || detailReason);
    }
    if (all.includes('insufficient') || all.includes('access_token_scope_insufficient') || all.includes('scope')) {
      return new DriveError(status, 'scope', "Google n'a pas donné l'accès à Drive (case « Drive » non cochée lors de la connexion). Cliquez sur « Reconnecter Google Drive » et cochez l'accès aux fichiers Drive.", reason || detailReason);
    }
    if (all.includes('ratelimit') || all.includes('quota')) {
      return new DriveError(status, 'quota', 'Google Drive limite temporairement les requêtes. Réessayez dans une minute.', reason);
    }
    if (all.includes('appnotauthorizedtofile')) {
      return new DriveError(status, 'scope', "Ce fichier Drive n'a pas été créé par Nexus : reconnectez Google Drive, une nouvelle sauvegarde sera créée.", reason);
    }
    return new DriveError(status, 'scope', `Google Drive refuse l'accès (403${reason ? ` : ${reason}` : ''}). Cliquez sur « Reconnecter Google Drive ».`, reason);
  }
  if (status === 404) return new DriveError(status, 'not_found', 'Sauvegarde introuvable sur Google Drive.', reason);
  return new DriveError(status, 'other', `Erreur Google Drive (${status})${message ? ` : ${message.slice(0, 160)}` : ''}`, reason);
}

/** Jeton fixe, ou fournisseur capable d'en obtenir un neuf (`fresh=true` après un 401/403). */
export type DriveTokenSource = string | ((fresh: boolean) => Promise<string | null>);

async function driveFetch(tokenSource: DriveTokenSource, url: string, init: RequestInit = {}): Promise<Response> {
  const get = async (fresh: boolean) => (typeof tokenSource === 'string' ? tokenSource : await tokenSource(fresh));
  const call = (token: string) => fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` } });
  const token = await get(false);
  if (!token) throw new DriveError(401, 'reconnect', 'Google Drive non connecté : cliquez sur « Reconnecter Google Drive ».');
  let res = await call(token);
  if ((res.status === 401 || res.status === 403) && typeof tokenSource === 'function') {
    const body = await res.clone().text();
    const parsed = parseDriveError(res.status, body);
    if (parsed.kind === 'reconnect' || parsed.kind === 'scope') {
      const fresh = await get(true);
      if (fresh && fresh !== token) res = await call(fresh);
    }
  }
  if (!res.ok) throw parseDriveError(res.status, await res.text());
  return res;
}

function vaultSearchUrl() {
  const q = encodeURIComponent(`name='${DRIVE_VAULT_FILENAME}' and trashed=false`);
  return `https://www.googleapis.com/drive/v3/files?q=${q}&spaces=drive&orderBy=modifiedTime desc&fields=${encodeURIComponent('files(id,name,modifiedTime)')}`;
}

export async function backupToGoogleDrive(
  tokenSource: DriveTokenSource,
  apiKeys: ApiKeyRecord[],
  password: string
): Promise<{ success: boolean; fileId: string; modifiedTime: string }> {
  const encryptedContent = await encryptVault(apiKeys, password);
  const searchData = await (await driveFetch(tokenSource, vaultSearchUrl())).json();
  const existingFile = searchData.files?.[0];

  if (existingFile) {
    const updateUrl = `https://www.googleapis.com/upload/drive/v3/files/${existingFile.id}?uploadType=media&fields=id,modifiedTime`;
    const updated = await (await driveFetch(tokenSource, updateUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: encryptedContent,
    })).json();
    return { success: true, fileId: existingFile.id, modifiedTime: updated.modifiedTime || new Date().toISOString() };
  }

  const metadata = {
    name: DRIVE_VAULT_FILENAME,
    mimeType: 'application/octet-stream',
    description: 'Sauvegarde chiffrée AES-GCM du coffre-fort de clés API NEXUS OS',
  };
  const boundary = '-------314159265358979323846';
  const body =
    `\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify(metadata) +
    `\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n` +
    encryptedContent +
    `\r\n--${boundary}--`;
  const created = await (await driveFetch(tokenSource, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })).json();
  return { success: true, fileId: created.id, modifiedTime: created.modifiedTime || new Date().toISOString() };
}

export async function restoreFromGoogleDrive(
  tokenSource: DriveTokenSource,
  password: string
): Promise<{ success: boolean; apiKeys: ApiKeyRecord[]; modifiedTime?: string }> {
  const searchData = await (await driveFetch(tokenSource, vaultSearchUrl())).json();
  const file = searchData.files?.[0];
  if (!file) {
    throw new DriveError(404, 'not_found', `Aucune sauvegarde "${DRIVE_VAULT_FILENAME}" trouvée sur votre Google Drive.`);
  }
  const encryptedContent = await (await driveFetch(tokenSource, `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`)).text();
  const apiKeys = await decryptVault(encryptedContent, password);
  return { success: true, apiKeys, modifiedTime: file.modifiedTime };
}
