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

  // Audio Capture (16kHz)
  private inputAudioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;

  // Audio Playback (24kHz)
  private outputAudioCtx: AudioContext | null = null;
  private outputAnalyser: AnalyserNode | null = null;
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
    this.setState('connecting');

    try {
      // 1. Setup Audio Output Context
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      try {
        this.outputAudioCtx = new AudioCtxClass();
      } catch {
        try {
          this.outputAudioCtx = new AudioCtxClass({ sampleRate: 24000 });
        } catch {
          this.outputAudioCtx = new AudioCtxClass();
        }
      }
      if (this.outputAudioCtx.state === 'suspended') {
        await this.outputAudioCtx.resume().catch(() => {});
      }
      this.outputAnalyser = this.outputAudioCtx.createAnalyser();
      this.outputAnalyser.fftSize = 256;
      this.outputAnalyser.connect(this.outputAudioCtx.destination);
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
        const inputData = e.inputBuffer.getChannelData(0);
        const pcmBase64 = this.float32ToInt16Base64(inputData);
        if (pcmBase64) {
          this.ws.send(
            JSON.stringify({
              audio: pcmBase64,
              mimeType: 'audio/pcm;rate=16000',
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
            this.isModelSpeaking = false;
            if (this.state === 'speaking') {
              this.setState('listening');
            }
          } else if (data.type === 'session_closed') {
            // Google a fermé la session : sans ce traitement, le micro continuait d'émettre dans le vide.
            // Le message dépend du code/motif réels (quota, clé, modèle, durée), jamais d'une cause supposée.
            this.cleanupAudio();
            this.setState('disconnected');
            if (!this.intentionalClose) {
              this.callbacks.onError(describeLiveClose({ code: data.code, reason: data.reason }));
            }
          } else if (data.type === 'error') {
            this.setState('error');
            this.callbacks.onError(data.error || 'Erreur Live API');
          }
        } catch (parseErr) {
          console.warn('[LiveApiClient] WebSocket message error:', parseErr);
        }
      };

      this.ws.onclose = () => {
        this.setState('disconnected');
        this.cleanupAudio();
      };

      this.ws.onerror = (err) => {
        console.error('[LiveApiClient] WebSocket connection error:', err);
        this.setState('error');
        this.callbacks.onError('Échec de connexion au serveur Live API WebSocket.');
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

  private handleInterruption(): void {
    // Clear audio buffer queue immediately on barge-in
    this.audioQueue.forEach((source) => {
      try {
        source.stop();
        source.disconnect();
      } catch {}
    });
    this.audioQueue = [];
    if (this.outputAudioCtx) {
      this.nextPlayTime = this.outputAudioCtx.currentTime;
    }
    this.isModelSpeaking = false;
    this.setState('interrupted');
    setTimeout(() => {
      if (this.state === 'interrupted') {
        this.setState('listening');
      }
    }, 150);
  }

  private playModelAudioChunk(base64Pcm: string): void {
    if (!this.outputAudioCtx || !this.outputAnalyser) return;

    try {
      const binary = atob(base64Pcm);
      const len = binary.length;
      const buffer = new ArrayBuffer(len);
      const bytes = new Uint8Array(buffer);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const int16 = new Int16Array(buffer);

      // Convert Int16 PCM to Float32 AudioBuffer (24kHz Mono)
      const audioBuffer = this.outputAudioCtx.createBuffer(1, int16.length, 24000);
      const channelData = audioBuffer.getChannelData(0);
      for (let i = 0; i < int16.length; i++) {
        channelData[i] = int16[i] / 32768.0;
      }

      const source = this.outputAudioCtx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this.outputAnalyser);

      const now = this.outputAudioCtx.currentTime;
      const startTime = Math.max(now, this.nextPlayTime);
      source.start(startTime);
      this.nextPlayTime = startTime + audioBuffer.duration;

      this.audioQueue.push(source);
      source.onended = () => {
        const idx = this.audioQueue.indexOf(source);
        if (idx !== -1) {
          this.audioQueue.splice(idx, 1);
        }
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
    const int16Array = new Int16Array(float32Array.length);
    for (let i = 0; i < float32Array.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Array[i]));
      int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    const uint8 = new Uint8Array(int16Array.buffer);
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

    if (this.outputAudioCtx) {
      try {
        this.outputAudioCtx.close();
      } catch {}
      this.outputAudioCtx = null;
    }

    this.isModelSpeaking = false;
  }
}
