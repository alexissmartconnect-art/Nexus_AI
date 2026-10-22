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
import { transcribeWithWhisperCompatible } from './whisper';
import {
  classifyProviderBillingError,
  isNonRetryableWithSameKey,
  GROQ_CONSOLE_URL,
  type ClassifiedProviderError,
} from '../../src/lib/providerBillingErrors';

export interface TranscriptionOutcome {
  status: number;
  body: Record<string, unknown>;
}

export async function transcribeAudioWithFallbacks(input: {
  providerKeys: Record<string, string>;
  base64Data: string;
  cleanMime: string;
}): Promise<TranscriptionOutcome> {
  const { providerKeys, base64Data, cleanMime } = input;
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

  // 1) Gemini multimodal (comportement historique).
  if (providerKeys.gemini) {
    const ai = new GoogleGenAI({ apiKey: providerKeys.gemini });
    const sttModels = ['gemini-3.5-transcribe', 'gemini-3.8-flash', 'gemini-3.1-flash-lite'];
    let geminiAnsweredSilence = false;

    for (const modelCandidate of sttModels) {
      try {
        const response = await ai.models.generateContent({
          model: modelCandidate,
          contents: {
            parts: [
              { inlineData: { mimeType: cleanMime, data: base64Data } },
              {
                text: 'Transcris fidèlement et mot pour mot cet enregistrement audio en français (ou dans la langue parlée). Réponds UNIQUEMENT avec la transcription brute sans guillemets, sans politesse et sans commentaire. Si aucun mot n\'est prononcé ou s\'il n\'y a que du silence ou du bruit de fond, réponds exactement SILENCE.',
              },
            ],
          },
        });

        const rawResult = (response.text || '').trim();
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
    if (geminiAnsweredSilence && attempts.length === 0) {
      return { status: 200, body: { ok: true, text: '', provider: 'gemini' } };
    }
  }

  // 2) Repli Whisper compatible : Groq (gratuit) puis OpenAI.
  const audioBuffer = Buffer.from(base64Data, 'base64');
  const whisperCandidates: Array<{ provider: 'groq' | 'openai'; baseUrl: string; models: string[] }> = [];
  if (providerKeys.groq) {
    whisperCandidates.push({ provider: 'groq', baseUrl: 'https://api.groq.com/openai/v1', models: ['whisper-large-v3-turbo', 'whisper-large-v3'] });
  }
  if (providerKeys.openai) {
    whisperCandidates.push({ provider: 'openai', baseUrl: 'https://api.openai.com/v1', models: ['whisper-1'] });
  }
  for (const candidate of whisperCandidates) {
    for (const model of candidate.models) {
      try {
        const text = await transcribeWithWhisperCompatible({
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
            ...(attempts.length > 0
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

  // 3) Aucun fournisseur n’a pu transcrire : erreur honnête et actionnable.
  if (!providerKeys.gemini && !providerKeys.groq && !providerKeys.openai) {
    return {
      status: 400,
      body: {
        ok: false,
        error: 'Aucune clé de transcription configurée (Gemini, Groq ou OpenAI).',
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
