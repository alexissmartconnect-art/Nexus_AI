/**
 * Transcription spéculative : on lance la transcription PENDANT la fin du silence de détection (900 ms), pas après.
 * Si la personne reprend la parole, le résultat est jeté (et on retranscrit tout à la fin) : aucune coupure possible,
 * au pire un appel de transcription de trop. Logique pure, testée dans tests/speculativeStt.test.ts.
 */

/** Silence après la dernière voix avant de lancer la transcription en avance (le reste de la fenêtre de 900 ms sert à la masquer). */
export const SPECULATIVE_STT_AFTER_MS = 450;
/** Plafond d'appels spéculatifs par enregistrement (quota / coût si quelqu'un parle avec de longues pauses). */
export const SPECULATIVE_STT_MAX_PER_RECORDING = 3;

interface Entry {
  voiceAt: number;
  promise: Promise<string>;
}

export class SpeculativeTranscription {
  private entry: Entry | null = null;
  private count = 0;

  shouldStart(i: { hasSpeech: boolean; lastVoiceAt: number; now: number; hasAudio: boolean }): boolean {
    if (!i.hasSpeech || !i.hasAudio || i.lastVoiceAt <= 0) return false;
    if (this.count >= SPECULATIVE_STT_MAX_PER_RECORDING) return false;
    if (i.now - i.lastVoiceAt < SPECULATIVE_STT_AFTER_MS) return false;
    return this.entry?.voiceAt !== i.lastVoiceAt;
  }

  start(voiceAt: number, run: () => Promise<string>): void {
    this.count += 1;
    const promise = run();
    promise.catch(() => {}); // l'échec est traité à la reprise (stop) : retranscription normale
    this.entry = { voiceAt, promise };
  }

  /** Le résultat en avance, seulement si AUCUNE voix n'est revenue depuis son départ. */
  take(lastVoiceAt: number): Promise<string> | null {
    return this.entry && this.entry.voiceAt === lastVoiceAt ? this.entry.promise : null;
  }

  reset(): void {
    this.entry = null;
    this.count = 0;
  }
}
