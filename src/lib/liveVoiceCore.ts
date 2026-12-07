/**
 * Briques PURES de la conversation vocale en direct (Gemini Live) — sans DOM ni Web Audio, testées dans
 * tests/liveVoiceCore.test.ts. Le client (liveApiClient.ts) ne fait que brancher ces briques sur le navigateur.
 *
 * Causes corrigées :
 *  - « Nexus se coupe tout seul / se répond à lui-même » : le micro était rouvert dès `turn_complete`, alors que
 *    Gemini envoie l'audio BIEN plus vite que le temps réel (≈ 4 s de voix livrées en < 1 s). Pendant toute la
 *    lecture restante, l'écho du haut-parleur repartait vers Google → fausse interruption. Désormais la garde
 *    suit la LECTURE réelle (horloge de l'AudioContext), pas la génération.
 *  - garde fixe (RMS 0,02) : sur téléphone en haut-parleur, l'écho dépasse souvent ce seuil. Le seuil suit
 *    maintenant le niveau de ce qui est joué, et une interruption exige ~150 ms de voix continue (pas un pic).
 *  - transcriptions : chaque fragment devenait un message séparé ; elles sont regroupées par tour.
 */
import { frameRms, MIC_GATE_RMS } from './voiceAudioCore';

// ---------------------------------------------------------------------------
// Tours de parole : un message utilisateur + un message Nexus par échange
// ---------------------------------------------------------------------------

export interface LiveTurn {
  user: string;
  model: string;
}

function joinFragment(acc: string, frag: string): string {
  return (acc + frag).replace(/\s+/g, ' ');
}

/**
 * Regroupe les fragments de transcription Gemini Live (user puis model) en tours complets.
 * Un tour est validé à `turn_complete`, ou quand l'utilisateur reprend la parole alors qu'une réponse est en cours.
 */
export class LiveTurnAssembler {
  private user = '';
  private model = '';

  addUser(fragment: string): LiveTurn | null {
    // Nouvelle prise de parole après une réponse déjà commencée (interruption) : l'échange précédent est clos.
    const committed = this.model.trim() ? this.complete() : null;
    this.user = joinFragment(this.user, fragment);
    return committed;
  }

  addModel(fragment: string): void {
    this.model = joinFragment(this.model, fragment);
  }

  current(): LiveTurn {
    return { user: this.user.trim(), model: this.model.trim() };
  }

  /** Valide le tour en cours ; null s'il est vide. */
  complete(): LiveTurn | null {
    const turn = this.current();
    this.user = '';
    this.model = '';
    return turn.user || turn.model ? turn : null;
  }

  reset(): void {
    this.user = '';
    this.model = '';
  }
}

// ---------------------------------------------------------------------------
// Horloge de lecture : ce qui est RÉELLEMENT en train d'être joué
// ---------------------------------------------------------------------------

interface ScheduledSpan {
  start: number;
  end: number;
  rms: number;
}

/** Traîne après la fin de lecture : réverbération de la pièce + latence de sortie du navigateur. */
export const PLAYBACK_TAIL_SEC = 0.3;
/** Granularité du niveau joué : la parole est irrégulière, une moyenne par chunk sous-estimait les pointes. */
export const LEVEL_BLOCK_SEC = 0.02;
/** Retard possible entre « planifié » et « capté par le micro » (sortie + entrée audio du téléphone). */
export const ECHO_LATENCY_SEC = 0.25;

/** Découpe un chunk planifié en blocs de 20 ms (niveau RMS de chaque bloc). */
export function blockLevels(samples: Float32Array, sampleRate: number, start: number): ScheduledSpan[] {
  const n = Math.max(1, Math.round(LEVEL_BLOCK_SEC * sampleRate));
  const out: ScheduledSpan[] = [];
  for (let i = 0; i < samples.length; i += n) {
    const block = samples.subarray(i, Math.min(samples.length, i + n));
    let sum = 0;
    for (let j = 0; j < block.length; j++) sum += block[j] * block[j];
    out.push({ start: start + i / sampleRate, end: start + (i + block.length) / sampleRate, rms: Math.sqrt(sum / block.length) });
  }
  return out;
}

export class PlaybackClock {
  private spans: ScheduledSpan[] = [];

  /** Ajoute un chunk planifié (ses échantillons, pour connaître le niveau réel joué à chaque instant). */
  addSamples(start: number, samples: Float32Array, sampleRate: number): void {
    this.spans.push(...blockLevels(samples, sampleRate, start));
    // ~40 s d'historique au plus.
    if (this.spans.length > 2000) this.spans.splice(0, this.spans.length - 2000);
  }

  /** Fin de la dernière portion planifiée (0 si rien). */
  endTime(): number {
    return this.spans.length ? this.spans[this.spans.length - 1].end : 0;
  }

  isPlaying(now: number, tailSec = PLAYBACK_TAIL_SEC): boolean {
    return this.spans.length > 0 && now < this.endTime() + tailSec;
  }

  /**
   * Niveau le plus fort joué entre `from - ECHO_LATENCY_SEC` et `to` : c'est ce que le micro peut entendre en
   * écho pendant la trame [from, to].
   */
  peakLevel(from: number, to: number): number {
    const lo = from - ECHO_LATENCY_SEC;
    let peak = 0;
    for (let i = this.spans.length - 1; i >= 0; i--) {
      const s = this.spans[i];
      if (s.end < lo) break;
      if (s.start <= to && s.end >= lo && s.rms > peak) peak = s.rms;
    }
    return peak;
  }

  clear(): void {
    this.spans = [];
  }
}

// ---------------------------------------------------------------------------
// Garde anti-écho avec interruption possible (barge-in)
// ---------------------------------------------------------------------------

export interface BargeInGateOptions {
  /** Plancher de détection d'une voix réelle pendant que Nexus parle. */
  minRms?: number;
  /** Écho estimé = ratio × niveau joué ; une voix doit dépasser ce niveau. */
  echoRatio?: number;
  /** Durée de voix continue exigée avant de laisser passer (évite qu'un pic d'écho n'interrompe Nexus). */
  holdMs?: number;
}

export interface GateResult {
  /** Trames à envoyer maintenant (silence numérique quand l'écho est retenu). */
  frames: Float32Array[];
  /** Vrai si cette trame a déclenché une interruption volontaire de l'utilisateur. */
  bargeIn: boolean;
}

/**
 * Pendant que Nexus parle, le micro n'est transmis que si l'utilisateur parle vraiment par-dessus.
 * Les trames candidates sont retenues (pas perdues) puis envoyées d'un bloc dès que l'interruption est confirmée,
 * pour que Google entende le début de la phrase.
 */
export class BargeInGate {
  private readonly minRms: number;
  private readonly echoRatio: number;
  private readonly holdMs: number;
  private held: Float32Array[] = [];
  private heldMs = 0;
  private open = false;

  constructor(opts: BargeInGateOptions = {}) {
    this.minRms = opts.minRms ?? MIC_GATE_RMS * 2;
    this.echoRatio = opts.echoRatio ?? 0.6;
    this.holdMs = opts.holdMs ?? 150;
  }

  process(frame: Float32Array, frameMs: number, playback: { playing: boolean; level: number }): GateResult {
    if (!playback.playing) {
      // Nexus se tait : micro transmis tel quel, garde réarmée pour la prochaine réponse.
      const frames = this.held.length ? [...this.held, frame] : [frame];
      this.reset();
      return { frames, bargeIn: false };
    }
    if (this.open) return { frames: [frame], bargeIn: false };
    const threshold = Math.max(this.minRms, this.echoRatio * playback.level);
    if (frameRms(frame) >= threshold) {
      this.held.push(frame);
      this.heldMs += frameMs;
      if (this.heldMs >= this.holdMs) {
        const frames = this.held;
        this.held = [];
        this.heldMs = 0;
        this.open = true;
        return { frames, bargeIn: true };
      }
      return { frames: [], bargeIn: false };
    }
    // Pic isolé ou écho : tout ce qui était retenu part en silence (le flux reste continu pour Google).
    const frames = [...this.held, frame].map((f) => new Float32Array(f.length));
    this.held = [];
    this.heldMs = 0;
    return { frames, bargeIn: false };
  }

  reset(): void {
    this.held = [];
    this.heldMs = 0;
    this.open = false;
  }
}

// ---------------------------------------------------------------------------
// Machine à états de la session vocale en direct
// ---------------------------------------------------------------------------

export type LivePhase = 'idle' | 'connecting' | 'listening' | 'speaking' | 'error';

export type LiveEvent =
  | { type: 'connect' }
  | { type: 'ready' }
  | { type: 'audio_scheduled' }
  | { type: 'playback_drained' }
  | { type: 'interrupted' }
  | { type: 'fail' }
  | { type: 'stop' };

/**
 * Transitions explicites : une seule source de vérité pour l'interface. Toute paire non listée est ignorée
 * (ex. un chunk audio tardif après un Stop ne peut pas rallumer la parole).
 */
export function liveReducer(phase: LivePhase, event: LiveEvent): LivePhase {
  switch (event.type) {
    case 'connect':
      return phase === 'idle' || phase === 'error' ? 'connecting' : phase;
    case 'ready':
      return phase === 'connecting' ? 'listening' : phase;
    case 'audio_scheduled':
      return phase === 'listening' || phase === 'speaking' ? 'speaking' : phase;
    case 'playback_drained':
    case 'interrupted':
      return phase === 'speaking' ? 'listening' : phase;
    case 'fail':
      return phase === 'idle' ? 'idle' : 'error';
    case 'stop':
      return 'idle';
    default:
      return phase;
  }
}
