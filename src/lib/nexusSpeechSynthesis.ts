/**
 * NEXUS HIGH-END STREAMING SPEECH SYNTHESIS & REAL-TIME AUDIO CONTROLLER
 * 
 * Capabilities:
 * 1. Low-latency Streaming Text-to-Speech (Sentence & Clause chunking during LLM generation)
 * 2. Parallel synthesis pre-fetching with seamless Web Audio scheduling queue (Time-To-First-Sound < 300ms)
 * 3. High-Fidelity Google Gemini Neural Audio (24kHz PCM) with Browser SpeechSynthesis fallback
 * 4. Real-time AnalyserNode audio frequency envelope driving the 3D Holographic Orb
 * 5. Clean Markdown-to-Speech stripping (skips raw code, formulas, urls)
 * 6. Instant interruption & mute controls
 */

import { sanitizeLiveVoice, LIVE_SPEECH_LANGUAGE, type LiveVoiceName } from './liveVoice';
import {
  TTS_PCM_RATE,
  TtsBreaker,
  base64ToBytes,
  findSpeechBoundary,
  parsePcmMimeRate,
  createTtsPlaybackContext,
  prepareUtterance,
  nextSentenceStart,
  planStreamSegment,
  prepareStreamSegment,
} from './voiceAudioCore';
import { TtsStreamFetch, readTtsNdjson } from './ttsStreamClient';

/** La phrase suivante est planifiée ~200 ms avant la fin de la courante (enchaînement sans trou). */
const SCHEDULE_AHEAD_SEC = 0.2;

/** Rampe de coupure (Stop / interruption) : 10 ms évitent le « clac » d'un arrêt à amplitude non nulle. */
const STOP_FADE_SEC = 0.01;
/** Nombre de phrases synthétisées d'avance (au-delà : file d'attente du quota Gemini TTS → 429). */
const TTS_PREFETCH_AHEAD = 2;
/** Délai avant de suspendre l'AudioContext inactif (libère la sortie audio : plus de souffle entre les réponses). */
const IDLE_SUSPEND_MS = 1_500;

/** Disjoncteur partagé entre toutes les instances (les écrans recréent leur synthétiseur). */
const sharedTtsBreaker = new TtsBreaker();

/** 12 s coupait des synthèses valides. Serveur : 10 s/essai (phrase courte) ×2 essais ≈ 20,4 s. */
export const TTS_FETCH_TIMEOUT_MS = 20_000;

export interface SpeechControllerCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (err: unknown) => void;
  onAudioLevel?: (level: number) => void; // 0.0 to 1.0 real-time volume envelope for 3D Orb
}

export interface SpeechSynthesizerOptions {
  voiceName?: LiveVoiceName;
  apiKey?: string;
  userEmail?: string;
}

export interface StreamingSpeechSessionOptions {
  lang?: string;
  rate?: number;
  voiceName?: LiveVoiceName;
  apiKey?: string;
  userEmail?: string;
}

export class StreamingSpeechSession {
  private synthesizer: NexusSpeechSynthesizer;
  private options: StreamingSpeechSessionOptions;
  private textBuffer = '';
  private isEnded = false;
  private isAborted = false;
  private chunkIndex = 0;
  private pendingAudioTasks: Promise<AudioBuffer | null>[] = [];
  private fallbackSentences: string[] = [];
  private useBrowserFallback = false;

  constructor(synthesizer: NexusSpeechSynthesizer, options: StreamingSpeechSessionOptions = {}) {
    this.synthesizer = synthesizer;
    this.options = options;
  }

  /**
   * Feeds a stream token or text delta from the LLM.
   * Splits into natural spoken sentences/clauses and enqueues for immediate synthesis.
   */
  public feedChunk(chunk: string) {
    if (this.isAborted || this.isEnded) return;

    this.textBuffer += chunk;
    this.processBuffer(false);
  }

  /**
   * Finalizes the text stream, flushing any remaining sentence buffer.
   */
  public async endStream(): Promise<void> {
    if (this.isAborted || this.isEnded) return;
    this.isEnded = true;
    this.processBuffer(true);
    await this.synthesizer.notifyStreamSessionCompleted();
  }

  /**
   * Aborts the active streaming session immediately.
   */
  public abort() {
    this.isAborted = true;
    this.isEnded = true;
    this.textBuffer = '';
  }

  private processBuffer(flushAll: boolean) {
    if (this.isAborted) return;

    // Pattern to identify natural sentence & clause boundaries
    // (. ! ? : \n or commas after reaching reasonable clause length)
    while (this.textBuffer.length > 0) {
      // 1re phrase : coupe dès la première virgule (≥ ~24 car.) pour un premier son plus tôt.
      const boundary = findSpeechBoundary(this.textBuffer, this.chunkIndex === 0);
      const boundaryIndex = boundary ? boundary.end : -1;

      if (boundaryIndex !== -1) {
        const rawSentence = this.textBuffer.slice(0, boundaryIndex).trim();
        this.textBuffer = this.textBuffer.slice(boundaryIndex);

        const cleanSentence = NexusSpeechSynthesizer.cleanTextForSpeech(rawSentence);
        if (cleanSentence && cleanSentence.length > 1) {
          this.enqueueSentence(cleanSentence);
        }
      } else {
        // If flushing all remaining text at stream end
        if (flushAll) {
          const rawSentence = this.textBuffer.trim();
          this.textBuffer = '';
          const cleanSentence = NexusSpeechSynthesizer.cleanTextForSpeech(rawSentence);
          if (cleanSentence && cleanSentence.length > 1) {
            this.enqueueSentence(cleanSentence);
          }
        }
        break;
      }
    }
  }

  private enqueueSentence(sentence: string) {
    const currentIndex = this.chunkIndex++;
    this.synthesizer.enqueueStreamChunk({
      index: currentIndex,
      text: sentence,
      options: this.options,
    });
  }
}

interface QueuedAudioChunk {
  index: number;
  text: string;
  options: StreamingSpeechSessionOptions;
  audioBufferPromise?: Promise<AudioBuffer | null>;
  /** TTS en flux démarré pour cette phrase (la lecture commence aux premiers morceaux). */
  stream?: TtsStreamFetch;
}

export class NexusSpeechSynthesizer {
  private static instance: NexusSpeechSynthesizer | null = null;
  private isSpeaking = false;
  private isMuted = false;
  private animId: number | null = null;
  private callbacks: SpeechControllerCallbacks = {};
  private audioContext: AudioContext | null = null;
  private analyserNode: AnalyserNode | null = null;
  private currentSource: AudioBufferSourceNode | null = null;
  private currentGain: GainNode | null = null;
  /** Sources planifiées (enchaînement sans trou : la suivante peut être programmée avant la fin de la courante). */
  private scheduled = new Map<AudioBufferSourceNode, GainNode>();
  /** Tête de lecture continue (temps AudioContext de fin de la dernière phrase planifiée). */
  private playhead = 0;
  private lastEnded: Promise<void> = Promise.resolve();
  private idleSuspendTimer: ReturnType<typeof setTimeout> | null = null;
  private abortController: AbortController | null = null;
  private options: SpeechSynthesizerOptions = {};

  // Streaming State & Playback Queue
  private currentStreamSession: StreamingSpeechSession | null = null;
  private audioQueue: QueuedAudioChunk[] = [];
  private isProcessingQueue = false;
  private streamSessionEnded = false;
  private geminiAvailable = true;

  // Arrêt fiable (bouton Stop) : chaque stop()/nouvelle session invalide les
  // lectures et récupérations audio encore en vol de la génération précédente.
  // Sans ce verrou, un fetch TTS qui se terminait APRÈS le stop relançait la voix.
  private playbackGeneration = 0;
  private activeFetchControllers = new Set<AbortController>();
  // Moteur vocal verrouillé pour la réponse en cours : empêche d'alterner
  // voix Gemini / voix robotique du navigateur d'une phrase à l'autre.
  private lockedTtsEngine: 'gemini' | 'browser' | null = null;

  constructor(callbacks: SpeechControllerCallbacks = {}, options: SpeechSynthesizerOptions = {}) {
    this.callbacks = callbacks;
    this.options = options;
  }

  public static getInstance(callbacks?: SpeechControllerCallbacks, options?: SpeechSynthesizerOptions): NexusSpeechSynthesizer {
    if (!NexusSpeechSynthesizer.instance) {
      NexusSpeechSynthesizer.instance = new NexusSpeechSynthesizer(callbacks, options);
    } else {
      if (callbacks) NexusSpeechSynthesizer.instance.setCallbacks(callbacks);
      if (options) NexusSpeechSynthesizer.instance.setOptions(options);
    }
    return NexusSpeechSynthesizer.instance;
  }

  public setCallbacks(callbacks: SpeechControllerCallbacks) {
    this.callbacks = callbacks;
  }

  public setOptions(options: Partial<SpeechSynthesizerOptions>) {
    this.options = { ...this.options, ...options };
    if (options.voiceName !== undefined) {
      this.options.voiceName = sanitizeLiveVoice(options.voiceName);
    }
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (muted && this.isSpeaking) {
      this.stop();
    }
  }

  /**
   * À appeler dans un geste utilisateur (tap sur l'orbe) : crée et « débloque » l'AudioContext AVANT la réponse
   * (sinon création + reprise sur le chemin critique, et blocage autoplay possible sur iOS). Il se re-suspend tout
   * seul après 1,5 s si rien ne joue (pas de sortie audio active pendant l'écoute).
   */
  public warmUp(): void {
    try {
      if (typeof window === 'undefined' || this.isMuted) return;
      const ctx = this.getOrCreateAudioContext();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (!this.isSpeaking) this.scheduleIdleSuspend();
    } catch {
      /* sans conséquence : la lecture créera le contexte */
    }
  }

  public getIsMuted(): boolean {
    return this.isMuted;
  }

  public getIsSpeaking(): boolean {
    return this.isSpeaking;
  }

  /**
   * Cleans raw AI markdown output into fluent spoken natural language.
   * Strips code blocks, LaTeX, URLs, emojis, and unpronounceable markdown tokens.
   */
  public static cleanTextForSpeech(raw: string): string {
    if (!raw) return '';

    return raw
      // Replace code blocks with a short polite description
      .replace(/```[\s\S]*?```/g, ' ')
      // Strip inline code
      .replace(/`([^`]+)`/g, '$1')
      // Clean URLs [label](https://...) -> label
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/https?:\/\/[^\s]+/g, '')
      // Remove image tags
      .replace(/!\[.*?\]\(.*?\)/g, '')
      // Clean bold and italic symbols
      .replace(/(\*\*|__)(.*?)\1/g, '$2')
      .replace(/(\*|_)(.*?)\1/g, '$2')
      // Remove blockquotes & headers
      .replace(/^\s*>\s+/gm, '')
      .replace(/^\s*#{1,6}\s+/gm, '')
      // Remove bullet marks & numbering
      .replace(/^\s*[-*+]\s+/gm, '')
      .replace(/^\s*\d+\.\s+/gm, '')
      // Clean HTML tags if present
      .replace(/<[^>]*>/g, '')
      // Remove special tech tokens & emojis that make TTS stumble
      .replace(/[#*_~`<>|\\^{}[\]]/g, ' ')
      // Clean duplicate whitespace
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Initializes a new Low-Latency Streaming Speech session.
   * Feeds tokens as they arrive from the LLM SSE stream.
   */
  public startStreamingSpeech(sessionOptions: StreamingSpeechSessionOptions = {}): StreamingSpeechSession {
    this.stop();

    const mergedOptions: StreamingSpeechSessionOptions = {
      voiceName: sanitizeLiveVoice(sessionOptions.voiceName || this.options.voiceName),
      apiKey: sessionOptions.apiKey || this.options.apiKey,
      userEmail: sessionOptions.userEmail || this.options.userEmail,
      lang: sessionOptions.lang || LIVE_SPEECH_LANGUAGE,
      rate: sessionOptions.rate || 1.05,
    };

    this.audioQueue = [];
    this.streamSessionEnded = false;
    this.isProcessingQueue = false;
    this.lockedTtsEngine = null;
    this.abortController = new AbortController();

    const session = new StreamingSpeechSession(this, mergedOptions);
    this.currentStreamSession = session;
    return session;
  }

  /**
   * Internal queue feeder called by StreamingSpeechSession when a sentence boundary is ready.
   * Triggers parallel synthesis prefetching immediately!
   */
  public enqueueStreamChunk(chunk: QueuedAudioChunk) {
    if (this.isMuted) return;

    this.audioQueue.push(chunk);
    // Synthèse en avance (fenêtre bornée) pour une lecture sans trou, sans saturer le quota TTS.
    this.prefetchUpcoming();

    if (!this.isProcessingQueue) {
      this.processAudioQueue();
    }
  }

  /** Gemini TTS utilisable maintenant (pas coupé par le disjoncteur quota/panne). */
  private canUseGemini(): boolean {
    return this.geminiAvailable && !sharedTtsBreaker.isOpen();
  }

  /** Lance la synthèse des TTS_PREFETCH_AHEAD prochaines phrases (sauf voix navigateur verrouillée). */
  private prefetchUpcoming() {
    if (!this.canUseGemini() || this.lockedTtsEngine === 'browser') return;
    for (const queued of this.audioQueue.slice(0, TTS_PREFETCH_AHEAD)) {
      if (queued.audioBufferPromise || queued.stream) continue;
      queued.stream = this.startTtsStream(queued.text, queued.options);
    }
  }

  /**
   * Called when the text stream finishes delivering all tokens.
   */
  public async notifyStreamSessionCompleted(): Promise<void> {
    this.streamSessionEnded = true;
    if (!this.isProcessingQueue && this.audioQueue.length === 0) {
      this.cleanup();
      this.callbacks.onEnd?.();
    }
  }

  /**
   * Audio Queue Dispatcher: Sequentially plays synthesized buffers or falls back seamlessly.
   */
  private async processAudioQueue() {
    if (this.isProcessingQueue || this.isMuted) return;
    this.isProcessingQueue = true;
    const generation = this.playbackGeneration;
    const isStale = () => generation !== this.playbackGeneration || this.abortController?.signal.aborted;

    try {
      while (this.audioQueue.length > 0) {
        const item = this.audioQueue.shift()!;
        if (isStale()) break;
        this.prefetchUpcoming(); // la file avance : synthèse de la phrase suivante pendant la lecture

        // Réponse déjà verrouillée sur la voix du navigateur : on y reste pour
        // TOUTES les phrases (une seule voix par réponse, pas d'alternance).
        if (this.lockedTtsEngine === 'browser') {
          await this.lastEnded;
          await this.speakWithBrowserTts(item.text, item.options.lang || LIVE_SPEECH_LANGUAGE, item.options.rate || 1.05);
          continue;
        }

        let streamedPlayed = false;

        if (item.stream || this.canUseGemini()) {
          // Voix en flux : la lecture démarre aux premiers morceaux reçus (~0,3 s) au lieu d'attendre la phrase entière.
          if (!item.stream) item.stream = this.startTtsStream(item.text, item.options);
          streamedPlayed = await this.playStreamedItem(item, isStale);
          // Un échec isolé (quota transitoire, timeout) ne doit ni changer de voix
          // ni faire disparaître la phrase : un second essai avec la même voix.
          // Pas de 2e essai si le disjoncteur s'est ouvert (quota/clé/panne) : il ne ferait qu'ajouter 20 s d'attente.
          if (!streamedPlayed && this.canUseGemini() && !isStale()) {
            item.stream = this.startTtsStream(item.text, item.options);
            streamedPlayed = await this.playStreamedItem(item, isStale);
          }
        }

        if (isStale()) break;

        if (streamedPlayed) {
          this.lockedTtsEngine = 'gemini';
        } else if (this.lockedTtsEngine === null) {
          // Rien n'a encore été prononcé avec la voix Gemini : bascule complète
          // et définitive de CETTE réponse vers la voix du navigateur.
          this.lockedTtsEngine = 'browser';
          await this.lastEnded;
          await this.speakWithBrowserTts(item.text, item.options.lang || LIVE_SPEECH_LANGUAGE, item.options.rate || 1.05);
        } else {
          // La voix Gemini a déjà commencé cette réponse : mieux vaut sauter
          // l'audio de cette phrase que de changer de timbre en plein milieu.
          console.warn('[NexusSpeechSynthesizer] Phrase sans audio (échec TTS répété) — voix conservée, phrase ignorée à l’oral.');
        }
      }
      if (!isStale()) await this.lastEnded; // la dernière phrase planifiée doit finir avant onEnd
    } catch (err) {
      console.warn('[NexusSpeechSynthesizer] Queue processing notice:', err);
      this.callbacks.onError?.(err);
    } finally {
      if (generation === this.playbackGeneration) {
        this.isProcessingQueue = false;
        if (this.streamSessionEnded && this.audioQueue.length === 0) {
          this.cleanup();
          this.callbacks.onEnd?.();
        }
      }
    }
  }

  /**
   * One-shot non-streaming speak method (for short confirmations or direct messages).
   */
  public async speak(
    rawText: string,
    optionsOrLang?: string | StreamingSpeechSessionOptions,
    rate = 1.05
  ): Promise<boolean> {
    if (this.isMuted) return false;

    const clean = NexusSpeechSynthesizer.cleanTextForSpeech(rawText);
    if (!clean) return false;

    this.stop();
    const generation = this.playbackGeneration;

    let lang = 'fr-FR';
    let effectiveOptions: StreamingSpeechSessionOptions = { ...this.options };

    if (typeof optionsOrLang === 'string') {
      lang = optionsOrLang;
    } else if (optionsOrLang && typeof optionsOrLang === 'object') {
      effectiveOptions = { ...this.options, ...optionsOrLang };
      if (optionsOrLang.lang) lang = optionsOrLang.lang;
      if (optionsOrLang.rate) rate = optionsOrLang.rate;
    }

    // 1. Try Google Gemini High-Definition Neural Speech Synthesis
    try {
      const audioBuffer = await this.fetchPcmAudioBuffer(clean, effectiveOptions);

      // Stop demandé pendant la récupération : ne surtout pas commencer à parler.
      if (generation !== this.playbackGeneration) return false;

      if (audioBuffer) {
        await this.playAudioBuffer(audioBuffer);
        await this.lastEnded;
        this.cleanup();
        this.callbacks.onEnd?.();
        return true;
      }
    } catch (geminiErr) {
      console.warn('[NexusSpeechSynthesizer] Gemini Neural TTS notice, switching to browser TTS:', geminiErr);
    }

    if (generation !== this.playbackGeneration) return false;

    // 2. Fallback to Browser Speech Synthesis
    const ok = await this.speakWithBrowserTts(clean, lang, rate);
    this.cleanup();
    this.callbacks.onEnd?.();
    return ok;
  }

  /**
   * Lance la synthèse d'une phrase EN FLUX. Les échantillons arrivent dans l'objet retourné au fil de l'eau ;
   * une réponse JSON complète (serveur sans flux, voix Edge de repli) arrive en `whole`.
   */
  private startTtsStream(text: string, options: StreamingSpeechSessionOptions): TtsStreamFetch {
    const stream = new TtsStreamFetch();
    void this.fetchPcmAudioBuffer(text, options, stream)
      .then((buffer) => {
        if (buffer) { stream.whole = buffer; stream.finish(); }
        else if (!stream.done) stream.finish({ failed: stream.samples === 0 });
      })
      .catch((err) => {
        console.warn('[NexusSpeechSynthesizer] Gemini TTS chunk notice:', err);
        stream.finish({ failed: stream.samples === 0, truncated: true });
      });
    return stream;
  }

  /**
   * Joue une phrase au fil de sa réception : l'amorce (~0,45 s) part dès qu'elle est arrivée, la suite est planifiée
   * en continu (tête de lecture partagée), la fin est nettoyée comme avant (parasite, plafond de durée).
   * Retourne vrai si du son a été planifié ; faux si rien n'est arrivé (l'appelant réessaie puis bascule sur la voix du navigateur).
   */
  private async playStreamedItem(item: QueuedAudioChunk, isStale: () => boolean): Promise<boolean> {
    const stream = item.stream;
    if (!stream) return false;
    let played = false;
    let scheduled = 0;
    for (;;) {
      if (isStale()) return played;
      if (stream.whole) {
        await this.playAudioBuffer(stream.whole);
        return true;
      }
      if (stream.samples === 0) {
        if (stream.done) return false;
        await stream.waitForChange(250);
        continue;
      }
      const ctx = this.getOrCreateAudioContext();
      const ahead = played ? Math.max(0, this.playhead - ctx.currentTime) : 0;
      const plan = planStreamSegment({ received: stream.samples, scheduled, done: stream.done, rate: stream.rate, aheadSec: ahead });
      if (plan) {
        const kind = plan.final ? (scheduled === 0 ? 'only' : 'final') : scheduled === 0 ? 'head' : 'middle';
        const samples = prepareStreamSegment(stream.slice(plan.from, plan.to), stream.rate, kind, { textLength: item.text.length, scheduledBefore: plan.from });
        scheduled = plan.to;
        if (samples.length > 0) {
          const buffer = ctx.createBuffer(1, samples.length, stream.rate);
          buffer.getChannelData(0).set(samples);
          await this.playAudioBuffer(buffer);
          played = true;
        }
        if (plan.final) return played;
        continue;
      }
      if (stream.done) return played;
      await stream.waitForChange(played ? 40 : 250);
    }
  }

  /**
   * Fetches 24kHz PCM from /api/gemini/tts and decodes into an AudioBuffer.
   */
  private async fetchPcmAudioBuffer(text: string, options: StreamingSpeechSessionOptions, into?: TtsStreamFetch): Promise<AudioBuffer | null> {
    if (!text.trim()) return null;
    // Quota / clé / panne constatés il y a peu : voix du navigateur immédiatement (pas d'attente de 20 s).
    if (sharedTtsBreaker.isOpen()) return null;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (options.apiKey || this.options.apiKey) {
      headers['x-gemini-api-key'] = (options.apiKey || this.options.apiKey)!;
    }
    if (options.userEmail || this.options.userEmail) {
      headers['x-user-email'] = (options.userEmail || this.options.userEmail)!;
    }

    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, TTS_FETCH_TIMEOUT_MS);
    // Enregistré pour que stop() annule aussi les récupérations en vol.
    this.activeFetchControllers.add(controller);

    try {
      const res = await fetch('/api/gemini/tts', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: text.slice(0, 1500),
          voiceName: sanitizeLiveVoice(options.voiceName || this.options.voiceName),
          languageCode: options.lang || LIVE_SPEECH_LANGUAGE,
          apiKey: options.apiKey || this.options.apiKey,
          userEmail: options.userEmail || this.options.userEmail,
          // Voix en flux (opt-in) : un serveur plus ancien ignore l'option et répond en JSON (géré plus bas).
          ...(into ? { stream: true } : {}),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        // Repli voix du navigateur voulu, mais la cause réelle (clé, crédit, quota…) est journalisée.
        const info = await res.json().catch(() => ({} as any));
        console.warn(`[TTS Gemini] HTTP ${res.status}${info?.code ? ` ${info.code}` : ''} — ${info?.error || 'sans détail'} (repli voix du navigateur)`);
        sharedTtsBreaker.recordFailure(res.status);
        return null;
      }

      // Réponse en flux : les échantillons arrivent dans `into` au fil de l'eau (la lecture démarre sans attendre la fin).
      if (into && res.body && /ndjson/i.test(res.headers.get('content-type') || '')) {
        await readTtsNdjson(res.body, into);
        if (into.samples > 0) sharedTtsBreaker.recordSuccess();
        return null;
      }

      const data = await res.json().catch(() => ({}));
      if (!data.ok || !data.audio) {
        return null;
      }

      // Deux formats possibles : PCM 16 bits (Gemini) ou MP3 (repli gratuit Edge
      // neural, activé côté serveur quand la clé Gemini échoue). Le MIME décide.
      const mime = String(data.mimeType ?? '');
      let decoded: AudioBuffer | null;
      if (mime && !/L16|pcm/i.test(mime)) {
        decoded = await this.decodeCompressedAudioBase64(data.audio);
      } else {
        decoded = this.decodePcmBase64ToAudioBuffer(data.audio, parsePcmMimeRate(mime || undefined, TTS_PCM_RATE), text.length);
      }
      if (decoded) sharedTtsBreaker.recordSuccess();
      return decoded;
    } catch (fetchErr) {
      // Un Stop utilisateur n'est pas une panne ; un timeout, si.
      if (timedOut) sharedTtsBreaker.recordFailure(0);
      return null;
    } finally {
      clearTimeout(timeout);
      this.activeFetchControllers.delete(controller);
    }
  }

  /**
   * Décode du PCM 16 bits base64 en AudioBuffer : alignement sûr (octet impair), en-tête WAV ignoré,
   * silences de bord retirés, rampes 6/10 ms anti-clic (cf. voiceAudioCore).
   */
  private decodePcmBase64ToAudioBuffer(base64Data: string, sampleRate = TTS_PCM_RATE, textLength?: number): AudioBuffer | null {
    const ctx = this.getOrCreateAudioContext();
    const { samples } = prepareUtterance(base64ToBytes(base64Data), sampleRate, textLength);
    if (samples.length === 0) return null;
    const audioBuffer = ctx.createBuffer(1, samples.length, sampleRate);
    audioBuffer.getChannelData(0).set(samples);
    return audioBuffer;
  }

  /**
   * Décode un audio compressé (MP3 du repli Edge neural) en AudioBuffer via le
   * décodeur natif du navigateur. Fallback : aucune voix (le caller basculera
   * sur le TTS navigateur) si le décodage échoue.
   */
  private async decodeCompressedAudioBase64(base64Data: string): Promise<AudioBuffer | null> {
    try {
      const bytes = base64ToBytes(base64Data);
      if (bytes.length < 256) return null;
      const ctx = this.getOrCreateAudioContext();
      // Copie propre dans un ArrayBuffer frais (decodeAudioData détache le buffer reçu).
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const audioBuffer = await ctx.decodeAudioData(copy.buffer);
      return audioBuffer && audioBuffer.length > 0 ? audioBuffer : null;
    } catch (decodeErr) {
      console.warn('[NexusSpeechSynthesizer] Décodage audio compressé échoué:', decodeErr);
      return null;
    }
  }

  /**
   * Plays an AudioBuffer with AnalyserNode frequency analysis driving the 3D Orb.
   */
  private playAudioBuffer(audioBuffer: AudioBuffer): Promise<void> {
    // Résout ~SCHEDULE_AHEAD_SEC avant la fin : la file planifie la phrase suivante PILE à la fin de
    // celle-ci (tête de lecture continue) au lieu d'attendre `onended` (latence JS → trou + reprise).
    // `this.lastEnded` résout à la vraie fin.
    return new Promise((resolve) => {
      try {
        const ctx = this.getOrCreateAudioContext();
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }

        if (!this.analyserNode) {
          this.analyserNode = ctx.createAnalyser();
          this.analyserNode.fftSize = 256;
          this.analyserNode.connect(ctx.destination);
        }

        if (this.idleSuspendTimer) {
          clearTimeout(this.idleSuspendTimer);
          this.idleSuspendTimer = null;
        }

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        // Un gain par source : permet de couper en 10 ms sans clic (stop) sans toucher aux autres sources.
        const gain = ctx.createGain();
        gain.gain.value = 1;
        source.connect(gain);
        gain.connect(this.analyserNode);
        this.currentSource = source;
        this.currentGain = gain;
        this.scheduled.set(source, gain);

        if (!this.isSpeaking) {
          this.isSpeaking = true;
          this.callbacks.onStart?.();
          this.startAnalyserLoop();
        }

        const startAt = nextSentenceStart(ctx.currentTime, this.playhead);
        this.playhead = startAt + audioBuffer.duration;

        let settled = false;
        const settle = () => { if (!settled) { settled = true; resolve(); } };
        this.lastEnded = new Promise<void>((endResolve) => {
          source.onended = () => {
            try { source.disconnect(); gain.disconnect(); } catch {}
            this.scheduled.delete(source);
            if (this.currentSource === source) {
              this.currentSource = null;
              this.currentGain = null;
            }
            settle();
            endResolve();
          };
        });

        source.start(startAt);
        const aheadMs = Math.max(0, (this.playhead - ctx.currentTime - SCHEDULE_AHEAD_SEC) * 1000);
        setTimeout(settle, aheadMs);
      } catch (err) {
        console.warn('[NexusSpeechSynthesizer] Audio buffer playback error:', err);
        resolve();
      }
    });
  }

  /**
   * Safe AudioContext factory.
   */
  private getOrCreateAudioContext(): AudioContext {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!this.audioContext || this.audioContext.state === 'closed') {
      // Cadence NATIVE de la carte son : un contexte forcé à 24 kHz est rééchantillonné en continu par
      // l'OS/le navigateur (WASAPI sous Windows) → grésillement « pshhh » audible dans les blancs entre les mots.
      // Le buffer TTS reste étiqueté à sa vraie cadence (24 kHz) ; le navigateur le rééchantillonne proprement à la lecture.
      this.audioContext = createTtsPlaybackContext(AudioCtx);
    }
    return this.audioContext;
  }

  /**
   * Browser SpeechSynthesis Fallback for an individual chunk or text.
   */
  private speakWithBrowserTts(clean: string, lang: string, rate: number): Promise<boolean> {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      return Promise.resolve(false);
    }

    return new Promise((resolve) => {
      try {
        if (window.speechSynthesis.paused) {
          try {
            window.speechSynthesis.resume();
          } catch {}
        }

        const utter = new SpeechSynthesisUtterance(clean);
        try {
          (window as unknown as { __nexusSpeechUtterance: SpeechSynthesisUtterance }).__nexusSpeechUtterance = utter;
        } catch {}

        utter.lang = lang;
        utter.rate = rate;
        utter.pitch = 1.0;

        const voices = window.speechSynthesis.getVoices();
        if (voices && voices.length > 0) {
          const preferredVoice =
            voices.find(
              (v) =>
                v.lang.startsWith('fr') &&
                (v.name.includes('Google') ||
                  v.name.includes('Natural') ||
                  v.name.includes('Thomas') ||
                  v.name.includes('Audrey') ||
                  v.name.includes('Amelie'))
            ) || voices.find((v) => v.lang.startsWith('fr'));

          if (preferredVoice) {
            utter.voice = preferredVoice;
          }
        }

        let isEnded = false;
        const finish = (success: boolean) => {
          if (isEnded) return;
          isEnded = true;
          resolve(success);
        };

        const maxDurationMs = Math.max(3000, clean.length * 120 + 2000);
        const safetyTimer = setTimeout(() => {
          if (!isEnded) {
            finish(true);
          }
        }, maxDurationMs);

        utter.onstart = () => {
          if (!this.isSpeaking) {
            this.isSpeaking = true;
            this.callbacks.onStart?.();
            this.startVolumeSimulation();
          }
        };

        utter.onend = () => {
          clearTimeout(safetyTimer);
          finish(true);
        };

        utter.onerror = (e) => {
          clearTimeout(safetyTimer);
          if (e.error === 'canceled' || e.error === 'interrupted') {
            finish(true);
            return;
          }
          this.callbacks.onError?.(e);
          finish(false);
        };

        window.speechSynthesis.speak(utter);
      } catch (err) {
        this.callbacks.onError?.(err);
        resolve(false);
      }
    });
  }

  private startAnalyserLoop() {
    if (!this.analyserNode) return;
    const data = new Uint8Array(this.analyserNode.frequencyBinCount);

    const update = () => {
      if (!this.isSpeaking || !this.analyserNode) return;
      this.analyserNode.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const lvl = Math.min(1, Math.max(0, sum / (data.length * 128)));
      this.callbacks.onAudioLevel?.(lvl);
      this.animId = requestAnimationFrame(update);
    };

    update();
  }

  private startVolumeSimulation() {
    let t = 0;
    const sim = () => {
      if (!this.isSpeaking) return;
      t += 0.15;
      const base = 0.45 + Math.sin(t * 3.2) * 0.25 + Math.cos(t * 7.1) * 0.15;
      const level = Math.max(0.1, Math.min(0.9, base));
      this.callbacks.onAudioLevel?.(level);
      this.animId = requestAnimationFrame(sim);
    };
    sim();
  }

  /**
   * Instantly stops audio playback, cancels in-flight network requests, and resets state.
   */
  public stop() {
    // Invalide immédiatement toute lecture/récupération en vol : après cet
    // incrément, plus aucun son de la génération précédente ne peut démarrer.
    this.playbackGeneration += 1;
    this.activeFetchControllers.forEach((controller) => {
      try { controller.abort(); } catch {}
    });
    this.activeFetchControllers.clear();

    if (this.currentStreamSession) {
      this.currentStreamSession.abort();
      this.currentStreamSession = null;
    }

    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }

    this.audioQueue = [];
    this.streamSessionEnded = false;
    this.isProcessingQueue = false;
    this.lockedTtsEngine = null;

    const toStop = new Map(this.scheduled);
    if (this.currentSource && this.currentGain) toStop.set(this.currentSource, this.currentGain);
    this.scheduled.clear();
    this.playhead = 0;
    this.lastEnded = Promise.resolve();
    for (const [source, gain] of toStop) {
      try {
        if (gain && this.audioContext && this.audioContext.state === 'running') {
          // Coupure douce : rampe à 0 en 10 ms puis arrêt (un stop() brut claque).
          const t = this.audioContext.currentTime;
          gain.gain.cancelScheduledValues(t);
          gain.gain.setValueAtTime(gain.gain.value, t);
          gain.gain.linearRampToValueAtTime(0, t + STOP_FADE_SEC);
          source.stop(t + STOP_FADE_SEC + 0.002);
        } else {
          source.stop();
        }
      } catch {}
    }
    this.currentSource = null;
    this.currentGain = null;

    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }

    this.cleanup();
  }

  private cleanup() {
    this.isSpeaking = false;
    if (this.animId) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
    this.callbacks.onAudioLevel?.(0);
    this.scheduleIdleSuspend();
  }

  /**
   * Suspend l'AudioContext quand plus rien ne joue : un contexte « ouvert mais muet » garde la sortie
   * audio active (souffle sur certains casques/Bluetooth, bascule de profil à chaque ouverture du micro).
   * La lecture suivante le reprend via ctx.resume().
   */
  private scheduleIdleSuspend() {
    if (this.idleSuspendTimer) clearTimeout(this.idleSuspendTimer);
    if (!this.audioContext) return;
    this.idleSuspendTimer = setTimeout(() => {
      this.idleSuspendTimer = null;
      const ctx = this.audioContext;
      if (!ctx || this.isSpeaking || this.currentSource || ctx.state !== 'running') return;
      ctx.suspend().catch(() => {});
    }, IDLE_SUSPEND_MS);
  }

  /** Libère définitivement l'AudioContext (démontage du composant : sinon un contexte fuit à chaque recréation). */
  public dispose() {
    this.stop();
    if (this.idleSuspendTimer) {
      clearTimeout(this.idleSuspendTimer);
      this.idleSuspendTimer = null;
    }
    const ctx = this.audioContext;
    this.audioContext = null;
    this.analyserNode = null;
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
  }
}
