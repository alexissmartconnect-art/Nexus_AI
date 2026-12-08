/**
 * Synthèse vocale Gemini EN FLUX : le client reçoit l'audio dès les premiers morceaux (~0,3 s) au lieu d'attendre
 * toute la phrase (~1,7 s mesuré pour une phrase de 35 caractères avec `generateContent`).
 *
 * Format de réponse (NDJSON, une ligne JSON par morceau) :
 *   {"a":"<PCM 16 bits base64>","m":"audio/l16; rate=24000; channels=1"}   (m : seulement sur la 1re ligne)
 *   {"d":1}                                                                  (fin normale)
 *   {"e":"<code>"}                                                           (erreur APRÈS le début : audio tronqué)
 * Une erreur AVANT le 1er morceau n'écrit rien : l'appelant retombe sur le chemin JSON (réessai, voix Edge gratuite).
 */
import { TtsError, toTtsError, GEMINI_TTS_MODEL } from './tts';

export interface TtsStreamDeps {
  /** Ouvre le flux Gemini (generateContentStream). */
  generateStream: (model: string, signal: AbortSignal) => Promise<AsyncIterable<any>>;
  /** Appelé UNE fois, juste avant la 1re écriture (en-têtes HTTP). */
  start: () => void;
  write: (line: string) => void;
  end: () => void;
  /** Délai pour obtenir le 1er morceau audio (phrase courte : 10 s). */
  firstChunkTimeoutMs?: number;
  /** Fermeture de la connexion par le client (Stop) : on abandonne le flux Google. */
  signal?: AbortSignal;
}

/** Extrait les morceaux audio (base64 + mime) d'un morceau de réponse Gemini. */
export function audioPartsOf(chunk: any): Array<{ data: string; mime?: string }> {
  const parts = chunk?.candidates?.[0]?.content?.parts ?? [];
  const out: Array<{ data: string; mime?: string }> = [];
  for (const p of parts) {
    const d = p?.inlineData?.data;
    if (typeof d === 'string' && d) out.push({ data: d, mime: typeof p.inlineData.mimeType === 'string' ? p.inlineData.mimeType : undefined });
  }
  return out;
}

/** Retourne 'streamed' si le flux a démarré (réponse prise en charge) ; LÈVE une TtsError si rien n'a été écrit. */
export async function streamGeminiTts(deps: TtsStreamDeps): Promise<'streamed'> {
  const controller = new AbortController();
  const onClientGone = () => controller.abort();
  deps.signal?.addEventListener('abort', onClientGone, { once: true });
  if (deps.signal?.aborted) controller.abort();
  const timeoutMs = deps.firstChunkTimeoutMs ?? 10_000;
  let started = false;
  let mime: string | undefined;
  const timer = setTimeout(() => { if (!started) controller.abort(); }, timeoutMs);
  try {
    const stream = await Promise.race([
      deps.generateStream(GEMINI_TTS_MODEL, controller.signal),
      new Promise<never>((_, rej) => controller.signal.addEventListener('abort', () => rej(new Error('délai dépassé')), { once: true })),
    ]);
    const iterator = stream[Symbol.asyncIterator]();
    for (;;) {
      const next = await Promise.race([
        iterator.next(),
        new Promise<never>((_, rej) => controller.signal.addEventListener('abort', () => rej(new Error(started ? 'abandonné' : 'délai dépassé')), { once: true })),
      ]);
      if (next.done) break;
      for (const part of audioPartsOf(next.value)) {
        if (!started) {
          started = true;
          clearTimeout(timer);
          mime = part.mime;
          deps.start();
        }
        deps.write(JSON.stringify(mime !== undefined ? { a: part.data, m: mime } : { a: part.data }));
        mime = undefined;
      }
    }
    if (!started) throw new TtsError(502, 'TTS_EMPTY', `Le modèle ${GEMINI_TTS_MODEL} n'a renvoyé aucun audio.`);
    deps.write(JSON.stringify({ d: 1 }));
    deps.end();
    return 'streamed';
  } catch (err) {
    if (!started) throw toTtsError(err); // rien d'écrit : l'appelant peut retomber sur le chemin JSON
    // Après le début : on ne peut plus changer de code HTTP. Le client garde l'audio reçu et sait qu'il est tronqué.
    try { deps.write(JSON.stringify({ e: toTtsError(err).code })); } catch {}
    try { deps.end(); } catch {}
    controller.abort(); // libère le flux Google
    return 'streamed';
  } finally {
    clearTimeout(timer);
    deps.signal?.removeEventListener('abort', onClientGone);
  }
}
