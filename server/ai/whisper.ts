/**
 * Transcription audio via un endpoint compatible OpenAI Whisper
 * (Groq : offre gratuite généreuse — whisper-large-v3-turbo ; OpenAI : whisper-1).
 *
 * Sert de repli RÉEL quand Gemini est indisponible (crédits prépayés épuisés,
 * quota…). Aucune transcription simulée : en cas d’échec, une AiProviderError
 * explicite est levée et l’appelant décide du repli suivant.
 */
import { AiProviderError, type ProviderId } from './types';

const MIME_TO_EXTENSION: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/mp4': 'mp4',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/flac': 'flac',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

export function extensionForAudioMime(mimeType: string): string {
  const clean = String(mimeType || '').split(';')[0].trim().toLowerCase();
  return MIME_TO_EXTENSION[clean] || 'webm';
}

export interface WhisperTranscriptionOptions {
  provider: Extract<ProviderId, 'groq' | 'openai'>;
  /** Base sans slash final, ex. https://api.groq.com/openai/v1 */
  baseUrl: string;
  apiKey: string;
  model: string;
  audio: Buffer;
  mimeType: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Langue ISO optionnelle ; absent = détection automatique par Whisper. */
  language?: string;
}

export async function transcribeWithWhisperCompatible(options: WhisperTranscriptionOptions): Promise<string> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 60_000;
  const cleanMime = String(options.mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
  const extension = extensionForAudioMime(cleanMime);

  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(options.audio)], { type: cleanMime }), `audio.${extension}`);
  form.append('model', options.model);
  form.append('response_format', 'json');
  if (options.language) form.append('language', options.language);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetchImpl(`${options.baseUrl.replace(/\/+$/, '')}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${options.apiKey}` },
      body: form,
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timer);
    if (err?.name === 'AbortError') {
      throw new AiProviderError(options.provider, 'timeout', `Transcription ${options.provider} : délai dépassé (${Math.round(timeoutMs / 1000)} s).`);
    }
    throw new AiProviderError(options.provider, 'network', `Transcription ${options.provider} impossible : ${err?.message || 'erreur réseau'}.`);
  }
  clearTimeout(timer);

  const raw = await response.text().catch(() => '');
  if (!response.ok) {
    const status = response.status;
    let detail = '';
    try {
      const parsed = JSON.parse(raw);
      detail = typeof parsed?.error?.message === 'string' ? parsed.error.message.slice(0, 200) : '';
    } catch {
      /* corps non JSON */
    }
    if (status === 429 || status === 402) {
      throw new AiProviderError(options.provider, 'rate_limit', `${options.provider} : quota ou crédit de transcription atteint (HTTP ${status}).`, { status });
    }
    if (status === 401 || status === 403) {
      throw new AiProviderError(options.provider, 'auth', `${options.provider} a refusé la clé de transcription (HTTP ${status}).${detail ? ` Détail : ${detail}` : ''}`, { status });
    }
    throw new AiProviderError(options.provider, 'http', `${options.provider} a répondu HTTP ${status} pour la transcription.${detail ? ` Détail : ${detail}` : ''}`, { status });
  }

  let json: any;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AiProviderError(options.provider, 'http', `${options.provider} a renvoyé une réponse de transcription non JSON.`, { status: response.status });
  }
  const text = typeof json?.text === 'string' ? json.text.trim() : '';
  return text;
}
