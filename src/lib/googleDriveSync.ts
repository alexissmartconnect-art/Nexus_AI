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

export async function backupToGoogleDrive(
  accessToken: string,
  apiKeys: ApiKeyRecord[],
  password: string
): Promise<{ success: boolean; fileId: string; modifiedTime: string }> {
  const encryptedContent = await encryptVault(apiKeys, password);

  // Search if file already exists in user's Drive
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=name='${DRIVE_VAULT_FILENAME}' and trashed=false&fields=files(id, name, modifiedTime)`;
  const searchRes = await fetch(searchUrl, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!searchRes.ok) {
    const errText = await searchRes.text();
    throw new Error(`Erreur recherche Google Drive (${searchRes.status}): ${errText}`);
  }

  const searchData = await searchRes.json();
  const existingFile = searchData.files?.[0];

  if (existingFile) {
    // Update existing file
    const updateUrl = `https://www.googleapis.com/upload/drive/v3/files/${existingFile.id}?uploadType=media`;
    const updateRes = await fetch(updateUrl, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/octet-stream',
      },
      body: encryptedContent,
    });

    if (!updateRes.ok) {
      throw new Error(`Échec de mise à jour sur Google Drive (${updateRes.status})`);
    }

    const updated = await updateRes.json();
    return {
      success: true,
      fileId: existingFile.id,
      modifiedTime: updated.modifiedTime || new Date().toISOString(),
    };
  } else {
    // Create new file via multipart
    const metadata = {
      name: DRIVE_VAULT_FILENAME,
      mimeType: 'application/octet-stream',
      description: 'Sauvegarde chiffrée AES-GCM du coffre-fort de clés API NEXUS OS',
    };

    const boundary = '-------314159265358979323846';
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const multipartRequestBody =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      'Content-Type: application/octet-stream\r\n\r\n' +
      encryptedContent +
      closeDelimiter;

    const createUrl = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
    const createRes = await fetch(createUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartRequestBody,
    });

    if (!createRes.ok) {
      const errText = await createRes.text();
      throw new Error(`Échec de création sur Google Drive (${createRes.status}): ${errText}`);
    }

    const created = await createRes.json();
    return {
      success: true,
      fileId: created.id,
      modifiedTime: created.modifiedTime || new Date().toISOString(),
    };
  }
}

export async function restoreFromGoogleDrive(
  accessToken: string,
  password: string
): Promise<{ success: boolean; apiKeys: ApiKeyRecord[]; modifiedTime?: string }> {
  // Find file in user's Drive
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=name='${DRIVE_VAULT_FILENAME}' and trashed=false&fields=files(id, name, modifiedTime)`;
  const searchRes = await fetch(searchUrl, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!searchRes.ok) {
    throw new Error(`Erreur recherche Google Drive (${searchRes.status})`);
  }

  const searchData = await searchRes.json();
  const file = searchData.files?.[0];
  if (!file) {
    throw new Error(`Aucun fichier de sauvegarde "${DRIVE_VAULT_FILENAME}" trouvé sur votre Google Drive.`);
  }

  // Download file content
  const downloadUrl = `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`;
  const downloadRes = await fetch(downloadUrl, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!downloadRes.ok) {
    throw new Error(`Échec du téléchargement depuis Google Drive (${downloadRes.status})`);
  }

  const encryptedContent = await downloadRes.text();
  const apiKeys = await decryptVault(encryptedContent, password);

  return {
    success: true,
    apiKeys,
    modifiedTime: file.modifiedTime,
  };
}
