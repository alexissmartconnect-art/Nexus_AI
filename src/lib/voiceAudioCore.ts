/**
 * Briques PURES (sans DOM ni Web Audio) de la chaîne vocale de l'ORB.
 * Toutes sont testées dans tests/voiceAudioCore.test.ts.
 *
 * Elles corrigent les causes des « craquements / grésillements » entre les réponses :
 *  - PCM 16 bits décodé sans garde d'alignement (octet impair → exception → chunk perdu ou claquement),
 *  - en-tête WAV ("RIFF") lu comme des échantillons PCM (burst de bruit en début de phrase),
 *  - début/fin de buffer à amplitude non nulle (clic à chaque raccord de phrase),
 *  - silences/bruit de queue ajoutés par le TTS (trou avant chaque phrase = latence perçue),
 *  - micro 44,1/48 kHz étiqueté « 16 kHz » (Live) → voix déformée, donc réponses hors-sujet/lentes,
 *  - ordonnancement des chunks Live sans amorce → sous-alimentation (trous) → claquements.
 */

export const TTS_PCM_RATE = 24_000;
export const MIC_PCM_RATE = 16_000;
/** Rampes anti-clic : 5–10 ms suffisent à supprimer le clic sans altérer la diction. */
export const FADE_IN_MS = 6;
/** 25 ms en sortie : la fin de phrase du TTS s'arrête souvent sur une consonne forte ; 10 ms laissaient un « tic ». */
export const FADE_OUT_MS = 25;

// ---------------------------------------------------------------------------
// Décodage PCM 16 bits
// ---------------------------------------------------------------------------

/** Extrait la fréquence d'échantillonnage d'un type MIME `audio/L16;codec=pcm;rate=24000`. */
export function parsePcmMimeRate(mime: string | undefined | null, fallback = TTS_PCM_RATE): number {
  const m = /rate\s*=\s*(\d{4,6})/i.exec(String(mime ?? ''));
  const rate = m ? Number(m[1]) : NaN;
  return Number.isFinite(rate) && rate >= 8_000 && rate <= 96_000 ? rate : fallback;
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Vrai si les octets commencent par un en-tête WAV RIFF/WAVE. */
export function hasWavHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 44 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && // RIFF
    bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45 // WAVE
  );
}

export interface PcmDecodeResult {
  samples: Float32Array;
  /** Octet orphelin (longueur impaire) à préfixer au chunk suivant d'un flux continu. */
  carry: number | null;
}

/**
 * Décode du PCM 16 bits little-endian en Float32 [-1, 1].
 * - ne lève JAMAIS sur une longueur impaire (l'ancien `new Int16Array(buffer)` levait RangeError) ;
 * - saute l'en-tête WAV s'il est présent ;
 * - `carry` : octet restant d'un chunk précédent (flux Live) pour garder l'alignement 16 bits.
 */
export function pcm16ToFloat32(input: Uint8Array, carry: number | null = null): PcmDecodeResult {
  let bytes = input;
  if (carry === null && hasWavHeader(bytes)) bytes = bytes.subarray(44);
  if (carry !== null) {
    const merged = new Uint8Array(bytes.length + 1);
    merged[0] = carry;
    merged.set(bytes, 1);
    bytes = merged;
  }
  const count = bytes.length >> 1;
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = toSigned(bytes[2 * i] | (bytes[2 * i + 1] << 8)) / 32768;
  }
  return { samples: out, carry: bytes.length & 1 ? bytes[bytes.length - 1] : null };
}

function toSigned(v: number): number {
  return v & 0x8000 ? v - 0x10000 : v;
}

/**
 * Contexte de lecture TTS à la cadence native du périphérique (AUCUNE option sampleRate).
 * Forcer `{ sampleRate: 24000 }` fait rééchantillonner tout le flux de sortie en continu par l'OS
 * (Chrome/WASAPI) : grésillement bref entre les mots, masqué pendant la voix. Le buffer 24 kHz est
 * rééchantillonné une seule fois, proprement, par le navigateur.
 */
export function createTtsPlaybackContext<T>(Ctor: new (options?: AudioContextOptions) => T): T {
  return new Ctor();
}

// ---------------------------------------------------------------------------
// Rampes, découpe des silences
// ---------------------------------------------------------------------------

/** Rampe linéaire entrée/sortie appliquée EN PLACE (chaque phrase TTS est un énoncé autonome). */
export function applyEdgeFades(
  samples: Float32Array,
  sampleRate: number,
  fadeInMs = FADE_IN_MS,
  fadeOutMs = FADE_OUT_MS
): Float32Array {
  const n = samples.length;
  if (n === 0) return samples;
  const inLen = Math.min(Math.floor((fadeInMs / 1000) * sampleRate), Math.floor(n / 2));
  const outLen = Math.min(Math.floor((fadeOutMs / 1000) * sampleRate), Math.floor(n / 2));
  for (let i = 0; i < inLen; i++) samples[i] *= i / inLen;
  for (let i = 0; i < outLen; i++) samples[n - 1 - i] *= i / outLen;
  return samples;
}

/**
 * Retire le silence / souffle bas niveau en tête et en queue (le TTS en ajoute souvent 200–500 ms :
 * c'est un « trou » audible avant chaque phrase, donc de la latence perçue), en gardant `keepMs` de marge.
 * Ne touche jamais à l'intérieur de la phrase. Renvoie une vue (pas de copie).
 */
export function trimSilence(
  samples: Float32Array,
  sampleRate: number,
  threshold = 0.012,
  keepMs = 30
): Float32Array {
  const n = samples.length;
  if (n === 0) return samples;
  let start = 0;
  while (start < n && Math.abs(samples[start]) < threshold) start++;
  if (start === n) return samples.subarray(0, Math.min(n, Math.floor(0.05 * sampleRate))); // tout silence : 50 ms max
  let end = n - 1;
  while (end > start && Math.abs(samples[end]) < threshold) end--;
  const keep = Math.floor((keepMs / 1000) * sampleRate);
  return samples.subarray(Math.max(0, start - keep), Math.min(n, end + 1 + keep));
}

/** Pipeline complet d'une phrase TTS : décodage sûr → découpe → rampes. */
export function prepareUtterance(
  bytes: Uint8Array,
  sampleRate = TTS_PCM_RATE,
  textLength?: number
): { samples: Float32Array; sampleRate: number } {
  const { samples } = pcm16ToFloat32(bytes);
  return { samples: prepareSamples(samples, sampleRate, textLength), sampleRate };
}

/** Même pipeline que `prepareUtterance`, sur des échantillons déjà décodés. */
export function prepareSamples(samples: Float32Array, sampleRate = TTS_PCM_RATE, textLength?: number): Float32Array {
  const capped = typeof textLength === 'number' ? capUtteranceDuration(samples, sampleRate, textLength) : samples;
  const trimmed = trimSilence(stripTrailingArtifact(trimSilence(capped, sampleRate), sampleRate), sampleRate);
  // copie (la vue pointe sur le buffer d'origine) avant modification en place
  const copy = new Float32Array(trimmed);
  gateNoiseFloor(copy, sampleRate);
  return applyEdgeFades(copy, sampleRate);
}

// ---------------------------------------------------------------------------
// TTS EN FLUX : lecture dès les premiers morceaux, sans perdre le nettoyage de fin de phrase
// ---------------------------------------------------------------------------

/** Audio minimal reçu avant de lancer la lecture (≈ 4–5 morceaux Gemini : assez pour ne pas buter). */
export const STREAM_HEAD_SEC = 0.45;
/** Fin gardée en réserve tant que le flux n'est pas terminé : le parasite de queue du TTS (≤ 800 ms) est traité avec elle. */
export const STREAM_HOLD_SEC = 0.8;
/** Plus petit morceau intermédiaire planifié. */
export const STREAM_MIN_PART_SEC = 0.2;
/** On planifie la suite quand il reste moins que cela à jouer (évite un trou, sans avancer trop tôt). */
export const STREAM_LOW_WATER_SEC = 0.3;

export interface StreamPlanInput {
  /** Échantillons reçus au total. */
  received: number;
  /** Échantillons déjà planifiés pour la lecture. */
  scheduled: number;
  /** Le flux est terminé (ou interrompu) : plus rien n'arrivera. */
  done: boolean;
  rate: number;
  /** Audio encore à jouer devant la tête de lecture (s). */
  aheadSec: number;
}
export interface StreamSegmentPlan {
  from: number;
  to: number;
  /** Dernier morceau : la queue est nettoyée (parasite, silence, plafond de durée) et la rampe de sortie appliquée. */
  final: boolean;
}

/**
 * Décide quoi planifier maintenant :
 * 1. rien tant que l'amorce (0,45 s) n'est pas arrivée ;
 * 2. l'amorce part aussitôt, sans attendre la fin de la phrase ;
 * 3. les morceaux suivants partent quand la file se vide, en gardant 0,8 s de réserve pour le nettoyage final ;
 * 4. à la fin du flux, tout le reste part, nettoyé.
 */
export function planStreamSegment(i: StreamPlanInput): StreamSegmentPlan | null {
  const remaining = i.received - i.scheduled;
  if (i.done) return remaining > 0 ? { from: i.scheduled, to: i.received, final: true } : null;
  if (i.scheduled === 0) return i.received >= Math.floor(STREAM_HEAD_SEC * i.rate) ? { from: 0, to: i.received, final: false } : null;
  const available = remaining - Math.floor(STREAM_HOLD_SEC * i.rate);
  if (i.aheadSec <= STREAM_LOW_WATER_SEC && available >= Math.floor(STREAM_MIN_PART_SEC * i.rate)) {
    return { from: i.scheduled, to: i.scheduled + available, final: false };
  }
  return null;
}

/** Retire le silence de TÊTE (l'attente avant la 1re syllabe est de la latence perçue). Renvoie une vue. */
export function trimLeadingSilence(samples: Float32Array, sampleRate: number, threshold = 0.012, keepMs = 30): Float32Array {
  let start = 0;
  while (start < samples.length && Math.abs(samples[start]) < threshold) start++;
  if (start === samples.length) return samples.subarray(0, Math.min(samples.length, Math.floor(0.05 * sampleRate)));
  return samples.subarray(Math.max(0, start - Math.floor((keepMs / 1000) * sampleRate)));
}

/** Retire le silence de QUEUE. Renvoie une vue. */
export function trimTrailingSilence(samples: Float32Array, sampleRate: number, threshold = 0.012, keepMs = 30): Float32Array {
  let end = samples.length - 1;
  while (end > 0 && Math.abs(samples[end]) < threshold) end--;
  return samples.subarray(0, Math.min(samples.length, end + 1 + Math.floor((keepMs / 1000) * sampleRate)));
}

/**
 * Prépare un morceau du flux. `head` : silence de tête retiré + rampe d'entrée ; `middle` : porte de bruit seulement
 * (raccord continu au morceau suivant, aucune rampe) ; `final` : plafond de durée sur TOUTE la phrase, parasite et silence
 * de queue retirés, rampe de sortie ; `only` : phrase entière en un morceau (= `prepareSamples`).
 */
export function prepareStreamSegment(
  samples: Float32Array,
  sampleRate: number,
  kind: 'head' | 'middle' | 'final' | 'only',
  opts: { textLength?: number; scheduledBefore?: number } = {}
): Float32Array {
  if (kind === 'only') return prepareSamples(samples, sampleRate, opts.textLength);
  let part = samples;
  if (kind === 'final' && typeof opts.textLength === 'number') {
    const maxTotal = Math.floor(((opts.textLength * MAX_MS_PER_CHAR + DURATION_MARGIN_MS) / 1000) * sampleRate);
    part = part.subarray(0, Math.max(0, Math.min(part.length, maxTotal - (opts.scheduledBefore ?? 0))));
  }
  if (kind === 'head') part = trimLeadingSilence(part, sampleRate);
  if (kind === 'final') part = trimTrailingSilence(stripTrailingArtifact(part, sampleRate), sampleRate);
  const copy = new Float32Array(part);
  gateNoiseFloor(copy, sampleRate);
  if (kind === 'head') return applyEdgeFades(copy, sampleRate, FADE_IN_MS, 0);
  if (kind === 'final') return applyEdgeFades(copy, sampleRate, 0, FADE_OUT_MS);
  return copy;
}

/** Découpe un flux de texte en lignes complètes (le reste incomplet est gardé pour le prochain morceau). */
export class LineSplitter {
  private rest = '';
  push(text: string): string[] {
    this.rest += text;
    const lines = this.rest.split('\n');
    this.rest = lines.pop() ?? '';
    return lines.filter((l) => l.trim().length > 0);
  }
  flush(): string[] {
    const last = this.rest.trim();
    this.rest = '';
    return last ? [last] : [];
  }
}

/** Accumule du PCM 16 bits en flux : alignement sûr (octet impair reporté), en-tête WAV éventuel sauté (1er morceau). */
export class PcmStreamDecoder {
  private carry: number | null = null;
  private first = true;
  push(bytes: Uint8Array): Float32Array {
    let b = bytes;
    if (this.first) {
      this.first = false;
      if (hasWavHeader(b)) b = b.subarray(44);
    }
    if (this.carry !== null) {
      const merged = new Uint8Array(b.length + 1);
      merged[0] = this.carry;
      merged.set(b, 1);
      b = merged;
      this.carry = null;
    }
    const count = b.length >> 1;
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) out[i] = toSigned(b[2 * i] | (b[2 * i + 1] << 8)) / 32768;
    if (b.length & 1) this.carry = b[b.length - 1];
    return out;
  }
}

// ---------------------------------------------------------------------------
// Queue parasite du TTS (le « son insupportable » en FIN de phrase)
// ---------------------------------------------------------------------------

/** Débit de parole le plus lent plausible (ms par caractère, pauses comprises) + marge fixe. */
export const MAX_MS_PER_CHAR = 110;
export const DURATION_MARGIN_MS = 1_200;

/**
 * Le TTS Gemini génère parfois, APRÈS la phrase, plusieurs secondes de bourdonnement / souffle / voix
 * « hallucinée ». Ce n'est pas du silence (trimSilence le garde). Une phrase de N caractères ne dure
 * jamais plus de N×110 ms + 1,2 s : au-delà, on coupe (la rampe de sortie est appliquée ensuite).
 */
export function capUtteranceDuration(samples: Float32Array, sampleRate: number, textLength: number): Float32Array {
  if (!(textLength > 0)) return samples;
  const max = Math.floor(((textLength * MAX_MS_PER_CHAR + DURATION_MARGIN_MS) / 1000) * sampleRate);
  return samples.length > max ? samples.subarray(0, max) : samples;
}

interface WinStat { rms: number; zcr: number; peak: number }

function windowStats(samples: Float32Array, win: number): WinStat[] {
  const out: WinStat[] = [];
  for (let s = 0; s < samples.length; s += win) {
    const e = Math.min(samples.length, s + win);
    let sum = 0, zc = 0, peak = 0;
    for (let i = s; i < e; i++) {
      const v = samples[i];
      sum += v * v;
      peak = Math.max(peak, Math.abs(v));
      if (i > s && (v >= 0) !== (samples[i - 1] >= 0)) zc++;
    }
    const n = Math.max(1, e - s);
    out.push({ rms: Math.sqrt(sum / n), zcr: zc / n, peak });
  }
  return out;
}

/**
 * Retire un segment final « non vocal » séparé de la voix par une pause : souffle/statique (taux de
 * passage par zéro très élevé), saturation/claquement (crête ≥ 0,98) ou rafale bien plus forte que la voix.
 * Garde-fous : on ne touche qu'aux 800 dernières ms, il faut une pause ≥ 40 ms avant le segment,
 * et un « s » final normal (court, peu fort) reste intact. Renvoie une vue.
 */
export function stripTrailingArtifact(samples: Float32Array, sampleRate: number): Float32Array {
  const win = Math.max(1, Math.floor(0.01 * sampleRate));
  const stats = windowStats(samples, win);
  if (stats.length < 10) return samples;
  const voiced = stats.filter((w) => w.rms >= 0.03).map((w) => w.rms).sort((a, b) => a - b);
  const median = voiced.length ? voiced[Math.floor(voiced.length / 2)] : 0;
  const quiet = (w: WinStat) => w.rms < 0.015;
  const maxTail = Math.ceil(800 / 10);
  // segment final = fenêtres non silencieuses contiguës depuis la fin
  let i = stats.length - 1;
  while (i >= 0 && quiet(stats[i])) i--;
  const tailEnd = i;
  while (i >= 0 && !quiet(stats[i])) i--;
  const tailStart = i + 1;
  const tailLen = tailEnd - tailStart + 1;
  if (tailLen <= 0 || tailLen > maxTail || tailStart === 0) return samples;
  let gap = 0;
  while (i >= 0 && quiet(stats[i])) { gap++; i--; }
  if (gap < 4 || i < 0) return samples; // pas de pause nette : c'est la fin de la phrase elle-même
  const tail = stats.slice(tailStart, tailEnd + 1);
  const avg = (k: keyof WinStat) => tail.reduce((a, w) => a + w[k], 0) / tail.length;
  const noisy = avg('zcr') > 0.3 && tailLen >= 8;
  const clipped = tail.some((w) => w.peak >= 0.98);
  const burst = median > 0 && avg('rms') > median * 2.5;
  if (!noisy && !clipped && !burst) return samples;
  return samples.subarray(0, tailStart * win);
}

// ---------------------------------------------------------------------------
// Porte de bruit douce (expandeur) : le « pshhh » ENTRE les mots
// ---------------------------------------------------------------------------

/** Seuil RMS (≈ -40 dBFS) sous lequel une fenêtre est considérée comme souffle / bruit de fond. */
export const NOISE_GATE_RMS = 0.01;
/** Gain appliqué au souffle (≈ -20 dB) : on atténue, on ne coupe pas (sinon effet « pompage »). */
export const NOISE_GATE_FLOOR = 0.1;

/**
 * Le TTS Gemini (modèles « lite » surtout) laisse un souffle large bande dans chaque micro-pause entre
 * les mots. Masqué pendant la voix, il devient un « pshhh » audible à chaque blanc, amplifié par le
 * traitement de sortie Windows / casques. `trimSilence` ne traitait que la tête et la queue.
 * Ici : enveloppe RMS par fenêtres de 5 ms, maintien 25 ms, attaque 2 ms, relâche 30 ms → les pauses
 * internes sont atténuées de ~20 dB sans toucher la voix ni créer de discontinuité (gain lissé). EN PLACE.
 */
export function gateNoiseFloor(
  samples: Float32Array,
  sampleRate: number,
  threshold = NOISE_GATE_RMS,
  floor = NOISE_GATE_FLOOR
): Float32Array {
  const n = samples.length;
  if (n === 0) return samples;
  const win = Math.max(1, Math.floor(0.005 * sampleRate));
  const holdWins = Math.ceil(25 / 5);
  const windows = Math.ceil(n / win);
  const open = new Uint8Array(windows);
  for (let w = 0; w < windows; w++) {
    let sum = 0;
    const a = w * win;
    const b = Math.min(n, a + win);
    for (let i = a; i < b; i++) sum += samples[i] * samples[i];
    open[w] = Math.sqrt(sum / (b - a)) >= threshold ? 1 : 0;
  }
  // maintien (avant ET après) : les attaques/consonnes faibles en bord de mot restent intactes
  const held = new Uint8Array(windows);
  for (let w = 0; w < windows; w++) {
    if (!open[w]) continue;
    for (let k = Math.max(0, w - holdWins); k <= Math.min(windows - 1, w + holdWins); k++) held[k] = 1;
  }
  const attack = 1 / Math.max(1, 0.002 * sampleRate);
  const release = 1 / Math.max(1, 0.03 * sampleRate);
  let g = held[0] ? 1 : floor;
  for (let i = 0; i < n; i++) {
    const target = held[Math.floor(i / win)] ? 1 : floor;
    if (g < target) g = Math.min(target, g + attack);
    else if (g > target) g = Math.max(target, g - release);
    samples[i] *= g;
  }
  return samples;
}

/** Plus grand saut entre deux échantillons consécutifs (détecteur de clic, utilisé par les tests). */
export function maxSampleJump(samples: Float32Array): number {
  let m = 0;
  for (let i = 1; i < samples.length; i++) m = Math.max(m, Math.abs(samples[i] - samples[i - 1]));
  return m;
}

/**
 * Tête de lecture continue pour enchaîner les phrases sans trou : la phrase suivante démarre
 * exactement à la fin de la précédente si elle est prête à temps, sinon `leadSec` après maintenant.
 */
export function nextSentenceStart(now: number, playhead: number, leadSec = 0.02): number {
  return playhead > now + 0.005 ? playhead : now + leadSec;
}

// ---------------------------------------------------------------------------
// Ordonnancement des chunks audio en flux (Gemini Live)
// ---------------------------------------------------------------------------

/** Avance minimale avant le 1er chunk d'un tour : évite que le 2e arrive après la fin du 1er (trou = claquement). */
export const STREAM_LEAD_SEC = 0.06;

export interface ChunkSchedule {
  startTime: number;
  nextPlayTime: number;
  /** Vrai si ce chunk démarre un nouveau segment (début de tour ou reprise après sous-alimentation). */
  startsSegment: boolean;
}

/**
 * Calcule l'instant de lecture d'un chunk : contigu au précédent (aucun trou, aucun chevauchement)
 * tant que le flux est alimenté ; sinon redémarre avec une amorce `leadSec`.
 */
export function scheduleChunk(
  now: number,
  nextPlayTime: number,
  durationSec: number,
  leadSec = STREAM_LEAD_SEC
): ChunkSchedule {
  const underrun = nextPlayTime <= now + 0.002;
  const startTime = underrun ? now + leadSec : nextPlayTime;
  return { startTime, nextPlayTime: startTime + durationSec, startsSegment: underrun };
}

// ---------------------------------------------------------------------------
// Micro : rééchantillonnage vrai vers 16 kHz + conversion Int16
// ---------------------------------------------------------------------------

/** Réduit `input` (inRate) à 16 kHz par moyenne de fenêtre (anti-repliement simple). */
export function downsampleTo16k(input: Float32Array, inRate: number): Float32Array {
  if (inRate === MIC_PCM_RATE) return input;
  if (inRate < MIC_PCM_RATE) return input; // jamais de sur-échantillonnage : l'appelant doit alors étiqueter inRate
  const ratio = inRate / MIC_PCM_RATE;
  const outLen = Math.floor(input.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const from = Math.floor(i * ratio);
    const to = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = from; j < to; j++) sum += input[j];
    out[i] = to > from ? sum / (to - from) : 0;
  }
  return out;
}

/** Float32 → PCM16 little-endian (écrêtage explicite, pas de débordement). */
export function float32ToPcm16Bytes(input: Float32Array): Uint8Array {
  const out = new Uint8Array(input.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
  }
  return out;
}

/** Fréquence à annoncer pour l'audio micro après `downsampleTo16k` (16000 sauf si le contexte est plus lent). */
export function micOutputRate(inRate: number): number {
  return inRate >= MIC_PCM_RATE ? MIC_PCM_RATE : inRate;
}

// ---------------------------------------------------------------------------
// Disjoncteur TTS : quand Gemini TTS est en quota/panne, on bascule tout de suite
// sur la voix du navigateur au lieu d'attendre 20 s × 2 essais à chaque phrase.
// ---------------------------------------------------------------------------

export class TtsBreaker {
  private openUntil = 0;
  constructor(private readonly now: () => number = () => Date.now()) {}

  /** Statuts « durs » : réessayer tout de suite est inutile. */
  static cooldownFor(status: number): number {
    if (status === 429) return 45_000; // quota : le retry immédiat aggrave
    if (status === 401 || status === 402 || status === 403) return 5 * 60_000; // clé / crédit
    if (status === 400 || status === 404) return 2 * 60_000; // modèle/requête invalide
    if (status >= 500 || status === 0) return 15_000; // panne / timeout
    return 0;
  }

  recordFailure(status: number): void {
    const cd = TtsBreaker.cooldownFor(status);
    if (cd > 0) this.openUntil = Math.max(this.openUntil, this.now() + cd);
  }

  recordSuccess(): void {
    this.openUntil = 0;
  }

  isOpen(): boolean {
    return this.now() < this.openUntil;
  }
}

// ---------------------------------------------------------------------------
// Découpe du texte streamé en « énoncés » : 1re phrase la plus courte possible
// ---------------------------------------------------------------------------

/** Longueur mini d'un fragment pour couper sur une virgule dans le TOUT PREMIER énoncé. */
export const FIRST_CLAUSE_MIN_CHARS = 28;

/**
 * Trouve la fin du prochain énoncé dans `buffer`. Renvoie { end, skip } (coupe à `end`, saute `skip` car. d'espaces)
 * ou null si pas encore assez de texte.
 * - fin de phrase classique (. ! ? \n suivi d'espace ou fin) ;
 * - 1er énoncé : coupe dès une virgule/point-virgule/deux-points après FIRST_CLAUSE_MIN_CHARS → 1er son plus tôt ;
 * - texte long sans ponctuation : coupe sur une pause naturelle après 40 car. (comportement conservé).
 */
export function findSpeechBoundary(
  buffer: string,
  isFirst: boolean
): { end: number; skip: number } | null {
  const sentence = buffer.match(/([.!?\n]+)(\s+|$)/);
  if (sentence && sentence.index !== undefined) {
    return { end: sentence.index + sentence[1].length, skip: sentence[0].length - sentence[1].length };
  }
  if (isFirst && buffer.length > FIRST_CLAUSE_MIN_CHARS) {
    const clause = buffer.slice(FIRST_CLAUSE_MIN_CHARS - 4).match(/([,;:—])(\s+)/);
    if (clause && clause.index !== undefined) {
      return { end: FIRST_CLAUSE_MIN_CHARS - 4 + clause.index + 1, skip: clause[2].length };
    }
  }
  if (buffer.length > 80) {
    const pause = buffer.slice(40).match(/([,;:\-—])(\s+)/);
    if (pause && pause.index !== undefined) {
      return { end: 40 + pause.index + 1, skip: pause[2].length };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Chrono par étape (console uniquement, aucune donnée personnelle)
// ---------------------------------------------------------------------------

export class VoiceStageTimer {
  private t0: number;
  private marks: Array<[string, number]> = [];
  constructor(private readonly nowFn: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
    this.t0 = this.nowFn();
  }
  mark(stage: string): void {
    if (this.marks.some(([s]) => s === stage)) return; // une seule fois par étape
    this.marks.push([stage, Math.round(this.nowFn() - this.t0)]);
  }
  /** Durée mesurée ailleurs (ex. STT avant le début du minuteur). */
  record(stage: string, ms: number | null | undefined): void {
    if (typeof ms === 'number' && Number.isFinite(ms) && !this.marks.some(([s]) => s === stage)) this.marks.push([stage, Math.round(ms)]);
  }
  summary(): Record<string, number> {
    return Object.fromEntries(this.marks);
  }
  log(label = 'voice-latency'): void {
    if (this.marks.length) console.info(`[${label}]`, this.summary());
  }
}

// ---------------------------------------------------------------------------
// Garde micro pendant que le modèle parle (Live) : coupe l'écho résiduel, laisse passer une vraie interruption
// ---------------------------------------------------------------------------

export const MIC_GATE_RMS = 0.02;

export function frameRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

/**
 * Pendant que le modèle parle, une trame micro plus faible que `threshold` est considérée comme de l'écho
 * du haut-parleur (l'AEC navigateur laisse un résidu) : on l'envoie en silence numérique pour ne pas
 * déclencher une fausse interruption. Une voix réelle (au-dessus du seuil) passe : le barge-in reste possible.
 */
export function gateMicFrame(samples: Float32Array, modelSpeaking: boolean, threshold = MIC_GATE_RMS): Float32Array {
  if (!modelSpeaking) return samples;
  return frameRms(samples) >= threshold ? samples : new Float32Array(samples.length);
}
