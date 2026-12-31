/**
 * VOICE AUDIO RECORDER & TRANSCRIPTION SERVICE (NEXUS AI HIGH-END PRODUCTION GRADE)
 * 
 * Strict separation:
 * CAPTURE AUDIO (getUserMedia + MediaRecorder + Clean Track Stop)
 * ≠
 * TRANSCRIPTION (Web Speech API fast-path + Server-Side Gemini Multimodal Audio + Direct Client-Side Gemini Fallback)
 * 
 * Guarantees 100% reliable voice dictation across all browsers and hosting platforms:
 * - Hostinger / cPanel / Apache static & Node.js hosting
 * - Google Chrome, Microsoft Edge, Safari iOS / macOS, Firefox, Brave, Opera
 * - Secure HTTPS contexts & automatic protocol migration
 */

import { VOICE_SILENCE_MS } from './voiceLatency';
import { SpeculativeTranscription } from './speculativeStt';

// Watchdogs d'auto-stop de l'enregistrement vocal (téléphone + PC)
const MAX_RECORDING_MS = 60_000; // durée maximale dure : jamais d'enregistrement infini
export const NO_SPEECH_IDLE_MS = 8_000; // arrêt si aucune parole n'est détectée pendant 8 s
/**
 * Confiance minimale moyenne des segments FINAUX de la Web Speech API pour se fier
 * à son texte. En dessous, on passe par la transcription multimodale Gemini (plus
 * fidèle) qui reprend ce texte en repli si elle échoue.
 */
const WEB_SPEECH_MIN_CONFIDENCE = 0.7;

import { GoogleGenAI } from '@google/genai';
import { getStoredApiKeysFromStorage } from './pricing';
import { buildProviderKeysMap } from './providerKeys';
import { classifyProviderBillingError } from './providerBillingErrors';

export interface VoiceRecorderState {
  status: 'idle' | 'requesting' | 'recording' | 'transcribing' | 'error';
  durationSec: number;
  audioLevel: number; // 0 to 1 for live VU-meter / feedback
  interimText: string;
  errorMessage: string | null;
  errorActionHint: string | null;
}

export interface VoiceRecorderCallbacks {
  onStateChange: (state: VoiceRecorderState) => void;
  onTranscriptResult: (text: string) => void;
  onAutoSubmit?: (text: string) => void;
  /** Fin de ré-écoute post-réponse sans parole : retour au repos en douceur (pas d'écran d'erreur). */
  /** Silence sans parole : retour au repos en douceur (jamais une erreur). `reason` aide l'écran à choisir un message doux. */
  onSilentCut?: (reason?: 'no_speech' | 'too_short') => void;
  onAudioContextAttached?: (ctx: AudioContext | null) => void;
  onMediaStreamAttached?: (stream: MediaStream | null) => void;
  getApiKey?: () => string | undefined;
  getUserEmail?: () => string | undefined;
}

export class VoiceAudioRecorder {
  /** Durée de la dernière transcription (ms) : mesure de l'étape STT de la latence vocale. */
  public lastTranscribeMs: number | null = null;
  /** La dernière transcription était-elle déjà lancée (en avance) pendant le silence de fin de parole ? */
  public lastSttSpeculative = false;
  private speculative = new SpeculativeTranscription();
  private status: VoiceRecorderState['status'] = 'idle';
  private stream: MediaStream | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];
  private audioContext: AudioContext | null = null;
  private analyserNode: AnalyserNode | null = null;
  private animFrameId: number | null = null;
  private timerIntervalId: number | null = null;
  private startTime: number = 0;
  private durationSec: number = 0;
  private audioLevel: number = 0;
  private interimText: string = '';
  private errorMessage: string | null = null;
  private errorActionHint: string | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private speechRecognition: any = null;
  private callbacks: VoiceRecorderCallbacks;

  // Voice Activity & Silence Detection (VAD)
  private silenceTimeoutId: number | null = null;
  private hasDetectedSpeech: boolean = false;
  private silenceDurationMs: number = VOICE_SILENCE_MS; // pause de fin de parole → envoi automatique

  // Watchdogs d'auto-stop (téléphone SANS Web Speech API + PC avec AGC bruyant)
  private noiseFloor: number = 0; // plancher de bruit adaptatif (EMA)
  private lastVoiceAt: number = 0; // timestamp (ms) du dernier segment vocal détecté
  private stopInFlight: boolean = false; // garde anti double-stop (tap manuel + auto-stop)
  /**
   * Incrémenté par start() et cancel() : une suite asynchrone (autorisation micro, transcription) qui revient
   * APRÈS une annulation est ignorée. Avant, fermer l'orbe pendant la demande d'autorisation laissait le micro
   * ouvert, et une transcription tardive relançait une requête dans un écran fermé.
   */
  private session = 0;

  // Mode ré-écoute post-réponse (« chat vocal normal ») : après la réponse, Nexus
  // réécoute brièvement ; silence → retour au repos tout seul, SANS écran d'erreur.
  private relistenMode: boolean = false;
  /** Écoute à la demande : silence/trop court → `onSilentCut` (message doux) au lieu d'un écran d'erreur. */
  private softSilence: boolean = false;
  /** Timeout « aucune parole détectée » de l'enregistrement courant (réglable par session). */
  private noSpeechTimeoutMs: number = NO_SPEECH_IDLE_MS;

  // Fiabilité Web Speech API : nombre de segments FINAUX + somme des confiances.
  // Le texte provisoire seul (ou peu fiable) n'est pas jugé bon pour l'envoi : on
  // préfère alors la transcription multimodale sur l'audio complet.
  private webSpeechFinalCount: number = 0;
  private webSpeechConfidenceSum: number = 0;

  constructor(callbacks: VoiceRecorderCallbacks) {
    this.callbacks = callbacks;
  }

  public setCallbacks(callbacks: VoiceRecorderCallbacks) {
    this.callbacks = callbacks;
  }

  public setSilenceDuration(ms: number) {
    this.silenceDurationMs = Math.max(500, ms);
  }

  /** Active/désactive le mode ré-écoute post-réponse (silence → retour au repos en douceur). */
  public setRelistenMode(on: boolean): void {
    this.relistenMode = on;
  }

  /** Silence sans parole = retour au repos + `onSilentCut`, pas une erreur (écoute au tap sur l'orbe). */
  public setSoftSilence(on: boolean): void {
    this.softSilence = on;
  }

  /** Timeout « aucune parole détectée » de la session suivante/courante. */
  public setNoSpeechTimeout(ms: number): void {
    this.noSpeechTimeoutMs = Math.max(1500, ms);
  }

  private clearSilenceTimer() {
    if (this.silenceTimeoutId !== null) {
      clearTimeout(this.silenceTimeoutId);
      this.silenceTimeoutId = null;
    }
  }

  /**
   * Lance la transcription avant la fin du délai de silence. Ignorée quand le texte de la reconnaissance du navigateur
   * sera de toute façon utilisé (rien à transcrire côté serveur).
   */
  private maybeStartSpeculativeStt(): void {
    if (this.status !== 'recording' || this.stopInFlight) return;
    if (this.webSpeechFinalCount > 0 && this.webSpeechConfidenceSum / this.webSpeechFinalCount >= WEB_SPEECH_MIN_CONFIDENCE) return;
    const voiceAt = this.lastVoiceAt;
    if (!this.speculative.shouldStart({ hasSpeech: this.hasDetectedSpeech, lastVoiceAt: voiceAt, now: Date.now(), hasAudio: this.audioChunks.length > 0 })) return;
    const mime = this.mediaRecorder?.mimeType || this.audioChunks[0]?.type || 'audio/webm';
    // Les morceaux sont émis toutes les 250 ms : 450 ms après la dernière voix, la fin de la phrase y est déjà.
    const blob = new Blob(this.audioChunks, { type: mime });
    if (blob.size < 200) return;
    this.speculative.start(voiceAt, () => this.transcribeAudioBlobWithFallback(blob));
  }

  /**
   * Arme le compte à rebours de fin de parole.
   * `restart=true` (nouveau mot reconnu) le repart de zéro ; sinon il est IDEMPOTENT : l'ancienne version
   * l'effaçait et le ré-armait à chaque image (~60×/s) tant que c'était silencieux, donc il n'arrivait
   * jamais à échéance et l'envoi automatique attendait la fin de la reconnaissance du navigateur (plusieurs secondes).
   */
  private triggerSilenceCountdown(restart = false) {
    if (this.status !== 'recording') return;
    if (this.silenceTimeoutId !== null) {
      if (!restart) return;
      this.clearSilenceTimer();
    }

    this.silenceTimeoutId = window.setTimeout(async () => {
      this.silenceTimeoutId = null; // échéance atteinte : le prochain silence pourra ré-armer
      if (this.status === 'recording' && this.hasDetectedSpeech) {
        // Auto-stop recording and send to AI
        await this.stop();
      }
    }, this.silenceDurationMs);
  }

  public getState(): VoiceRecorderState {
    return {
      status: this.status,
      durationSec: this.durationSec,
      audioLevel: this.audioLevel,
      interimText: this.interimText,
      errorMessage: this.errorMessage,
      errorActionHint: this.errorActionHint,
    };
  }

  public getAnalyserNode(): AnalyserNode | null {
    return this.analyserNode;
  }

  public getAudioContext(): AudioContext | null {
    return this.audioContext;
  }

  public getMediaStream(): MediaStream | null {
    return this.stream;
  }

  public getMediaRecorder(): MediaRecorder | null {
    return this.mediaRecorder;
  }

  public getAudioLevel(): number {
    return this.audioLevel;
  }

  public getByteFrequencyData(outArray: Uint8Array<ArrayBuffer>): void {
    if (this.analyserNode) {
      this.analyserNode.getByteFrequencyData(outArray);
    }
  }

  private notify() {
    this.callbacks.onStateChange(this.getState());
  }

  /**
   * Helper to detect insecure HTTP context on remote servers
   */
  public static isPlainHttp(): boolean {
    if (typeof window === 'undefined') return false;
    return (
      window.location.protocol === 'http:' &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1' &&
      !window.location.hostname.endsWith('.localhost')
    );
  }

  /**
   * Redirect user to HTTPS if on insecure HTTP
   */
  public static redirectToHttps(): void {
    if (typeof window !== 'undefined' && window.location.protocol === 'http:') {
      window.location.href = `https://${window.location.host}${window.location.pathname}${window.location.search}${window.location.hash}`;
    }
  }

  /**
   * Diagnostic capability check
   */
  public static checkSupport(): {
    supported: boolean;
    isSecureContext: boolean;
    hasMediaDevices: boolean;
    hasMediaRecorder: boolean;
    hasSpeechRecognition: boolean;
    supportedMimeType: string | null;
    issue?: string;
  } {
    const isSecureContext = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;
    const hasMediaDevices = typeof navigator !== 'undefined' && Boolean(navigator?.mediaDevices?.getUserMedia);
    const hasMediaRecorder = typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hasSpeechRecognition = typeof window !== 'undefined' && Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

    let supportedMimeType: string | null = null;
    if (hasMediaRecorder) {
      const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/aac',
        'audio/ogg;codecs=opus',
        'audio/wav',
      ];
      for (const mime of candidates) {
        if (MediaRecorder.isTypeSupported(mime)) {
          supportedMimeType = mime;
          break;
        }
      }
    }

    let issue: string | undefined = undefined;
    if (VoiceAudioRecorder.isPlainHttp()) {
      issue = "Le microphone nécessite obligatoirement une connexion sécurisée HTTPS.";
    } else if (!hasMediaDevices && !hasSpeechRecognition) {
      issue = "Votre navigateur ne supporte pas l'enregistrement audio direct. Veuillez utiliser Google Chrome, Microsoft Edge ou Safari.";
    }

    return {
      supported: (hasMediaDevices && hasMediaRecorder) || hasSpeechRecognition,
      isSecureContext,
      hasMediaDevices,
      hasMediaRecorder,
      hasSpeechRecognition,
      supportedMimeType,
      issue,
    };
  }

  /**
   * Start recording audio and listening for speech
   */
  public async start(): Promise<boolean> {
    if (this.status === 'recording' || this.status === 'requesting' || this.status === 'transcribing') {
      return false;
    }

    this.cleanup();
    const session = ++this.session;
    this.status = 'requesting';
    this.errorMessage = null;
    this.errorActionHint = null;
    this.interimText = '';
    this.durationSec = 0;
    this.audioLevel = 0;
    this.audioChunks = [];
    this.clearSilenceTimer();
    this.hasDetectedSpeech = false;
    this.noiseFloor = 0;
    this.lastVoiceAt = 0;
    this.lastTranscribeMs = null;
    this.lastSttSpeculative = false;
    this.stopInFlight = false;
    this.webSpeechFinalCount = 0;
    this.webSpeechConfidenceSum = 0;
    this.notify();

    // Check for plain HTTP security barrier
    if (VoiceAudioRecorder.isPlainHttp()) {
      this.status = 'error';
      this.errorMessage = "Contexte non sécurisé (HTTPS requis)";
      this.errorActionHint = `Veuillez basculer vers HTTPS : https://${window.location.host}${window.location.pathname}`;
      this.notify();
      return false;
    }

    // Synchronously pre-initialize AudioContext during user gesture phase (Safari iOS / WebKit requirement)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const AudioContextClass = typeof window !== 'undefined' ? (window.AudioContext || (window as any).webkitAudioContext) : null;
      if (AudioContextClass) {
        this.audioContext = new AudioContextClass();
        if (this.audioContext.state === 'suspended') {
          this.audioContext.resume().catch(() => {});
        }
        this.callbacks.onAudioContextAttached?.(this.audioContext);
      }
    } catch (ctxInitErr) {
      console.warn('[VoiceAudioRecorder] Early AudioContext pre-activation notice:', ctxInitErr);
    }

    let streamAcquired = false;
    let mediaError: any = null;

    // 1. Acquire real audio stream from user's physical microphone
    try {
      const getUserMediaFn =
        navigator?.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices) ||
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (navigator as any)?.getUserMedia?.bind(navigator) ||
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (navigator as any)?.webkitGetUserMedia?.bind(navigator) ||
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (navigator as any)?.mozGetUserMedia?.bind(navigator);

      if (getUserMediaFn) {
        try {
          this.stream = await getUserMediaFn({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          streamAcquired = true;
        } catch (constraintErr: any) {
          if (constraintErr?.name === 'NotAllowedError' || constraintErr?.name === 'PermissionDeniedError') {
            throw constraintErr;
          }
          console.warn('[VoiceAudioRecorder] Detailed audio constraints failed, trying basic audio: true', constraintErr);
          try {
            this.stream = await getUserMediaFn({ audio: true });
            streamAcquired = true;
          } catch (basicErr) {
            console.warn('[VoiceAudioRecorder] Basic audio constraint failed:', basicErr);
            throw basicErr;
          }
        }
      }

      if (session !== this.session) {
        // Annulé pendant la demande d'autorisation : le micro est rendu immédiatement.
        this.stream?.getTracks().forEach((t) => t.stop());
        this.stream = null;
        return false;
      }
      if (this.stream) {
        this.callbacks.onMediaStreamAttached?.(this.stream);
      }
    } catch (err: any) {
      if (session !== this.session) return false;
      console.warn('[VoiceAudioRecorder] getUserMedia error:', err);
      mediaError = err;
    }

    // 2. Setup live VU-meter via Web Audio API if stream is available
    if (this.stream && typeof window !== 'undefined') {
      try {
        if (!this.audioContext || this.audioContext.state === 'closed') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
          if (AudioContextClass) {
            this.audioContext = new AudioContextClass();
            this.callbacks.onAudioContextAttached?.(this.audioContext);
          }
        }

        if (this.audioContext) {
          if (this.audioContext.state === 'suspended') {
            this.audioContext.resume().catch(() => {});
          }
          const source = this.audioContext.createMediaStreamSource(this.stream);
          this.analyserNode = this.audioContext.createAnalyser();
          this.analyserNode.fftSize = 256;
          this.analyserNode.smoothingTimeConstant = 0.5;
          source.connect(this.analyserNode);

          this.startAudioLevelMeter();
        }
      } catch (audioCtxErr) {
        console.warn('[VoiceAudioRecorder] AudioContext visualizer notice:', audioCtxErr);
      }

      // 3. Setup MediaRecorder for physical audio collection
      try {
        const support = VoiceAudioRecorder.checkSupport();
        const mimeType = support.supportedMimeType || undefined;
        if (mimeType) {
          try {
            this.mediaRecorder = new MediaRecorder(this.stream, { mimeType });
          } catch {
            this.mediaRecorder = new MediaRecorder(this.stream);
          }
        } else {
          this.mediaRecorder = new MediaRecorder(this.stream);
        }

        this.mediaRecorder.ondataavailable = (event: BlobEvent) => {
          if (event.data && event.data.size > 0) {
            this.audioChunks.push(event.data);
          }
        };

        try {
          this.mediaRecorder.start(250);
        } catch {
          this.mediaRecorder.start();
        }
      } catch (recErr: any) {
        console.warn('[VoiceAudioRecorder] MediaRecorder init notice:', recErr);
      }
    }

    // 4. Concurrently launch Web Speech API for real-time live preview if available
    const webSpeechStarted = this.setupWebSpeechApi();

    // Verify at least one engine was successfully initialized
    if (!streamAcquired && !webSpeechStarted) {
      if (mediaError) {
        this.handleMediaError(mediaError);
      } else {
        this.status = 'error';
        this.errorMessage = "Microphone indisponible";
        this.errorActionHint = "Veuillez vérifier les permissions de votre navigateur pour ce site ou activer le micro.";
        this.notify();
      }
      return false;
    }

    this.status = 'recording';
    this.startTime = Date.now();
    if (typeof window !== 'undefined') {
      this.timerIntervalId = window.setInterval(() => {
        this.durationSec = Math.round((Date.now() - this.startTime) / 1000);
        this.notify();
        if (this.status !== 'recording') return;
        // Watchdogs d'auto-stop — garantissent l'arrêt même sans Web Speech API
        // (iOS Safari / Firefox) et même si l'AGC maintient le niveau au-dessus
        // du seuil fixe (PC : la countdown de silence ne pouvait jamais expirer).
        const elapsed = Date.now() - this.startTime;
        if (elapsed >= MAX_RECORDING_MS) {
          void this.autoStop('durée maximale atteinte');
        } else if (!this.hasDetectedSpeech && elapsed >= this.noSpeechTimeoutMs) {
          void this.autoStop('aucune parole détectée');
        } else if (
          this.hasDetectedSpeech &&
          this.lastVoiceAt > 0 &&
          Date.now() - this.lastVoiceAt >= this.silenceDurationMs
        ) {
          void this.autoStop('fin de parole');
        }
      }, 250);
    }

    this.notify();
    return true;
  }

  /**
   * Stop recording cleanly, release all tracks and transcribe
   */
  public async stop(): Promise<string | null> {
    // Un arrêt est déjà en cours : on évite les re-entrances.
    if (this.stopInFlight) {
      return null;
    }
    if (this.status !== 'recording' && this.status !== 'requesting') {
      return null;
    }

    this.stopInFlight = true;
    const session = this.session;
    const voiceAtStop = this.lastVoiceAt;

    try {
      if (this.timerIntervalId) {
        clearInterval(this.timerIntervalId);
        this.timerIntervalId = null;
      }

      if (this.animFrameId) {
        cancelAnimationFrame(this.animFrameId);
        this.animFrameId = null;
      }

      // Stop Web Speech API cleanly
      if (this.speechRecognition) {
        try {
          this.speechRecognition.onend = null;
          this.speechRecognition.onerror = null;
          this.speechRecognition.stop();
        } catch {}
      }

      // If MediaRecorder is recording, flush last buffer, stop it and wait for final blob
      let recordedBlob: Blob | null = null;
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        try {
          if (this.mediaRecorder.state === 'recording') {
            try {
              this.mediaRecorder.requestData();
            } catch {}
          }

          const blobPromise = new Promise<Blob>((resolve) => {
            if (!this.mediaRecorder) {
              const mime = this.audioChunks[0]?.type || 'audio/webm';
              return resolve(new Blob(this.audioChunks, { type: mime }));
            }
            this.mediaRecorder.onstop = () => {
              const mime = this.mediaRecorder?.mimeType || this.audioChunks[0]?.type || 'audio/webm';
              const fullBlob = new Blob(this.audioChunks, { type: mime });
              resolve(fullBlob);
            };
            try {
              this.mediaRecorder.stop();
            } catch {
              const mime = this.mediaRecorder?.mimeType || this.audioChunks[0]?.type || 'audio/webm';
              resolve(new Blob(this.audioChunks, { type: mime }));
            }
          });

          // 2.0s safety timeout to prevent hanging if mediaRecorder.onstop doesn't fire
          const timeoutPromise = new Promise<Blob>((resolve) => {
            setTimeout(() => {
              const mime = this.mediaRecorder?.mimeType || this.audioChunks[0]?.type || 'audio/webm';
              resolve(new Blob(this.audioChunks, { type: mime }));
            }, 2000);
          });

          recordedBlob = await Promise.race([blobPromise, timeoutPromise]);
          if (session !== this.session) return null;
        } catch (recStopErr) {
          console.warn('[VoiceAudioRecorder] Error stopping MediaRecorder:', recStopErr);
          if (this.audioChunks.length > 0) {
            const mime = this.audioChunks[0]?.type || 'audio/webm';
            recordedBlob = new Blob(this.audioChunks, { type: mime });
          }
        }
      } else if (this.audioChunks.length > 0) {
        const mime = this.audioChunks[0]?.type || 'audio/webm';
        recordedBlob = new Blob(this.audioChunks, { type: mime });
      }

      // Stop and release ALL tracks immediately
      this.releaseMediaStreamTracks();

      // Close AudioContext
      if (this.audioContext && this.audioContext.state !== 'closed') {
        try {
          this.audioContext.close().catch(() => {});
        } catch {}
        this.audioContext = null;
      }

      const recordedDuration = (Date.now() - this.startTime) / 1000;
      const finalInterim = this.interimText.trim();

      // Fast-path Web Speech API : valable pour une très courte réplique, ou quand le
      // navigateur a produit des segments FINAUX fiables. Sinon on préfère la
      // transcription multimodale Gemini sur l'audio complet (bien plus fidèle) ;
      // elle reprend ce texte en repli si elle échoue.
      const webSpeechAvgConfidence =
        this.webSpeechFinalCount > 0 ? this.webSpeechConfidenceSum / this.webSpeechFinalCount : 1;
      // Durée non mesurable (startTime à 0, jamais passé par start() — cas
      // test/harness) : on traite ça comme une réplique courte → le texte Web
      // Speech est utilisé directement.
      const hasMeasuredDuration = this.startTime > 0;
      const webSpeechUsable =
        finalInterim.length > 0 &&
        (!hasMeasuredDuration ||
          recordedDuration < 1 ||
          (this.webSpeechFinalCount > 0 && webSpeechAvgConfidence >= WEB_SPEECH_MIN_CONFIDENCE));

      // Ré-écoute post-réponse : silence → retour au repos en douceur, sans écran d'erreur.
      const quiet = this.relistenMode || this.softSilence;
      const silentCut = (reason: 'no_speech' | 'too_short' = 'no_speech'): string | null => {
        this.status = 'idle';
        this.errorMessage = null;
        this.errorActionHint = null;
        this.cleanup();
        this.callbacks.onSilentCut?.(reason);
        return null;
      };

      if (webSpeechUsable) {
        this.status = 'idle';
        this.callbacks.onTranscriptResult(finalInterim);
        this.callbacks.onAutoSubmit?.(finalInterim);
        this.cleanup();
        return finalInterim;
      }

      // If recorded audio is too short and no text was produced
      if ((!recordedBlob || recordedBlob.size < 200) && finalInterim.length === 0) {
        if (recordedDuration < 0.5) {
          if (quiet) return silentCut('too_short');
          this.status = 'error';
          this.errorMessage = "Enregistrement trop court";
          this.errorActionHint = "Maintenez le bouton micro et parlez clairement pendant au moins 1 seconde.";
          this.notify();
          return null;
        }
      }

      // Aucune voix détectée par la VAD et aucun texte reconnu : ne pas gaspiller
      // un appel de transcription (crédits/API) sur du bruit ambiant.
      if (!finalInterim && !this.hasDetectedSpeech && recordedDuration >= 1.5) {
        if (quiet) return silentCut();
        this.status = 'error';
        this.errorMessage = "Aucune parole détectée";
        this.errorActionHint = "Parlez plus près du microphone ou vérifiez le volume d'entrée audio. L'enregistrement ne contenait que du bruit de fond.";
        this.notify();
        return null;
      }

      // Robust Transcription Pipeline: Server Proxy -> Client Direct Gemini Fallback
      if (recordedBlob && recordedBlob.size > 200) {
        this.status = 'transcribing';
        this.notify();

        try {
          const sttStart = Date.now();
          // Transcription déjà lancée pendant le silence (si la voix n'est pas revenue depuis) : on récupère son résultat.
          const early = this.speculative.take(voiceAtStop);
          this.lastSttSpeculative = Boolean(early);
          let transcript: string;
          if (early) {
            try { transcript = await early; } catch { transcript = await this.transcribeAudioBlobWithFallback(recordedBlob); }
          } else {
            transcript = await this.transcribeAudioBlobWithFallback(recordedBlob);
          }
          // Annulé pendant la transcription (orbe fermé, Stop) : rien n'est soumis.
          if (session !== this.session) return null;
          this.lastTranscribeMs = Date.now() - sttStart;
          const resolvedText = transcript?.trim() || finalInterim;

          if (resolvedText) {
            this.status = 'idle';
            this.callbacks.onTranscriptResult(resolvedText);
            this.callbacks.onAutoSubmit?.(resolvedText);
            this.cleanup();
            return resolvedText;
          } else {
            // Ré-écoute post-réponse : personne ne parle → retour au repos en douceur.
            if (quiet) return silentCut();
            this.status = 'error';
            this.errorMessage = "Aucune parole détectée";
            this.errorActionHint = "Parlez plus près du microphone ou vérifiez le volume d'entrée audio.";
            this.notify();
            return null;
          }
        } catch (transcribeErr: any) {
          if (session !== this.session) return null;
          console.error('[VoiceAudioRecorder] Transcription error:', transcribeErr);
          if (finalInterim) {
            this.status = 'idle';
            this.callbacks.onTranscriptResult(finalInterim);
            this.callbacks.onAutoSubmit?.(finalInterim);
            this.cleanup();
            return finalInterim;
          }

          this.status = 'error';
          this.errorMessage = "Échec de la transcription vocale";
          this.errorActionHint = transcribeErr?.message || "Le service de transcription n'a pas pu traiter l'audio. Veuillez réessayer.";
          this.notify();
          return null;
        }
      }

      this.status = 'idle';
      this.cleanup();
      return null;
    } finally {
      this.stopInFlight = false;
    }
  }

  /**
   * Auto-stop interne (watchdog / fin de parole). Idempotent et concurrent-safe :
   * un seul `stop()` réellement exécuté même si un tap manuel arrive en même temps.
   */
  private async autoStop(reason: string): Promise<void> {
    if (this.status !== 'recording') {
      return;
    }
    console.info(`[VoiceAudioRecorder] Auto-stop (${reason})`);
    await this.stop();
  }

  /**
   * Cancel recording immediately without transcribing
   */
  public cancel(): void {
    this.session++;
    this.stopInFlight = false;
    this.cleanup();
    this.status = 'idle';
    this.errorMessage = null;
    this.errorActionHint = null;
    this.interimText = '';
    this.notify();
  }

  public clearError(): void {
    if (this.status === 'error') {
      this.status = 'idle';
    }
    this.errorMessage = null;
    this.errorActionHint = null;
    this.notify();
  }

  /**
   * Resolve effective Gemini API Key from multiple potential storage layers.
   * Isolation multi-comptes : passe par `getStoredApiKeysFromStorage()` qui ne lit
   * que les partitions du compte actif (jamais celles d'un autre compte).
   */
  private resolveGeminiApiKey(): string | undefined {
    let resolvedApiKey: string | undefined = undefined;
    try {
      if (this.callbacks.getApiKey) {
        resolvedApiKey = this.callbacks.getApiKey();
      }
      if (!resolvedApiKey) {
        const keys = getStoredApiKeysFromStorage();
        const found = keys.find(
          (item) => (item.provider === 'google' || item.provider === 'gemini') && item.key?.trim()
        );
        if (found?.key) {
          resolvedApiKey = found.key.trim();
        }
      }
    } catch {}
    return resolvedApiKey;
  }

  /**
   * Dual-Layer Transcription Pipeline:
   * 1. First tries Node.js proxy `/api/transcribe-audio`
   * 2. If running on static host (e.g. Hostinger SPA where /api/* returns 404 or index.html),
   *    automatically falls back to client-side GoogleGenAI direct multimodal transcription!
   */
  private async transcribeAudioBlobWithFallback(blob: Blob): Promise<string> {
    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = reader.result as string;
        resolve(res);
      };
      reader.onerror = () => reject(new Error("Impossible de lire les données audio enregistrées."));
      reader.readAsDataURL(blob);
    });

    const mimeType = blob.type || 'audio/webm';
    const resolvedApiKey = this.resolveGeminiApiKey();
    // Toutes les clés du coffre (Groq/OpenAI inclus) : si les crédits Gemini
    // sont épuisés (402), le serveur transcrit via Whisper au lieu d'échouer.
    const providerKeysMap = buildProviderKeysMap(getStoredApiKeysFromStorage());
    if (resolvedApiKey && !providerKeysMap.gemini) providerKeysMap.gemini = resolvedApiKey;

    let userEmail: string | undefined = undefined;
    try {
      if (this.callbacks.getUserEmail) {
        userEmail = this.callbacks.getUserEmail();
      }
      if (!userEmail && typeof localStorage !== 'undefined') {
        userEmail = localStorage.getItem('cockpit_last_user_email') || undefined;
        if (!userEmail) {
          const raw = localStorage.getItem('cockpit_user') || localStorage.getItem('currentUser') || '{}';
          const parsed = JSON.parse(raw);
          if (parsed?.email) userEmail = parsed.email;
        }
      }
    } catch {}

    // Layer 1: Attempt Server Proxy
    let serverAttemptFailed = false;
    let serverErrorMessage = '';
    let serverErrorCode = '';

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (resolvedApiKey) {
        headers['x-gemini-api-key'] = resolvedApiKey;
      }
      if (providerKeysMap.groq) {
        headers['x-groq-api-key'] = providerKeysMap.groq;
      }
      if (userEmail) {
        headers['x-user-email'] = userEmail;
      }

      const res = await fetch('/api/transcribe-audio', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          audio: base64Data,
          mimeType,
          apiKey: resolvedApiKey,
          apiKeys: providerKeysMap,
          userEmail,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      // If server returns HTML (SPA rewrite fallback on Hostinger/Apache), server endpoint is not active
      if (!contentType.includes('application/json')) {
        serverAttemptFailed = true;
      } else {
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          return data.text || '';
        }
        serverAttemptFailed = true;
        serverErrorCode = typeof data.code === 'string' ? data.code : '';
        serverErrorMessage = [data.error || `Erreur serveur HTTP ${res.status}`, data.hint || '']
          .filter(Boolean)
          .join(' ');
      }
    } catch (netErr: any) {
      serverAttemptFailed = true;
      serverErrorMessage = netErr?.message || 'Serveur injoignable';
    }

    // Crédits Gemini épuisés / clé refusée côté serveur : réessayer en direct
    // avec la même clé ne servirait à rien — on remonte l'explication claire.
    if (serverAttemptFailed && ['GEMINI_BILLING_DEPLETED', 'BILLING_DEPLETED', 'INVALID_API_KEY'].includes(serverErrorCode)) {
      throw new Error(serverErrorMessage);
    }

    // Layer 2: Client-side Direct Gemini STT Fallback (for static host deployments like Hostinger)
    if (serverAttemptFailed) {
      if (resolvedApiKey) {
        try {
          const ai = new GoogleGenAI({ apiKey: resolvedApiKey });
          const base64Clean = base64Data.includes(';base64,')
            ? base64Data.split(';base64,')[1]
            : base64Data;

          const response = await ai.models.generateContent({
            model: 'gemini-3.5-transcribe',
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: mimeType.split(';')[0].trim() || 'audio/webm',
                    data: base64Clean,
                  },
                },
                {
                  text: "Transcris fidèlement et mot à mot cet enregistrement audio en français (ou dans la langue parlée). Réponds STRICTEMENT et UNIQUEMENT avec le texte transcrit brut, sans guillemets, sans politesse et sans commentaire. Si l'enregistrement ne contient que du silence ou du bruit, réponds SILENCE.",
                },
              ],
            },
          });

          const rawText = (response.text || '').trim();
          if (rawText.toUpperCase() === 'SILENCE' || rawText.toLowerCase() === 'silence.') {
            return '';
          }
          return rawText;
        } catch (clientGeminiErr: any) {
          console.error('[VoiceAudioRecorder] Client-side Gemini STT error:', clientGeminiErr);
          const classified = classifyProviderBillingError(clientGeminiErr, 'gemini');
          throw new Error(
            classified.kind === 'other'
              ? `Erreur transcription Gemini : ${clientGeminiErr?.message || 'Échec de traitement'}`
              : `${classified.message} ${classified.hint}`
          );
        }
      } else {
        // No server and no Gemini API key configured
        throw new Error(
          serverErrorMessage ||
            "Hébergement statique détecté : veuillez renseigner votre clé API Gemini (gratuite) dans le Coffre API (API Vault) pour la transcription audio, ou utiliser Google Chrome/Edge."
        );
      }
    }

    return '';
  }

  /**
   * Setup Web Speech API for low-latency live preview
   */
  private setupWebSpeechApi(): boolean {
    if (typeof window === 'undefined') return false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRecognitionClass = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionClass) return false;

    try {
      this.speechRecognition = new SpeechRecognitionClass();
      this.speechRecognition.continuous = true;
      this.speechRecognition.interimResults = true;
      this.speechRecognition.lang = (typeof navigator !== 'undefined' && navigator.language) ? navigator.language : 'fr-FR';
      this.speechRecognition.maxAlternatives = 1;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.speechRecognition.onresult = (event: any) => {
        let finalStr = '';
        let interimStr = '';
        for (let i = 0; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalStr += event.results[i][0].transcript;
            // Fiabilité du segment : utilisée pour décider si le texte Web Speech
            // suffit ou s'il faut passer par la transcription multimodale Gemini.
            this.webSpeechFinalCount += 1;
            const conf = typeof event.results[i]?.[0]?.confidence === 'number' ? event.results[i][0].confidence : 0.9;
            this.webSpeechConfidenceSum += conf;
          } else {
            interimStr += event.results[i][0].transcript;
          }
        }
        const fullSpoken = (finalStr + ' ' + interimStr).trim();
        if (fullSpoken) {
          this.interimText = fullSpoken;
          this.hasDetectedSpeech = true;
          this.notify();
          // Reset silence timer on every spoken syllable / word
          this.triggerSilenceCountdown(true);
        }
      };

      // Chrome/Edge terminent la reconnaissance continue après ~8 s (ou sur
      // erreur `no-speech`). Sans redémarrage, plus aucun `onresult` n'arrive :
      // la countdown de silence ne voit plus de nouveaux mots et l'envoi
      // automatique pouvait attendre indéfiniment.
      this.speechRecognition.onend = () => {
        if (this.status === 'recording' && this.speechRecognition) {
          try {
            this.speechRecognition.start();
          } catch {}
        }
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.speechRecognition.onerror = (event: any) => {
        if (event.error === 'no-speech' || event.error === 'aborted') {
          return;
        }
        console.warn('[VoiceAudioRecorder] WebSpeech notice (will use Gemini Multimodal STT):', event.error);
        if ((event.error === 'not-allowed' || event.error === 'audio-capture') && !this.stream) {
          this.status = 'error';
          this.errorMessage = "Accès microphone refusé";
          this.errorActionHint = "Veuillez autoriser l'accès au microphone dans la barre d'adresse de votre navigateur.";
          this.notify();
        }
      };

      this.speechRecognition.start();
      return true;
    } catch (speechErr) {
      console.warn('[VoiceAudioRecorder] Web Speech start failed (will use Gemini audio transcription):', speechErr);
      return false;
    }
  }

  /**
   * Live audio VU-meter analyzer loop
   */
  private startAudioLevelMeter() {
    if (!this.analyserNode) return;
    const dataArray = new Uint8Array(this.analyserNode.frequencyBinCount);

    const updateMeter = () => {
      if (!this.analyserNode || this.status !== 'recording') return;

      this.analyserNode.getByteFrequencyData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) {
        sum += dataArray[i];
      }
      const avg = sum / dataArray.length;
      // Normalized between 0.0 and 1.0 with a natural sensitivity curve
      this.audioLevel = Math.min(1, Math.max(0, avg / 128));

      // Plancher de bruit adaptatif : attaque rapide, relâche lente (EMA).
      // Sur PC, l'AGC maintient le niveau au-dessus du seuil fixe 0.08 :
      // le seuil adaptatif suit le bruit ambiant et la voix reste détectable.
      if (this.audioLevel > this.noiseFloor) {
        this.noiseFloor += (this.audioLevel - this.noiseFloor) * 0.25;
      } else {
        this.noiseFloor += (this.audioLevel - this.noiseFloor) * 0.004;
      }
      const voiceThreshold = Math.max(0.08, this.noiseFloor * 2.0 + 0.02);

      // Voice Activity Detection energy triggers.
      // NOTE : plus gated par `interimText` (Web Speech API) — sur iOS Safari / Firefox
      // interimText reste vide et la countdown de fin de parole n'armait jamais :
      // enregistrement infini sur smartphone. La VAD audio suffit.
      if (this.audioLevel > voiceThreshold) {
        this.hasDetectedSpeech = true;
        this.lastVoiceAt = Date.now();
        this.clearSilenceTimer();
      } else if (this.hasDetectedSpeech) {
        this.triggerSilenceCountdown();
        this.maybeStartSpeculativeStt();
      }

      this.animFrameId = requestAnimationFrame(updateMeter);
    };

    // Armé à la PROCHAINE image, pas tout de suite : start() appelle cette méthode alors que le statut est encore
    // « requesting » (il passe à « recording » quelques lignes plus bas). L'ancien appel immédiat voyait ce statut,
    // sortait aussitôt et la boucle ne tournait JAMAIS : niveau micro toujours à 0, aucune parole détectée par la VAD,
    // donc « Aucune parole détectée » à chaque fois sur les navigateurs sans reconnaissance vocale (Brave, Firefox,
    // iOS) et orbe qui ne suit pas la voix.
    if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
    this.animFrameId = requestAnimationFrame(updateMeter);
  }

  /**
   * Cleanly stop all MediaStream tracks
   */
  private releaseMediaStreamTracks() {
    if (this.stream) {
      try {
        const tracks = this.stream.getTracks();
        tracks.forEach((track) => {
          try {
            track.stop();
          } catch {}
        });
      } catch (trackStopErr) {
        console.warn('[VoiceAudioRecorder] Error stopping tracks:', trackStopErr);
      }
      this.stream = null;
      this.callbacks.onMediaStreamAttached?.(null);
    }
  }

  /**
   * Map DOMExceptions to precise actionable user-facing messages
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private handleMediaError(err: any) {
    this.cleanup();
    this.status = 'error';

    const errorName = err?.name || '';
    const errorMsg = err?.message || '';

    if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError' || errorMsg.includes('Permission denied')) {
      this.errorMessage = "Permission microphone refusée";
      this.errorActionHint = "Veuillez cliquer sur le cadenas dans la barre d'adresse de votre navigateur et autoriser l'accès au microphone, puis cliquez sur Réessayer.";
    } else if (errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError') {
      this.errorMessage = "Aucun microphone détecté";
      this.errorActionHint = "Vérifiez que votre microphone ou casque est bien branché ou connecté en Bluetooth à votre appareil.";
    } else if (errorName === 'NotReadableError' || errorName === 'TrackStartError') {
      this.errorMessage = "Microphone indisponible";
      this.errorActionHint = "Le microphone est déjà utilisé par une autre application (Zoom, Teams, etc.) ou bloqué par le système.";
    } else if (errorName === 'SecurityError') {
      this.errorMessage = "Sécurité HTTPS requise";
      this.errorActionHint = "L'accès au microphone est restreint aux connexions sécurisées HTTPS.";
    } else {
      this.errorMessage = "Erreur d'accès au microphone";
      this.errorActionHint = err?.message || "Impossible de démarrer la capture audio. Vérifiez vos autorisations.";
    }

    this.notify();
  }

  /**
   * General cleanup
   */
  private cleanup() {
    this.clearSilenceTimer();
    this.speculative.reset();
    this.hasDetectedSpeech = false;
    if (this.timerIntervalId) {
      clearInterval(this.timerIntervalId);
      this.timerIntervalId = null;
    }
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    this.releaseMediaStreamTracks();
    if (this.audioContext && this.audioContext.state !== 'closed') {
      try {
        this.audioContext.close().catch(() => {});
      } catch {}
      this.audioContext = null;
      this.callbacks.onAudioContextAttached?.(null);
    }
    this.analyserNode = null;
    this.mediaRecorder = null;
    this.audioChunks = [];
    if (this.speechRecognition) {
      try {
        this.speechRecognition.onend = null;
        this.speechRecognition.onerror = null;
        this.speechRecognition.abort();
      } catch {}
      this.speechRecognition = null;
    }
  }
}
