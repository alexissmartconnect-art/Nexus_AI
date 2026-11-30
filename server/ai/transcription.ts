/**
 * Cascade de transcription audio (micro) : Gemini multimodal → Groq Whisper
 * (gratuit) → OpenAI Whisper.
 *
 * Auparavant, /api/transcribe-audio dépendait à 100 % de Gemini : un solde
 * prépayé à 0 € (402 « prepayment credits are depleted ») cassait le micro
 * dans toute l’application. Ici, un échec classé « non réessayable avec cette
 * clé » arrête aussitôt le fournisseur concerné et passe au suivant.
 * Aucune transcription simulée : si tout échoue, le corps renvoyé est une
 * erreur honnête et actionnable (code + marche à suivre).
 */
import { GoogleGenAI } from '@google/genai';
import { withGeminiModelReplacement } from './modelResolver';
import { providerApiBase } from '../config/providerUrls';
import { transcribeWithWhisperCompatible } from './whisper';
import {
  classifyProviderBillingError,
  isNonRetryableWithSameKey,
  GROQ_CONSOLE_URL,
  type ClassifiedProviderError,
} from '../../src/lib/providerBillingErrors';

/** Modèles STT Gemini, dans l'ordre (vivants au 25/10/2026). gemini-3.5-transcribe a son propre quota. */
export const GEMINI_STT_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-transcribe', 'gemini-3.5-flash'];

/**
 * Extrait la transcription d'une réponse Gemini. Les modèles *-transcribe renvoient le texte dans une
 * partie `audioTranscription.text` (et non `.text`) : `response.text` est alors vide.
 */
export function extractGeminiTranscript(response: any): string {
  const direct = typeof response?.text === 'string' ? response.text.trim() : '';
  if (direct) return direct;
  const chunks: string[] = [];
  for (const cand of response?.candidates ?? []) {
    for (const part of cand?.content?.parts ?? []) {
      const t = part?.audioTranscription?.text ?? part?.audio_transcription?.text ?? part?.text;
      if (typeof t === 'string' && t.trim()) chunks.push(t.trim());
    }
  }
  return chunks.join(' ').trim();
}

const GEMINI_STT_TIMEOUT_MS = 30_000;

export interface TranscriptionDeps {
  /** Appel Gemini injectable (tests). Doit lever en cas d'erreur. */
  generate?: (model: string, parts: unknown[], apiKey: string, signal: AbortSignal) => Promise<any>;
  whisper?: typeof transcribeWithWhisperCompatible;
  timeoutMs?: number;
}

export interface TranscriptionOutcome {
  status: number;
  body: Record<string, unknown>;
}

export async function transcribeAudioWithFallbacks(input: {
  providerKeys: Record<string, string>;
  base64Data: string;
  cleanMime: string;
}, deps: TranscriptionDeps = {}): Promise<TranscriptionOutcome> {
  const { providerKeys, base64Data, cleanMime } = input;
  const whisper = deps.whisper ?? transcribeWithWhisperCompatible;
  const sttTimeout = deps.timeoutMs ?? GEMINI_STT_TIMEOUT_MS;
  const generate =
    deps.generate ??
    (async (model: string, parts: unknown[], apiKey: string, signal: AbortSignal) => {
      const ai = withGeminiModelReplacement(new GoogleGenAI({ apiKey }), { apiKey });
      return ai.models.generateContent({ model, contents: { parts: parts as any }, config: { abortSignal: signal } });
    });
  const attempts: Array<{ provider: string; model: string; reason: string }> = [];
  let lastError: unknown = null;
  let firstClassified: ClassifiedProviderError | null = null;
  const noteFailure = (provider: string, model: string, err: unknown) => {
    lastError = err;
    const classified = classifyProviderBillingError(err, provider);
    if (!firstClassified) firstClassified = classified;
    attempts.push({ provider, model, reason: classified.message });
    return classified;
  };

  // 1) Groq Whisper turbo EN PREMIER quand la clé existe : ~0,2–0,25 s mesurés (03/11/2026),
  //    contre plusieurs secondes pour Gemini multimodal (jusqu'à 3 modèles en série). Gratuit.
  // Politique gratuit : Whisper OpenAI (payant à la minute) n'est plus tenté
  // automatiquement pour l'analyse/transcription.
  const audioBuffer = Buffer.from(base64Data, 'base64');
  const whisperCandidates: Array<{ provider: 'groq'; baseUrl: string; models: string[] }> = [];
  if (providerKeys.groq) {
    whisperCandidates.push({ provider: 'groq', baseUrl: providerApiBase('groq'), models: ['whisper-large-v3-turbo', 'whisper-large-v3'] });
  }
  const tryGroq = async (): Promise<TranscriptionOutcome | null> => {
  for (const candidate of whisperCandidates) {
    for (const model of candidate.models) {
      try {
        const text = await whisper({
          provider: candidate.provider,
          baseUrl: candidate.baseUrl,
          apiKey: providerKeys[candidate.provider],
          model,
          audio: audioBuffer,
          mimeType: cleanMime,
        });
        return {
          status: 200,
          body: {
            ok: true,
            text,
            provider: candidate.provider,
            model,
            ...(attempts.length > 0 && firstClassified
              ? { warning: `Gemini indisponible (${firstClassified?.code || 'erreur'}) : transcription réalisée via ${candidate.provider} (${model}).`, fallbacks: attempts }
              : {}),
          },
        };
      } catch (err: unknown) {
        noteFailure(candidate.provider, model, err);
        console.warn(`[transcription] ${candidate.provider} ${model} failed:`, err instanceof Error ? err.message : err);
        if (isNonRetryableWithSameKey(err, candidate.provider)) break;
      }
    }
  }
  return null;
  };

  const groqFirst = await tryGroq();
  if (groqFirst) return groqFirst;

  // 2) Gemini multimodal (si pas de Groq, ou Groq en échec).
  if (providerKeys.gemini) {
    const sttModels = GEMINI_STT_MODELS;
    let geminiAnsweredSilence = false;
    const attemptsBeforeGemini = attempts.length;

    for (const modelCandidate of sttModels) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), sttTimeout);
        let response: any;
        try {
          response = await Promise.race([
            generate(modelCandidate, [
              { inlineData: { mimeType: cleanMime, data: base64Data } },
              {
                text: 'Transcris fidèlement et mot pour mot cet enregistrement audio en français (ou dans la langue parlée). Réponds UNIQUEMENT avec la transcription brute sans guillemets, sans politesse et sans commentaire. Si aucun mot n\'est prononcé ou s\'il n\'y a que du silence ou du bruit de fond, réponds exactement SILENCE.',
              },
            ], providerKeys.gemini, controller.signal),
            new Promise<never>((_, rej) => controller.signal.addEventListener('abort', () => rej(new Error(`Délai dépassé (${Math.round(sttTimeout / 1000)} s) pour ${modelCandidate}`)))),
          ]);
        } finally {
          clearTimeout(timer);
        }

        const rawResult = extractGeminiTranscript(response);
        if (rawResult.toUpperCase() === 'SILENCE' || rawResult.toLowerCase() === 'silence.') {
          geminiAnsweredSilence = true;
          break;
        }
        if (rawResult) {
          return { status: 200, body: { ok: true, text: rawResult, provider: 'gemini', model: modelCandidate } };
        }
        geminiAnsweredSilence = true;
      } catch (err: unknown) {
        noteFailure('gemini', modelCandidate, err);
        console.warn(`[transcription] Gemini ${modelCandidate} failed:`, err instanceof Error ? err.message : err);
        // Crédits épuisés / clé refusée : inutile de réessayer un autre modèle avec la même clé.
        if (isNonRetryableWithSameKey(err, 'gemini')) break;
      }
    }
    if (geminiAnsweredSilence && attempts.length === attemptsBeforeGemini) {
      return { status: 200, body: { ok: true, text: '', provider: 'gemini' } };
    }
  }

  // 3) Aucun fournisseur n’a pu transcrire : erreur honnête et actionnable.
  if (!providerKeys.gemini && !providerKeys.groq) {
    return {
      status: 400,
      body: {
        ok: false,
        error: 'Aucune clé de transcription gratuite configurée (Gemini ou Groq).',
        code: 'MISSING_TRANSCRIPTION_KEY',
        hint: 'Micro 100 % gratuit : sur Google Chrome ou Microsoft Edge, la reconnaissance vocale intégrée au navigateur fonctionne sans aucune clé. Sinon, ajoutez une clé Groq gratuite (console.groq.com) ou une clé Gemini gratuite (AI Studio) dans le Coffre API.',
        actionUrl: GROQ_CONSOLE_URL,
      },
    };
  }
  const classified = firstClassified ?? classifyProviderBillingError(lastError, 'gemini');
  return {
    status: classified.status,
    body: {
      ok: false,
      error: classified.message,
      code: classified.code,
      hint: `${classified.hint} Astuce micro gratuit : sur Chrome/Edge, la dictée du navigateur fonctionne sans clé ni crédit.`,
      actionUrl: classified.actionUrl,
      fallbacks: attempts,
    },
  };
}
