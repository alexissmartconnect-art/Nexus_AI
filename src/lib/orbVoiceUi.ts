/**
 * Orbe vocal (onglet Orbe) : l'orbe est LE bouton marche/arrêt pour parler.
 * Logique pure (sans React ni DOM) : libellés, état affiché, action du tap et délais, pour que le
 * composant et les tests partagent une seule définition.
 */
import type { NexusOrbState } from './nexusOrbStateMachine';

/** Ce que voit l'utilisateur : 5 aspects, jamais « Synthèse vocale » par défaut. */
export type OrbUiMode = 'stopped' | 'listening' | 'thinking' | 'speaking' | 'error';

export function orbUiMode(state: NexusOrbState): OrbUiMode {
  switch (state) {
    case 'listening':
      return 'listening';
    case 'processing':
    case 'thinking':
      return 'thinking';
    case 'speaking':
      return 'speaking';
    case 'error':
      return 'error';
    default:
      return 'stopped'; // idle, ambient, disconnected
  }
}

/** Vrai tant que quelque chose tourne (micro, réflexion ou voix) : un tap doit alors TOUT arrêter. */
export function orbIsActive(state: NexusOrbState): boolean {
  const mode = orbUiMode(state);
  return mode === 'listening' || mode === 'thinking' || mode === 'speaking';
}

export function orbTapAction(state: NexusOrbState): 'start' | 'stop' {
  return orbIsActive(state) ? 'stop' : 'start';
}

export const ORB_ARIA_START = 'Appuie pour parler';
export const ORB_ARIA_STOP = 'Appuie pour arrêter';

export function orbAriaLabel(state: NexusOrbState): string {
  return orbIsActive(state) ? ORB_ARIA_STOP : ORB_ARIA_START;
}

/** Libellé visible sous l'orbe. */
export function orbStatusLabel(state: NexusOrbState): string {
  switch (orbUiMode(state)) {
    case 'listening':
      return "Je t'écoute…";
    case 'thinking':
      return 'Je réfléchis…';
    case 'speaking':
      return "Je parle, touche pour m'arrêter";
    case 'error':
      return 'Petit souci, touche pour réessayer';
    default:
      return ORB_ARIA_START;
  }
}

/** Libellé court pour la barre d'activité (zone de navigation du bas). */
export function orbTaskLabel(state: NexusOrbState): string {
  switch (orbUiMode(state)) {
    case 'thinking':
      return "Orbe : je réfléchis…";
    case 'speaking':
      return 'Orbe : je parle…';
    default:
      return "Orbe : je t'écoute…";
  }
}

/** Message doux quand personne n'a parlé (jamais une erreur). Il s'efface tout seul. */
export const ORB_SOFT_SILENCE_MESSAGE = "Je n'ai rien entendu. Touche l'orbe pour parler.";
export const ORB_SOFT_NOTICE_MS = 4000;
/** Une vraie erreur reste brève : retour à l'arrêt tout seul. */
export const ORB_ERROR_RESET_MS = 6000;
/** Ré-écoute automatique après une réponse : ~3 s sans parole → retour à l'arrêt, sans message. */
export const ORB_RELISTEN_NO_SPEECH_MS = 3000;
export const ORB_RELISTEN_DELAY_MS = 600;

/**
 * Une erreur d'enregistrement qui arrive PENDANT la réflexion ou la parole est périmée (session micro
 * déjà terminée) : l'afficher donnait « Aucune parole détectée » pendant que l'orbe parlait.
 */
export function shouldIgnoreMicError(state: NexusOrbState): boolean {
  return state === 'speaking' || state === 'thinking' || state === 'processing';
}

/** Intensité 0..1 → échelle de l'anneau (pulsation qui suit le niveau réel). */
export function orbRingScale(level: number, reduced: boolean): number {
  if (reduced) return 1;
  const l = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
  return 1 + l * 0.22;
}

export function orbRingOpacity(level: number): number {
  const l = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
  return 0.28 + l * 0.6;
}

/** Onglets où le bouton d'aide flottant est masqué : l'Orbe est plein écran et a « Aide » dans ses réglages. */
export function isHelpButtonHiddenOnTab(activeTab: string): boolean {
  return activeTab === 'home' || activeTab === 'orb';
}
