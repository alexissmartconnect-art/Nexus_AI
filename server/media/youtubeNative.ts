/**
 * Analyse YouTube par Gemini : la vidéo est passée à l'API Google comme
 * SOURCE VIDÉO DISTANTE (`fileData.fileUri`), donc sans téléchargement, sans
 * yt-dlp et sans sous-titres. Gemini regarde les images et écoute le son
 * (voix, musique, respirations, silences) dans la limite documentée par Google
 * : vidéo publique, jusqu'à 8 heures, une analyse par jour et par vidéo sur
 * l'offre gratuite.
 *
 * Module pur et testable : aucun appel réseau ici.
 */
import { youTubeWatchUrl } from '../../src/lib/youtubeVideo';

/** Part Gemini minimale acceptée par `@google/genai` (`createPartFromUri` équivalent). */
export interface GeminiFileDataPart {
  fileData: { fileUri: string };
}

/**
 * Part `fileData` prête pour `ai.models.generateContent({ contents: { parts } })`.
 * Retourne null quand l'entrée n'est pas une vraie URL YouTube reconnue :
 * on ne fabrique jamais d'URL de substitution.
 */
export function geminiYouTubePart(raw: unknown): GeminiFileDataPart | null {
  const fileUri = youTubeWatchUrl(raw);
  if (!fileUri) return null;
  return { fileData: { fileUri } };
}

/** Horodatage lisible (mm:ss) pour les prompts et les messages d'erreur. */
export function formatVideoSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const s = Math.round(sec);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
