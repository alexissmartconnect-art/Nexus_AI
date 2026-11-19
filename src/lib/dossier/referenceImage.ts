/**
 * Dossier Renseignement — image de référence personnalisée (image-to-vidéo).
 *
 * L'utilisateur fournit SON visuel (PNG/JPEG/WebP). Celui-ci est :
 *  1. redimensionné/compressé CÔTÉ NAVIGATEUR (≤ 1024 px, JPEG q=0.85) pour rester sous les bornes ;
 *  2. envoyé au serveur uniquement au moment de la génération (POST /api/media/reference-image) ;
 *  3. conservé EN MÉMOIRE 15 minutes max (jeton aléatoire), jamais écrit sur disque,
 *     jamais persisté dans la bibliothèque ou le localStorage ;
 *  4. utilisé comme frame de base UNIQUEMENT par les moteurs qui acceptent une référence (Agnes Video).
 *     MiniMax et OpenRouter ne supportent pas l'image de référence — l'UI le signale.
 */

export const REFERENCE_IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp';
/** Taille max du fichier source AVANT compression navigateur. */
export const REFERENCE_IMAGE_MAX_FILE_BYTES = 8 * 1024 * 1024;
/** Côté max après compression. */
export const REFERENCE_IMAGE_TARGET_EDGE = 1024;
export const REFERENCE_IMAGE_JPEG_QUALITY = 0.85;

export interface ReferenceImage {
  /** data URL (image/jpeg ou original si petite et transparente). */
  dataUrl: string;
  name: string;
  /** Octets estimés du payload. */
  bytes: number;
}

/** Parse un data URL image → { mime, bytes estimés } ou null. (base64url/padding tolérés) */
export function parseImageDataUrl(dataUrl: string): { mime: string; bytes: number } | null {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec((dataUrl || '').trim());
  if (!m) return null;
  const b64 = m[2].replace(/\s/g, '');
  if (b64.length < 32) return null; // trop petit pour être une vraie image
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return { mime: m[1], bytes: Math.floor((b64.length * 3) / 4) - padding };
}

export type ReferenceSource = 'custom' | 'portrait';

export interface ResolvedReference {
  source: ReferenceSource | null;
  /** Message honnête quand une préférence n'a pas pu être honorée. */
  notice: string | null;
}

/**
 * Résolution de la référence à utiliser — JAMAIS de repli silencieux :
 *  - préférence « custom » sans image personnalisée → portrait IA (avec avertissement) ;
 *  - préférence « portrait » sans portrait → image personnalisée (avec avertissement) ;
 *  - aucun des deux → null (l'appelant affiche une erreur explicite).
 */
export function resolveReference(
  preferCustom: boolean,
  custom: ReferenceImage | null,
  portraitUrl: string | null,
): ResolvedReference {
  if (preferCustom) {
    if (custom) return { source: 'custom', notice: null };
    if (portraitUrl) return { source: 'portrait', notice: 'Image personnalisée absente — portrait IA utilisé.' };
    return { source: null, notice: 'Aucune image de référence disponible (ni personnalisée, ni portrait IA).' };
  }
  if (portraitUrl) return { source: 'portrait', notice: null };
  if (custom) return { source: 'custom', notice: 'Portrait IA absent — votre image sera utilisée.' };
  return { source: null, notice: 'Aucune image de référence disponible (ni portrait IA, ni image personnalisée).' };
}

/** Étiquette de taille lisible. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}
