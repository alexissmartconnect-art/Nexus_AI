import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { AiProviderError } from '../types';
import { normalizeGeminiModel } from '../../config/models';
import { callJson, requireText } from './common';

export async function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  // Normalize deprecated/legacy model IDs before calling Google's API.
  const model = normalizeGeminiModel(req.model);
  const contents = req.messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      ...(req.maxOutputTokens !== undefined ? { maxOutputTokens: req.maxOutputTokens } : {}),
    },
  };
  if (req.systemInstruction) body.systemInstruction = { parts: [{ text: req.systemInstruction }] };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const { json } = await callJson(ctx, {
    provider: 'gemini',
    url,
    headers: { 'x-goog-api-key': ctx.apiKey },
    body,
  });

  const blockReason = json?.promptFeedback?.blockReason;
  if (blockReason) {
    throw new AiProviderError('gemini', 'empty', `Gemini a bloqué la requête (${blockReason}) : aucune réponse produite.`);
  }
  const parts: unknown[] = json?.candidates?.[0]?.content?.parts ?? [];
  const joined = parts.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('');
  const text = requireText('gemini', joined, model);
  const u = json?.usageMetadata;
  return {
    text,
    provider: 'gemini',
    model,
    usage: {
      promptTokens: num(u?.promptTokenCount),
      completionTokens: num(u?.candidatesTokenCount),
      totalTokens: num(u?.totalTokenCount),
      measured: typeof u?.totalTokenCount === 'number',
    },
  };
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
