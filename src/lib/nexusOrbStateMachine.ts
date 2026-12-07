/**
 * NEXUS AI — HOLOGRAPHIC ORB FINITE STATE MACHINE (PRODUCTION GRADE)
 *
 * Centralizes the 8 canonical states:
 * - 'ambient': Low-power idle state for public hero and screensaver
 * - 'idle': Ready and waiting for user input
 * - 'listening': Capturing microphone audio and analyzing live VU-meter
 * - 'processing': Audio finalized, transcribing or preparing prompt
 * - 'thinking': AI reasoning, streaming response, and cognitive duration
 * - 'speaking': TTS speech synthesis active, mouth/vocal audio envelope reactive
 * - 'error': System or hardware fault, clear explanation with recovery action
 * - 'disconnected': Network connection severed, offline banner displayed
 *
 * Strict transition matrix prevents impossible states and orphaned timers.
 */

export type NexusOrbState =
  | 'ambient'
  | 'idle'
  | 'listening'
  | 'processing'
  | 'thinking'
  | 'speaking'
  | 'error'
  | 'disconnected';

export type OrbAction =
  | { type: 'SET_AMBIENT' }
  | { type: 'SET_IDLE' }
  | { type: 'START_LISTENING' }
  | { type: 'FINALIZE_AUDIO_INPUT' }
  | { type: 'START_THINKING' }
  | { type: 'START_SPEAKING' }
  | { type: 'STOP_SPEAKING' }
  | { type: 'CANCEL' }
  | { type: 'FAIL'; errorMessage: string; errorHint?: string }
  | { type: 'DISCONNECT' }
  | { type: 'RECONNECT' }
  | { type: 'FORCE_TRANSITION'; target: NexusOrbState };

export const VALID_ORB_TRANSITIONS: Readonly<Record<NexusOrbState, readonly NexusOrbState[]>> = {
  ambient: ['idle', 'listening', 'disconnected', 'error'],
  // idle → speaking : message vocal de l'agent ou annonce sans réflexion préalable (avant : refusé, l'orbe
  // restait « au repos » pendant que Nexus parlait, puis la ré-écoute coupait sa voix).
  idle: ['listening', 'processing', 'thinking', 'speaking', 'ambient', 'disconnected', 'error'],
  // listening → speaking : voix en direct (Gemini répond pendant que le micro reste ouvert).
  listening: ['processing', 'speaking', 'idle', 'error', 'disconnected'],
  // processing → listening : connexion de la voix en direct terminée.
  processing: ['thinking', 'speaking', 'listening', 'idle', 'error', 'disconnected'],
  thinking: ['speaking', 'idle', 'error', 'disconnected'],
  speaking: ['idle', 'listening', 'error', 'disconnected'],
  error: ['idle', 'listening', 'ambient', 'disconnected'],
  disconnected: ['idle', 'ambient', 'error'],
};

/**
 * Validates whether a state transition is permitted by the system state machine.
 */
export function isValidOrbTransition(from: NexusOrbState, to: NexusOrbState): boolean {
  if (from === to) return true;
  const allowed = VALID_ORB_TRANSITIONS[from];
  return Boolean(allowed && allowed.includes(to));
}

export interface OrbMachineState {
  current: NexusOrbState;
  previous: NexusOrbState | null;
  errorMessage: string | null;
  errorHint: string | null;
  lastTransitionTimestamp: number;
}

export const INITIAL_ORB_MACHINE_STATE: OrbMachineState = {
  current: 'idle',
  previous: null,
  errorMessage: null,
  errorHint: null,
  lastTransitionTimestamp: Date.now(),
};

/**
 * Pure state reducer enforcing allowed transitions
 */
export function orbMachineReducer(state: OrbMachineState, action: OrbAction): OrbMachineState {
  let targetState: NexusOrbState = state.current;
  let newErrorMessage: string | null = null;
  let newErrorHint: string | null = null;

  switch (action.type) {
    case 'SET_AMBIENT':
      targetState = 'ambient';
      break;

    case 'SET_IDLE':
      targetState = 'idle';
      break;

    case 'START_LISTENING':
      targetState = 'listening';
      break;

    case 'FINALIZE_AUDIO_INPUT':
      targetState = 'processing';
      break;

    case 'START_THINKING':
      targetState = 'thinking';
      break;

    case 'START_SPEAKING':
      targetState = 'speaking';
      break;

    case 'STOP_SPEAKING':
      targetState = 'idle';
      break;

    case 'CANCEL':
      targetState = 'idle';
      break;

    case 'FAIL':
      targetState = 'error';
      newErrorMessage = action.errorMessage;
      newErrorHint = action.errorHint || null;
      break;

    case 'DISCONNECT':
      targetState = 'disconnected';
      newErrorMessage = 'Connexion réseau interrompue.';
      newErrorHint = 'Vérifiez votre connexion Wi-Fi ou vos données mobiles.';
      break;

    case 'RECONNECT':
      targetState = 'idle';
      break;

    case 'FORCE_TRANSITION':
      targetState = action.target;
      break;

    default:
      return state;
  }

  // Validate transition
  if (!isValidOrbTransition(state.current, targetState)) {
    console.warn(
      `[NexusOrbStateMachine] Invalid state transition rejected: "${state.current}" -> "${targetState}". Action:`,
      action
    );
    // Disallow invalid transition to preserve system integrity
    return state;
  }

  return {
    current: targetState,
    previous: state.current,
    errorMessage: newErrorMessage,
    errorHint: newErrorHint,
    lastTransitionTimestamp: Date.now(),
  };
}
