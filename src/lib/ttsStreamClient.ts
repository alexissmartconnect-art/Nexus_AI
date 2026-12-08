/**
 * Réception du TTS en flux (NDJSON, voir server/ai/ttsStream.ts) : accumule les échantillons au fil de l'eau et
 * réveille la lecture. Aucun accès DOM/Web Audio : testé dans tests/ttsStreamClient.test.ts.
 */
import { LineSplitter, PcmStreamDecoder, base64ToBytes, parsePcmMimeRate, TTS_PCM_RATE } from './voiceAudioCore';

export class TtsStreamFetch {
  rate = TTS_PCM_RATE;
  /** Total d'échantillons reçus. */
  samples = 0;
  /** Flux terminé (normalement, par erreur ou abandon). */
  done = false;
  /** Terminé SANS marque de fin normale : audio éventuellement tronqué. */
  truncated = false;
  failed = false;
  /** Réponse JSON complète (serveur sans flux, repli voix Edge) : déjà décodée par l'appelant. */
  whole: AudioBuffer | null = null;
  firstChunkAt: number | null = null;
  private pieces: Float32Array[] = [];
  private waiters = new Set<() => void>();

  push(piece: Float32Array): void {
    if (piece.length === 0) return;
    if (this.firstChunkAt === null) this.firstChunkAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.pieces.push(piece);
    this.samples += piece.length;
    this.wake();
  }

  finish(opts: { truncated?: boolean; failed?: boolean } = {}): void {
    if (this.done) return;
    this.done = true;
    this.truncated = Boolean(opts.truncated);
    this.failed = Boolean(opts.failed);
    this.wake();
  }

  /** Échantillons [from, to) (copie contiguë). */
  slice(from: number, to: number): Float32Array {
    const out = new Float32Array(Math.max(0, Math.min(to, this.samples) - from));
    let pos = 0;
    let written = 0;
    for (const p of this.pieces) {
      const end = pos + p.length;
      if (end > from && pos < to && written < out.length) {
        const a = Math.max(from, pos) - pos;
        const b = Math.min(to, end) - pos;
        out.set(p.subarray(a, b), written);
        written += b - a;
      }
      pos = end;
      if (pos >= to) break;
    }
    return out;
  }

  /** Attend un nouveau morceau, la fin du flux, ou `timeoutMs`. */
  waitForChange(timeoutMs: number): Promise<void> {
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.waiters.delete(finish);
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      this.waiters.add(finish);
    });
  }

  private wake(): void {
    for (const w of [...this.waiters]) w();
  }
}

/** Lit une réponse NDJSON (corps en flux) dans `into`. Ne lève jamais : toute fin est signalée par `into.finish`. */
export async function readTtsNdjson(body: ReadableStream<Uint8Array>, into: TtsStreamFetch): Promise<void> {
  const reader = body.getReader();
  const text = new TextDecoder();
  const lines = new LineSplitter();
  const pcm = new PcmStreamDecoder();
  let normalEnd = false;
  let errorLine = false;
  const handle = (line: string) => {
    let msg: { a?: string; m?: string; d?: number; e?: string };
    try { msg = JSON.parse(line); } catch { return; }
    if (typeof msg.a === 'string') {
      if (msg.m && into.samples === 0) into.rate = parsePcmMimeRate(msg.m, TTS_PCM_RATE);
      into.push(pcm.push(base64ToBytes(msg.a)));
    } else if (msg.d) normalEnd = true;
    else if (typeof msg.e === 'string') errorLine = true;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const l of lines.push(text.decode(value, { stream: true }))) handle(l);
    }
    for (const l of lines.flush()) handle(l);
    into.finish({ truncated: !normalEnd || errorLine, failed: into.samples === 0 });
  } catch {
    into.finish({ truncated: true, failed: into.samples === 0 });
  }
}
