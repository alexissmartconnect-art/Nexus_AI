/**
 * Gemini en flux (streamGenerateContent, SSE) pour les réponses VOCALES.
 *
 * Mesuré le 08/12/2026 (gemini-3.5-flash-lite, même clé, 5 essais) : API Interactions ≈ 1,0–1,4 s pour la réponse complète,
 * generateContent ≈ 0,5–0,65 s, premier jeton en flux ≈ 0,38–0,41 s. En flux, la 1re phrase part au TTS sans attendre la fin.
 * N'est utilisé que si un `onDelta` est branché (route SSE) ; sinon, et si le modèle ne gère pas ce point d'accès, l'adaptateur
 * retombe sur son chemin habituel (Interactions puis generateContent).
 */
import { providerApiBase } from '../../config/providerUrls';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { AiProviderError } from '../types';
import { classifyHttpFailure, extractErrorMessage, parseRetryAfter, requireText } from './common';

/** Modèles pour lesquels le point d'accès en flux a répondu « non géré » : on ne retente pas à chaque requête. */
const NO_STREAM_ENDPOINT = new Set<string>();
export function markGeminiStreamUnsupported(model: string): void { NO_STREAM_ENDPOINT.add(model); }
export function geminiStreamSupported(model: string): boolean { return !NO_STREAM_ENDPOINT.has(model); }
export function resetGeminiStreamSupport(): void { NO_STREAM_ENDPOINT.clear(); }

/** Texte (hors « pensées ») d'un morceau SSE Gemini. */
export function geminiChunkText(chunk: any): string {
  const parts: unknown[] = chunk?.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p: any) => (typeof p?.text === 'string' && p.thought !== true ? p.text : '')).join('');
}

/** Découpe un flux SSE en objets JSON `data:` (les lignes incomplètes restent dans `rest`). */
export function parseSseChunk(buffer: string): { events: any[]; rest: string } {
  const lines = buffer.split('\n');
  const rest = lines.pop() ?? '';
  const events: any[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try { events.push(JSON.parse(payload)); } catch { /* ligne tronquée : ignorée */ }
  }
  return { events, rest };
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export async function runGeminiStream(
  model: string,
  req: AiRunRequest,
  systemInstruction: string,
  ctx: AiAdapterContext
): Promise<AiProviderResult> {
  const contents = req.messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: m.content ? [{ text: m.content }] : [] }))
    .filter((c) => c.parts.length > 0);
  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      ...(req.maxOutputTokens !== undefined ? { maxOutputTokens: req.maxOutputTokens } : {}),
    },
  };
  if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, ctx.timeoutMs));
  const timeout = () => new AiProviderError('gemini', 'timeout', `Délai dépassé (${Math.round(ctx.timeoutMs / 1000)} s) pour gemini.`);
  let response: Response;
  try {
    response = await ctx.fetchImpl(`${providerApiBase('gemini')}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': ctx.apiKey },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timer);
    if (err?.name === 'AbortError' || controller.signal.aborted) throw timeout();
    throw new AiProviderError('gemini', 'network', `Connexion à gemini impossible : ${err?.message || 'erreur réseau'}.`);
  }
  if (!response.ok) {
    clearTimeout(timer);
    const raw = await response.text().catch(() => '');
    throw classifyHttpFailure({ provider: 'gemini' }, response.status, extractErrorMessage(raw), { retryAfterSec: parseRetryAfter(response.headers.get('retry-after')) });
  }
  if (!response.body) {
    clearTimeout(timer);
    throw new AiProviderError('gemini', 'http', 'gemini n’a pas ouvert de flux.', { status: response.status });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let usage: any;
  let blocked = '';
  const handle = (ev: any) => {
    if (ev?.error) {
      throw classifyHttpFailure({ provider: 'gemini' }, Number(ev.error.code) || 502, typeof ev.error.message === 'string' ? ev.error.message.slice(0, 200) : 'erreur dans le flux', {});
    }
    if (ev?.promptFeedback?.blockReason) blocked = String(ev.promptFeedback.blockReason);
    if (ev?.usageMetadata) usage = ev.usageMetadata;
    const piece = geminiChunkText(ev);
    if (piece) {
      text += piece;
      ctx.onDelta?.(piece);
    }
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSseChunk(buffer);
      buffer = parsed.rest;
      for (const ev of parsed.events) handle(ev);
    }
    for (const ev of parseSseChunk(buffer + '\n').events) handle(ev);
  } catch (err: any) {
    // Flux coupé après des jetons déjà envoyés au client : on rend le partiel (un second appel mélangerait les textes).
    if (text.trim()) return resultOf(model, text, usage);
    if (err instanceof AiProviderError) throw err;
    if (err?.name === 'AbortError' || controller.signal.aborted) throw timeout();
    throw new AiProviderError('gemini', 'network', `Lecture du flux gemini interrompue : ${err?.message || 'erreur réseau'}.`);
  } finally {
    clearTimeout(timer);
    try { reader.releaseLock(); } catch { /* déjà fermé */ }
  }
  if (!text.trim()) {
    if (blocked) throw new AiProviderError('gemini', 'empty', `Gemini a bloqué la requête (${blocked}) : aucune réponse produite.`);
    throw new AiProviderError('gemini', 'empty', 'gemini n’a envoyé aucun jeton dans le flux.', { status: 502 });
  }
  return resultOf(model, requireText('gemini', text, model), usage);
}

function resultOf(model: string, text: string, usage: any): AiProviderResult {
  return {
    text,
    provider: 'gemini',
    model,
    usage: {
      promptTokens: num(usage?.promptTokenCount),
      completionTokens: num(usage?.candidatesTokenCount) + num(usage?.thoughtsTokenCount),
      ...(typeof usage?.thoughtsTokenCount === 'number' ? { thoughtsTokens: usage.thoughtsTokenCount } : {}),
      totalTokens: num(usage?.totalTokenCount),
      measured: typeof usage?.totalTokenCount === 'number',
    },
  };
}
