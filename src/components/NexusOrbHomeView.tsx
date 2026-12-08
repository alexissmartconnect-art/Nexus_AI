import { VOICE_FIRST_BYTE_TIMEOUT_MS, VOICE_MAX_OUTPUT_TOKENS, buildVoiceSystemPrompt, pickVoiceModel, readVoiceModelPreference, trimVoiceHistory, writeVoiceModelPreference } from '../lib/voiceLatency';
import { VoiceStageTimer } from '../lib/voiceAudioCore';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  Send,
  Square,
  AlertCircle,
  MessageSquare,
  ArrowRight,
  ChevronDown,
  BrainCircuit,
  Lock,
  Activity,
  Layers,
  Zap,
  KeyRound,
  Coins,
  Cpu,
  RefreshCw,
  Edit3,
  Globe,
  Code2,
  Copy,
  Check,
  RotateCcw,
  Palette,
  ExternalLink,
  Sliders,
  HelpCircle,
} from 'lucide-react';
import type { NexusOrbState } from '../lib/nexusOrbStateMachine';
import { NexusPlasmaOrb } from './NexusPlasmaOrb';
import { OrbToggleGlyph, ORB_FX_COLORS } from './OrbVoiceFx';
import {
  ORB_ERROR_RESET_MS,
  ORB_RELISTEN_DELAY_MS,
  ORB_RELISTEN_NO_SPEECH_MS,
  ORB_SOFT_NOTICE_MS,
  ORB_SOFT_SILENCE_MESSAGE,
  orbAriaLabel,
  orbIsActive,
  orbStatusLabel,
  orbTaskLabel,
  orbUiMode,
  shouldIgnoreMicError,
} from '../lib/orbVoiceUi';
import { orbMachineReducer, INITIAL_ORB_MACHINE_STATE } from '../lib/nexusOrbStateMachine';
import { VoiceAudioRecorder, VoiceRecorderState, VoiceRecorderCallbacks, NO_SPEECH_IDLE_MS } from '../lib/voiceAudioRecorder';
import { NexusSpeechSynthesizer } from '../lib/nexusSpeechSynthesis';
import { WebAudioLifecycleMonitor } from '../lib/webAudioDiagnostics';
import { WebAudioDiagnosticsModal } from './WebAudioDiagnosticsModal';
import { ModelSelectorModal } from './ModelSelectorModal';
import { Conversation, Message, ApiKeyRecord } from '../types';
import { createUserAbortError, streamOrchestratedChat, streamFailureNeedsFallback, executeOrchestratedChat } from '../lib/orchestratorEngine';
import { getStoredLiveVoice, type LiveVoiceName } from '../lib/liveVoice';
import { getOrchestratorLeadModel, MASTER_MODELS_CATALOG } from '../lib/pricing';
import { getCacheStats } from '../lib/semanticCache';
import { useTaskTracker } from '../context/TaskActivityContext';
import { User } from 'firebase/auth';
import { isUserAdmin } from '../types/subscription';
import { Shield, Mail, Loader2, Cloud, CheckCircle2 } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import { MarkdownRenderer } from './MarkdownRenderer';
import { requestRoute, routeForIntent } from '../lib/toolRouting';
import {
  analyzeAssistantIntent,
  extractSpokenAssistantResponse,
} from '../lib/assistantIntentRouter';

export type OrbCollaborationMode = 'smart' | 'squad' | 'consensus' | 'arena';

export interface NexusOrbHomeViewProps {
  conversation: Conversation;
  onUpdateConversation: (updated: Conversation) => void;
  apiKeys: ApiKeyRecord[];
  onLogExpense: (amount: number, desc: string, model: string, tokens: number) => void;
  selectedModel?: string;
  onSelectModel?: (modelId: string) => void;
  userEmail?: string;
  currentUser?: User | null;
  onOpenAuthModal?: () => void;
  onOpenAdminModal?: () => void;
  onNavigateTab: (tab: string) => void;
  onOpenVault: () => void;
  /** Ouvre le guide d'aide (le bouton flottant d'aide est masqué sur l'Orbe : l'entrée est dans « Réglages »). */
  onOpenHelp?: () => void;
  onInjectToOrchestrator?: (
    prompt: string,
    modelId?: string,
    options?: { autoSend?: boolean }
  ) => void;
}

const STARTER_PROMPTS = [
  { label: '🌐 Usine Web & Apps', prompt: 'Crée une boutique en ligne moderne et interactive avec panier d’achats JavaScript, animations fluides et thème sombre.' },
  { label: '⚡ Orchestration Multi-IA', prompt: "Présente tes capacités et explique comment tu orchestres les modèles Gemini, Claude, Qwen et DeepSeek pour un résultat optimal." },
  { label: '⚖️ Consensus Multi-Modèles', prompt: '@consensus Quelles sont les architectures frontend les plus performantes en 2026 pour une application temps réel ?' },
  { label: '👥 Squad Relay (Plan/Code/Audit)', prompt: 'Conçois une architecture sécurisée pour stocker et chiffrer des clés API en zero-trust.' },
  { label: '🚀 Optimisation de Tokens', prompt: 'Explique comment fonctionne le cache sémantique et la compression de prompt pour économiser plus de 70% de tokens.' },
];

export const NexusOrbHomeView: React.FC<NexusOrbHomeViewProps> = ({
  conversation,
  onUpdateConversation,
  apiKeys,
  onLogExpense,
  selectedModel,
  onSelectModel,
  userEmail,
  currentUser,
  onOpenAuthModal,
  onOpenAdminModal,
  onNavigateTab,
  onOpenVault,
  onOpenHelp,
  onInjectToOrchestrator,
}) => {
  // State Machine
  const [orbMachine, dispatchOrbAction] = React.useReducer(orbMachineReducer, INITIAL_ORB_MACHINE_STATE);
  const orbState = orbMachine.current;
  const errorMessage = orbMachine.errorMessage;
  const errorActionHint = orbMachine.errorHint;

  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [liveTranscript, setLiveTranscript] = useState<string>('');
  const [textInput, setTextInput] = useState<string>('');
  const [lastResponse, setLastResponse] = useState<string>('');
  const [lastUserPrompt, setLastUserPrompt] = useState<string>('');
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState<boolean>(false);
  const [isModelSelectorOpen, setIsModelSelectorOpen] = useState<boolean>(false);
  const [isOrbOptionsOpen, setIsOrbOptionsOpen] = useState<boolean>(false);
  const orbOptionsRef = useRef<HTMLDivElement>(null);
  const [collaborationMode, setCollaborationMode] = useState<OrbCollaborationMode>('smart');
  const [isWebSearchActive, setIsWebSearchActive] = useState<boolean>(false);

  useEffect(() => {
    if (!isOrbOptionsOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (orbOptionsRef.current && !orbOptionsRef.current.contains(event.target as Node)) {
        setIsOrbOptionsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOrbOptionsOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOrbOptionsOpen]);

  // Settings
  const [isVoiceOutputEnabled, setIsVoiceOutputEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('nexus_orb_voice_tts') !== 'false';
    } catch {
      return true;
    }
  });

  const [continuousMode, setContinuousMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('nexus_orb_continuous') !== 'false';
    } catch {
      return true;
    }
  });

  const [liveVoice, setLiveVoice] = useState<LiveVoiceName>(() => getStoredLiveVoice());

  // Dedicated AI Thinking State & Cognitive Pipeline
  const [thinkingDuration, setThinkingDuration] = useState<number>(0);
  const [thinkingStep, setThinkingStep] = useState<string>('Compréhension sémantique & intention...');
  const [thinkingStreamedText, setThinkingStreamedText] = useState<string>('');
  const thinkingTimerRef = useRef<number | null>(null);
  const thinkingStartRef = useRef<number>(0);

  // Quick Google Sign-in for immediate Orb access
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleQuickGoogleSignIn = async () => {
    setAuthError(null);
    setIsGoogleSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      console.error('Quick Google sign in error:', err);
      if (err.code === 'auth/popup-blocked') {
        if (onOpenAuthModal) onOpenAuthModal();
      } else if (err.code !== 'auth/popup-closed-by-user') {
        setAuthError(err.message || 'Erreur lors de la connexion Google.');
      }
    } finally {
      setIsGoogleSigningIn(false);
    }
  };

  // Synchronisation avec l'indicateur d'activité visuel de la barre de navigation
  const isOrbWorking = orbState === 'thinking' || orbState === 'speaking' || orbState === 'listening';
  const [showHistory, setShowHistory] = useState<boolean>(false);
  const reducedMotion = Boolean(useReducedMotion());
  // Demande d'autorisation du micro en cours (1er tap) et message doux « rien entendu » (efface tout seul).
  const [isRequestingMic, setIsRequestingMic] = useState<boolean>(false);
  const [softNotice, setSoftNotice] = useState<string | null>(null);

  useTaskTracker('nexus-voice-orb', isOrbWorking, {
    label: orbTaskLabel(orbState),
    tabId: 'orb',
    type: orbState === 'thinking' ? 'ai' : 'audio',
  });

  // References
  const diagnosticsMonitorRef = useRef<WebAudioLifecycleMonitor | null>(null);
  if (!diagnosticsMonitorRef.current) {
    diagnosticsMonitorRef.current = new WebAudioLifecycleMonitor();
  }

  const voiceRecorderRef = useRef<VoiceAudioRecorder | null>(null);
  const speechSynthesizerRef = useRef<NexusSpeechSynthesizer | null>(null);
  const voiceTimerRef = useRef<VoiceStageTimer | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const animFrameIdRef = useRef<number | null>(null);
  const orbStateRef = useRef<NexusOrbState>(orbState);
  orbStateRef.current = orbState;
  // Appels toujours « frais » depuis les callbacks longue durée (synthétiseur, enregistreur).
  const startListeningRef = useRef<(opts?: { quietRelisten?: boolean }) => Promise<void>>(async () => {});
  const processQueryRef = useRef<(prompt: string) => Promise<void> | void>(() => {});
  const relistenTimerRef = useRef<number | null>(null);
  // Vrai après un tap « arrêter » : aucune ré-écoute automatique ne doit relancer le micro derrière.
  const manualStopRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);

  const clearRelistenTimer = useCallback(() => {
    if (relistenTimerRef.current !== null) {
      window.clearTimeout(relistenTimerRef.current);
      relistenTimerRef.current = null;
    }
  }, []);

  // Sync settings
  const handleToggleVoiceOutput = () => {
    setIsVoiceOutputEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('nexus_orb_voice_tts', String(next));
      } catch {}
      if (!next && speechSynthesizerRef.current) {
        speechSynthesizerRef.current.stop();
      }
      return next;
    });
  };

  const handleToggleContinuous = () => {
    setContinuousMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('nexus_orb_continuous', String(next));
      } catch {}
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

      if (elapsedSec < 1.2) {
        setThinkingStep('Compréhension de la demande & analyse sémantique...');
      } else if (elapsedSec < 2.5) {
        setThinkingStep('Exploration contextuelle & orchestration des outils...');
      } else {
        setThinkingStep('Formulation, synthèse et vérification de la réponse...');
      }
    }, 100);
  }, [stopThinkingTimer]);

  // Initialize Speech Synthesizer with Gemini Neural Voice Options
  // Dépend de la CLÉ (chaîne), pas du tableau `apiKeys` : le parent en recrée un à chaque rendu, et chaque
  // changement de référence détruisait le synthétiseur (réponse en cours coupée, AudioContext refermé et recréé).
  const geminiKey = useMemo(
    () => apiKeys.find((a) => (a.provider === 'google' || a.provider === 'gemini') && a.key?.trim())?.key,
    [apiKeys]
  );
  const continuousModeRef = useRef(continuousMode);
  continuousModeRef.current = continuousMode;
  const voiceOutputEnabledRef = useRef(isVoiceOutputEnabled);
  voiceOutputEnabledRef.current = isVoiceOutputEnabled;

  useEffect(() => {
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
          // Discussion mains libres : ré-écoute brève après la réponse. Jamais après un tap « arrêter »,
          // et un silence ne fait pas d'erreur (voir `quietRelisten`).
          if (continuousModeRef.current && !manualStopRef.current) {
            clearRelistenTimer();
            relistenTimerRef.current = window.setTimeout(() => {
              relistenTimerRef.current = null;
              if (isMountedRef.current && !manualStopRef.current && orbStateRef.current === 'idle') {
                void startListeningRef.current({ quietRelisten: true });
              }
            }, ORB_RELISTEN_DELAY_MS);
          }
        },
        onError: (err) => {
          console.warn('[NexusOrb] Synth warning:', err);
          dispatchOrbAction({ type: 'SET_IDLE' });
        },
        onAudioLevel: (vol) => {
          if (orbStateRef.current === 'speaking') {
            setAudioLevel(vol);
          }
        },
      },
      {
        voiceName: liveVoice,
        apiKey: geminiKey,
        userEmail: userEmail || undefined,
      }
    );
    synth.setMuted(!voiceOutputEnabledRef.current);
    speechSynthesizerRef.current = synth;

    return () => {
      // dispose() ferme aussi l'AudioContext : sans cela chaque recréation du synthétiseur laissait un contexte
      // ouvert (sortie audio active en permanence → souffle, limite de contextes du navigateur).
      synth.dispose();
    };
  }, [geminiKey, liveVoice, userEmail, clearRelistenTimer]);

  // Voix coupée/rétablie : simple bascule, sans recréer le synthétiseur.
  useEffect(() => {
    speechSynthesizerRef.current?.setMuted(!isVoiceOutputEnabled);
  }, [isVoiceOutputEnabled]);

  // Animation Loop for live input volume
  useEffect(() => {
    const updateAudioLoop = () => {
      if (orbStateRef.current === 'listening' && voiceRecorderRef.current) {
        const level = voiceRecorderRef.current.getAudioLevel();
        setAudioLevel(level);
      }
      animFrameIdRef.current = requestAnimationFrame(updateAudioLoop);
    };
    animFrameIdRef.current = requestAnimationFrame(updateAudioLoop);

    return () => {
      if (animFrameIdRef.current) {
        cancelAnimationFrame(animFrameIdRef.current);
      }
    };
  }, []);

  // Process Query with Multi-Tool Routing
  const processQuery = useCallback(
    async (prompt: string, options?: { forceWebSearch?: boolean }) => {
      const cleanPrompt = prompt.trim();
      if (!cleanPrompt) return;

      manualStopRef.current = false;
      clearRelistenTimer();
      setSoftNotice(null);
      setLastUserPrompt(cleanPrompt);
      if (speechSynthesizerRef.current && speechSynthesizerRef.current.getIsSpeaking()) {
        speechSynthesizerRef.current.stop();
      }

      // Texte envoyé pendant l'écoute : le micro est coupé sans transcription (sinon double envoi).
      if (voiceRecorderRef.current && voiceRecorderRef.current.getState().status === 'recording') {
        voiceRecorderRef.current.cancel();
      }

      const rawModel =
        selectedModel || conversation.model || getOrchestratorLeadModel(apiKeys) || 'gemini-3.5-flash';

      // 0. Smart Assistant Intent & Platform Guide Dispatching (e.g., "fait moi un site de vente de kiwi")
      const intent = analyzeAssistantIntent(cleanPrompt);
      if (intent.isDispatchable) {
        dispatchOrbAction({ type: 'FINALIZE_AUDIO_INPUT' });
        setLiveTranscript(cleanPrompt);
        setTextInput('');

        // 1. Append User Message
        const userMsgId = `msg_${Date.now()}_voice_usr`;
        const userMessage: Message = {
          id: userMsgId,
          role: 'user',
          content: cleanPrompt,
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        };

        // 2. Append Assistant Confirmation Message
        const assistantMsgId = `msg_${Date.now()}_voice_ai`;
        const assistantMessage: Message = {
          id: assistantMsgId,
          role: 'assistant',
          content: intent.displayMessage,
          model: 'Guide Plateforme KAI',
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        };

        const updatedMessages = [...(conversation.messages || []), userMessage, assistantMessage];
        onUpdateConversation({
          ...conversation,
          messages: updatedMessages,
        });

        setLastResponse(intent.displayMessage);

        // 3. Spoken Voice Feedback (Short, natural assistant voice - NEVER reads raw code!)
        if (isVoiceOutputEnabled && speechSynthesizerRef.current && intent.assistantSpokenPhrase) {
          speechSynthesizerRef.current.speak(intent.assistantSpokenPhrase);
        } else {
          dispatchOrbAction({ type: 'SET_IDLE' });
        }

        // 4. Chemin unique vers la fonction de l'outil (Usine Web pour un site/une appli, sinon l'onglet de l'outil)
        const route = routeForIntent(intent, cleanPrompt, rawModel);
        if (route) requestRoute(route);
        return;
      }

      let promptToSubmit = cleanPrompt;
      if (options?.forceWebSearch || isWebSearchActive) {
        if (!promptToSubmit.toLowerCase().includes('recherche')) {
          promptToSubmit = `[RECHERCHE WEB TEMPS RÉEL] ${promptToSubmit}`;
        }
      }

      if (collaborationMode === 'consensus' && !promptToSubmit.startsWith('@consensus')) {
        promptToSubmit = `@consensus ${promptToSubmit}`;
      } else if (collaborationMode === 'squad' && !promptToSubmit.includes('[SQUAD RELAY]')) {
        promptToSubmit = `[SQUAD RELAY] Analyse et résous cette demande en 3 phases d'équipe IA synchronisées (1. Spécification & Architecture, 2. Implémentation complète, 3. Revue de code & Audit sécurité) :\n\n${promptToSubmit}`;
      } else if (collaborationMode === 'arena') {
        onNavigateTab('arena');
        return;
      }

      dispatchOrbAction({ type: 'FINALIZE_AUDIO_INPUT' });
      setLiveTranscript(cleanPrompt);
      setTextInput('');

      // 1. Append User Message
      const userMsgId = `msg_${Date.now()}_voice_usr`;
      const userMessage: Message = {
        id: userMsgId,
        role: 'user',
        content: promptToSubmit,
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
      // Capture locale : le Stop met le ref à null ; tout le reste de la
      // requête doit lire ce contrôleur-ci (sinon repli relancé après arrêt).
      const queryController = abortControllerRef.current;
      dispatchOrbAction({ type: 'START_THINKING' });
      startThinkingTimer();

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
      // Attente de la transcription après la fin de parole (0 si lancée en avance pendant le silence) ; vide pour un texte tapé.
      const recorder = voiceRecorderRef.current;
      if (recorder && recorder.lastTranscribeMs !== null) {
        stageTimer.record('stt_wait_ms', recorder.lastTranscribeMs);
        if (recorder.lastSttSpeculative) stageTimer.record('stt_speculative', 1);
        recorder.lastTranscribeMs = null;
      }

      try {
        let replyText = '';
        const executionProvider = activeExecutionModel.startsWith('openrouter/')
          ? 'openrouter'
          : activeExecutionModel.includes('/')
          ? activeExecutionModel.split('/')[0]
          : 'gemini';

        let streamSuccess = false;
        let streamTtsSession: any = null;
        let willSpeakFallback = false;

        if (isVoiceOutputEnabled && speechSynthesizerRef.current) {
          streamTtsSession = speechSynthesizerRef.current.startStreamingSpeech({
            lang: 'fr-FR',
            rate: 1.05,
          });
        }

        try {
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
              streamSuccess = true;
              setThinkingStreamedText((prev) => prev + chunk);
              if (streamTtsSession) {
                streamTtsSession.feedChunk(chunk);
              }
            },
            (errStr) => {
              console.warn('[NexusOrbHome] Stream warning:', errStr);
            },
            queryController.signal,
            userEmail,
            undefined,
            { maxOutputTokens: VOICE_MAX_OUTPUT_TOKENS, firstByteTimeoutMs: VOICE_FIRST_BYTE_TIMEOUT_MS, autoWebSearch: true }
          );
          stageTimer.mark('llm_done');

          if (streamTtsSession && streamSuccess) {
            await streamTtsSession.endStream();
          }
        } catch (streamErr: any) {
          if (streamTtsSession) {
            streamTtsSession.abort();
            streamTtsSession = null;
          }
          // Stop pressé pendant le flux : arrêt net, aucun repli relancé.
          if (queryController.signal.aborted) {
            throw createUserAbortError();
          }
          // Le serveur a déjà fait toute sa cascade (ou attend un accord payant) : aucun second passage.
          if (!streamFailureNeedsFallback(streamErr)) throw streamErr;
          console.warn('[NexusOrbHome] Flux SSE interrompu ou indisponible, repli sur orchestrateur direct :', streamErr?.message);
        }

        if (queryController.signal.aborted) {
          streamTtsSession?.abort();
          throw createUserAbortError();
        }

        // Si le flux direct n'a rien produit, tenter l'orchestration complète avec cascade
        if (!streamSuccess || !replyText.trim()) {
          // Le flux n'a rien donné : sa session vocale ne sera jamais terminée (l'orbe restait bloqué sur « réflexion »).
          if (streamTtsSession) {
            streamTtsSession.abort();
            streamTtsSession = null;
          }
          const directResult = await executeOrchestratedChat({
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
          replyText = directResult?.text?.trim() || '';

          if (!queryController.signal.aborted && isVoiceOutputEnabled && speechSynthesizerRef.current && replyText) {
            const spokenText = extractSpokenAssistantResponse(replyText);
            if (spokenText) {
              willSpeakFallback = true;
              speechSynthesizerRef.current.speak(spokenText);
            }
          }
        }

        // Réponse annulée par le Stop : ni parlée ni ajoutée à la conversation.
        if (queryController.signal.aborted) {
          throw createUserAbortError();
        }

        stopThinkingTimer();
        const finalText = replyText.trim();
        if (!finalText) {
          throw new Error("Aucune réponse n'a été renvoyée par le modèle d'IA. Vérifiez vos clés d'API et la disponibilité du serveur.");
        }
        setLastResponse(finalText);

        const promptTokensEst = Math.ceil(promptToSubmit.length / 4);
        const responseTokensEst = Math.ceil(finalText.length / 4);
        const totalTokensEst = promptTokensEst + responseTokensEst;
        const costEurEst = totalTokensEst * 0.000001;

        // 3. Append Assistant Message
        const assistantMsgId = `msg_${Date.now()}_voice_ai`;
        const assistantMessage: Message = {
          id: assistantMsgId,
          role: 'assistant',
          content: finalText,
          model: activeExecutionModel,
          provider: executionProvider,
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          tokens: { prompt: promptTokensEst, response: responseTokensEst, total: totalTokensEst },
          costEur: costEurEst,
        };

        if (costEurEst > 0) {
          onLogExpense(costEurEst, `Orbe Vocal (${activeExecutionModel})`, activeExecutionModel, totalTokensEst);
        }

        onUpdateConversation({
          ...updatedConv,
          messages: [...updatedMessages, assistantMessage],
        });
        // Voix coupée : aucune « fin de parole » ne viendra ; sans cela l'orbe restait sur « réflexion ».
        if (!streamTtsSession && !willSpeakFallback) dispatchOrbAction({ type: 'SET_IDLE' });
      } catch (err: any) {
        stopThinkingTimer();
        if (err?.name === 'AbortError') {
          dispatchOrbAction({ type: 'SET_IDLE' });
          return;
        }
        dispatchOrbAction({
          type: 'FAIL',
          errorMessage: err?.message || 'Erreur lors de la génération de la réponse',
          errorHint: 'Vérifiez la configuration de vos clés d’API ou l’état de votre connexion.',
        });
      }
    },
    [conversation, onUpdateConversation, selectedModel, apiKeys, userEmail, isVoiceOutputEnabled, isWebSearchActive, startThinkingTimer, stopThinkingTimer, collaborationMode, onNavigateTab, onOpenVault, clearRelistenTimer]
  );

  // Start listening. `quietRelisten` : ré-écoute automatique après une réponse (silence → retour à l'arrêt sans bruit).
  const handleStartListening = useCallback(async (opts?: { quietRelisten?: boolean }) => {
    // Déjà en écoute ou en attente d'autorisation : on ignore (tap double, ré-écoute + tap quasi simultanés).
    if (orbStateRef.current === 'listening') return;
    manualStopRef.current = false;
    clearRelistenTimer();
    setSoftNotice(null);

    if (speechSynthesizerRef.current && speechSynthesizerRef.current.getIsSpeaking()) {
      speechSynthesizerRef.current.stop();
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    setLiveTranscript('');

    const callbacks: VoiceRecorderCallbacks = {
      onStateChange: (state: VoiceRecorderState) => {
        if (!isMountedRef.current) return;
        if (state.interimText) {
          setLiveTranscript(state.interimText);
        }
        if (state.status === 'transcribing') {
          dispatchOrbAction({ type: 'FINALIZE_AUDIO_INPUT' });
        }
        if (state.status === 'error') {
          // Erreur périmée d'une session micro déjà finie pendant que l'orbe réfléchit ou parle : on l'ignore.
          if (shouldIgnoreMicError(orbStateRef.current)) return;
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
        if (!isMountedRef.current || manualStopRef.current) return;
        setLiveTranscript(text);
        if (text.trim()) {
          void processQueryRef.current(text.trim());
        }
      },
      onSilentCut: () => {
        // Personne n'a parlé : retour à l'arrêt en douceur. Message doux seulement si l'utilisateur avait tapé.
        if (!isMountedRef.current) return;
        setAudioLevel(0);
        dispatchOrbAction({ type: 'SET_IDLE' });
        if (!opts?.quietRelisten && !manualStopRef.current) {
          setSoftNotice(ORB_SOFT_SILENCE_MESSAGE);
        }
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
      getUserEmail: () => userEmail || undefined,
    };

    if (!voiceRecorderRef.current) {
      voiceRecorderRef.current = new VoiceAudioRecorder(callbacks);
    } else {
      voiceRecorderRef.current.setCallbacks(callbacks);
    }

    // Un silence sans parole n'est jamais une erreur : retour à l'arrêt (message doux si tap manuel).
    const recorder = voiceRecorderRef.current;
    recorder.setSoftSilence(true);
    recorder.setRelistenMode(Boolean(opts?.quietRelisten));
    recorder.setNoSpeechTimeout(opts?.quietRelisten ? ORB_RELISTEN_NO_SPEECH_MS : NO_SPEECH_IDLE_MS);

    setIsRequestingMic(true);
    let success = false;
    try {
      success = await recorder.start();
    } finally {
      if (isMountedRef.current) setIsRequestingMic(false);
    }
    if (!isMountedRef.current) {
      recorder.cancel();
      return;
    }
    // Tap « arrêter » pendant la demande d'autorisation : le micro qui vient de s'ouvrir est fermé aussitôt.
    if (manualStopRef.current) {
      recorder.cancel();
      return;
    }
    if (success) {
      dispatchOrbAction({ type: 'START_LISTENING' });
    }
  }, [apiKeys, userEmail, clearRelistenTimer]);
  startListeningRef.current = handleStartListening;
  processQueryRef.current = processQuery;

  // Tout arrêter d'un coup : micro coupé (sans transcription), voix coupée, réponse en cours annulée,
  // minuteurs et ré-écoute annulés, niveau remis à zéro. Retour à l'arrêt.
  const handleStopEverything = useCallback(() => {
    manualStopRef.current = true;
    clearRelistenTimer();
    setSoftNotice(null);
    setIsRequestingMic(false);
    voiceRecorderRef.current?.cancel();
    speechSynthesizerRef.current?.stop();
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    stopThinkingTimer();
    setAudioLevel(0);
    dispatchOrbAction({ type: 'SET_IDLE' });
  }, [clearRelistenTimer, stopThinkingTimer]);

  // L'orbe est LE bouton marche/arrêt : un tap démarre l'écoute, un tap pendant l'écoute, la réflexion ou la parole arrête tout.
  const handlePrimaryOrbClick = useCallback(() => {
    if (!currentUser && !userEmail) {
      if (onOpenAuthModal) onOpenAuthModal();
      return;
    }
    try {
      navigator.vibrate?.(12);
    } catch {}
    if (orbIsActive(orbStateRef.current) || isRequestingMic) {
      handleStopEverything();
    } else {
      speechSynthesizerRef.current?.warmUp();
      void handleStartListening();
    }
  }, [handleStartListening, handleStopEverything, isRequestingMic, currentUser, userEmail, onOpenAuthModal]);

  // Quitter l'onglet : micro libéré, voix coupée, requête annulée, minuteurs nettoyés.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      manualStopRef.current = true;
      if (relistenTimerRef.current !== null) window.clearTimeout(relistenTimerRef.current);
      voiceRecorderRef.current?.cancel();
      speechSynthesizerRef.current?.stop();
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      if (thinkingTimerRef.current !== null) window.clearInterval(thinkingTimerRef.current);
    };
  }, []);

  // Message doux : il s'efface tout seul.
  useEffect(() => {
    if (!softNotice) return;
    const t = window.setTimeout(() => setSoftNotice(null), ORB_SOFT_NOTICE_MS);
    return () => window.clearTimeout(t);
  }, [softNotice]);

  // Erreur : brève, puis retour à l'arrêt tout seul.
  useEffect(() => {
    if (orbState !== 'error') return;
    const t = window.setTimeout(() => dispatchOrbAction({ type: 'SET_IDLE' }), ORB_ERROR_RESET_MS);
    return () => window.clearTimeout(t);
  }, [orbState, errorMessage]);

  const handleCopyResponse = () => {
    if (!lastResponse) return;
    navigator.clipboard.writeText(lastResponse);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const handleReplayVoice = () => {
    if (!lastResponse || !speechSynthesizerRef.current) return;
    speechSynthesizerRef.current.speak(lastResponse);
  };

  // Stats computation
  const cacheStats = getCacheStats();
  const currentLeadModelId = selectedModel || conversation.model || getOrchestratorLeadModel(apiKeys);
  const currentModelSpec = MASTER_MODELS_CATALOG.find((m) => m.id === currentLeadModelId);
  const currentModelLabel = currentModelSpec?.label || (currentLeadModelId.includes('openrouter') ? 'OpenRouter Auto' : currentLeadModelId);
  const activeKeysCount = apiKeys.filter((key) => Boolean(key.key?.trim())).length;

  const totalTokensSession = (conversation.messages || []).reduce(
    (acc, m) => acc + (m.tokens?.total || 0),
    0
  );
  const totalCostEurSession = (conversation.messages || []).reduce(
    (acc, m) => acc + (m.costEur || 0),
    0
  );
  const messageCount = conversation.messages?.length || 0;
  const hasCodeInResponse = lastResponse.includes('```');
  const orbMode = orbUiMode(orbState);
  const orbToggleActive = orbIsActive(orbState) || isRequestingMic;
  const orbToggleLabel = orbToggleActive ? 'Appuie pour arrêter' : orbAriaLabel(orbState);

  return (
    <div
      className="relative h-full min-h-0 flex-1 w-full flex flex-col items-center bg-black px-3 sm:px-6 pt-4 text-zinc-100 select-none overflow-y-auto overflow-x-hidden"
      style={{
        // Réserve la place de la barre du bas et de la bannière PWA : le champ de saisie n'est jamais recouvert.
        paddingBottom: 'calc(var(--app-bottom-live-h, var(--app-bottom-h, 0px)) + var(--pwa-banner-h, 0px) + 0.75rem)',
      }}
    >
      {/* BACKGROUND ATMOSPHERE - Deep Obsidian Black with Subtle Pure Ambient Voids */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {/* Faisceau de lumière volumétrique venant du haut à gauche */}
        <div className="absolute" style={{ top: '-8%', left: '-12%', width: '78%', height: '72%', background: 'linear-gradient(118deg, rgba(150,210,255,0.22), rgba(150,210,255,0.05) 55%, rgba(150,210,255,0) 80%)', clipPath: 'polygon(0 0, 52% 0, 100% 100%, 18% 100%)', filter: 'blur(14px)', opacity: orbMode === 'stopped' ? 0.6 : 1, transition: 'opacity 700ms' }} />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] rounded-full bg-radial from-cyan-600/8 via-indigo-600/3 to-transparent blur-3xl opacity-50" />
      </div>

      {/* Orb options are grouped in one clearly labelled menu */}
      <div className="absolute right-4 top-4 z-30 sm:right-6 sm:top-6" ref={orbOptionsRef}>
        <button
          type="button"
          onClick={() => setIsOrbOptionsOpen((open) => !open)}
          aria-haspopup="menu"
          aria-expanded={isOrbOptionsOpen}
          aria-controls="orb-options-menu"
          className="flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-white/10 bg-black/45 px-3 py-2 text-xs text-zinc-300 shadow-lg shadow-black/20 backdrop-blur-xl transition-colors hover:border-white/20 hover:bg-black/65 hover:text-white sm:max-w-[18rem]"
          title="Réglages de l’Orbe"
        >
          <Sliders className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
          <span className="shrink-0 font-semibold">Réglages</span>
          <span className="hidden max-w-32 truncate border-l border-white/10 pl-2 text-[10px] text-zinc-500 sm:inline">{currentModelLabel}</span>
          <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform ${isOrbOptionsOpen ? 'rotate-180' : ''}`} />
        </button>

        {isOrbOptionsOpen && (
          <div
            id="orb-options-menu"
            role="menu"
            aria-label="Réglages de l’Orbe"
            className="absolute right-0 top-full mt-2 w-[min(18rem,calc(100vw-2rem))] rounded-2xl border border-white/10 bg-[#0b1019]/95 p-2.5 text-left shadow-2xl shadow-black/50 backdrop-blur-2xl"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest('button')) setIsOrbOptionsOpen(false);
            }}
          >
            <div className="px-2 pb-2">
              <p className="text-xs font-bold text-white">Personnaliser l’Orbe</p>
              <p className="mt-0.5 text-[10px] text-zinc-500">Modèle, audio et clés personnelles</p>
            </div>

            <div className="border-t border-white/10 pt-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => setIsModelSelectorOpen(true)}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[.06]"
                title="Choisir le modèle qui répondra dans l’Orbe"
              >
                <Sparkles className="h-4 w-4 shrink-0 text-violet-400" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold text-zinc-100">Modèle d’IA</span>
                  <span className="block truncate text-[10px] text-zinc-500">{currentModelLabel}</span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 -rotate-90 text-zinc-600" />
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => setIsDiagnosticsOpen(true)}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[.06]"
              >
                <Activity className="h-4 w-4 shrink-0 text-cyan-400" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold text-zinc-100">Diagnostic audio</span>
                  <span className="block text-[10px] text-zinc-500">Microphone et lecture vocale</span>
                </span>
              </button>

              {onOpenHelp && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={onOpenHelp}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[.06]"
                  title="Ouvrir le guide et le chat d'aide"
                >
                  <HelpCircle className="h-4 w-4 shrink-0 text-cyan-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-semibold text-zinc-100">Aide et guide</span>
                    <span className="block text-[10px] text-zinc-500">Pas à pas et chat d'assistance</span>
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={onOpenVault}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[.06]"
                title="Gérer vos clés API personnelles"
              >
                <KeyRound className="h-4 w-4 shrink-0 text-amber-400" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold text-zinc-100">Mes clés API</span>
                  <span className="block text-[10px] text-zinc-500">
                    {activeKeysCount > 0 ? `${activeKeysCount} clé(s) personnelle(s) configurée(s)` : 'Ajouter vos clés personnelles'}
                  </span>
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* CENTERPIECE: IMMERSIVE 3D HOLOGRAPHIC ORB */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center w-full max-w-4xl py-2">
        {/* L'orbe EST le bouton marche/arrêt : tap = parler, tap pendant l'écoute ou la parole = tout arrêter. */}
        <div className="relative flex aspect-square w-[min(18rem,72vw,36dvh)] items-center justify-center select-none sm:w-[min(24rem,46dvh)] md:w-[min(30rem,52dvh)]">
          {/* Subtle Dynamic Ambient Aura Halo (Pure Radial, Perfectly Centered, Seamless Fade) */}
          <div
            className={`pointer-events-none absolute inset-8 rounded-full transition-all duration-1000 blur-3xl -z-10 ${
              orbMode === 'listening'
                ? 'bg-gradient-to-tr from-cyan-400/20 via-sky-400/12 to-indigo-500/16 opacity-75 scale-95'
                : orbMode === 'thinking'
                ? 'bg-gradient-to-tr from-indigo-500/22 via-fuchsia-500/12 to-sky-500/16 opacity-80 scale-95'
                : orbMode === 'speaking'
                ? 'bg-gradient-to-tr from-cyan-500/22 via-sky-400/15 to-blue-600/15 opacity-80 scale-100'
                : orbMode === 'error'
                ? 'bg-gradient-to-tr from-red-600/20 via-red-500/10 to-orange-600/12 opacity-70 scale-95'
                : 'bg-gradient-to-tr from-cyan-500/8 via-blue-500/5 to-indigo-500/6 opacity-40'
            }`}
          />

          {/* Orbe plasma (style vidéo de référence) : un peu plus grand que la zone de tap pour laisser respirer panneaux et gerbes */}
          <div className="pointer-events-none absolute -inset-[12%] transition-[filter,opacity] duration-700" style={orbMode === 'stopped' ? { filter: 'saturate(0.6) brightness(0.8)' } : undefined}>
            <NexusPlasmaOrb mode={orbMode} level={audioLevel} reducedMotion={reducedMotion} />
          </div>

          <button
            type="button"
            id="orbToggleBtn"
            data-orb-toggle=""
            data-orb-mode={orbMode}
            onClick={handlePrimaryOrbClick}
            aria-pressed={orbToggleActive}
            aria-label={orbToggleLabel}
            title={orbToggleLabel}
            className="absolute inset-0 z-10 cursor-pointer rounded-full bg-transparent outline-none transition-transform active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-cyan-300/80 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
            style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
          >
            <OrbToggleGlyph mode={orbMode} />
          </button>
          {/* Sol sombre : reflet discret sous l'orbe */}
          <div
            className="pointer-events-none absolute left-1/2 -bottom-[3%] h-[7%] w-[66%] -translate-x-1/2 rounded-full blur-xl transition-opacity duration-700"
            style={{ background: 'radial-gradient(ellipse at center, rgba(0,229,255,0.55), rgba(65,105,225,0.25) 55%, transparent 80%)', opacity: orbMode === 'stopped' ? 0.35 : 0.8 }}
          />
        </div>

        {/* Libellé d'état sous l'orbe (dans le flux : ne recouvre rien) */}
        <div className="mt-4 flex min-h-9 w-full items-center justify-center px-4" role="status" aria-live="polite" data-orb-status="">
          {!currentUser && !userEmail ? (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="group flex cursor-pointer items-center gap-2 rounded-full border border-cyan-400/40 bg-cyan-950/70 px-4 py-1.5 text-[11px] font-semibold tracking-wide text-cyan-200 shadow-xl shadow-cyan-950/50 backdrop-blur-xl transition-all hover:bg-cyan-900/80"
            >
              <Lock className="h-3.5 w-3.5 text-cyan-400 transition-transform group-hover:scale-110" />
              <span>Connexion Google / Email requise</span>
            </button>
          ) : softNotice && orbMode === 'stopped' ? (
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-xs text-zinc-300" data-orb-soft-notice="">
              {softNotice}
            </span>
          ) : (
            <span
              className="flex items-center gap-2 rounded-full border border-white/10 bg-black/50 px-4 py-1.5 text-xs font-semibold backdrop-blur-xl"
              style={{ color: ORB_FX_COLORS[isRequestingMic ? 'listening' : orbMode] }}
              data-orb-label=""
            >
              <span className="h-2 w-2 rounded-full" style={{ background: ORB_FX_COLORS[isRequestingMic ? 'listening' : orbMode], opacity: orbMode === 'stopped' ? 0.6 : 1 }} />
              {isRequestingMic ? 'Autorise le micro…' : orbStatusLabel(orbState)}
            </span>
          )}
        </div>

        {/* Dynamic Context Display (Minimal) */}
        <div className="mt-3 w-full max-w-2xl min-h-[40px] flex items-center justify-center px-4">
          {orbState === 'thinking' ? (
            <div className="text-zinc-400 text-sm font-light tracking-wide animate-pulse">
              {thinkingStep}
            </div>
          ) : liveTranscript ? (
            <div className="text-zinc-200 text-lg sm:text-xl font-medium max-w-xl line-clamp-2">
              « {liveTranscript} »
            </div>
          ) : !lastResponse && (
            <motion.div
              initial={{ opacity: reducedMotion ? 1 : 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reducedMotion ? 0 : 1.4, delay: reducedMotion ? 0 : 0.4 }}
              className="select-none pl-[0.6em] text-xl font-light uppercase tracking-[0.6em] text-white sm:text-2xl"
              style={{ textShadow: '0 0 18px rgba(0,229,255,0.55), 0 0 40px rgba(65,105,225,0.35)' }}
              data-orb-wordmark=""
            >
              Nexus
            </motion.div>
          )}
        </div>

        {/* COMPACT RESPONSE OVERLAY */}
        <AnimatePresence>
          {lastResponse && orbState !== 'thinking' && orbState !== 'listening' && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="mt-6 w-full max-w-2xl p-5 rounded-3xl border border-white/15 bg-black/60 backdrop-blur-2xl text-left shadow-2xl overflow-hidden relative group select-text"
            >
              <div className="max-h-[55vh] overflow-y-auto pr-2 custom-scrollbar text-[15px] text-zinc-100 leading-relaxed">
                <MarkdownRenderer content={lastResponse} />
              </div>

              {/* Barre d'actions toujours lisible (plus de opacity-40 qui la cachait) */}
              <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-3 opacity-90 group-hover:opacity-100 transition-opacity">
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCopyResponse}
                    className="p-2 rounded-full hover:bg-white/10 text-zinc-400 transition-colors cursor-pointer"
                    title="Copier"
                  >
                    {isCopied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    onClick={handleReplayVoice}
                    className="p-2 rounded-full hover:bg-white/10 text-zinc-400 transition-colors cursor-pointer"
                    title="Réécouter"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {hasCodeInResponse && (
                    <button
                      onClick={() => onNavigateTab('project_auditor')}
                      className="px-3 py-1 rounded-full bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer"
                    >
                      Web Studio
                    </button>
                  )}
                  <button
                    onClick={() => onNavigateTab('orchestrator')}
                    className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer"
                  >
                    Chat Studio
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* FLOATING ACTION CAPSULE OR DEDICATED AUTH GATE */}
      {!currentUser && !userEmail ? (
        <div className="relative z-20 w-full max-w-lg mb-8 flex flex-col items-center gap-3 animate-in fade-in slide-in-from-bottom-3 duration-300">
          <div className="w-full p-5 rounded-3xl border border-white/10 bg-black/80 backdrop-blur-2xl shadow-2xl flex flex-col items-center text-center space-y-4">
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 text-xs font-semibold">
              <Lock className="w-3.5 h-3.5 text-cyan-400" />
              <span>Connexion requise pour activer l'Orbe NEXUS</span>
            </div>

            <div className="space-y-1">
              <h3 className="text-base sm:text-lg font-bold text-white tracking-wide">
                Activez votre Session &amp; Cloud Privé
              </h3>
              <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                Connectez-vous pour utiliser l'Orbe vocal en temps réel. Vos clés API, conversations et historiques restent 100% privés dans votre propre cloud hermétique.
              </p>
            </div>

            {authError && (
              <div className="w-full p-2.5 rounded-xl bg-red-950/40 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span className="truncate">{authError}</span>
              </div>
            )}

            <div className="w-full flex flex-col sm:flex-row items-center gap-2.5 pt-1">
              {/* Google Button */}
              <button
                type="button"
                onClick={handleQuickGoogleSignIn}
                disabled={isGoogleSigningIn}
                className="w-full sm:flex-1 h-11 px-4 rounded-2xl bg-white hover:bg-zinc-100 text-zinc-900 font-bold text-xs flex items-center justify-center gap-2.5 shadow-lg shadow-white/10 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer disabled:opacity-50"
                id="orbQuickGoogleBtn"
              >
                {isGoogleSigningIn ? (
                  <Loader2 className="w-4 h-4 animate-spin text-zinc-800" />
                ) : (
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                )}
                <span>Continuer avec Google</span>
              </button>

              {/* Email Button */}
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="w-full sm:flex-1 h-11 px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                id="orbQuickEmailBtn"
              >
                <Mail className="w-4 h-4 text-cyan-400" />
                <span>Connexion Email</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-[11px] text-zinc-500 font-medium">
              <span className="flex items-center gap-1 text-emerald-400/90">
                <CheckCircle2 className="w-3 h-3" /> Sessions 100% Privées
              </span>
              <span>•</span>
              <span className="flex items-center gap-1 text-cyan-400/90">
                <Cloud className="w-3 h-3" /> Cloud Firestore &amp; Drive Sync
              </span>
              <span>•</span>
              <span className="text-zinc-400">Zéro Clé Partagée</span>
            </div>
          </div>
        </div>
      ) : (
        /* MINIMAL FLOATING INPUT CAPSULE WHEN LOGGED IN */
        <div className="relative z-20 w-full max-w-xl mb-2 mt-3 flex flex-col items-center gap-3">
          {/* User Session & Multi-Tenant Privacy Banner */}
          <div className="flex w-full items-center justify-between gap-3 px-3 text-xs">
            <div className="flex min-w-0 items-center gap-2 text-[11px] text-zinc-400">
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
              <span className="shrink-0 font-semibold text-emerald-400">Espace privé</span>
              <span className="max-w-[10rem] truncate font-medium text-zinc-200 sm:max-w-[16rem]" title={currentUser?.email || userEmail}>
                {currentUser?.displayName || currentUser?.email || userEmail}
              </span>
              <span className="hidden shrink-0 text-zinc-600 sm:inline">· Cloud personnel</span>
            </div>

            {isUserAdmin(currentUser?.email || userEmail) && (
              <button
                type="button"
                onClick={onOpenAdminModal}
                className="flex shrink-0 items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[10px] font-bold text-amber-300 transition-colors hover:bg-amber-500/20"
                title="Ouvrir l’administration"
                id="orbAdminBtn"
              >
                <Shield className="h-3.5 w-3.5 text-amber-400" />
                <span>Admin</span>
              </button>
            )}
          </div>

          {/* Error subtle banner */}
          <AnimatePresence>
            {orbState === 'error' && errorMessage && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                className="w-full mb-2 p-2 px-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-3.5 w-3.5" />
                  <span>{errorMessage}</span>
                </div>
                <button type="button" onClick={() => setIsDiagnosticsOpen(true)} className="ml-3 min-h-9 shrink-0 cursor-pointer px-1 font-bold underline">Corriger</button>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="w-full flex items-center gap-2 p-1 pl-3 rounded-full border border-white/10 bg-white/[0.03] backdrop-blur-xl shadow-2xl focus-within:border-cyan-500/30 transition-all group">
            {/* Simple Text Input */}
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && textInput.trim()) {
                  processQuery(textInput.trim());
                }
              }}
              placeholder="Écrivez ou parlez avec l'Orbe..."
              className="flex-1 bg-transparent border-none outline-none text-zinc-200 text-sm placeholder:text-zinc-600 px-2"
            />

            {/* Small Send Arrow */}
            <button
              onClick={() => {
                if (textInput.trim()) {
                  processQuery(textInput.trim());
                }
              }}
              disabled={!textInput.trim()}
              className="h-10 w-10 rounded-full flex items-center justify-center shrink-0 disabled:opacity-0 hover:bg-cyan-500 hover:text-black transition-all cursor-pointer"
            >
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>

          {/* Starter suggestions pills */}
          {!lastResponse && orbState === 'idle' && (
            <div className="flex items-center justify-center flex-wrap gap-1.5 pt-1 max-w-lg">
              {STARTER_PROMPTS.slice(0, 3).map((sp, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => processQuery(sp.prompt)}
                  className="px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-cyan-500/15 border border-white/10 hover:border-cyan-500/30 text-[11px] text-zinc-400 hover:text-cyan-200 transition-all cursor-pointer truncate max-w-[200px]"
                  title={sp.prompt}
                >
                  {sp.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODALS */}
      <WebAudioDiagnosticsModal
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
        monitor={diagnosticsMonitorRef.current}
        onTriggerListening={handleStartListening}
      />

      {/* MODEL SELECTOR MODAL */}
      <ModelSelectorModal
        isOpen={isModelSelectorOpen}
        onClose={() => setIsModelSelectorOpen(false)}
        selectedModelId={selectedModel || conversation.model || getOrchestratorLeadModel(apiKeys) || 'openrouter/free'}
        onSelectModel={(modelId) => {
          // Choix fait depuis l'ORB = modèle vocal (sinon la clé Groq l'écraserait à chaque réponse).
          writeVoiceModelPreference(modelId);
          if (onSelectModel) {
            onSelectModel(modelId);
          } else {
            onUpdateConversation({ ...conversation, model: modelId });
          }
          setIsModelSelectorOpen(false);
        }}
        catalog={MASTER_MODELS_CATALOG}
        apiKeys={apiKeys}
        voiceMode
      />
    </div>
  );
};
