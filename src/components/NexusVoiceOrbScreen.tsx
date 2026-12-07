import { useAccountPreference, usePreferenceUid } from '../hooks/useAccountPreference';
import { VOICE_FIRST_BYTE_TIMEOUT_MS, VOICE_MAX_OUTPUT_TOKENS, buildVoiceSystemPrompt, pickVoiceModel, readVoiceModelPreference, trimVoiceHistory } from '../lib/voiceLatency';
import { VoiceStageTimer } from '../lib/voiceAudioCore';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  X,
  Sparkles,
  RotateCcw,
  Send,
  Square,
  AlertCircle,
  Sliders,
  MessageSquare,
  ArrowLeft,
  Settings,
  WifiOff,
  Check,
  Edit3,
  Bot,
  ExternalLink,
  BrainCircuit,
  Cpu,
  Activity,
  Lock,
  Zap,
  Radio,
  FileText,
} from 'lucide-react';
import {
  NexusHolographicOrb3D,
  NexusOrbState,
} from './NexusHolographicOrb3D';
import {
  orbMachineReducer,
  INITIAL_ORB_MACHINE_STATE,
} from '../lib/nexusOrbStateMachine';
import { VoiceAudioRecorder, VoiceRecorderState, VoiceRecorderCallbacks, NO_SPEECH_IDLE_MS } from '../lib/voiceAudioRecorder';
import { NexusSpeechSynthesizer } from '../lib/nexusSpeechSynthesis';
import { WebAudioLifecycleMonitor } from '../lib/webAudioDiagnostics';
import { WebAudioDiagnosticsModal } from './WebAudioDiagnosticsModal';
import { LiveApiClient, LiveClientState } from '../lib/liveApiClient';
import { Conversation, Message, ApiKeyRecord } from '../types';
import { useAgentRun, type SpeakKind } from '../hooks/useAgentRun';
import { useAgentHandlers } from '../hooks/useAgentHandlers';
import { parseSpokenConfirmation } from '../lib/agent/voice';
import { createUserAbortError, executeOrchestratedChat, streamFailureNeedsFallback, streamOrchestratedChat } from '../lib/orchestratorEngine';
import { GEMINI_VOICES, DEFAULT_LIVE_VOICE, sanitizeLiveVoice, type LiveVoiceName } from '../lib/liveVoice';
import { calculateCostEur, getOrchestratorLeadModel } from '../lib/pricing';
import { isPlaceholderSecret } from '../lib/accountState';
import {
  analyzeAssistantIntent,
  extractSpokenAssistantResponse,
} from '../lib/assistantIntentRouter';

// Mini-agent : chargé à la demande (ne pèse pas sur l'ouverture de l'Orbe).
const AgentBox = React.lazy(() => import('./agent/AgentBox').then((m) => ({ default: m.AgentBox })));

/** État de la session vocale en direct → état de l'orbe (une seule correspondance, pas de cas particuliers). */
const LIVE_TO_ORB: Record<LiveClientState, NexusOrbState | null> = {
  connecting: 'processing',
  listening: 'listening',
  speaking: 'speaking',
  disconnected: 'idle',
  error: null, // l'erreur est affichée par onError (message clair)
};

/** Ré-écoute post-réponse (« chat vocal normal ») : ~3 s de silence → retour au repos tout seul. */
const QUIET_RELISTEN_NO_SPEECH_MS = 3000;

export type VoiceEngineMode = 'live_api' | 'transcribe' | 'orchestrated';
// Réexport pour compatibilité : la définition canonique vit dans liveVoice.ts.
export type { LiveVoiceName };

export interface NexusVoiceOrbScreenProps {
  isOpen: boolean;
  onClose: () => void;
  conversation: Conversation;
  onUpdateConversation: (updated: Conversation) => void;
  apiKeys: ApiKeyRecord[];
  onLogExpense: (amount: number, desc: string, model: string, tokens: number) => void;
  selectedModel?: string;
  userEmail?: string;
  onNavigateTab?: (tab: string) => void;
  /** Mini-agent : crée une note sans quitter l'Orbe. */
  onAgentCreateNote?: (title: string, content: string) => void;
  onOpenToolsHub?: () => void;
}

export const NexusVoiceOrbScreen: React.FC<NexusVoiceOrbScreenProps> = ({
  isOpen,
  onClose,
  conversation,
  onUpdateConversation,
  apiKeys,
  onLogExpense,
  selectedModel,
  userEmail,
  onNavigateTab,
  onAgentCreateNote,
  onOpenToolsHub,
}) => {
  const preferenceUid = usePreferenceUid();
  // Engine Mode
  const [engineMode, setEngineMode] = useAccountPreference<VoiceEngineMode>(preferenceUid, 'orb-engine', 'live_api');

  const [savedVoice, setLiveVoice] = useAccountPreference<LiveVoiceName>(preferenceUid, 'voice', DEFAULT_LIVE_VOICE);
  const liveVoice = sanitizeLiveVoice(savedVoice);

  const [liveExtendedThinking, setLiveExtendedThinking] = useAccountPreference<boolean>(preferenceUid, 'orb-thinking', false);

  // Centralized State Machine (Ambient | Idle | Listening | Processing | Thinking | Speaking | Error | Disconnected)
  const [orbMachine, dispatchOrbAction] = React.useReducer(orbMachineReducer, INITIAL_ORB_MACHINE_STATE);
  const orbState = orbMachine.current;
  const errorMessage = orbMachine.errorMessage;
  const errorActionHint = orbMachine.errorHint;

  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [liveTranscript, setLiveTranscript] = useState<string>('');
  const [isEditingTranscript, setIsEditingTranscript] = useState<boolean>(false);
  const [editedTranscript, setEditedTranscript] = useState<string>('');
  const [lastAiResponseExcerpt, setLastAiResponseExcerpt] = useState<string>('');

  const liveClientRef = useRef<LiveApiClient | null>(null);
  // Minuteur de ré-écoute post-réponse (chat vocal normal) : annulable par le Stop,
  // sinon la conversation redémarrerait toute seule après l'arrêt.
  const relistenTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearRelistenTimeout = useCallback(() => {
    if (relistenTimeoutRef.current) {
      clearTimeout(relistenTimeoutRef.current);
      relistenTimeoutRef.current = null;
    }
  }, []);
  const [liveClientState, setLiveClientState] = useState<LiveClientState>('disconnected');
  const hasGeminiKey = apiKeys.some((a) => (a.provider === 'google' || a.provider === 'gemini') && !isPlaceholderSecret(a.key));
  // Modèle Live réellement ouvert par le serveur (choisi depuis l'API Gemini, règle d'or).
  const [liveModel, setLiveModel] = useState<string>('');
  const liveModelRef = useRef<string>('');
  liveModelRef.current = liveModel;

  // Track modal open status in ref to prevent orphaned async callbacks from triggering speech when closed
  const isOpenRef = useRef<boolean>(isOpen);
  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  // Track background/foreground visibility to suspend rendering loop & audio tracking
  const [isAppInBackground, setIsAppInBackground] = useState<boolean>(() => {
    return typeof document !== 'undefined' ? document.hidden : false;
  });

  useEffect(() => {
    const handleVisibilityChange = () => {
      const hidden = typeof document !== 'undefined' ? document.hidden : false;
      setIsAppInBackground(hidden);
      if (hidden) {
        if (animFrameIdRef.current) {
          cancelAnimationFrame(animFrameIdRef.current);
          animFrameIdRef.current = null;
        }
      } else {
        if (isOpenRef.current && orbStateRef.current === 'listening' && voiceRecorderRef.current) {
          startMicLevelTracker(voiceRecorderRef.current);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Dedicated AI Thinking State & Real-Time Cognitive Pipeline
  const [thinkingDuration, setThinkingDuration] = useState<number>(0);
  const [thinkingStep, setThinkingStep] = useState<string>('Compréhension sémantique & exploration...');
  const [thinkingStreamedText, setThinkingStreamedText] = useState<string>('');
  const thinkingTimerRef = useRef<number | null>(null);
  const thinkingStartRef = useRef<number>(0);

  // Settings & Preferences
  const [isVoiceOutputEnabled, setIsVoiceOutputEnabled] = useAccountPreference<boolean>(preferenceUid, 'orb-tts', true);
  const [speechSpeed, setSpeechSpeed] = useState<number>(1.05);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState<boolean>(false);
  const [hasDiagnosticAlert, setHasDiagnosticAlert] = useState<boolean>(false);

  // References
  const diagnosticsMonitorRef = useRef<WebAudioLifecycleMonitor | null>(null);
  if (!diagnosticsMonitorRef.current) {
    diagnosticsMonitorRef.current = new WebAudioLifecycleMonitor();
  }

  useEffect(() => {
    const monitor = diagnosticsMonitorRef.current;
    if (!monitor) return;
    const unsub = monitor.subscribe((snapshot) => {
      setHasDiagnosticAlert(
        snapshot.issues.length > 0 ||
        snapshot.silenceDetected ||
        snapshot.audioContextState === 'suspended'
      );
    });
    return () => unsub();
  }, []);

  const voiceRecorderRef = useRef<VoiceAudioRecorder | null>(null);
  const speechSynthesizerRef = useRef<NexusSpeechSynthesizer | null>(null);
  const voiceTimerRef = useRef<VoiceStageTimer | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const animFrameIdRef = useRef<number | null>(null);
  const orbStateRef = useRef<NexusOrbState>(orbState);
  orbStateRef.current = orbState;
  const conversationRef = useRef(conversation);
  conversationRef.current = conversation;
  const onUpdateConversationRef = useRef(onUpdateConversation);
  onUpdateConversationRef.current = onUpdateConversation;
  const processSpokenQueryRef = useRef<((text: string) => Promise<void>) | null>(null);
  // Ré-écoute post-réponse : via ref pour que le TTS et le bouton Stop appellent
  // toujours la version à jour (comme processSpokenQueryRef).
  const scheduleQuietRelistenRef = useRef<(() => void) | null>(null);

  // ---- Mode Agent vocal : STT → exécution de l'agent → voix (progression, résultat, oui/non) ----
  const [agentMode, setAgentMode] = useAccountPreference<boolean>(preferenceUid, 'orb-agent', false);
  const agentActive = agentMode && engineMode === 'orchestrated';
  const agentActiveRef = useRef<boolean>(agentActive);
  agentActiveRef.current = agentActive;
  const agentAwaitingRef = useRef<boolean>(false);
  const agentRunningRef = useRef<boolean>(false);
  const agentSpeak = (text: string, kind: SpeakKind) => {
    if (!agentActiveRef.current || !isOpenRef.current) return;
    if (kind === 'confirm') agentAwaitingRef.current = true;
    speechSynthesizerRef.current?.speak(text, 'fr-FR', speechSpeed);
  };
  const agentHandlers = useAgentHandlers(apiKeys, onAgentCreateNote);
  const agent = useAgentRun({ handlers: agentHandlers, speak: agentSpeak, apiKeys });
  const agentRef = useRef(agent);
  agentRef.current = agent;
  agentRunningRef.current = agent.running;
  useEffect(() => {
    agentAwaitingRef.current = !!agent.state.pending;
  }, [agent.state.pending]);

  const handleAgentUtterance = useCallback((text: string) => {
    const a = agentRef.current;
    const say = (t: string) => speechSynthesizerRef.current?.speak(t, 'fr-FR', speechSpeed);
    if (a.state.pending) {
      const answer = parseSpokenConfirmation(text);
      if (answer === 'unknown') {
        agentAwaitingRef.current = true;
        say('Je n’ai pas compris. Dites oui pour confirmer, ou non pour annuler.');
        return;
      }
      agentAwaitingRef.current = false;
      void a.confirm(answer === 'yes');
      dispatchOrbAction({ type: 'SET_IDLE' });
      return;
    }
    if (a.running) {
      if (parseSpokenConfirmation(text) === 'no') {
        a.cancel();
        say('C’est annulé.');
      } else {
        say('Je suis encore en train de travailler. Dites stop pour annuler.');
      }
      return;
    }
    dispatchOrbAction({ type: 'SET_IDLE' });
    void a.start(text);
  }, [speechSpeed]);

  // Sync settings to localStorage
  const handleToggleVoiceOutput = () => {
    setIsVoiceOutputEnabled((prev) => {
      const next = !prev;
      if (!next && speechSynthesizerRef.current) {
        speechSynthesizerRef.current.stop();
      }
      return next;
    });
  };

  const stopThinkingTimer = useCallback(() => {
    if (thinkingTimerRef.current !== null) {
      window.clearInterval(thinkingTimerRef.current);
      thinkingTimerRef.current = null;
    }
  }, []);

  const startThinkingTimer = useCallback(() => {
    stopThinkingTimer();
    setThinkingDuration(0);
    setThinkingStep('Compréhension sémantique & intention...');
    setThinkingStreamedText('');
    thinkingStartRef.current = Date.now();

    thinkingTimerRef.current = window.setInterval(() => {
      const elapsedSec = (Date.now() - thinkingStartRef.current) / 1000;
      setThinkingDuration(elapsedSec);

      if (elapsedSec < 1.4) {
        setThinkingStep('Compréhension de la demande & analyse sémantique...');
      } else if (elapsedSec < 3.0) {
        setThinkingStep('Exploration contextuelle & orchestration des modèles...');
      } else {
        setThinkingStep('Formulation, synthèse et vérification de la réponse...');
      }
    }, 100);
  }, [stopThinkingTimer]);

  // Monitor network connectivity for 'disconnected' state
  useEffect(() => {
    const handleOnline = () => {
      if (orbStateRef.current === 'disconnected') {
        dispatchOrbAction({ type: 'RECONNECT' });
      }
    };
    const handleOffline = () => {
      dispatchOrbAction({ type: 'DISCONNECT' });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (!navigator.onLine) {
      handleOffline();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Initialize Speech Synthesizer
  useEffect(() => {
    const geminiKey = apiKeys.find((a) => (a.provider === 'google' || a.provider === 'gemini') && a.key?.trim())?.key;

    const synth = new NexusSpeechSynthesizer(
      {
        onStart: () => {
          voiceTimerRef.current?.mark('first_audio');
          dispatchOrbAction({ type: 'START_SPEAKING' });
        },
        onEnd: () => {
          voiceTimerRef.current?.mark('speech_end');
          voiceTimerRef.current?.log(); // console seulement, durées en ms, aucune donnée personnelle
          voiceTimerRef.current = null;
          dispatchOrbAction({ type: 'STOP_SPEAKING' });
          setAudioLevel(0);
          // Chat vocal normal : après CHAQUE réponse, Nexus réécoute brièvement.
          // Silence de ~3 s → retour au repos tout seul (pas d'écran d'erreur).
          // Mode Agent : pas de ré-écoute pendant que l'agent travaille, sauf pour une question oui/non.
          const agentBusy = agentActiveRef.current && agentRunningRef.current && !agentAwaitingRef.current;
          if (!agentBusy) {
            scheduleQuietRelistenRef.current?.();
          }
        },
        onError: (err) => {
          console.warn('[NexusVoiceOrb] TTS notice:', err);
          dispatchOrbAction({ type: 'STOP_SPEAKING' });
          setAudioLevel(0);
        },
        onAudioLevel: (level) => {
          setAudioLevel(level);
        },
      },
      {
        voiceName: liveVoice,
        apiKey: geminiKey,
        userEmail: userEmail,
      }
    );

    synth.setMuted(!isVoiceOutputEnabled);
    speechSynthesizerRef.current = synth;

    return () => {
      // dispose() ferme aussi l'AudioContext : sans cela chaque recréation du synthétiseur laissait un contexte
      // ouvert (sortie audio active en permanence → souffle, limite de contextes du navigateur).
      synth.dispose();
    };
    // liveVoice est volontairement HORS des dépendances : recréer le synthétiseur
    // à chaque changement de voix appelait stop() et coupait la parole en cours.
    // La nouvelle voix est poussée via setOptions (effet ci-dessous).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVoiceOutputEnabled, isOpen, apiKeys, userEmail]);

  // Applique la voix choisie au synthétiseur sans le recréer ni couper la parole.
  useEffect(() => {
    speechSynthesizerRef.current?.setOptions({ voiceName: liveVoice });
  }, [liveVoice]);

  // Pendant une conversation active (écoute / réflexion / parole), la popup de
  // réglages ne doit jamais rester ouverte devant le bouton micro.
  useEffect(() => {
    if (
      isSettingsOpen &&
      (orbState === 'listening' || orbState === 'speaking' || orbState === 'thinking' || orbState === 'processing')
    ) {
      setIsSettingsOpen(false);
    }
  }, [orbState, isSettingsOpen]);

  // Audio level polling for Voice Recorder (suspended in background)
  const startMicLevelTracker = useCallback((recorder: VoiceAudioRecorder) => {
    if (animFrameIdRef.current) {
      cancelAnimationFrame(animFrameIdRef.current);
      animFrameIdRef.current = null;
    }
    const update = () => {
      if (document.hidden || !isOpenRef.current) {
        animFrameIdRef.current = null;
        return;
      }
      if (orbStateRef.current === 'listening') {
        const lvl = recorder.getAudioLevel();
        setAudioLevel(lvl);
        diagnosticsMonitorRef.current?.updateSignalMetrics(lvl);
        animFrameIdRef.current = requestAnimationFrame(update);
      }
    };
    if (!document.hidden && isOpenRef.current) {
      animFrameIdRef.current = requestAnimationFrame(update);
    }
  }, []);

  // Stop listening helper
  const handleStopListening = useCallback(async (): Promise<string | null> => {
    if (!voiceRecorderRef.current) return null;
    if (animFrameIdRef.current) {
      cancelAnimationFrame(animFrameIdRef.current);
      animFrameIdRef.current = null;
    }
    dispatchOrbAction({ type: 'FINALIZE_AUDIO_INPUT' });
    const finalTranscript = await voiceRecorderRef.current.stop();
    return finalTranscript;
  }, []);

  // Start listening helper. `quietRelisten` : ré-écoute post-réponse — silence de
  // ~3 s → retour au repos tout seul, sans écran d'erreur (« chat vocal normal »).
  const handleStartListening = useCallback(async (opts?: { quietRelisten?: boolean }) => {
    if (!navigator.onLine) {
      dispatchOrbAction({ type: 'DISCONNECT' });
      return;
    }

    // Déjà en écoute (timeout de ré-écoute + tap quasi simultanés) → on ignore.
    if (orbStateRef.current === 'listening') return;

    // If Nexus is speaking, interrupt immediately (Critical Requirement)
    if (speechSynthesizerRef.current && speechSynthesizerRef.current.getIsSpeaking()) {
      speechSynthesizerRef.current.stop();
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    setLiveTranscript('');
    setIsEditingTranscript(false);

    // Initialize or refresh recorder callbacks
    const callbacks: VoiceRecorderCallbacks = {
      onStateChange: (state: VoiceRecorderState) => {
        if (state.interimText) {
          setLiveTranscript(state.interimText);
        }
        if (state.status === 'transcribing') {
          dispatchOrbAction({ type: 'FINALIZE_AUDIO_INPUT' });
        }
        if (state.status === 'error') {
          dispatchOrbAction({
            type: 'FAIL',
            errorMessage: state.errorMessage || "Erreur d'accès au microphone",
            errorHint: state.errorActionHint || "Veuillez autoriser l'accès au micro dans votre navigateur.",
          });
        }
      },
      onTranscriptResult: (text: string) => {
        setLiveTranscript(text);
      },
      onAutoSubmit: (text: string) => {
        setLiveTranscript(text);
        if (text.trim() && processSpokenQueryRef.current) {
          processSpokenQueryRef.current(text.trim());
        }
      },
      onSilentCut: () => {
        // Fin de ré-écoute sans parole : retour au repos en douceur (pas d'erreur).
        clearRelistenTimeout();
        setAudioLevel(0);
        dispatchOrbAction({ type: 'SET_IDLE' });
      },
      onAudioContextAttached: (ctx) => {
        diagnosticsMonitorRef.current?.attachAudioContext(ctx);
        if (voiceRecorderRef.current) {
          diagnosticsMonitorRef.current?.attachAnalyserNode(voiceRecorderRef.current.getAnalyserNode());
        }
      },
      onMediaStreamAttached: (stream) => {
        diagnosticsMonitorRef.current?.attachMediaStream(stream);
      },
      getApiKey: () => {
        const k = apiKeys.find((a) => (a.provider === 'google' || a.provider === 'gemini') && a.key?.trim());
        return k?.key;
      },
      getUserEmail: () => userEmail,
    };

    if (!voiceRecorderRef.current) {
      voiceRecorderRef.current = new VoiceAudioRecorder(callbacks);
    } else {
      voiceRecorderRef.current.setCallbacks(callbacks);
    }

    // Réglage de la session : ré-écoute post-réponse (3 s de silence → coupe douce)
    // ou écoute manuelle classique (8 s, avec aide si personne ne parle).
    const recorder = voiceRecorderRef.current;
    if (opts?.quietRelisten) {
      recorder.setRelistenMode(true);
      recorder.setNoSpeechTimeout(QUIET_RELISTEN_NO_SPEECH_MS);
    } else {
      recorder.setRelistenMode(false);
      recorder.setNoSpeechTimeout(NO_SPEECH_IDLE_MS);
    }

    const success = await recorder.start();
    if (success) {
      // La popup de réglages ne doit jamais couvrir le bouton micro pendant la conversation.
      setIsSettingsOpen(false);
      dispatchOrbAction({ type: 'START_LISTENING' });
      startMicLevelTracker(voiceRecorderRef.current);
    } else {
      const err = voiceRecorderRef.current.getState();
      // Déjà en cours d'initialisation (appel concurrent) : pas d'écran d'erreur.
      if (err.status === 'requesting' || err.status === 'recording') return;
      dispatchOrbAction({
        type: 'FAIL',
        errorMessage: err.errorMessage || "Impossible d'accéder au microphone.",
        errorHint: err.errorActionHint || "Vérifiez vos autorisations système ou HTTPS.",
      });
    }
  }, [apiKeys, startMicLevelTracker, clearRelistenTimeout]);

  // Chat vocal normal : après la réponse (ou une interruption), pause de respiration
  // puis ré-écoute brève ; ~3 s de silence → l'orb se coupe tout seul.
  scheduleQuietRelistenRef.current = () => {
    clearRelistenTimeout();
    relistenTimeoutRef.current = setTimeout(() => {
      relistenTimeoutRef.current = null;
      if (!isOpenRef.current || orbStateRef.current !== 'idle') return;
      void handleStartListening({ quietRelisten: true });
    }, 800);
  };

  // Execute query with Nexus AI (Shared Conversation Engine)
  const processSpokenQuery = useCallback(
    async (queryText: string) => {
      const cleanPrompt = queryText.trim();
      // Écran fermé entre-temps (transcription tardive) : rien n'est envoyé ni prononcé.
      if (!isOpenRef.current) return;
      if (!cleanPrompt) {
        dispatchOrbAction({ type: 'SET_IDLE' });
        return;
      }

      dispatchOrbAction({ type: 'FINALIZE_AUDIO_INPUT' });
      setLiveTranscript(cleanPrompt);

      // Mode Agent : la phrase pilote l'agent (lancement, oui/non, stop), pas la conversation habituelle.
      if (agentActiveRef.current) {
        handleAgentUtterance(cleanPrompt);
        return;
      }

      // 1. Append User Message to the active conversation
      const userMsgId = `msg_${Date.now()}_voice_usr`;
      const userMessage: Message = {
        id: userMsgId,
        role: 'user',
        content: cleanPrompt,
        time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      };

      const updatedMessages = [...(conversation.messages || []), userMessage];
      const updatedConv: Conversation = {
        ...conversation,
        messages: updatedMessages,
      };

      onUpdateConversation(updatedConv);

      // 2. Prepare Abort Controller & Switch to Thinking
      abortControllerRef.current = new AbortController();
      // Capture locale : le bouton Stop met abortControllerRef.current à null,
      // relire le ref plus tard faisait planter le repli (ou le relançait malgré
      // l'arrêt). Tout le reste de cette requête lit queryController.
      const queryController = abortControllerRef.current;
      dispatchOrbAction({ type: 'START_THINKING' });
      startThinkingTimer();

      const rawModel =
        selectedModel || conversation.model || getOrchestratorLeadModel(apiKeys) || 'openrouter/free';

      // 0. Smart Assistant Intent & Tool Routing
      const intent = analyzeAssistantIntent(cleanPrompt);
      if (intent.isDispatchable) {
        // Record confirmation
        const assistantMsgId = `msg_${Date.now()}_voice_ai`;
        const assistantMessage: Message = {
          id: assistantMsgId,
          role: 'assistant',
          content: intent.displayMessage,
          model: 'Nexus Assistant Router',
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        };

        onUpdateConversation({
          ...conversation,
          messages: [...updatedMessages, assistantMessage],
        });

        setLastAiResponseExcerpt(intent.assistantSpokenPhrase);

        // Speak natural assistant confirmation
        if (isVoiceOutputEnabled && speechSynthesizerRef.current && intent.assistantSpokenPhrase) {
          dispatchOrbAction({ type: 'START_SPEAKING' });
          speechSynthesizerRef.current.speak(intent.assistantSpokenPhrase, 'fr-FR', speechSpeed);
        } else {
          dispatchOrbAction({ type: 'SET_IDLE' });
        }

        // Dispatch to target tool and close modal
        window.dispatchEvent(
          new CustomEvent('cockpit_inject_prompt', {
            detail: {
              prompt: cleanPrompt,
              openLivePreview: intent.openLivePreview,
              autoSend: intent.autoExecuteInChat,
              modelId: rawModel,
            },
          })
        );

        onClose();
        if (onNavigateTab) {
          onNavigateTab(intent.routeTab);
        }
        return;
      }

      const hasGoogle = apiKeys.some((k) => (k.provider === 'google' || k.provider === 'gemini') && k.key?.trim());
      const hasOpenRouter = apiKeys.some((k) => k.provider === 'openrouter' && k.key?.trim());

      // Voix : modèle RAPIDE (préférence `nexus_voice_model` > modèle déjà rapide > Flash-Lite/gpt-oss-20b/free
      // selon les clés). Le modèle de chat global (souvent « raisonnement ») ajoutait plusieurs secondes.
      const hasGroq = apiKeys.some((k) => k.provider === 'groq' && k.key?.trim());
      const voiceModel = pickVoiceModel({
        selectedModel: rawModel,
        voiceModelPreference: readVoiceModelPreference(),
        hasGoogleKey: hasGoogle,
        hasGroqKey: hasGroq,
        hasOpenRouterKey: hasOpenRouter,
      });
      const activeExecutionModel = (voiceModel.includes('gemini') && !hasGoogle && hasOpenRouter)
        ? 'openrouter/free'
        : voiceModel;
      const stageTimer = new VoiceStageTimer();
      voiceTimerRef.current = stageTimer;
      stageTimer.record('stt_ms', voiceRecorderRef.current?.lastTranscribeMs);

      try {
        let replyText = '';
        let isStreamSuccess = false;
        let streamTtsSession: any = null;
        let spokeFallback = false;

        // Initialize low-latency streaming TTS session if voice output is enabled
        if (isOpenRef.current && isVoiceOutputEnabled && speechSynthesizerRef.current) {
          streamTtsSession = speechSynthesizerRef.current.startStreamingSpeech({
            lang: 'fr-FR',
            rate: speechSpeed,
            voiceName: liveVoice,
          });
        }

        // Try streaming first to reflect real-time reasoning and generation with instant audio streaming
        try {
          const executionProvider = activeExecutionModel.startsWith('openrouter/')
            ? 'openrouter'
            : activeExecutionModel.includes('/')
            ? activeExecutionModel.split('/')[0]
            : 'gemini';

          await streamOrchestratedChat(
            executionProvider,
            activeExecutionModel,
            trimVoiceHistory(updatedMessages),
            apiKeys,
            buildVoiceSystemPrompt(
              conversation.systemPrompt || "Tu es NEXUS, une intelligence artificielle d'élite conversationnelle, directe, précise, naturelle et concise. Réponds en français fluide."
              ),
            (chunk: string) => {
              if (!replyText) stageTimer.mark('llm_first_token');
              replyText += chunk;
              isStreamSuccess = true;
              setThinkingStreamedText((prev) => prev + chunk);
              if (streamTtsSession) {
                streamTtsSession.feedChunk(chunk);
              }
            },
            (errStr) => {
              console.warn('[NexusVoiceOrb] Stream fallback:', errStr);
            },
            queryController.signal,
            userEmail,
            undefined,
            { maxOutputTokens: VOICE_MAX_OUTPUT_TOKENS, firstByteTimeoutMs: VOICE_FIRST_BYTE_TIMEOUT_MS, autoWebSearch: true }
          );
          stageTimer.mark('llm_done');

          if (streamTtsSession && isStreamSuccess) {
            await streamTtsSession.endStream();
          }
        } catch (streamErr) {
          if (streamTtsSession) {
            streamTtsSession.abort();
            streamTtsSession = null;
          }
          // Stop pressé pendant le flux : aucun repli, aucune parole — arrêt net.
          if (queryController.signal.aborted) {
            throw createUserAbortError();
          }
          // Le serveur a déjà fait toute sa cascade (ou attend un accord payant) : aucun second passage.
          if (!streamFailureNeedsFallback(streamErr)) throw streamErr;
          console.warn('[NexusVoiceOrb] Stream notice, continuing to fallback:', streamErr);
        }

        // Le flux peut aussi s'être terminé « proprement » après un stop :
        // dans ce cas ni repli ni lecture vocale ni message ajouté.
        if (queryController.signal.aborted) {
          streamTtsSession?.abort();
          throw createUserAbortError();
        }

        let result: any = null;
        if (!isStreamSuccess || !replyText.trim()) {
          result = await executeOrchestratedChat({
            messages: trimVoiceHistory(updatedMessages),
            selectedModel: activeExecutionModel,
            apiKeys,
            systemInstruction:
              buildVoiceSystemPrompt(
              conversation.systemPrompt || "Tu es NEXUS, une intelligence artificielle d'élite conversationnelle, directe, précise, naturelle et concise. Réponds en français fluide."
              ),
            signal: queryController.signal,
            userEmail,
          });
          replyText = result?.text?.trim() || '';
          if (!replyText) {
            throw new Error("Aucune réponse n'a été renvoyée par le modèle d'IA. Vérifiez vos clés d'API et la disponibilité du serveur.");
          }

          // In direct non-streamed fallback, speak once complete
          if (!queryController.signal.aborted && isOpenRef.current && isVoiceOutputEnabled && speechSynthesizerRef.current) {
            const spokenText = extractSpokenAssistantResponse(replyText);
            if (spokenText) {
              spokeFallback = await speechSynthesizerRef.current.speak(spokenText, 'fr-FR', speechSpeed);
            }
          }
        }

        // Stop pressé pendant la génération/lecture : la réponse annulée ne
        // doit ni être prononcée ni apparaître dans la conversation.
        if (queryController.signal.aborted) {
          throw createUserAbortError();
        }

        stopThinkingTimer();
        setLastAiResponseExcerpt(replyText);

        // 3. Append Assistant Message to the active conversation
        const assistantMsgId = `msg_${Date.now()}_voice_nexus`;
        const assistantMessage: Message = {
          id: assistantMsgId,
          role: 'assistant',
          content: replyText,
          model: result?.model || activeExecutionModel,
          provider: (result?.provider as string) || 'gemini',
          modelEmoji: '✨',
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          latency: result?.latency || Math.round(Date.now() - thinkingStartRef.current),
        };

        const finalConv: Conversation = {
          ...updatedConv,
          messages: [...updatedMessages, assistantMessage],
        };
        onUpdateConversation(finalConv);

        // Voix coupée (ou rien de prononçable) : la synthèse n'émettra jamais « fin de parole ».
        // Avant, l'orbe restait bloqué sur « réflexion » jusqu'à un tap.
        if (!streamTtsSession && !spokeFallback) {
          dispatchOrbAction({ type: 'SET_IDLE' });
          scheduleQuietRelistenRef.current?.();
        }

        // 4. Log Expense
        if (result?.usage) {
          const cost = calculateCostEur(
            result.model || activeExecutionModel,
            result.usage.promptTokens,
            result.usage.candidatesTokens
          );
          onLogExpense(
            cost,
            `Interaction Vocale Nexus : ${cleanPrompt.slice(0, 30)}...`,
            result.model || activeExecutionModel,
            result.usage.totalTokens
          );
        }
      } catch (err: any) {
        stopThinkingTimer();
        if (err?.name === 'AbortError' || err?.message?.includes('aborted')) {
          dispatchOrbAction({ type: 'CANCEL' });
          return;
        }
        console.error('[NexusVoiceOrb] Chat execution error:', err);
        dispatchOrbAction({
          type: 'FAIL',
          errorMessage: "Échec du traitement par Nexus.",
          errorHint: err?.message || "Vérifiez vos clés d'API ou votre connexion.",
        });
      } finally {
        stopThinkingTimer();
        abortControllerRef.current = null;
      }
    },
    [conversation, onUpdateConversation, apiKeys, selectedModel, userEmail, onLogExpense, isVoiceOutputEnabled, speechSpeed, handleAgentUtterance]
  );
  processSpokenQueryRef.current = processSpokenQuery;

  // Conversation vocale en direct (Gemini Live). Le client gère une seule boucle audio et sa propre machine
  // à états (liveVoiceCore.ts) ; ici on ne fait que refléter son état sur l'orbe et enregistrer les échanges.
  // voiceOverride : la voix Live est figée à l'ouverture de session. Changer de voix pendant une conversation
  // relance donc la session avec la nouvelle voix.
  const startLiveApiSession = useCallback(async (voiceOverride?: LiveVoiceName) => {
    liveClientRef.current?.disconnect();
    liveClientRef.current = null;

    const geminiKey = apiKeys.find((a) => (a.provider === 'google' || a.provider === 'gemini') && a.key?.trim())?.key;
    setLiveTranscript('');
    setLastAiResponseExcerpt('');

    const client = new LiveApiClient(
      {
        thinking: liveExtendedThinking,
        voiceName: sanitizeLiveVoice(voiceOverride ?? liveVoice),
        systemInstruction:
          conversationRef.current.systemPrompt ||
          "Tu es Nexus, l'assistant vocal de l'utilisateur. Tu es naturel, chaleureux et concis. Réponds en français, en phrases courtes faites pour être écoutées.",
        apiKey: geminiKey,
        userEmail: userEmail,
      },
      {
        onStateChange: (state) => {
          if (liveClientRef.current !== client) return;
          setLiveClientState(state);
          const target = LIVE_TO_ORB[state];
          if (target) dispatchOrbAction({ type: 'FORCE_TRANSITION', target });
          if (state === 'disconnected' || state === 'error') setAudioLevel(0);
        },
        onReady: ({ model }) => {
          if (liveClientRef.current === client) setLiveModel(model);
        },
        onTranscript: ({ user, model }) => {
          if (liveClientRef.current !== client) return;
          if (user) setLiveTranscript(user);
          setLastAiResponseExcerpt(model);
        },
        onTurn: ({ user, model }) => {
          // Un échange = un message utilisateur + un message Nexus (et non un message par fragment).
          const time = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
          const stamp = Date.now();
          const added: Message[] = [];
          if (user) added.push({ id: `msg_${stamp}_live_user`, role: 'user', content: user, time });
          if (model) {
            added.push({ id: `msg_${stamp}_live_ai`, role: 'assistant', content: model, model: liveModelRef.current || 'gemini-live', provider: 'gemini', time });
          }
          if (!added.length) return;
          const currentConv = conversationRef.current;
          const nextConv: Conversation = { ...currentConv, messages: [...(currentConv.messages || []), ...added] };
          conversationRef.current = nextConv;
          onUpdateConversationRef.current(nextConv);
        },
        onAudioLevel: (userLvl, modelLvl) => {
          const activeLevel = Math.max(userLvl, modelLvl);
          setAudioLevel(activeLevel);
          diagnosticsMonitorRef.current?.updateSignalMetrics(activeLevel);
        },
        onError: (err) => {
          if (liveClientRef.current !== client) return;
          dispatchOrbAction({
            type: 'FAIL',
            errorMessage: 'La voix en direct s’est arrêtée',
            errorHint: err,
          });
        },
      }
    );

    liveClientRef.current = client;
    await client.connect();
  }, [apiKeys, liveExtendedThinking, liveVoice, userEmail]);

  const stopLiveApiSession = useCallback(() => {
    clearRelistenTimeout();
    const client = liveClientRef.current;
    liveClientRef.current = null;
    client?.disconnect();
    setLiveClientState('disconnected');
    dispatchOrbAction({ type: 'SET_IDLE' });
    setAudioLevel(0);
  }, [clearRelistenTimeout]);

  // Main Action: Triggered on Central Button or Tap on the Holographic Orb
  const handlePrimaryAction = useCallback(async () => {
    // Voix en direct (Gemini Live) : un tap démarre, un tap arrête (même pendant la connexion).
    // Après une erreur, un tap relance une session neuve. Sans clé Gemini, la voix en direct est impossible :
    // la conversation passe par le mode Multi-Modèles (modèles gratuits + voix neurale gratuite).
    if (engineMode === 'live_api' && hasGeminiKey) {
      if (liveClientRef.current && liveClientState !== 'disconnected' && liveClientState !== 'error') {
        stopLiveApiSession();
        return;
      }
      startLiveApiSession();
      return;
    }

    // If Speaking : Stop interrompt la parole. Comme après une réponse naturelle,
    // Nexus réécoute brièvement (~3 s de silence → retour au repos tout seul).
    if (orbState === 'speaking') {
      clearRelistenTimeout();
      speechSynthesizerRef.current?.stop();
      dispatchOrbAction({ type: 'STOP_SPEAKING' });
      scheduleQuietRelistenRef.current?.();
      return;
    }

    // If Thinking or Processing : Interrupt/Cancel -> Return to Idle, puis
    // ré-écoute brève (sauf Mode Agent où l'utilisateur pilote).
    if (orbState === 'thinking' || orbState === 'processing') {
      clearRelistenTimeout();
      stopThinkingTimer();
      speechSynthesizerRef.current?.stop();
      if (agentActiveRef.current) agentRef.current.cancel();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      dispatchOrbAction({ type: 'CANCEL' });
      // Mode Agent : l'utilisateur pilote, pas de ré-écoute automatique.
      if (!agentActiveRef.current) scheduleQuietRelistenRef.current?.();
      return;
    }

    // If Listening: Stop recording & Send to Nexus
    if (orbState === 'listening') {
      const text = await handleStopListening();
      const query = text?.trim() || liveTranscript.trim();
      if (query) {
        if (engineMode === 'transcribe') {
          // Just keep transcribed text in HUD
          setLiveTranscript(query);
          dispatchOrbAction({ type: 'SET_IDLE' });
        } else {
          processSpokenQuery(query);
        }
      } else {
        const recState = voiceRecorderRef.current?.getState();
        if (recState?.errorMessage) {
          dispatchOrbAction({
            type: 'FAIL',
            errorMessage: recState.errorMessage,
            errorHint: recState.errorActionHint || undefined,
          });
        } else {
          dispatchOrbAction({ type: 'SET_IDLE' });
        }
      }
      return;
    }

    // If Error: Clear error and try listening again
    if (orbState === 'error') {
      dispatchOrbAction({ type: 'SET_IDLE' });
      handleStartListening();
      return;
    }

    // If Disconnected: Retry connection check
    if (orbState === 'disconnected') {
      if (navigator.onLine) {
        dispatchOrbAction({ type: 'RECONNECT' });
        handleStartListening();
      }
      return;
    }

    // If Idle: Start listening
    handleStartListening();
  }, [
    engineMode,
    hasGeminiKey,
    liveClientState,
    orbState,
    clearRelistenTimeout,
    startLiveApiSession,
    stopLiveApiSession,
    handleStartListening,
    handleStopListening,
    liveTranscript,
    processSpokenQuery,
  ]);

  // Clean cleanup when modal closes
  useEffect(() => {
    if (!isOpen) {
      agentRef.current.cancel();
      stopThinkingTimer();
      clearRelistenTimeout();
      // Fermer l'écran DOIT terminer la conversation Live : avant, la session
      // Gemini restait ouverte (micro actif, voix audible en arrière-plan).
      stopLiveApiSession();
      if (voiceRecorderRef.current) {
        voiceRecorderRef.current.cancel();
      }
      if (speechSynthesizerRef.current) {
        speechSynthesizerRef.current.stop();
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (animFrameIdRef.current) {
        cancelAnimationFrame(animFrameIdRef.current);
      }
      dispatchOrbAction({ type: 'FORCE_TRANSITION', target: 'idle' });
      setAudioLevel(0);
      setLiveTranscript('');
      setThinkingStreamedText('');
    }
  }, [isOpen, stopThinkingTimer, clearRelistenTimeout, stopLiveApiSession]);

  // Filet de sécurité au démontage : aucune session/micro ne survit à l'écran.
  useEffect(() => {
    return () => {
      liveClientRef.current?.disconnect();
      liveClientRef.current = null;
    };
  }, []);

  // Account switch: do not keep a previous account's microphone, live session or agent running.
  useEffect(() => () => {
    liveClientRef.current?.disconnect();
    liveClientRef.current=null;
    agent.cancel();
    speechSynthesizerRef.current?.stop();
  }, [preferenceUid]);

  // Render Status Badge Copy & Styling
  const getStatusBadgeInfo = () => {
    switch (orbState) {
      case 'listening':
        return {
          text: 'Nexus écoute...',
          color: 'text-amber-300 border-amber-500/40 bg-amber-500/10 shadow-amber-500/20',
          dot: 'bg-amber-400 animate-ping',
        };
      case 'processing':
        return {
          text: 'Analyse de votre demande...',
          color: 'text-purple-300 border-purple-500/40 bg-purple-500/10 shadow-purple-500/20',
          dot: 'bg-purple-400 animate-pulse',
        };
      case 'thinking':
        return {
          text: `Nexus réfléchit (${thinkingDuration.toFixed(1)}s)...`,
          color: 'text-fuchsia-300 border-fuchsia-500/40 bg-fuchsia-500/15 shadow-fuchsia-500/25 ring-1 ring-fuchsia-500/30',
          dot: 'bg-fuchsia-400 animate-ping',
        };
      case 'speaking':
        return {
          text: 'Nexus vous répond...',
          color: 'text-cyan-300 border-cyan-500/40 bg-cyan-500/10 shadow-cyan-500/20',
          dot: 'bg-cyan-400 animate-pulse',
        };
      case 'error':
        return {
          text: 'Attention requise',
          color: 'text-red-300 border-red-500/40 bg-red-500/10 shadow-red-500/20',
          dot: 'bg-red-500',
        };
      case 'disconnected':
        return {
          text: 'Hors ligne',
          color: 'text-zinc-400 border-zinc-600/40 bg-zinc-800/40',
          dot: 'bg-zinc-500',
        };
      case 'idle':
      default:
        return {
          text: 'Nexus • Prêt à échanger',
          color: 'text-cyan-200 border-cyan-500/30 bg-[#0c1322]/80 shadow-cyan-500/10',
          dot: 'bg-emerald-400 animate-pulse',
        };
    }
  };

  const statusBadge = getStatusBadgeInfo();

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="fixed inset-0 z-50 flex flex-col justify-between bg-[#060810] text-[#f1f5f9] overflow-hidden select-none"
        style={{
          height: '100dvh',
          paddingTop: 'max(env(safe-area-inset-top), 14px)',
          paddingBottom: 'max(env(safe-area-inset-bottom), 18px)',
        }}
      >
        {/* Ambient Holographic Radial Lighting */}
        <div
          className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ${
            orbState === 'listening'
              ? 'bg-[radial-gradient(circle_at_50%_45%,rgba(245,158,11,0.18),transparent_65%)] opacity-100'
              : orbState === 'thinking' || orbState === 'processing'
              ? 'bg-[radial-gradient(circle_at_50%_45%,rgba(168,85,247,0.22),transparent_65%)] opacity-100'
              : orbState === 'speaking'
              ? 'bg-[radial-gradient(circle_at_50%_45%,rgba(6,182,212,0.22),transparent_65%)] opacity-100'
              : orbState === 'error'
              ? 'bg-[radial-gradient(circle_at_50%_45%,rgba(239,68,68,0.18),transparent_65%)] opacity-100'
              : 'bg-[radial-gradient(circle_at_50%_45%,rgba(14,165,233,0.12),transparent_65%)] opacity-90'
          }`}
        />

        {/* 1. TOP BAR (Minimalist & Functional) */}
        <header className="relative z-20 flex items-center justify-between px-4 sm:px-6 h-12 w-full max-w-5xl mx-auto">
          {/* Back to Chat & Quick Tools Launcher */}
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 active:scale-95 text-xs font-semibold text-zinc-300 backdrop-blur-md transition-all cursor-pointer shadow-lg"
              title="Retourner au chat textuel"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-zinc-400" />
              <span className="hidden sm:inline">Mode Chat</span>
              <span className="sm:hidden">Chat</span>
            </button>

            {onOpenToolsHub && (
              <button
                onClick={() => {
                  onClose();
                  onOpenToolsHub();
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 active:scale-95 text-xs font-semibold text-cyan-200 backdrop-blur-md transition-all cursor-pointer shadow-lg"
                title="Raccourci : Tous les outils d'origine (Alt+O)"
              >
                <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                <span className="text-[11px] font-mono">Outils</span>
              </button>
            )}
          </div>

          {/* Central Live Status Badge */}
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-full border text-[11px] font-bold tracking-wide backdrop-blur-xl shadow-lg transition-all ${statusBadge.color}`}
          >
            <span className="relative flex h-2 w-2">
              <span className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${statusBadge.dot}`} />
              <span className={`relative inline-flex rounded-full h-2 w-2 ${statusBadge.dot.replace('animate-ping', '').replace('animate-pulse', '')}`} />
            </span>
            <span>{statusBadge.text}</span>
          </div>

          {/* Right Action Controls: Audio Toggle & Quick Settings */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleToggleVoiceOutput}
              className={`p-2 rounded-full border backdrop-blur-md transition-all cursor-pointer active:scale-95 ${
                isVoiceOutputEnabled
                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300 shadow-md shadow-cyan-500/20'
                  : 'border-white/10 bg-white/5 text-zinc-400 hover:text-white'
              }`}
              title={isVoiceOutputEnabled ? 'Voix activée (Cliquez pour couper)' : 'Voix coupée (Cliquez pour activer)'}
            >
              {isVoiceOutputEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(!isSettingsOpen)}
              aria-expanded={isSettingsOpen}
              className={`relative rounded-full border p-2 backdrop-blur-md transition-all active:scale-95 ${
                isSettingsOpen
                  ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                  : 'border-white/10 bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white'
              }`}
              title="Réglages vocaux et diagnostic audio"
              aria-label="Ouvrir les réglages vocaux"
            >
              <Sliders className="h-4 w-4" />
              {hasDiagnosticAlert && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-[#060810] bg-amber-400" />}
            </button>
          </div>
        </header>

        {/* Mode Selector Tabs (Live API 3.8 / Transcription 3.5 / Orchestrateur) */}
        <div className="relative z-20 flex items-center justify-center gap-1.5 px-4 my-1">
          <div className="flex items-center p-1 rounded-full border border-white/10 bg-black/60 backdrop-blur-xl shadow-lg">
            <button
              onClick={() => {
                if (engineMode === 'live_api') stopLiveApiSession();
                setEngineMode('live_api');
              }}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                engineMode === 'live_api'
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-md shadow-cyan-500/20'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Zap className="h-3.5 w-3.5 text-yellow-300" />
              <span>Direct</span>
              {!hasGeminiKey && <span className="text-[9px] font-normal opacity-70">(clé Gemini requise)</span>}
            </button>

            <button
              onClick={() => {
                if (engineMode === 'live_api') stopLiveApiSession();
                setEngineMode('transcribe');
              }}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                engineMode === 'transcribe'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-md shadow-amber-500/20'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              <span>Dictée</span>
            </button>

            <button
              onClick={() => {
                if (engineMode === 'live_api') stopLiveApiSession();
                setEngineMode('orchestrated');
              }}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                engineMode === 'orchestrated'
                  ? 'bg-gradient-to-r from-violet-500 to-purple-600 text-white shadow-md shadow-violet-500/20'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Multi-Modèles</span>
            </button>
          </div>
        </div>

        {/* Mode Agent (voix + oui/non) : n'agit qu'avec le moteur Multi-Modèles */}
        <div className="relative z-20 flex flex-col items-center gap-2 px-4">
          <button
            type="button"
            aria-pressed={agentActive}
            onClick={() => {
              const next = !agentActive;
              if (next) {
                if (engineMode === 'live_api') stopLiveApiSession();
                setEngineMode('orchestrated');
              } else {
                agentRef.current.cancel();
                agentRef.current.reset();
              }
              setAgentMode(next);
            }}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${
              agentActive ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100' : 'border-white/10 bg-black/60 text-zinc-400 hover:text-zinc-200'
            }`}
            title="Mode Agent : dites une tâche (recherche, image, note, présentation) ; l'agent annonce ses étapes et demande oui/non avant une action sensible."
          >
            <Bot className="h-3.5 w-3.5" />
            <span>Agent {agentActive ? 'activé' : ''}</span>
          </button>
          {agentActive && (
            <div className="max-h-[38vh] w-full max-w-xl overflow-y-auto">
              <React.Suspense fallback={null}>
                <AgentBox apiKeys={apiKeys} onCreateNote={onAgentCreateNote} controller={agent} compact />
              </React.Suspense>
            </div>
          )}
        </div>

        {/* Settings Drawer Overlay */}
        <AnimatePresence>
          {isSettingsOpen && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute right-4 top-14 z-40 w-[min(20rem,calc(100vw-2rem))] max-h-[min(70dvh,calc(100dvh-12rem))] overflow-y-auto space-y-3 rounded-2xl border border-white/15 bg-[#0d101d]/95 p-4 text-xs shadow-2xl backdrop-blur-2xl"
            >
              <div className="flex items-center justify-between pb-2 border-b border-white/10 font-bold text-white">
                <span>Réglages de la voix</span>
                <button
                  onClick={() => setIsSettingsOpen(false)}
                  className="text-zinc-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Voice Persona Selector for Live API */}
              <div>
                <div className="font-semibold text-zinc-200 mb-1.5 flex items-center justify-between">
                  <span>Voix de Nexus</span>
                  <span className="text-cyan-400 font-mono font-bold">{liveVoice}</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {GEMINI_VOICES.map((voice) => (
                    <button
                      key={voice.name}
                      onClick={() => {
                        setLiveVoice(voice.name);
                        speechSynthesizerRef.current?.setOptions({ voiceName: voice.name });
                        // Session Live en cours : la voix est figée à l'ouverture,
                        // on relance la session pour appliquer la nouvelle voix.
                        if (engineMode === 'live_api' && liveClientRef.current && liveClientState !== 'disconnected') {
                          startLiveApiSession(voice.name);
                        }
                      }}
                      className={`py-1 rounded text-center font-bold text-[10px] transition-colors cursor-pointer ${
                        liveVoice === voice.name
                          ? 'bg-cyan-500 text-black'
                          : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                      }`}
                      title={`${voice.label} — ${voice.description}`}
                    >
                      {voice.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Extended Thinking Toggle for Live API */}
              <div className="flex items-center justify-between pt-1">
                <div>
                  <div className="font-semibold text-zinc-200">Raisonnement Avancé Live</div>
                  <div className="text-[10px] text-zinc-400">Réponses plus réfléchies, un peu plus lentes{liveModel ? ` · ${liveModel}` : ''}</div>
                </div>
                <button
                  onClick={() => {
                    setLiveExtendedThinking((prev) => {
                      const next = !prev;
                      return next;
                    });
                  }}
                  className={`w-9 h-5 rounded-full transition-colors relative cursor-pointer ${
                    liveExtendedThinking ? 'bg-cyan-500' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                      liveExtendedThinking ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {/* Toggle Voice Output */}
              <div className="flex items-center justify-between pt-1 border-t border-white/10">
                <div>
                  <div className="font-semibold text-zinc-200">Lecture Vocale (TTS)</div>
                  <div className="text-[10px] text-zinc-400">Nexus répond avec sa voix</div>
                </div>
                <button
                  onClick={handleToggleVoiceOutput}
                  className={`w-9 h-5 rounded-full transition-colors relative cursor-pointer ${
                    isVoiceOutputEnabled ? 'bg-cyan-500' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                      isVoiceOutputEnabled ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>


              {/* Web Audio Diagnostics Entry */}
              <div className="pt-2 border-t border-white/10">
                <button
                  onClick={() => {
                    setIsSettingsOpen(false);
                    setIsDiagnosticsOpen(true);
                  }}
                  className="w-full py-1.5 px-3 rounded-xl border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 font-bold text-[11px] flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  <Activity className="h-3.5 w-3.5" />
                  Diagnostic Web Audio & Micro
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 2. CENTER AREA: THE HOLOGRAPHIC 3D ORB */}
        <main className="relative flex-1 flex flex-col items-center justify-center min-h-0 w-full px-4 overflow-hidden">
          {/* Three.js Holographic 3D Orb Canvas */}
          <div className="relative w-full max-w-[360px] sm:max-w-[420px] aspect-square flex items-center justify-center">
            <NexusHolographicOrb3D
              orbState={orbState}
              audioLevel={audioLevel}
              onOrbClick={handlePrimaryAction}
              className="w-full h-full"
              isSuspended={!isOpen || isAppInBackground}
            />

            {/* Gesture Hint Overlay */}
            <div className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 text-[10px] uppercase tracking-wider text-zinc-400/80 font-mono text-center">
              {orbState === 'speaking'
                ? 'Appuyez pour interrompre'
                : orbState === 'listening'
                ? 'Appuyez pour envoyer'
                : orbState === 'thinking' || orbState === 'processing'
                ? 'Appuyez pour annuler'
                : 'Appuyez pour parler'}
            </div>
          </div>

          {/* 3. MIDDLE AREA: PROGRESSIVE LIVE TRANSCRIPTION & EXCERPT HUD */}
          <div className="w-full max-w-lg mx-auto min-h-[68px] flex flex-col items-center justify-center mt-2 px-2 text-center">
            {/* Error Message Box */}
            {orbState === 'error' && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="w-full max-w-md p-3 rounded-2xl border border-red-500/40 bg-red-950/60 backdrop-blur-xl text-left shadow-xl"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-xs font-bold text-red-200">{errorMessage}</p>
                    {errorActionHint && (
                      <p className="text-[11px] text-red-300/80 mt-0.5 leading-snug">{errorActionHint}</p>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-1.5 shrink-0">
                    {typeof window !== 'undefined' && VoiceAudioRecorder.isPlainHttp() && (
                      <button
                        onClick={() => VoiceAudioRecorder.redirectToHttps()}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] font-extrabold active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1 shadow-md"
                      >
                        <Lock className="h-3 w-3" />
                        Passer en HTTPS
                      </button>
                    )}
                    <button
                      onClick={() => setIsDiagnosticsOpen(true)}
                      className="px-2.5 py-1 rounded-lg border border-red-500/40 bg-red-900/40 text-red-200 hover:bg-red-900/60 text-[11px] font-bold active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1"
                    >
                      <Activity className="h-3 w-3" />
                      Diagnostic
                    </button>
                    <button
                      onClick={handlePrimaryAction}
                      className="px-2.5 py-1 rounded-lg bg-red-500 text-white text-[11px] font-bold hover:bg-red-400 active:scale-95 transition-all cursor-pointer"
                    >
                      Réessayer
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Disconnected Box */}
            {orbState === 'disconnected' && (
              <div className="p-3 rounded-2xl border border-zinc-700 bg-zinc-900/80 backdrop-blur-xl text-center max-w-sm">
                <WifiOff className="h-5 w-5 text-zinc-400 mx-auto mb-1" />
                <p className="text-xs font-semibold text-zinc-200">Connexion Internet requise</p>
                <p className="text-[11px] text-zinc-400 mt-0.5">Veuillez vérifier votre réseau.</p>
              </div>
            )}

            {/* Live Spoken Transcription Display */}
            {orbState === 'listening' && (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className="w-full max-w-md px-4 py-2.5 rounded-2xl border border-amber-500/25 bg-[#0f121d]/85 backdrop-blur-xl shadow-xl"
              >
                {liveTranscript ? (
                  <p className="text-sm sm:text-base font-medium text-amber-200 leading-snug break-words">
                    « {liveTranscript} »
                  </p>
                ) : (
                  <p className="text-xs italic text-zinc-400 animate-pulse">
                    Parlez naturellement... Nexus écoute vos instructions.
                  </p>
                )}
              </motion.div>
            )}

            {/* Editing Transcript Inline Mode */}
            {isEditingTranscript && (
              <div className="w-full max-w-md flex items-center gap-2 p-1.5 rounded-2xl border border-cyan-500/40 bg-[#0d101e]/95 backdrop-blur-xl">
                <input
                  type="text"
                  value={editedTranscript}
                  onChange={(e) => setEditedTranscript(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setIsEditingTranscript(false);
                      processSpokenQuery(editedTranscript);
                    }
                  }}
                  autoFocus
                  className="flex-1 bg-transparent px-3 py-1.5 text-xs text-white outline-none font-medium"
                  placeholder="Corrigez votre message..."
                />
                <button
                  onClick={() => {
                    setIsEditingTranscript(false);
                    processSpokenQuery(editedTranscript);
                  }}
                  className="p-2 rounded-xl bg-cyan-500 text-black hover:bg-cyan-400 font-bold active:scale-95 transition-all cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Dedicated AI Thinking State & Cognitive Stream HUD */}
            {orbState === 'thinking' && (
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="w-full max-w-md px-4 py-3 rounded-2xl border border-fuchsia-500/40 bg-[#120f24]/90 backdrop-blur-xl shadow-2xl shadow-fuchsia-950/50 text-left space-y-2"
              >
                {/* Header with Cognitive Badge & Chronometer */}
                <div className="flex items-center justify-between pb-2 border-b border-fuchsia-500/20">
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-2.5 w-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-fuchsia-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-fuchsia-500" />
                    </span>
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-fuchsia-300 font-mono flex items-center gap-1.5">
                      <BrainCircuit className="h-3.5 w-3.5 text-fuchsia-400 animate-pulse" />
                      <span>Nexus réfléchit</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-fuchsia-500/15 border border-fuchsia-500/30 text-fuchsia-200 font-bold">
                      {thinkingDuration.toFixed(1)}s
                    </span>
                    <button
                      onClick={handlePrimaryAction}
                      className="text-[10px] font-bold text-zinc-400 hover:text-red-300 px-2 py-0.5 rounded bg-white/5 hover:bg-red-500/10 transition-colors cursor-pointer"
                      title="Annuler la réflexion"
                    >
                      Annuler
                    </button>
                  </div>
                </div>

                {/* Cognitive Pipeline Stage or Progressive Live Stream */}
                {thinkingStreamedText ? (
                  <div>
                    <div className="text-[10px] font-mono text-fuchsia-300/80 mb-1 flex items-center gap-1">
                      <Sparkles className="h-3 w-3 text-fuchsia-400" />
                      <span>Formulation en direct :</span>
                    </div>
                    <p className="text-xs text-zinc-200 line-clamp-3 leading-relaxed font-sans">
                      {thinkingStreamedText}
                      <span className="inline-block w-1.5 h-3 ml-0.5 bg-fuchsia-400 animate-pulse" />
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {liveTranscript && (
                      <p className="text-xs font-medium text-fuchsia-200 line-clamp-1 italic">
                        « {liveTranscript} »
                      </p>
                    )}
                    <div className="flex items-center gap-2 text-[11px] text-fuchsia-300/90 font-medium">
                      <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400 animate-ping shrink-0" />
                      <span className="truncate">{thinkingStep}</span>
                    </div>
                    {/* Breathing Cognitive Progress Line */}
                    <div className="w-full h-1 rounded-full bg-fuchsia-950/60 overflow-hidden border border-fuchsia-500/20">
                      <motion.div
                        className="h-full bg-gradient-to-r from-fuchsia-500 via-purple-400 to-pink-500"
                        animate={{
                          x: ['-100%', '100%'],
                        }}
                        transition={{
                          repeat: Infinity,
                          duration: 1.6,
                          ease: 'easeInOut',
                        }}
                      />
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {/* Speaking / Last Response Excerpt */}
            {(orbState === 'speaking' || (orbState === 'idle' && lastAiResponseExcerpt)) && !liveTranscript && !isEditingTranscript && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="w-full max-w-md px-4 py-2 rounded-2xl border border-white/10 bg-[#0c0f1a]/70 backdrop-blur-md"
              >
                <div className="flex items-center gap-2 mb-1 justify-center">
                  <Sparkles className="h-3 w-3 text-cyan-400" />
                  <span className="text-[10px] uppercase font-bold tracking-wider text-cyan-300">
                    {orbState === 'speaking' ? 'Réponse de Nexus' : 'Dernière réponse'}
                  </span>
                </div>
                <p className="text-xs text-zinc-300 line-clamp-2 leading-relaxed">
                  {lastAiResponseExcerpt}
                </p>
              </motion.div>
            )}
          </div>
        </main>

        {/* 4. BOTTOM CONTROLS: SMARTPHONE-FIRST MINIMALIST ERGONOMICS */}
        <footer className="relative z-20 w-full max-w-md mx-auto px-6 py-2 flex items-center justify-between">
          {/* Left Button: Return to Chat View */}
          <button
            onClick={onClose}
            className="flex flex-col items-center justify-center gap-1 w-16 h-16 rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 active:scale-90 text-zinc-400 hover:text-white transition-all cursor-pointer backdrop-blur-md group"
            title="Revenir au mode texte"
          >
            <MessageSquare className="h-5 w-5 group-hover:scale-110 transition-transform text-zinc-300" />
            <span className="text-[9px] font-bold uppercase tracking-wider">Chat</span>
          </button>

          {/* Central Major Control: Dynamic High-Impact Ergonomic Button */}
          <div className="relative flex items-center justify-center">
            {/* Outer Pulsing Ring for active states */}
            {(orbState === 'listening' || orbState === 'speaking') && (
              <span
                className={`absolute -inset-2.5 rounded-full animate-ping opacity-35 ${
                  orbState === 'listening' ? 'bg-amber-400' : 'bg-cyan-400'
                }`}
              />
            )}

            <button
              onClick={handlePrimaryAction}
              className={`relative z-10 w-20 h-20 sm:w-22 sm:h-22 rounded-full flex items-center justify-center shadow-2xl transition-all active:scale-90 cursor-pointer ${
                orbState === 'listening'
                  ? 'bg-gradient-to-tr from-amber-600 via-amber-500 to-yellow-400 text-black shadow-amber-500/40 border-2 border-amber-300'
                  : orbState === 'thinking' || orbState === 'processing'
                  ? 'bg-gradient-to-tr from-purple-600 to-fuchsia-600 text-white shadow-purple-500/40 border-2 border-fuchsia-400'
                  : orbState === 'speaking'
                  ? 'bg-gradient-to-tr from-cyan-600 via-sky-500 to-blue-400 text-black shadow-cyan-500/40 border-2 border-cyan-200'
                  : orbState === 'error'
                  ? 'bg-gradient-to-tr from-red-600 to-rose-500 text-white shadow-red-500/40 border-2 border-red-300'
                  : 'bg-gradient-to-tr from-cyan-500 via-sky-400 to-teal-300 text-black shadow-cyan-500/30 border-2 border-cyan-100 hover:scale-105'
              }`}
              title={
                orbState === 'listening'
                  ? "Arrêter l'enregistrement et envoyer"
                  : orbState === 'speaking'
                  ? 'Interrompre Nexus'
                  : orbState === 'thinking'
                  ? "Annuler l'exécution"
                  : 'Parler à Nexus'
              }
            >
              {orbState === 'listening' ? (
                <Square className="h-7 w-7 fill-black" />
              ) : orbState === 'thinking' || orbState === 'processing' ? (
                <Square className="h-7 w-7 fill-white" />
              ) : orbState === 'speaking' ? (
                <Square className="h-7 w-7 fill-black" />
              ) : (
                <Mic className="h-8 w-8" />
              )}
            </button>
          </div>

          {/* Right Button: Manual Transcript Edit / Clear */}
          {liveTranscript && orbState === 'idle' ? (
            <button
              onClick={() => {
                setEditedTranscript(liveTranscript);
                setIsEditingTranscript(true);
              }}
              className="flex flex-col items-center justify-center gap-1 w-16 h-16 rounded-2xl border border-cyan-500/40 bg-cyan-500/10 active:scale-90 text-cyan-300 transition-all cursor-pointer backdrop-blur-md"
              title="Corriger la transcription"
            >
              <Edit3 className="h-5 w-5" />
              <span className="text-[9px] font-bold uppercase tracking-wider">Corriger</span>
            </button>
          ) : (
            <button
              onClick={handleToggleVoiceOutput}
              className={`flex flex-col items-center justify-center gap-1 w-16 h-16 rounded-2xl border active:scale-90 transition-all cursor-pointer backdrop-blur-md ${
                isVoiceOutputEnabled
                  ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300'
                  : 'border-white/10 bg-white/5 text-zinc-400 hover:text-white'
              }`}
              title={isVoiceOutputEnabled ? 'Désactiver la voix' : 'Activer la voix'}
            >
              {isVoiceOutputEnabled ? (
                <Volume2 className="h-5 w-5" />
              ) : (
                <VolumeX className="h-5 w-5" />
              )}
              <span className="text-[9px] font-bold uppercase tracking-wider">
                {isVoiceOutputEnabled ? 'Voix ON' : 'Voix OFF'}
              </span>
            </button>
          )}
        </footer>

        {/* Web Audio API Lifecycle Diagnostic Modal */}
        {diagnosticsMonitorRef.current && (
          <WebAudioDiagnosticsModal
            isOpen={isDiagnosticsOpen}
            onClose={() => setIsDiagnosticsOpen(false)}
            monitor={diagnosticsMonitorRef.current}
            onTriggerListening={handleStartListening}
          />
        )}
      </motion.div>
    </AnimatePresence>
  );
};
