import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  orbMachineReducer,
  INITIAL_ORB_MACHINE_STATE,
  isValidOrbTransition,
  VALID_ORB_TRANSITIONS,
  NexusOrbState,
} from '../src/lib/nexusOrbStateMachine';

describe('Nexus AI Orb State Machine (Production Grade)', () => {
  test('Initial state is idle with no errors', () => {
    assert.equal(INITIAL_ORB_MACHINE_STATE.current, 'idle');
    assert.equal(INITIAL_ORB_MACHINE_STATE.errorMessage, null);
    assert.equal(INITIAL_ORB_MACHINE_STATE.errorHint, null);
  });

  test('Valid transition validation matrix matches specification', () => {
    assert.equal(isValidOrbTransition('ambient', 'idle'), true);
    assert.equal(isValidOrbTransition('idle', 'listening'), true);
    assert.equal(isValidOrbTransition('listening', 'processing'), true);
    assert.equal(isValidOrbTransition('processing', 'thinking'), true);
    assert.equal(isValidOrbTransition('thinking', 'speaking'), true);
    assert.equal(isValidOrbTransition('speaking', 'idle'), true);

    // Invalid transitions
    assert.equal(isValidOrbTransition('ambient', 'thinking'), false);
    // Voix en direct : Gemini répond pendant que le micro reste ouvert.
    assert.equal(isValidOrbTransition('listening', 'speaking'), true);
    assert.equal(isValidOrbTransition('disconnected', 'speaking'), false);
    assert.equal(isValidOrbTransition('thinking', 'listening'), false);
  });

  test('Nominal conversational voice flow: idle -> listening -> processing -> thinking -> speaking -> idle', () => {
    let state = INITIAL_ORB_MACHINE_STATE;

    // 1. User starts speaking
    state = orbMachineReducer(state, { type: 'START_LISTENING' });
    assert.equal(state.current, 'listening');
    assert.equal(state.previous, 'idle');

    // 2. Audio finalized, processing STT
    state = orbMachineReducer(state, { type: 'FINALIZE_AUDIO_INPUT' });
    assert.equal(state.current, 'processing');
    assert.equal(state.previous, 'listening');

    // 3. AI model generation
    state = orbMachineReducer(state, { type: 'START_THINKING' });
    assert.equal(state.current, 'thinking');
    assert.equal(state.previous, 'processing');

    // 4. TTS speech playback
    state = orbMachineReducer(state, { type: 'START_SPEAKING' });
    assert.equal(state.current, 'speaking');
    assert.equal(state.previous, 'thinking');

    // 5. Speech finished
    state = orbMachineReducer(state, { type: 'STOP_SPEAKING' });
    assert.equal(state.current, 'idle');
    assert.equal(state.previous, 'speaking');
  });

  test('Interruption handling: speaking -> listening (Instant barge-in)', () => {
    let state = INITIAL_ORB_MACHINE_STATE;
    state = orbMachineReducer(state, { type: 'START_LISTENING' });
    state = orbMachineReducer(state, { type: 'FINALIZE_AUDIO_INPUT' });
    state = orbMachineReducer(state, { type: 'START_THINKING' });
    state = orbMachineReducer(state, { type: 'START_SPEAKING' });
    assert.equal(state.current, 'speaking');

    // User interrupts by talking or tapping
    state = orbMachineReducer(state, { type: 'START_LISTENING' });
    assert.equal(state.current, 'listening');
    assert.equal(state.previous, 'speaking');
  });

  test('Cancellation during thinking: thinking -> idle', () => {
    let state = INITIAL_ORB_MACHINE_STATE;
    state = orbMachineReducer(state, { type: 'START_LISTENING' });
    state = orbMachineReducer(state, { type: 'FINALIZE_AUDIO_INPUT' });
    state = orbMachineReducer(state, { type: 'START_THINKING' });
    assert.equal(state.current, 'thinking');

    // User cancels request
    state = orbMachineReducer(state, { type: 'CANCEL' });
    assert.equal(state.current, 'idle');
    assert.equal(state.previous, 'thinking');
  });

  test('Hardware error handling: listening -> error with diagnosis', () => {
    let state = INITIAL_ORB_MACHINE_STATE;
    state = orbMachineReducer(state, { type: 'START_LISTENING' });
    assert.equal(state.current, 'listening');

    state = orbMachineReducer(state, {
      type: 'FAIL',
      errorMessage: 'Microphone permission denied',
      errorHint: 'Veuillez autoriser le microphone dans les paramètres de votre navigateur.',
    });
    assert.equal(state.current, 'error');
    assert.equal(state.errorMessage, 'Microphone permission denied');
    assert.equal(state.errorHint, 'Veuillez autoriser le microphone dans les paramètres de votre navigateur.');

    // Recovery from error
    state = orbMachineReducer(state, { type: 'SET_IDLE' });
    assert.equal(state.current, 'idle');
    assert.equal(state.errorMessage, null);
  });

  test('Network disconnection and reconnection: any -> disconnected -> idle', () => {
    let state = INITIAL_ORB_MACHINE_STATE;
    state = orbMachineReducer(state, { type: 'DISCONNECT' });
    assert.equal(state.current, 'disconnected');
    assert.ok(state.errorMessage?.includes('Connexion réseau'));

    state = orbMachineReducer(state, { type: 'RECONNECT' });
    assert.equal(state.current, 'idle');
  });

  test('Disallows impossible transitions to protect system state', () => {
    let state = orbMachineReducer(INITIAL_ORB_MACHINE_STATE, { type: 'DISCONNECT' });
    assert.equal(state.current, 'disconnected');
    // Hors ligne : impossible de « parler » ou d'« écouter » sans réseau
    state = orbMachineReducer(state, { type: 'START_SPEAKING' });
    assert.equal(state.current, 'disconnected');
    state = orbMachineReducer(state, { type: 'START_LISTENING' });
    assert.equal(state.current, 'disconnected');
  });

  test('idle → speaking accepté : l’annonce de l’agent ne laisse plus l’orbe « au repos » pendant qu’il parle', () => {
    const state = orbMachineReducer(INITIAL_ORB_MACHINE_STATE, { type: 'START_SPEAKING' });
    assert.equal(state.current, 'speaking');
  });
});
