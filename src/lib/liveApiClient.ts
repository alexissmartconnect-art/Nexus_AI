/**
 * NEXUS LIVE API CLIENT (gemini-3.8-live & gemini-3.8-live-extended-thinking)
 * 
 * Provides real-time bidirectional full-duplex voice conversations via WebSocket:
 * - 16kHz microphone capture -> Int16 PCM Base64 -> WebSocket
 * - WebSocket -> Int16 PCM Base64 -> 24kHz AudioBuffer playback queue
 * - Instant Barge-In / Interruption handling (automatic response cutoff when user speaks)
 * - Live bidirectional transcription tracking (user & model)
 */
import { getServerIdToken } from './serverIdentity';
import { describeLiveClose } from './liveSessionClose';
import { sanitizeLiveVoice, type LiveVoiceName } from './liveVoice';
import {
  TTS_PCM_RATE,
  applyEdgeFades,
  base64ToBytes,
  downsampleTo16k,
  float32ToPcm16Bytes,
  gateMicFrame,
  micOutputRate,
  pcm16ToFloat32,
  scheduleChunk,
} from './voiceAudioCore';

/** Rampe de coupure (barge-in / fin de tour) : évite le clac d'un arrêt à amplitude non nulle. */
const OUTPUT_FADE_SEC = 0.01;

export interface LiveApiClientConfig {
  model?: 'gemini-3.8-live' | 'gemini-3.8-live-extended-thinking';
  voiceName?: LiveVoiceName;
  systemInstruction?: string;
  apiKey?: string;
  userEmail?: string;
}

export type LiveClientState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'ready'
  | 'listening'
  | 'speaking'
  | 'interrupted'
  | 'error';

export interface LiveApiClientCallbacks {
  onStateChange: (state: LiveClientState) => void;
  onUserTranscript: (text: string) => void;
  onModelTranscript: (text: string) => void;
  onAudioLevel: (userLevel: number, modelLevel: number) => void;
  onError: (error: string) => void;
}

export class LiveApiClient {
  private ws: WebSocket | null = null;
  private state: LiveClientState = 'disconnected';
  private config: LiveApiClientConfig;
  private callbacks: LiveApiClientCallbacks;
  /** Vrai quand la fermeture vient de l'utilisateur (bouton Stop) : aucune alerte à afficher. */
  private intentionalClose = false;
  private closeErrorReported = false;

  // Audio Capture (16kHz)
  private inputAudioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;

  // Audio Playback (24kHz)
  private outputAudioCtx: AudioContext | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  /** Gain maître : rampes de fin de tour / interruption sans toucher aux buffers. */
  private outputGain: GainNode | null = null;
  /** Octet orphelin d'un chunk PCM impair (alignement 16 bits préservé d'un chunk au suivant). */
  private pcmCarry: number | null = null;
  /** Vrai après turn_complete : le prochain chunk ouvre un nouveau segment (gain remis à 1, fondu d'entrée). */
  private turnEnded = true;
  private audioQueue: AudioBufferSourceNode[] = [];
  private nextPlayTime: number = 0;
  private isModelSpeaking: boolean = false;

  // Level monitoring
  private meterAnimFrame: number | null = null;
  private userLevel: number = 0;
  private modelLevel: number = 0;

  constructor(config: LiveApiClientConfig, callbacks: LiveApiClientCallbacks) {
    // La voix est figée à l'ouverture de la session Live : on la valide une fois ici
    // pour que toute la conversation garde exactement le même timbre.
    this.config = { ...config, voiceName: sanitizeLiveVoice(config.voiceName) };
    this.callbacks = callbacks;
  }

  public updateConfig(newConfig: Partial<LiveApiClientConfig>) {
    this.config = { ...this.config, ...newConfig };
    if (newConfig.voiceName !== undefined) {
      this.config.voiceName = sanitizeLiveVoice(newConfig.voiceName);
    }
  }

  public getState(): LiveClientState {
    return this.state;
  }

  private setState(newState: LiveClientState) {
    this.state = newState;
    this.callbacks.onStateChange(newState);
  }

  public async connect(): Promise<void> {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.intentionalClose = false;
    this.closeErrorReported = false;
    this.setState('connecting');

    try {
      // 1. Setup Audio Output Context
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      // Contexte de sortie À 24 kHz (cadence native du modèle) : aucun rééchantillonnage par chunk
      // (les frontières de chunks rééchantillonnés séparément produisaient des artefacts audibles).
      try {
        this.outputAudioCtx = new AudioCtxClass({ sampleRate: TTS_PCM_RATE });
      } catch {
        this.outputAudioCtx = new AudioCtxClass();
      }
      if (this.outputAudioCtx.state === 'suspended') {
        await this.outputAudioCtx.resume().catch(() => {});
      }
      this.outputAnalyser = this.outputAudioCtx.createAnalyser();
      this.outputAnalyser.fftSize = 256;
      this.outputGain = this.outputAudioCtx.createGain();
      this.outputGain.gain.value = 1;
      this.outputGain.connect(this.outputAnalyser);
      this.outputAnalyser.connect(this.outputAudioCtx.destination);
      this.pcmCarry = null;
      this.turnEnded = true;
      this.nextPlayTime = this.outputAudioCtx.currentTime;

      // 2. Setup Audio Input Context
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      try {
        this.inputAudioCtx = new AudioCtxClass();
      } catch {
        this.inputAudioCtx = new AudioCtxClass();
      }
      if (this.inputAudioCtx.state === 'suspended') {
        await this.inputAudioCtx.resume().catch(() => {});
      }
      this.inputAnalyser = this.inputAudioCtx.createAnalyser();
      this.inputAnalyser.fftSize = 256;

      const micSource = this.inputAudioCtx.createMediaStreamSource(this.mediaStream);
      this.scriptProcessor = this.inputAudioCtx.createScriptProcessor(4096, 1, 1);
      
      micSource.connect(this.inputAnalyser);
      this.inputAnalyser.connect(this.scriptProcessor);
      this.scriptProcessor.connect(this.inputAudioCtx.destination);

      // Start Audio Level Meter Loop
      this.startLevelMonitoring();

      // Process PCM audio stream and send over WebSocket
      this.scriptProcessor.onaudioprocess = (e) => {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        // Micro : vrai rééchantillonnage vers 16 kHz (le contexte tourne à 44,1/48 kHz ; l'ancien code
        // envoyait ces échantillons étiquetés « 16 kHz » → voix 3× trop rapide/déformée pour le modèle).
        const rawInput = e.inputBuffer.getChannelData(0);
        const inRate = e.inputBuffer.sampleRate;
        const gated = gateMicFrame(rawInput, this.isModelSpeaking);
        const pcmBase64 = this.float32ToInt16Base64(downsampleTo16k(gated, inRate));
        if (pcmBase64) {
          this.ws.send(
            JSON.stringify({
              audio: pcmBase64,
              mimeType: `audio/pcm;rate=${micOutputRate(inRate)}`,
            })
          );
        }
      };

      // 3. Connect to WebSocket Server
      const isHttps = window.location.protocol === 'https:';
      const wsProtocol = isHttps ? 'wss:' : 'ws:';
      const wsUrl = `${wsProtocol}//${window.location.host}/api/live`;

      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = async () => {
        this.setState('connected');
        // Keep the ID token out of the URL; production transports it over WSS.
        const idToken = await getServerIdToken();
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        this.ws.send(
          JSON.stringify({
            type: 'init',
            model: this.config.model || 'gemini-3.8-live',
            voiceName: this.config.voiceName || 'Zephyr',
            systemInstruction:
              this.config.systemInstruction ||
              "Tu es l'assistant vocal Nexus IA en temps réel. Tu es ultra-réactif, concis, chaleureux et direct. Réponds en français fluide.",
            apiKey: this.config.apiKey,
            idToken,
            userEmail: this.config.userEmail,
          })
        );
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);

          if (data.type === 'ready') {
            this.setState('ready');
          } else if (data.type === 'audio' && data.audio) {
            this.playModelAudioChunk(data.audio);
          } else if (data.type === 'interrupted') {
            this.handleInterruption();
          } else if (data.type === 'user_transcript' && data.text) {
            this.callbacks.onUserTranscript(data.text);
          } else if (data.type === 'model_transcript' && data.text) {
            this.callbacks.onModelTranscript(data.text);
          } else if (data.type === 'turn_complete') {
            this.endOutputTurn();
            this.isModelSpeaking = false;
            if (this.state === 'speaking') {
              this.setState('listening');
            }
          } else if (data.type === 'session_closed') {
            // Google a fermé la session : sans ce traitement, le micro continuait d'émettre dans le vide.
            // Le message dépend du code/motif réels (quota, clé, modèle, durée), jamais d'une cause supposée.
            this.cleanupAudio();
            if (!this.intentionalClose) {
              this.closeErrorReported = true;
              this.callbacks.onError(describeLiveClose({ code: data.code, reason: data.reason }));
            }
            this.setState('disconnected');
          } else if (data.type === 'error') {
            this.cleanupAudio();
            this.closeErrorReported = true;
            this.callbacks.onError(data.error || 'Erreur Live API');
            this.setState('error');
          }
        } catch (parseErr) {
          console.warn('[LiveApiClient] WebSocket message error:', parseErr);
        }
      };

      this.ws.onclose = (event: CloseEvent) => {
        const refused = event?.code === 4401 || event?.code === 4429 || event?.code === 1009;
        const alreadyFailed = this.closeErrorReported;
        this.cleanupAudio();
        // Le serveur ferme avec un code applicatif quand il refuse la session : message clair, jamais un silence.
        if (refused && !alreadyFailed && !this.intentionalClose) {
          this.closeErrorReported = true;
          this.callbacks.onError(
            event.code === 4401
              ? 'Connexion à votre compte requise pour la voix en direct : reconnectez-vous puis réessayez.'
              : event.code === 4429
              ? 'Trop de sessions vocales ou de messages : patientez un instant puis réessayez.'
              : 'Message trop volumineux pour la voix en direct.'
          );
          this.setState('error');
          return;
        }
        this.setState(alreadyFailed ? 'error' : 'disconnected');
      };

      this.ws.onerror = (err) => {
        console.error('[LiveApiClient] WebSocket connection error:', err);
        this.cleanupAudio();
        if (!this.intentionalClose && !this.closeErrorReported) {
          // Defer generic error by a microtask so an accompanying CloseEvent (4401/4429/1009) or server frame wins.
          queueMicrotask(() => {
            if (!this.intentionalClose && !this.closeErrorReported) {
              this.closeErrorReported = true;
              this.callbacks.onError('Échec de connexion au serveur Live API WebSocket.');
              this.setState('error');
            }
          });
        }
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.setState('error');
      this.callbacks.onError(`Erreur d'accès microphone ou audio : ${msg}`);
      this.cleanupAudio();
    }
  }

  public sendTextPrompt(text: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ text }));
  }

  public disconnect(): void {
    this.intentionalClose = true;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.cleanupAudio();
    this.setState('disconnected');
  }

  /** Fin de tour : fondu de sortie de 10 ms calé sur la fin réelle de l'audio déjà planifié (pas de clac final). */
  private endOutputTurn(): void {
    this.pcmCarry = null;
    this.turnEnded = true;
    const ctx = this.outputAudioCtx;
    const gain = this.outputGain;
    if (!ctx || !gain) return;
    const end = Math.max(this.nextPlayTime, ctx.currentTime + OUTPUT_FADE_SEC);
    try {
      gain.gain.setValueAtTime(1, end - OUTPUT_FADE_SEC);
      gain.gain.linearRampToValueAtTime(0, end);
    } catch {}
  }

  /** Coupe immédiatement les sources planifiées, avec une rampe de 10 ms (barge-in ou fermeture). */
  private silenceOutput(): void {
    const ctx = this.outputAudioCtx;
    const gain = this.outputGain;
    const sources = this.audioQueue;
    this.audioQueue = [];
    this.pcmCarry = null;
    this.turnEnded = true;
    if (ctx && gain && ctx.state === 'running') {
      const t = ctx.currentTime;
      try {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(gain.gain.value, t);
        gain.gain.linearRampToValueAtTime(0, t + OUTPUT_FADE_SEC);
      } catch {}
      sources.forEach((source) => {
        try {
          source.stop(t + OUTPUT_FADE_SEC + 0.002);
        } catch {}
      });
      this.nextPlayTime = t;
    } else {
      sources.forEach((source) => {
        try {
          source.stop();
          source.disconnect();
        } catch {}
      });
      if (ctx) this.nextPlayTime = ctx.currentTime;
    }
  }

  private handleInterruption(): void {
    // Barge-in : l'audio planifié est coupé en 10 ms (rampe), pas à sec.
    this.silenceOutput();
    this.isModelSpeaking = false;
    this.setState('interrupted');
    setTimeout(() => {
      if (this.state === 'interrupted') {
        this.setState('listening');
      }
    }, 150);
  }

  private playModelAudioChunk(base64Pcm: string): void {
    if (!this.outputAudioCtx || !this.outputAnalyser || !this.outputGain) return;

    try {
      // Décodage sûr : un chunk de longueur impaire ne lève plus (et ne perd plus d'audio) ;
      // l'octet orphelin est reporté sur le chunk suivant pour garder l'alignement 16 bits.
      const decoded = pcm16ToFloat32(base64ToBytes(base64Pcm), this.pcmCarry);
      this.pcmCarry = decoded.carry;
      const samples = decoded.samples;
      if (samples.length === 0) return;

      const ctx = this.outputAudioCtx;
      const rate = TTS_PCM_RATE; // le buffer est TOUJOURS étiqueté 24 kHz (le contexte rééchantillonne une fois, globalement)
      const duration = samples.length / rate;
      const now = ctx.currentTime;
      const plan = scheduleChunk(now, this.nextPlayTime, duration);
      const startsSegment = plan.startsSegment || this.turnEnded;
      // Début de segment : fondu d'entrée de 6 ms ; les chunks intérieurs restent intacts (aucun fondu
      // aux raccords d'un flux continu, sinon modulation d'amplitude audible).
      if (startsSegment) applyEdgeFades(samples, rate, 6, 0);

      const audioBuffer = ctx.createBuffer(1, samples.length, rate);
      audioBuffer.getChannelData(0).set(samples);
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this.outputGain);

      if (startsSegment) {
        // Remet le gain maître à 1 pile au début du segment (il a pu être rampé à 0 par la fin du tour précédent).
        try { this.outputGain.gain.setValueAtTime(1, plan.startTime); } catch {}
        this.turnEnded = false;
      }
      source.start(plan.startTime);
      this.nextPlayTime = plan.nextPlayTime;

      this.audioQueue.push(source);
      source.onended = () => {
        const idx = this.audioQueue.indexOf(source);
        if (idx !== -1) {
          this.audioQueue.splice(idx, 1);
        }
        try { source.disconnect(); } catch {}
      };

      this.isModelSpeaking = true;
      if (this.state !== 'speaking') {
        this.setState('speaking');
      }
    } catch (playErr) {
      console.warn('[LiveApiClient] Audio playback chunk error:', playErr);
    }
  }

  private float32ToInt16Base64(float32Array: Float32Array): string {
    const uint8 = float32ToPcm16Bytes(float32Array);
    let binary = '';
    const chunk = 8192;
    for (let i = 0; i < uint8.length; i += chunk) {
      binary += String.fromCharCode.apply(null, Array.from(uint8.subarray(i, i + chunk)));
    }
    return btoa(binary);
  }

  private startLevelMonitoring(): void {
    const inputBuf = new Uint8Array(128);
    const outputBuf = new Uint8Array(128);

    const checkLevels = () => {
      if (this.state === 'disconnected') return;

      // User mic level
      if (this.inputAnalyser) {
        this.inputAnalyser.getByteFrequencyData(inputBuf);
        let sum = 0;
        for (let i = 0; i < inputBuf.length; i++) sum += inputBuf[i];
        this.userLevel = Math.min(1, Math.max(0, sum / (inputBuf.length * 128)));
      }

      // Model speech level
      if (this.outputAnalyser) {
        this.outputAnalyser.getByteFrequencyData(outputBuf);
        let sum = 0;
        for (let i = 0; i < outputBuf.length; i++) sum += outputBuf[i];
        this.modelLevel = Math.min(1, Math.max(0, sum / (outputBuf.length * 128)));
      }

      this.callbacks.onAudioLevel(this.userLevel, this.modelLevel);
      this.meterAnimFrame = requestAnimationFrame(checkLevels);
    };

    checkLevels();
  }

  private cleanupAudio(): void {
    if (this.meterAnimFrame) {
      cancelAnimationFrame(this.meterAnimFrame);
      this.meterAnimFrame = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }

    if (this.scriptProcessor) {
      try {
        this.scriptProcessor.disconnect();
      } catch {}
      this.scriptProcessor = null;
    }

    if (this.inputAudioCtx) {
      try {
        this.inputAudioCtx.close();
      } catch {}
      this.inputAudioCtx = null;
    }

    this.audioQueue.forEach((source) => {
      try {
        source.stop();
        source.disconnect();
      } catch {}
    });
    this.audioQueue = [];
    this.outputGain = null;
    this.pcmCarry = null;

    if (this.outputAudioCtx) {
      try {
        this.outputAudioCtx.close();
      } catch {}
      this.outputAudioCtx = null;
    }

    this.isModelSpeaking = false;
  }
}
