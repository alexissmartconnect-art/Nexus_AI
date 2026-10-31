/**
 * Synthèse vocale Gemini : un seul modèle (timbre stable). Les erreurs gardent leur vraie cause
 * (clé absente/refusée, crédit, quota, modèle indisponible, délai) avec le bon code HTTP,
 * au lieu d'un 500 générique « Aucune donnée audio… ».
 */
import { classifyProviderBillingError } from '../../src/lib/providerBillingErrors';

export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';

export class TtsError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = 'TtsError';
  }
}

export interface TtsDeps {
  generate: (model: string, signal: AbortSignal) => Promise<any>;
  timeoutMs?: number;
  attempts?: number;
  sleep?: (ms: number) => Promise<void>;
}

export function toTtsError(err: unknown): TtsError {
  if (err instanceof TtsError) return err;
  const raw = String((err as any)?.message ?? err ?? '');
  if ((err as any)?.name === 'AbortError' || /délai|timeout|timed out|abort/i.test(raw)) {
    return new TtsError(504, 'TTS_TIMEOUT', 'La synthèse vocale Gemini a dépassé le délai imparti.');
  }
  if (/réservé aux comptes administrateurs/i.test(raw)) return new TtsError(403, 'ADMIN_KEY_ONLY', raw.slice(0, 300));
  const c = classifyProviderBillingError(err, 'gemini');
  switch (c.kind) {
    case 'missing_key': return new TtsError(400, 'MISSING_API_KEY', c.message);
    case 'auth': return new TtsError(401, 'INVALID_API_KEY', c.message);
    case 'billing_depleted': return new TtsError(402, 'CREDIT_EXHAUSTED', c.message);
    case 'rate_limit': return new TtsError(429, 'RATE_LIMITED', c.message);
    default: {
      if (/404|not found|not supported/i.test(raw)) return new TtsError(502, 'TTS_MODEL_UNAVAILABLE', `Modèle TTS ${GEMINI_TTS_MODEL} indisponible : ${raw.slice(0, 200)}`);
      return new TtsError(c.status >= 400 && c.status < 600 ? c.status : 502, 'TTS_FAILED', raw.slice(0, 300) || 'Échec de la synthèse vocale Gemini.');
    }
  }
}

/** Retourne l'audio base64 ; lève TtsError (cause réelle) sinon. Réessaie une fois sur erreur transitoire seulement. */
export async function runGeminiTts(deps: TtsDeps): Promise<{ audio: string; model: string; mimeType?: string }> {
  const attempts = deps.attempts ?? 2;
  const timeoutMs = deps.timeoutMs ?? 25_000;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let last: TtsError | null = null;
  for (let i = 0; i < attempts; i += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await Promise.race([
        deps.generate(GEMINI_TTS_MODEL, controller.signal),
        new Promise<never>((_, rej) => controller.signal.addEventListener('abort', () => rej(new Error('délai dépassé')))),
      ]);
      const parts = response?.candidates?.[0]?.content?.parts ?? [];
      const audioParts = parts.filter((p: any) => typeof p?.inlineData?.data === 'string' && p.inlineData.data);
      const audioPart = audioParts[0];
      // Plusieurs parties audio possibles : on les concatène (base64 décodé puis ré-encodé, sinon padding invalide).
      const audio: string | undefined = audioParts.length > 1
        ? Buffer.concat(audioParts.map((p: any) => Buffer.from(p.inlineData.data, 'base64'))).toString('base64')
        : audioPart?.inlineData?.data;
      // mimeType (ex. audio/L16;codec=pcm;rate=24000) : le client en lit la fréquence réelle au lieu de supposer 24 kHz.
      if (audio) {
        const mimeType = audioPart?.inlineData?.mimeType;
        return typeof mimeType === 'string' ? { audio, model: GEMINI_TTS_MODEL, mimeType } : { audio, model: GEMINI_TTS_MODEL };
      }
      last = new TtsError(502, 'TTS_EMPTY', `Le modèle ${GEMINI_TTS_MODEL} n'a renvoyé aucun audio.`);
    } catch (err) {
      last = toTtsError(err);
      // Inutile de réessayer : clé, crédit, quota ou modèle ne changeront pas en 1 s.
      if ([400, 401, 402, 429].includes(last.status) || last.code === 'TTS_MODEL_UNAVAILABLE') break;
    } finally {
      clearTimeout(timer);
    }
    if (i < attempts - 1) await sleep(400);
  }
  throw last ?? new TtsError(502, 'TTS_FAILED', 'Échec de la synthèse vocale Gemini.');
}
