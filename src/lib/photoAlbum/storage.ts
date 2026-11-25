export const PHOTO_ALBUM_MAX_FILE_BYTES = 20 * 1024 * 1024;
export const PHOTO_ALBUM_MAX_PHOTOS = 80;
export const PHOTO_ALBUM_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif';
export const PHOTO_ALBUM_DEFAULT_TITLE = 'Nos beaux souvenirs';

const DATABASE_NAME = 'nexus-photo-album';
const DATABASE_VERSION = 1;
const PHOTO_STORE = 'photos';
const SETTINGS_STORE = 'settings';

export interface PhotoAlbumPhoto {
  id: string;
  ownerId: string;
  blob: Blob;
  name: string;
  caption: string;
  createdAt: number;
  updatedAt: number;
}

export interface PhotoAlbumSettings {
  ownerId: string;
  title: string;
  updatedAt: number;
}

export interface LoadedPhotoAlbum {
  photos: PhotoAlbumPhoto[];
  settings: PhotoAlbumSettings | null;
}

let databasePromise: Promise<IDBDatabase> | null = null;

export function photoAlbumOwnerId(userId?: string | null): string {
  return typeof userId === 'string' && userId.trim() ? userId.trim() : 'guest';
}

function mimeFromName(name: string): string | null {
  const extension = name.split('.').pop()?.toLowerCase();
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  if (extension === 'gif') return 'image/gif';
  return null;
}

export function validatePhotoAlbumFile(file: Pick<File, 'name' | 'size' | 'type'>): string | null {
  if (!file) return 'Aucun fichier sélectionné.';
  if (!Number.isFinite(file.size) || file.size <= 0) return 'Le fichier est vide ou illisible.';
  if (file.size > PHOTO_ALBUM_MAX_FILE_BYTES) return 'Photo trop volumineuse : 20 Mo maximum par image.';

  const acceptedTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
  const mime = String(file.type || '').toLowerCase();
  const isGenericMime = !mime || mime === 'application/octet-stream';
  if ((isGenericMime && !mimeFromName(file.name)) || (!isGenericMime && !acceptedTypes.has(mime))) {
    return 'Format non pris en charge. Choisis un fichier JPG, PNG, WebP ou GIF.';
  }
  return null;
}

function createId(): string {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch {
    // Repli pour les navigateurs qui bloquent l’API Web Crypto.
  }
  return `photo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 11)}`;
}

export function createPhotoAlbumRecord(ownerId: string, file: File, now = Date.now()): PhotoAlbumPhoto {
  const invalid = validatePhotoAlbumFile(file);
  if (invalid) throw new Error(invalid);
  const reportedMime = String(file.type || '').toLowerCase();
  const normalizedMime = reportedMime === 'image/jpg' ? 'image/jpeg' : reportedMime;
  const mime = normalizedMime && normalizedMime !== 'application/octet-stream'
    ? normalizedMime
    : mimeFromName(file.name) || 'application/octet-stream';
  const name = file.name.trim() || 'photo';
  return {
    id: createId(),
    ownerId,
    // On conserve l’image d’origine dans IndexedDB : aucune photo n’est téléversée ni transformée.
    blob: file.slice(0, file.size, mime),
    name,
    caption: '',
    createdAt: now,
    updatedAt: now,
  };
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Le stockage local IndexedDB n’est pas disponible dans ce navigateur.'));
  }
  if (databasePromise) return databasePromise;

  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    } catch (error) {
      databasePromise = null;
      reject(error instanceof Error ? error : new Error('Ouverture de la bibliothèque locale impossible.'));
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PHOTO_STORE)) {
        const photos = db.createObjectStore(PHOTO_STORE, { keyPath: 'id' });
        photos.createIndex('ownerId', 'ownerId', { unique: false });
      }
      if (!db.objectStoreNames.contains(SETTINGS_STORE)) {
        db.createObjectStore(SETTINGS_STORE, { keyPath: 'ownerId' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        databasePromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      databasePromise = null;
      reject(request.error || new Error('Ouverture de la bibliothèque locale impossible.'));
    };
    request.onblocked = () => {
      // Le navigateur émettra ensuite success/error ; ne pas annoncer une fausse réussite.
    };
  });

  return databasePromise;
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Écriture dans la bibliothèque locale impossible.'));
    transaction.onabort = () => reject(transaction.error || new Error('Écriture locale interrompue.'));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Lecture de la bibliothèque locale impossible.'));
  });
}

export async function loadPhotoAlbum(ownerId: string): Promise<LoadedPhotoAlbum> {
  const db = await openDatabase();
  const transaction = db.transaction([PHOTO_STORE, SETTINGS_STORE], 'readonly');
  const done = transactionDone(transaction);
  const photosRequest = transaction.objectStore(PHOTO_STORE).index('ownerId').getAll(ownerId);
  const settingsRequest = transaction.objectStore(SETTINGS_STORE).get(ownerId);

  try {
    const [photos, settings] = await Promise.all([
      requestResult(photosRequest) as Promise<PhotoAlbumPhoto[]>,
      requestResult(settingsRequest) as Promise<PhotoAlbumSettings | undefined>,
    ]);
    await done;
    return {
      photos: photos
        .filter((photo) => photo && photo.ownerId === ownerId && photo.blob instanceof Blob)
        .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
      settings: settings?.ownerId === ownerId ? settings : null,
    };
  } catch (error) {
    await done.catch(() => undefined);
    throw error;
  }
}

export async function savePhotoAlbumPhoto(photo: PhotoAlbumPhoto): Promise<void> {
  if (!photo.ownerId || !photo.id || !(photo.blob instanceof Blob)) {
    throw new Error('Cette photo ne peut pas être enregistrée dans la bibliothèque locale.');
  }
  const db = await openDatabase();
  const transaction = db.transaction(PHOTO_STORE, 'readwrite');
  const done = transactionDone(transaction);
  transaction.objectStore(PHOTO_STORE).put(photo);
  await done;
}

export async function deletePhotoAlbumPhoto(ownerId: string, photoId: string): Promise<boolean> {
  const db = await openDatabase();
  const transaction = db.transaction(PHOTO_STORE, 'readwrite');
  const done = transactionDone(transaction);
  const store = transaction.objectStore(PHOTO_STORE);
  const request = store.get(photoId);
  let deleted = false;
  request.onsuccess = () => {
    const photo = request.result as PhotoAlbumPhoto | undefined;
    if (photo?.ownerId === ownerId) {
      store.delete(photoId);
      deleted = true;
    }
  };
  await done;
  return deleted;
}

export async function savePhotoAlbumSettings(ownerId: string, title: string, now = Date.now()): Promise<void> {
  const normalizedTitle = title.trim().slice(0, 60) || PHOTO_ALBUM_DEFAULT_TITLE;
  const db = await openDatabase();
  const transaction = db.transaction(SETTINGS_STORE, 'readwrite');
  const done = transactionDone(transaction);
  transaction.objectStore(SETTINGS_STORE).put({ ownerId, title: normalizedTitle, updatedAt: now } satisfies PhotoAlbumSettings);
  await done;
}
