/**
 * Client de la conversation vocale EN DIRECT (Gemini Live, modèle choisi par le serveur depuis l'API).
 *
 * Une session = un objet = une boucle audio :
 *  - micro → rééchantillonnage 16 kHz → garde anti-écho (BargeInGate) → WebSocket /api/live ;
 *  - WebSocket → PCM 24 kHz → contexte de sortie À 24 kHz (aucun rééchantillonnage par chunk, cause historique
 *    du grésillement) → lecture enchaînée sans trou ;
 *  - l'état (liveReducer) suit la LECTURE réelle : « parle » tant que du son sort, « écoute » ensuite.
 *
 * Nettoyage garanti : `disconnect()` est idempotent, détache tous les gestionnaires du socket (un ancien socket
 * ne peut plus modifier l'état d'une nouvelle session), coupe les pistes micro et ferme les deux contextes audio,
 * y compris si l'utilisateur arrête PENDANT la demande d'autorisation du micro.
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
  micOutputRate,
  pcm16ToFloat32,
  scheduleChunk,
} from './voiceAudioCore';
import { BargeInGate, LiveTurnAssembler, PlaybackClock, liveReducer, type LiveEvent, type LivePhase, type LiveTurn } from './liveVoiceCore';

/** Rampe de coupure (interruption / arrêt) : évite le clac d'un arrêt à amplitude non nulle. */
const OUTPUT_FADE_SEC = 0.01;

export interface LiveApiClientConfig {
  /** Réflexion approfondie (plus lente) : le serveur choisit le réglage adapté au modèle Live actuel. */
  thinking?: boolean;
  voiceName?: LiveVoiceName;
  systemInstruction?: string;
  apiKey?: string;
  userEmail?: string;
}

export type LiveClientState = 'disconnected' | 'connecting' | 'listening' | 'speaking' | 'error';

export interface LiveApiClientCallbacks {
  onStateChange: (state: LiveClientState) => void;
  /** Texte en cours (affichage) : ce que l'utilisateur dit / ce que Nexus répond. */
  onTranscript?: (partial: LiveTurn) => void;
  /** Échange terminé : UN message utilisateur + UN message Nexus à enregistrer. */
  onTurn?: (turn: LiveTurn) => void;
  onAudioLevel: (userLevel: number, modelLevel: number) => void;
  onError: (error: string) => void;
  /** Session prête : modèle réellement utilisé (pour l'affichage). */
  onReady?: (info: { model: string }) => void;
}

const toClientState = (phase: LivePhase): LiveClientState => (phase === 'idle' ? 'disconnected' : phase);

export class LiveApiClient {
  private ws: WebSocket | null = null;
  private phase: LivePhase = 'idle';
  private config: LiveApiClientConfig;
  private callbacks: LiveApiClientCallbacks;
  /** Incrémenté à chaque connect/disconnect : toute suite asynchrone d'une ancienne tentative est ignorée. */
  private generation = 0;
  private errorReported = false;

  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private outputGain: GainNode | null = null;

  private sources = new Set<AudioBufferSourceNode>();
  private nextPlayTime = 0;
  private pcmCarry: number | null = null;
  private newSegment = true;
  private readonly clock = new PlaybackClock();
  private readonly gate = new BargeInGate();
  private readonly turns = new LiveTurnAssembler();
  private drainTimer: ReturnType<typeof setTimeout> | null = null;
  private meterFrame: number | null = null;

  constructor(config: LiveApiClientConfig, callbacks: LiveApiClientCallbacks) {
    // Voix figée pour toute la session (même timbre du début à la fin).
    this.config = { ...config, voiceName: sanitizeLiveVoice(config.voiceName) };
    this.callbacks = callbacks;
  }

  public getState(): LiveClientState {
    return toClientState(this.phase);
  }

  private dispatch(event: LiveEvent): void {
    const next = liveReducer(this.phase, event);
    if (next === this.phase) return;
    this.phase = next;
    this.callbacks.onStateChange(toClientState(next));
  }

  private fail(message: string): void {
    if (this.errorReported) return;
    this.errorReported = true;
    this.releaseResources();
    this.callbacks.onError(message);
    this.dispatch({ type: 'fail' });
  }

  /** À appeler depuis le geste de l'utilisateur (tap) : les contextes audio sont créés AVANT tout `await` (iOS). */
  public async connect(): Promise<void> {
    if (this.phase === 'connecting' || this.phase === 'listening' || this.phase === 'speaking') return;
    const gen = ++this.generation;
    this.errorReported = false;
    this.turns.reset();
    this.dispatch({ type: 'connect' });

    const AudioCtx: typeof AudioContext | undefined =
      typeof window !== 'undefined'
        ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioCtx || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.fail('Ce navigateur ne permet pas la voix en direct. Utilisez Chrome, Edge ou Safari récent, en HTTPS.');
      return;
    }

    try {
      // Sortie À 24 kHz (cadence native du modèle) ; entrée à la cadence du matériel (Firefox refuse un micro
      // branché sur un contexte à une autre fréquence).
      try {
        this.outputCtx = new AudioCtx({ sampleRate: TTS_PCM_RATE });
      } catch {
        this.outputCtx = new AudioCtx();
      }
      this.inputCtx = new AudioCtx();
      void this.outputCtx.resume?.().catch(() => {});
      void this.inputCtx.resume?.().catch(() => {});

      this.outputAnalyser = this.outputCtx.createAnalyser();
      this.outputAnalyser.fftSize = 256;
      this.outputGain = this.outputCtx.createGain();
      this.outputGain.gain.value = 1;
      this.outputGain.connect(this.outputAnalyser);
      this.outputAnalyser.connect(this.outputCtx.destination);
      this.nextPlayTime = this.outputCtx.currentTime;
      this.newSegment = true;
      this.pcmCarry = null;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (gen !== this.generation) {
        // Arrêté pendant la demande d'autorisation : on rend le micro tout de suite.
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.mediaStream = stream;
      // iOS : l'ouverture du micro peut suspendre les contextes (session audio « lecture + enregistrement »).
      void this.outputCtx.resume?.().catch(() => {});
      void this.inputCtx.resume?.().catch(() => {});

      this.inputAnalyser = this.inputCtx.createAnalyser();
      this.inputAnalyser.fftSize = 256;
      this.micSource = this.inputCtx.createMediaStreamSource(stream);
      this.processor = this.inputCtx.createScriptProcessor(4096, 1, 1);
      this.micSource.connect(this.inputAnalyser);
      this.inputAnalyser.connect(this.processor);
      // La sortie du processeur est muette (aucune donnée écrite) : branchement requis pour qu'il tourne.
      this.processor.connect(this.inputCtx.destination);
      this.processor.onaudioprocess = (e) => this.onMicFrame(e.inputBuffer.getChannelData(0), e.inputBuffer.sampleRate);

      this.startLevelMeter();
      this.openSocket(gen);
    } catch (err: unknown) {
      if (gen !== this.generation) return;
      const name = (err as { name?: string })?.name;
      this.fail(
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Micro refusé. Autorisez le micro pour ce site (icône du cadenas dans la barre d’adresse), puis réessayez.'
          : name === 'NotFoundError'
          ? 'Aucun micro détecté sur cet appareil.'
          : `Impossible de démarrer le micro ou l’audio : ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  private openSocket(gen: number): void {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/api/live`);
    this.ws = ws;

    ws.onopen = async () => {
      // Le jeton d'identité voyage dans le premier message (jamais dans l'URL).
      const idToken = await getServerIdToken();
      if (gen !== this.generation || ws.readyState !== WebSocket.OPEN) return;
      ws.send(
        JSON.stringify({
          type: 'init',
          model: 'live',
          thinking: Boolean(this.config.thinking),
          voiceName: this.config.voiceName,
          systemInstruction: this.config.systemInstruction,
          apiKey: this.config.apiKey,
          idToken,
          userEmail: this.config.userEmail,
        })
      );
    };

    ws.onmessage = (event) => {
      if (gen !== this.generation) return;
      let data: any;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      this.onServerFrame(data);
    };

    ws.onclose = (event: CloseEvent) => {
      if (gen !== this.generation) return;
      const code = event?.code;
      if (code === 4401) return this.fail('Reconnectez-vous à votre compte pour parler en direct avec Nexus.');
      if (code === 4429) return this.fail('Trop de sessions vocales ou de messages : patientez un instant puis réessayez.');
      if (code === 1009) return this.fail('Message trop volumineux pour la voix en direct.');
      if (!this.errorReported) this.fail('La connexion vocale s’est interrompue. Touchez le micro pour reprendre.');
    };

    ws.onerror = () => {
      if (gen !== this.generation) return;
      // Le CloseEvent qui suit porte la vraie cause (4401/4429…) : on lui laisse la priorité.
      setTimeout(() => {
        if (gen === this.generation && !this.errorReported) this.fail('Connexion au serveur vocal impossible. Vérifiez votre réseau puis réessayez.');
      }, 300);
    };
  }

  private onServerFrame(data: any): void {
    switch (data?.type) {
      case 'ready':
        this.dispatch({ type: 'ready' });
        this.callbacks.onReady?.({ model: String(data.model || '') });
        return;
      case 'audio':
        if (typeof data.audio === 'string' && data.audio) this.playChunk(data.audio);
        return;
      case 'interrupted':
        this.silenceOutput();
        this.dispatch({ type: 'interrupted' });
        return;
      case 'user_transcript': {
        const done = this.turns.addUser(String(data.text || ''));
        if (done) this.callbacks.onTurn?.(done);
        this.callbacks.onTranscript?.(this.turns.current());
        return;
      }
      case 'model_transcript':
        this.turns.addModel(String(data.text || ''));
        this.callbacks.onTranscript?.(this.turns.current());
        return;
      case 'turn_complete': {
        this.pcmCarry = null;
        this.newSegment = true;
        const done = this.turns.complete();
        if (done) this.callbacks.onTurn?.(done);
        return;
      }
      case 'session_closed':
        this.fail(describeLiveClose({ code: data.code, reason: data.reason }));
        return;
      case 'error':
        this.fail(String(data.error || 'Erreur du service vocal.'));
        return;
      default:
        return;
    }
  }

  private onMicFrame(raw: Float32Array, inRate: number): void {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN || (this.phase !== 'listening' && this.phase !== 'speaking')) return;
    const now = this.outputCtx?.currentTime ?? 0;
    const frameSec = raw.length / inRate;
    const playing = this.clock.isPlaying(now);
    // Niveau RÉEL joué pendant cette trame (+ latence d'écho), pas une moyenne de chunk.
    const level = playing ? this.clock.peakLevel(now - frameSec, now) : 0;
    // Copie : le navigateur réutilise le tampon d'entrée à la trame suivante.
    const { frames } = this.gate.process(new Float32Array(raw), frameSec * 1000, { playing, level });
    for (const f of frames) {
      const bytes = float32ToPcm16Bytes(downsampleTo16k(f, inRate));
      if (!bytes.length) continue;
      ws.send(JSON.stringify({ audio: bytesToBase64(bytes), mimeType: `audio/pcm;rate=${micOutputRate(inRate)}` }));
    }
  }

  private playChunk(base64Pcm: string): void {
    const ctx = this.outputCtx;
    const gain = this.outputGain;
    if (!ctx || !gain || (this.phase !== 'listening' && this.phase !== 'speaking')) return;
    // PCM 16 bits : un octet orphelin (chunk impair) est reporté au chunk suivant (alignement préservé).
    const decoded = pcm16ToFloat32(base64ToBytes(base64Pcm), this.pcmCarry);
    this.pcmCarry = decoded.carry;
    const samples = decoded.samples;
    if (!samples.length) return;

    const duration = samples.length / TTS_PCM_RATE;
    const plan = scheduleChunk(ctx.currentTime, this.nextPlayTime, duration);
    const startsSegment = plan.startsSegment || this.newSegment;
    // Fondu d'entrée de 6 ms en début de segment uniquement (aucun fondu aux raccords d'un flux continu).
    if (startsSegment) applyEdgeFades(samples, TTS_PCM_RATE, 6, 0);

    const buffer = ctx.createBuffer(1, samples.length, TTS_PCM_RATE);
    buffer.getChannelData(0).set(samples);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    if (startsSegment) {
      try {
        gain.gain.cancelScheduledValues(plan.startTime);
        gain.gain.setValueAtTime(1, plan.startTime);
      } catch { /* contexte fermé */ }
      this.newSegment = false;
    }
    source.onended = () => {
      this.sources.delete(source);
      try { source.disconnect(); } catch { /* déjà débranchée */ }
    };
    source.start(plan.startTime);
    this.sources.add(source);
    this.nextPlayTime = plan.nextPlayTime;
    this.clock.addSamples(plan.startTime, samples, TTS_PCM_RATE);
    this.dispatch({ type: 'audio_scheduled' });
    this.armDrainTimer();
  }

  /** « Parle » → « écoute » quand le DERNIER échantillon planifié est réellement joué (pas à turn_complete). */
  private armDrainTimer(): void {
    if (this.drainTimer) clearTimeout(this.drainTimer);
    const ctx = this.outputCtx;
    if (!ctx) return;
    const waitMs = Math.max(0, (this.clock.endTime() - ctx.currentTime) * 1000) + 120;
    this.drainTimer = setTimeout(() => {
      this.drainTimer = null;
      const c = this.outputCtx;
      if (!c) return;
      if (c.currentTime + 0.05 < this.clock.endTime()) return this.armDrainTimer();
      this.dispatch({ type: 'playback_drained' });
    }, waitMs);
  }

  /** Coupe immédiatement ce qui est planifié, avec une rampe de 10 ms (interruption ou arrêt). */
  private silenceOutput(): void {
    const ctx = this.outputCtx;
    const gain = this.outputGain;
    const t = ctx?.currentTime ?? 0;
    if (ctx && gain && ctx.state === 'running') {
      try {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(gain.gain.value, t);
        gain.gain.linearRampToValueAtTime(0, t + OUTPUT_FADE_SEC);
      } catch { /* contexte fermé */ }
    }
    for (const s of this.sources) {
      try { s.stop(t + OUTPUT_FADE_SEC + 0.002); } catch { /* déjà arrêtée */ }
    }
    this.sources.clear();
    this.clock.clear();
    this.gate.reset();
    this.pcmCarry = null;
    this.newSegment = true;
    this.nextPlayTime = t;
    if (this.drainTimer) {
      clearTimeout(this.drainTimer);
      this.drainTimer = null;
    }
  }

  public sendTextPrompt(text: string): void {
    if (this.ws?.readyState === WebSocket.OPEN && text.trim()) this.ws.send(JSON.stringify({ text }));
  }

  /** Arrêt volontaire : idempotent, aucune alerte, tout est libéré. Le tour en cours est enregistré. */
  public disconnect(): void {
    this.generation++;
    const pending = this.turns.complete();
    if (pending) this.callbacks.onTurn?.(pending);
    this.releaseResources();
    this.dispatch({ type: 'stop' });
  }

  private releaseResources(): void {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onclose = null;
      ws.onerror = null;
      try { ws.close(); } catch { /* déjà fermé */ }
    }
    if (this.drainTimer) {
      clearTimeout(this.drainTimer);
      this.drainTimer = null;
    }
    if (this.meterFrame !== null) {
      try { cancelAnimationFrame(this.meterFrame); } catch { /* hors navigateur */ }
      this.meterFrame = null;
    }
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.mediaStream = null;
    if (this.processor) {
      this.processor.onaudioprocess = null;
      try { this.processor.disconnect(); } catch { /* déjà débranché */ }
      this.processor = null;
    }
    try { this.micSource?.disconnect(); } catch { /* déjà débranché */ }
    this.micSource = null;
    for (const s of this.sources) {
      try { s.stop(); s.disconnect(); } catch { /* déjà arrêtée */ }
    }
    this.sources.clear();
    this.clock.clear();
    this.gate.reset();
    for (const ctx of [this.inputCtx, this.outputCtx]) {
      if (ctx && ctx.state !== 'closed') {
        try { void ctx.close().catch(() => {}); } catch { /* déjà fermé */ }
      }
    }
    this.inputCtx = null;
    this.outputCtx = null;
    this.inputAnalyser = null;
    this.outputAnalyser = null;
    this.outputGain = null;
    this.pcmCarry = null;
    this.callbacks.onAudioLevel(0, 0);
  }

  private startLevelMeter(): void {
    const inBuf = new Uint8Array(128);
    const outBuf = new Uint8Array(128);
    const level = (a: AnalyserNode | null, buf: Uint8Array): number => {
      if (!a) return 0;
      a.getByteFrequencyData(buf as Uint8Array<ArrayBuffer>);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i];
      return Math.min(1, sum / (buf.length * 128));
    };
    const tick = () => {
      if (this.phase === 'idle' || this.phase === 'error') {
        this.meterFrame = null;
        return;
      }
      this.callbacks.onAudioLevel(level(this.inputAnalyser, inBuf), level(this.outputAnalyser, outBuf));
      this.meterFrame = requestAnimationFrame(tick);
    };
    this.meterFrame = requestAnimationFrame(tick);
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 8192)));
  }
  return btoa(binary);
}
