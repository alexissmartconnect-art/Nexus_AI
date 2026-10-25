/**
 * Voix Gemini (Live + TTS) — source unique de vérité.
 *
 * Avant ce module, chaque écran avait SA valeur par défaut (Puck dans le chat,
 * Zephyr dans l'orbe et côté serveur) et sa propre liste codée en dur : la voix
 * « changeait toute seule » selon l'écran ou la session. Tout passe désormais
 * par ces constantes et la même clé localStorage.
 */

export type LiveVoiceName = 'Zephyr' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir';

export interface GeminiVoiceInfo {
  name: LiveVoiceName;
  /** Libellé court affiché dans les sélecteurs. */
  label: string;
  /** Description du timbre (d'après la documentation Google). */
  description: string;
}

/** Les 5 voix préconstruites Gemini réellement proposées dans l'interface. */
export const GEMINI_VOICES: GeminiVoiceInfo[] = [
  { name: 'Zephyr', label: 'Zephyr', description: 'Claire et lumineuse' },
  { name: 'Puck', label: 'Puck', description: 'Enjouée et dynamique' },
  { name: 'Charon', label: 'Charon', description: 'Grave et informative' },
  { name: 'Kore', label: 'Kore', description: 'Ferme et professionnelle' },
  { name: 'Fenrir', label: 'Fenrir', description: 'Énergique et expressive' },
];

export const GEMINI_VOICE_NAMES: LiveVoiceName[] = GEMINI_VOICES.map((v) => v.name);

/** Voix par défaut unique (alignée sur le serveur TTS/Live). */
export const DEFAULT_LIVE_VOICE: LiveVoiceName = 'Zephyr';

/** Langue épinglée pour la synthèse : évite les bascules d'accent d'une phrase à l'autre. */
export const LIVE_SPEECH_LANGUAGE = 'fr-FR';

export const LIVE_VOICE_STORAGE_KEY = 'nexus_orb_live_voice';

export function isLiveVoiceName(value: unknown): value is LiveVoiceName {
  return typeof value === 'string' && (GEMINI_VOICE_NAMES as string[]).includes(value);
}

/** Ramène toute valeur inconnue/absente à une voix valide et stable. */
export function sanitizeLiveVoice(value: unknown): LiveVoiceName {
  return isLiveVoiceName(value) ? value : DEFAULT_LIVE_VOICE;
}

/** Lit la voix mémorisée (même clé partout), avec repli stable. */
export function getStoredLiveVoice(): LiveVoiceName {
  try {
    if (typeof localStorage !== 'undefined') {
      return sanitizeLiveVoice(localStorage.getItem(LIVE_VOICE_STORAGE_KEY));
    }
  } catch {
    /* stockage indisponible : repli par défaut */
  }
  return DEFAULT_LIVE_VOICE;
}

/** Mémorise la voix choisie pour toutes les surfaces (chat, orbe, accueil). */
export function storeLiveVoice(voice: LiveVoiceName): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LIVE_VOICE_STORAGE_KEY, sanitizeLiveVoice(voice));
    }
  } catch {
    /* stockage indisponible : le choix reste valable pour la session */
  }
}
