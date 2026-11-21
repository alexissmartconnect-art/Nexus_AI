import { getUserStorageKey } from '../userStorageKeys';
import type { CardPalette, PhotoFocus, WildCardProfile } from './types';

export const PHOTO_MAX_FILE_BYTES = 8 * 1024 * 1024;
export const PHOTO_MAX_EDGE = 1024;
export const PHOTO_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface PreparedPhoto {
  dataUrl: string;
  mime: string;
  bytes: number;
  width: number;
  height: number;
  palette: CardPalette;
  focus: PhotoFocus;
}

export function photoStorageKey(uid: string | null | undefined, profileId: string): string {
  return getUserStorageKey(uid, `wildcard_photo_${profileId}`);
}

export function isPhotoDataUrl(value: string | null | undefined): value is string {
  return !!value && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(value.trim());
}

export function validatePhotoFile(file: File): string | null {
  if (!file) return 'Aucun fichier sélectionné.';
  if (!file.type.startsWith('image/')) return 'Choisis un fichier image (JPG, PNG ou WebP).';
  if (file.size > PHOTO_MAX_FILE_BYTES) return 'Image trop volumineuse (8 Mo maximum, elle sera ensuite compressée).';
  return null;
}

export function extractPaletteFromPixels(data: Uint8ClampedArray, width: number, height: number): CardPalette {
  const buckets = new Map<string, { n: number; r: number; g: number; b: number; sat: number }>();
  const step = Math.max(4, Math.floor((width * height) / 4000) * 4);
  for (let i = 0; i < data.length; i += step) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (a < 128) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max < 24) continue;
    const sat = max === 0 ? 0 : (max - min) / max;
    const key = `${Math.round(r / 24) * 24},${Math.round(g / 24) * 24},${Math.round(b / 24) * 24}`;
    const cur = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0, sat: 0 };
    cur.n += 1;
    cur.r += r;
    cur.g += g;
    cur.b += b;
    cur.sat += sat;
    buckets.set(key, cur);
  }
  const ranked = [...buckets.values()].sort((a, b) => b.n * (0.4 + a.sat) - a.n * (0.4 + b.sat));
  const pick = ranked[0] || { n: 1, r: 80, g: 200, b: 255, sat: 1 };
  const accent = rgbToHex(pick.r / pick.n, pick.g / pick.n, pick.b / pick.n);
  const glow = rgbToHex(
    Math.min(255, (pick.r / pick.n) * 0.55 + 90),
    Math.min(255, (pick.g / pick.n) * 0.55 + 160),
    Math.min(255, (pick.b / pick.n) * 0.45 + 220),
  );
  const mid = rgbToHex((pick.r / pick.n) * 0.22, (pick.g / pick.n) * 0.22, (pick.b / pick.n) * 0.3 + 12);
  return { accent, glow, mid, ink: '#ffffff', panel: 'rgba(4,8,18,0.88)' };
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function focusFromPixels(data: Uint8ClampedArray, width: number, height: number): PhotoFocus {
  let bestX = 0;
  let bestY = 0;
  let best = 0;
  const stepX = Math.max(1, Math.floor(width / 40));
  const stepY = Math.max(1, Math.floor(height / 40));
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const skin = r > 80 && g > 40 && b > 20 && r > b && Math.abs(r - g) < 80;
      const contrast = Math.abs(r - 128) + Math.abs(g - 128) + Math.abs(b - 128);
      const score = (skin ? 220 : 0) + contrast * 0.3 + (y < height * 0.55 ? 40 : 0);
      if (score > best) {
        best = score;
        bestX = x;
        bestY = y;
      }
    }
  }
  return { x: width ? bestX / width : 0.5, y: height ? bestY / height : 0.4 };
}

function canvasFromFile(file: File): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const k = Math.min(1, PHOTO_MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Image illisible.');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({ canvas, width: canvas.width, height: canvas.height });
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image illisible.'));
    };
    img.src = url;
  });
}

async function detectFocus(canvas: HTMLCanvasElement, fallback: PhotoFocus): Promise<PhotoFocus> {
  try {
    const FD = (globalThis as unknown as { FaceDetector?: new (opts?: { fastMode?: boolean }) => { detect: (input: HTMLCanvasElement) => Promise<Array<{ boundingBox: { x: number; y: number; width: number; height: number } }>> } }).FaceDetector;
    if (!FD) return fallback;
    const faces = await new FD({ fastMode: true }).detect(canvas);
    const face = faces[0];
    if (!face) return fallback;
    return {
      x: (face.boundingBox.x + face.boundingBox.width / 2) / canvas.width,
      y: (face.boundingBox.y + face.boundingBox.height / 2) / canvas.height,
    };
  } catch {
    return fallback;
  }
}

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const invalid = validatePhotoFile(file);
  if (invalid) throw new Error(invalid);
  const { canvas, width, height } = await canvasFromFile(file);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image illisible.');
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const palette = extractPaletteFromPixels(pixels, width, height);
  const focus = await detectFocus(canvas, focusFromPixels(pixels, width, height));
  let dataUrl = '';
  let mime = 'image/jpeg';
  try {
    dataUrl = canvas.toDataURL('image/webp', 0.82);
    mime = 'image/webp';
  } catch {
    dataUrl = '';
  }
  if (!isPhotoDataUrl(dataUrl) || dataUrl.length > 700_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    mime = 'image/jpeg';
  }
  if (!isPhotoDataUrl(dataUrl)) throw new Error('Compression de l’image impossible.');
  const bytes = Math.floor((dataUrl.length * 3) / 4);
  return { dataUrl, mime, bytes, width, height, palette, focus };
}

function getStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function savePhoto(uid: string | null | undefined, profileId: string, dataUrl: string, storage?: StorageLike | null): boolean {
  const store = getStorage(storage);
  if (!store || !profileId || !isPhotoDataUrl(dataUrl)) return false;
  try {
    store.setItem(photoStorageKey(uid, profileId), dataUrl);
    return true;
  } catch {
    return false;
  }
}

export function loadPhoto(uid: string | null | undefined, profileId: string, storage?: StorageLike | null): string | null {
  const store = getStorage(storage);
  if (!store || !profileId) return null;
  try {
    const raw = store.getItem(photoStorageKey(uid, profileId));
    return isPhotoDataUrl(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function removePhoto(uid: string | null | undefined, profileId: string, storage?: StorageLike | null): void {
  const store = getStorage(storage);
  if (!store || !profileId) return;
  try {
    store.removeItem(photoStorageKey(uid, profileId));
  } catch {
    /* quota / privé */
  }
}

export function attachPhotoToProfile(profile: WildCardProfile, photo: PreparedPhoto): WildCardProfile {
  return {
    ...profile,
    physical: {
      ...profile.physical,
      portraitUrl: photo.dataUrl,
      cardPalette: photo.palette,
      photoFocus: photo.focus,
      photoSource: 'user',
    },
    updatedAt: new Date().toISOString(),
  };
}

export function stripPhotoData(profile: WildCardProfile): WildCardProfile {
  if (!profile.physical.portraitUrl?.startsWith('data:')) return profile;
  return {
    ...profile,
    physical: { ...profile.physical, portraitUrl: profile.physical.photoSource === 'user' ? 'local' : null },
  };
}

export function hydrateProfilePhoto(uid: string | null | undefined, profile: WildCardProfile, storage?: StorageLike | null): WildCardProfile {
  if (isPhotoDataUrl(profile.physical.portraitUrl)) return profile;
  const stored = loadPhoto(uid, profile.id, storage);
  if (!stored) return profile;
  return {
    ...profile,
    physical: { ...profile.physical, portraitUrl: stored, photoSource: profile.physical.photoSource || 'user' },
  };
}

export const APPEARANCE_FROM_PHOTO_PREFIX = 'D’après la photo :';

/** Retire d’une description vision tout ce qui identifierait une personne (nom, âge, origine, santé). */
export function sanitizeAppearanceText(raw: string, mode: 'real' | 'historical' | 'fictional'): string {
  let text = (raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  text = text.replace(/^["«»]+|["«»]+$/g, '');
  if (mode !== 'fictional') {
    text = text.replace(/\b(\d{1,2}\s*ans?|âge[eé]?\s*(d['’e]|de|:)?\s*\d{1,3})\b/gi, '');
    text = text.replace(/\b(caucasien|asiatique|africain|maghrébin|ethnique|origine\s+\w+)\b/gi, '');
    text = text.replace(/\b(il|elle) s['’]appelle [A-ZÉÈÀÂÊÎÔÛÄËÏÖÜ][\w'-]+\b/gi, '');
    text = text.replace(/\b(c['’]est|this is)\s+([A-ZÉÈÀÂÊÎÔÛ][\w'.-]+(\s+[A-ZÉÈÀÂÊÎÔÛ][\w'.-]+)*)\b/gi, '');
    text = text.replace(/\b(maladie|diagnostic|cancer|handicap|syndrome|dépressi\w*|troubl[eé] )\b/gi, '');
  }
  text = text.replace(/\s{2,}/g, ' ').trim();
  if (!text) return '';
  if (!text.startsWith(APPEARANCE_FROM_PHOTO_PREFIX)) text = `${APPEARANCE_FROM_PHOTO_PREFIX} ${text}`;
  return text.slice(0, 600);
}
