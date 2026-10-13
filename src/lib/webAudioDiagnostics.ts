/**
 * WEB AUDIO API LIFECYCLE & MICROPHONE DIAGNOSTIC ENGINE (NEXUS AI)
 * 
 * Specifically monitors:
 * 1. AudioContext lifecycle (uninitialized -> suspended -> running -> closed -> interrupted)
 * 2. Autoplay policy blockades & silent suspended state detection with one-click recovery
 * 3. MediaStream audio tracks state (live vs ended, hardware mute detection via track.muted)
 * 4. AnalyserNode live signal vs silent stream watchdog (detects muted mics transmitting zero data)
 * 5. Diagnostic event timeline logging with exportable debug report
 */

export type AudioContextLifecycleState =
  | 'uninitialized'
  | 'suspended'
  | 'running'
  | 'closed'
  | 'interrupted'
  | 'error';

export interface WebAudioTrackDiagnostics {
  id: string;
  label: string;
  readyState: 'live' | 'ended';
  enabled: boolean;
  muted: boolean;
  channelCount?: number;
  sampleRate?: number;
}

export interface WebAudioLogEntry {
  id: string;
  timestamp: number;
  level: 'info' | 'warn' | 'error' | 'success';
  category: 'context' | 'stream' | 'track' | 'analyser' | 'watchdog';
  message: string;
  details?: Record<string, unknown>;
}

export interface WebAudioDiagnosticSnapshot {
  timestamp: number;
  isSecureContext: boolean;
  audioContextState: AudioContextLifecycleState;
  sampleRate: number | null;
  baseLatencyMs: number | null;
  outputLatencyMs: number | null;
  hasMediaStream: boolean;
  tracks: WebAudioTrackDiagnostics[];
  hasAnalyserNode: boolean;
  fftSize: number | null;
  currentAudioLevel: number; // 0.0 to 1.0
  peakLevel: number;
  silenceDetected: boolean;
  silentDurationSec: number;
  issues: string[];
  recommendations: string[];
}

export type DiagnosticEventListener = (snapshot: WebAudioDiagnosticSnapshot, latestLog?: WebAudioLogEntry) => void;

export class WebAudioLifecycleMonitor {
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private analyserNode: AnalyserNode | null = null;
  private logs: WebAudioLogEntry[] = [];
  private listeners: Set<DiagnosticEventListener> = new Set();
  
  // Watchdog metrics
  private currentAudioLevel: number = 0;
  private peakLevel: number = 0;
  private silenceDetected: boolean = false;
  private silentStartTimestamp: number | null = null;
  private silentDurationSec: number = 0;
  private isMonitoringActive: boolean = false;
  private watchdogIntervalId: number | null = null;

  // Track cleanup handlers
  private trackCleanupFns: Array<() => void> = [];
  private contextStateChangeHandler: (() => void) | null = null;

  constructor() {
    this.addLog('info', 'context', 'Initialisation du moniteur de cycle de vie Web Audio API.');
  }

  public subscribe(listener: DiagnosticEventListener): () => void {
    this.listeners.add(listener);
    // Immediate notification of current state
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(latestLog?: WebAudioLogEntry) {
    const snapshot = this.getSnapshot();
    this.listeners.forEach((listener) => {
      try {
        listener(snapshot, latestLog);
      } catch (err) {
        console.warn('[WebAudioLifecycleMonitor] Listener notification error:', err);
      }
    });
  }

  public addLog(
    level: WebAudioLogEntry['level'],
    category: WebAudioLogEntry['category'],
    message: string,
    details?: Record<string, unknown>
  ): WebAudioLogEntry {
    const entry: WebAudioLogEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      level,
      category,
      message,
      details,
    };
    this.logs.unshift(entry);
    if (this.logs.length > 80) {
      this.logs.pop();
    }
    this.notify(entry);
    return entry;
  }

  public getLogs(): WebAudioLogEntry[] {
    return [...this.logs];
  }

  public clearLogs() {
    this.logs = [];
    this.addLog('info', 'context', 'Journal de diagnostic réinitialisé.');
  }

  /**
   * Attach an AudioContext to monitor lifecycle transitions
   */
  public attachAudioContext(ctx: AudioContext | null) {
    if (this.audioContext === ctx) return;

    if (this.audioContext && this.contextStateChangeHandler) {
      try {
        this.audioContext.removeEventListener('statechange', this.contextStateChangeHandler);
      } catch {}
      this.contextStateChangeHandler = null;
    }

    this.audioContext = ctx;

    if (!ctx) {
      this.addLog('info', 'context', 'AudioContext détaché ou inexistant.');
      return;
    }

    const state = ctx.state as AudioContextLifecycleState;
    this.addLog(
      state === 'running' ? 'success' : state === 'suspended' ? 'warn' : 'info',
      'context',
      `AudioContext rattaché : état initial "${state}" (${ctx.sampleRate} Hz).`,
      {
        sampleRate: ctx.sampleRate,
        state: ctx.state,
        baseLatency: ctx.baseLatency,
      }
    );

    if (state === 'suspended') {
      this.addLog(
        'warn',
        'context',
        '⚠️ AudioContext en état SUSPENDU : la politique du navigateur bloque la lecture automatique. Une reprise explicite est nécessaire.'
      );
    }

    this.contextStateChangeHandler = () => {
      if (!this.audioContext) return;
      const newState = this.audioContext.state as AudioContextLifecycleState;
      this.addLog(
        newState === 'running' ? 'success' : newState === 'suspended' ? 'warn' : 'error',
        'context',
        `Changement d'état AudioContext -> "${newState}".`,
        { state: newState }
      );
    };

    try {
      this.audioContext.addEventListener('statechange', this.contextStateChangeHandler);
    } catch {}

    this.notify();
  }

  /**
   * Attach a MediaStream to monitor track states and hardware mute
   */
  public attachMediaStream(stream: MediaStream | null) {
    if (this.mediaStream === stream) return;

    // Clean up previous listeners
    this.trackCleanupFns.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
    this.trackCleanupFns = [];
    this.mediaStream = stream;

    if (!stream) {
      this.addLog('info', 'stream', 'MediaStream détaché ou inactif.');
      this.stopWatchdog();
      return;
    }

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      this.addLog('error', 'stream', 'MediaStream sans aucune piste audio valide.');
      return;
    }

    audioTracks.forEach((track, index) => {
      const label = track.label || `Microphone #${index + 1}`;
      this.addLog('info', 'track', `Piste audio détectée : "${label}" [État: ${track.readyState}, Mute: ${track.muted}].`, {
        id: track.id,
        label,
        enabled: track.enabled,
        muted: track.muted,
        readyState: track.readyState,
      });

      if (track.muted) {
        this.addLog(
          'warn',
          'track',
          `⚠️ La piste "${label}" est déclarée MUETTE par le système d'exploitation ou le commutateur matériel.`
        );
      }

      const onMute = () => {
        this.addLog('error', 'track', `Piste "${label}" passée en sourdine (Muted par le hardware ou l'OS).`);
      };
      const onUnmute = () => {
        this.addLog('success', 'track', `Piste "${label}" réactivée (Unmuted).`);
      };
      const onEnded = () => {
        this.addLog('warn', 'track', `Piste "${label}" s'est terminée (Ended).`);
      };

      track.addEventListener('mute', onMute);
      track.addEventListener('unmute', onUnmute);
      track.addEventListener('ended', onEnded);

      this.trackCleanupFns.push(() => {
        track.removeEventListener('mute', onMute);
        track.removeEventListener('unmute', onUnmute);
        track.removeEventListener('ended', onEnded);
      });
    });

    this.startWatchdog();
    this.notify();
  }

  /**
   * Attach an AnalyserNode
   */
  public attachAnalyserNode(node: AnalyserNode | null) {
    this.analyserNode = node;
    if (node) {
      this.addLog('info', 'analyser', `AnalyserNode rattaché (FFT: ${node.fftSize}, Lissage: ${node.smoothingTimeConstant}).`);
    }
    this.notify();
  }

  /**
   * Update live audio metrics and trigger silent failure watchdog
   */
  public updateSignalMetrics(level: number) {
    const clampedLevel = Math.min(1.0, Math.max(0.0, level));
    this.currentAudioLevel = clampedLevel;
    if (clampedLevel > this.peakLevel) {
      this.peakLevel = clampedLevel;
    } else {
      this.peakLevel = Math.max(0, this.peakLevel * 0.98); // Slow peak decay
    }

    // Silence detection watchdog
    const now = Date.now();
    const isVerySilent = clampedLevel < 0.005;

    if (this.mediaStream && this.isMonitoringActive) {
      if (isVerySilent) {
        if (!this.silentStartTimestamp) {
          this.silentStartTimestamp = now;
        }
        this.silentDurationSec = Math.round((now - this.silentStartTimestamp) / 1000);

        // If silence persists for >= 3 seconds while stream is active, flag warning
        if (this.silentDurationSec >= 3 && !this.silenceDetected) {
          this.silenceDetected = true;
          this.addLog(
            'warn',
            'watchdog',
            '⚠️ Flux audio actif mais niveau sonore nul (> 3s). Risque de sourdine matérielle ou de mauvais périphérique sélectionné.'
          );
        }
      } else {
        if (this.silenceDetected) {
          this.silenceDetected = false;
          this.addLog('success', 'watchdog', `Signal audio détecté avec succès (${Math.round(clampedLevel * 100)}%).`);
        }
        this.silentStartTimestamp = null;
        this.silentDurationSec = 0;
      }
    } else {
      this.silentStartTimestamp = null;
      this.silentDurationSec = 0;
      this.silenceDetected = false;
    }
  }

  private startWatchdog() {
    this.isMonitoringActive = true;
    if (typeof window !== 'undefined' && !this.watchdogIntervalId) {
      this.watchdogIntervalId = window.setInterval(() => {
        this.notify();
      }, 1000);
    }
  }

  private stopWatchdog() {
    this.isMonitoringActive = false;
    if (this.watchdogIntervalId) {
      clearInterval(this.watchdogIntervalId);
      this.watchdogIntervalId = null;
    }
    this.currentAudioLevel = 0;
    this.silenceDetected = false;
    this.silentStartTimestamp = null;
    this.silentDurationSec = 0;
  }

  /**
   * Action: Force resume AudioContext (Autoplay Policy Recovery)
   */
  public async resumeAudioContext(): Promise<boolean> {
    if (!this.audioContext) {
      this.addLog('error', 'context', 'Impossible de reprendre : aucun AudioContext actif.');
      return false;
    }

    try {
      this.addLog('info', 'context', 'Tentative de reprise AudioContext.resume()...');
      await this.audioContext.resume();
      const state = this.audioContext.state;
      if (state === 'running') {
        this.addLog('success', 'context', 'AudioContext relancé avec succès (État: running).');
        this.notify();
        return true;
      } else {
        this.addLog('warn', 'context', `AudioContext après reprise : état "${state}".`);
        return false;
      }
    } catch (err: any) {
      this.addLog('error', 'context', `Échec de AudioContext.resume() : ${err?.message || err}`);
      return false;
    }
  }

  /**
   * Self-test microphone capture directly (3-second diagnostic test)
   */
  public async runDirectMicrophoneProbe(): Promise<{
    success: boolean;
    audioDetected: boolean;
    peakLevel: number;
    error?: string;
  }> {
    this.addLog('info', 'stream', 'Démarrage du test direct de diagnostic micro (sonde 2.5s)...');

    const hasMediaDevices = typeof navigator !== 'undefined' && Boolean(navigator?.mediaDevices?.getUserMedia);
    if (!hasMediaDevices) {
      const err = "navigator.mediaDevices.getUserMedia indisponible dans ce contexte.";
      this.addLog('error', 'stream', err);
      return { success: false, audioDetected: false, peakLevel: 0, error: err };
    }

    let probeStream: MediaStream | null = null;
    let probeContext: AudioContext | null = null;

    try {
      probeStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      probeContext = new AudioCtx();
      if (probeContext.state === 'suspended') {
        await probeContext.resume();
      }

      const source = probeContext.createMediaStreamSource(probeStream);
      const analyser = probeContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      let highestPeak = 0;

      // Probe audio for 2.5 seconds
      const startTime = Date.now();
      await new Promise<void>((resolve) => {
        const interval = setInterval(() => {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            sum += data[i];
          }
          const avg = sum / data.length;
          const level = Math.min(1, avg / 128);
          if (level > highestPeak) highestPeak = level;

          if (Date.now() - startTime > 2500) {
            clearInterval(interval);
            resolve();
          }
        }, 50);
      });

      const audioDetected = highestPeak > 0.02;
      this.addLog(
        audioDetected ? 'success' : 'warn',
        'stream',
        `Test micro terminé : ${
          audioDetected
            ? `Signal capté avec succès (Pic : ${Math.round(highestPeak * 100)}%)`
            : `Aucun son détecté (Pic : ${Math.round(highestPeak * 100)}%). Vérifiez le volume ou la sourdine.`
        }`
      );

      return {
        success: true,
        audioDetected,
        peakLevel: highestPeak,
      };
    } catch (err: any) {
      const errMsg = err?.message || 'Erreur lors de la capture test';
      this.addLog('error', 'stream', `Échec du test direct micro : ${errMsg}`);
      return { success: false, audioDetected: false, peakLevel: 0, error: errMsg };
    } finally {
      if (probeStream) {
        probeStream.getTracks().forEach((t) => t.stop());
      }
      if (probeContext && probeContext.state !== 'closed') {
        try {
          probeContext.close().catch(() => {});
        } catch {}
      }
    }
  }

  /**
   * Compile a full structured diagnostic snapshot
   */
  public getSnapshot(): WebAudioDiagnosticSnapshot {
    const isSecureContext = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;
    const ctxState: AudioContextLifecycleState = this.audioContext
      ? (this.audioContext.state as AudioContextLifecycleState)
      : 'uninitialized';

    const tracks: WebAudioTrackDiagnostics[] = [];
    if (this.mediaStream) {
      this.mediaStream.getAudioTracks().forEach((t) => {
        tracks.push({
          id: t.id,
          label: t.label || 'Microphone Audio',
          readyState: t.readyState,
          enabled: t.enabled,
          muted: t.muted,
        });
      });
    }

    const issues: string[] = [];
    const recommendations: string[] = [];

    if (!isSecureContext && typeof window !== 'undefined' && window.location.hostname !== 'localhost') {
      issues.push("Contexte non sécurisé (HTTPS manquant) : l'accès au microphone est bloqué par le navigateur.");
      recommendations.push("Utilisez une connexion HTTPS sécurisée.");
    }

    if (ctxState === 'suspended') {
      issues.push("AudioContext suspendu : la politique de lecture automatique du navigateur bloque le flux audio.");
      recommendations.push("Cliquez sur 'Débloquer AudioContext' ou appuyez sur l'Orbe pour déclencher un geste utilisateur.");
    }

    if (tracks.some((t) => t.muted)) {
      issues.push("Une ou plusieurs pistes microphone sont MUETTES (hardware switch ou sourdine système activée).");
      recommendations.push("Vérifiez le bouton physique de sourdine sur votre casque/micro ou les paramètres sonores de l'OS.");
    }

    if (tracks.some((t) => t.readyState === 'ended')) {
      issues.push("La piste audio s'est arrêtée inopinément (readyState: ended).");
      recommendations.push("Relancez l'enregistrement pour réacquérir un nouveau flux MediaStream.");
    }

    if (this.silenceDetected) {
      issues.push(`Silence prolongé détecté (${this.silentDurationSec}s) alors que l'enregistrement est en cours.`);
      recommendations.push("Rapprochez-vous du micro, augmentez le gain d'entrée ou vérifiez le bon microphone sélectionné.");
    }

    return {
      timestamp: Date.now(),
      isSecureContext,
      audioContextState: ctxState,
      sampleRate: this.audioContext ? this.audioContext.sampleRate : null,
      baseLatencyMs: this.audioContext ? Math.round((this.audioContext.baseLatency || 0) * 1000) : null,
      outputLatencyMs: this.audioContext && 'outputLatency' in this.audioContext
        ? Math.round(((this.audioContext as any).outputLatency || 0) * 1000)
        : null,
      hasMediaStream: Boolean(this.mediaStream),
      tracks,
      hasAnalyserNode: Boolean(this.analyserNode),
      fftSize: this.analyserNode ? this.analyserNode.fftSize : null,
      currentAudioLevel: this.currentAudioLevel,
      peakLevel: this.peakLevel,
      silenceDetected: this.silenceDetected,
      silentDurationSec: this.silentDurationSec,
      issues,
      recommendations,
    };
  }

  /**
   * Export complete debug report formatted for copying or support
   */
  public generateExportReport(): string {
    const snapshot = this.getSnapshot();
    const report = {
      app: 'NEXUS AI — Web Audio Lifecycle Diagnostic',
      date: new Date().toISOString(),
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown',
      snapshot,
      recentLogs: this.logs.slice(0, 40),
    };
    return JSON.stringify(report, null, 2);
  }

  public destroy() {
    this.stopWatchdog();
    this.trackCleanupFns.forEach((fn) => fn());
    this.trackCleanupFns = [];
    if (this.audioContext && this.contextStateChangeHandler) {
      try {
        this.audioContext.removeEventListener('statechange', this.contextStateChangeHandler);
      } catch {}
      this.contextStateChangeHandler = null;
    }
    this.listeners.clear();
    this.audioContext = null;
    this.mediaStream = null;
    this.analyserNode = null;
  }
}
