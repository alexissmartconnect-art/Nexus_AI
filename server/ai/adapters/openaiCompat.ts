import type { AiAdapterContext, AiProviderResult, AiRunRequest, ProviderId } from '../types';
import { callJson, contentToText, parseRemaining, parseResetSec, requireText } from './common';

/** Messages au format OpenAI (system inclus si fourni). */
export function toOpenAiMessages(req: AiRunRequest, opts: { pdfAsFile?: boolean } = {}): { role: string; content: unknown }[] {
  const out: { role: string; content: unknown }[] = [];
  if (req.systemInstruction) out.push({ role: 'system', content: req.systemInstruction });
  for (const m of req.messages) {
    if (!m.media?.length || m.role !== 'user') {
      out.push({ role: m.role, content: m.content });
      continue;
    }
    // Pièces jointes : images en image_url ; PDF en bloc `file` (OpenRouter) — sinon seul le texte extrait voyage.
    const parts: unknown[] = [{ type: 'text', text: m.content || 'Analyse la pièce jointe.' }];
    for (const media of m.media) {
      const url = `data:${media.mimeType};base64,${media.data}`;
      if (media.mimeType.startsWith('image/')) parts.push({ type: 'image_url', image_url: { url } });
      else if (media.mimeType === 'application/pdf' && opts.pdfAsFile) parts.push({ type: 'file', file: { filename: media.name || 'document.pdf', file_data: url } });
    }
    out.push({ role: m.role, content: parts });
  }
  return out;
}

/** Appel générique à une API de chat compatible OpenAI (Groq, Mistral). */
export async function runOpenAiCompatible(
  provider: ProviderId,
  url: string,
  req: AiRunRequest,
  ctx: AiAdapterContext
): Promise<AiProviderResult> {
  const body: Record<string, unknown> = { model: req.model, messages: toOpenAiMessages(req), stream: false };
  if (req.temperature !== undefined) body.temperature = req.temperature;
  if (req.maxOutputTokens !== undefined) body.max_tokens = req.maxOutputTokens;
  // gpt-oss (Groq) est un modèle à raisonnement : les jetons de réflexion comptent dans max_tokens. Mesuré en réel :
  // plafond 350 + effort par défaut → réponse coupée (finish_reason=length), effort « low » → réponse complète en ~0,3 s.
  if (provider === 'groq' && req.maxOutputTokens !== undefined && /gpt-oss/i.test(req.model)) body.reasoning_effort = 'low';

  const { json, headers } = await callJson(ctx, {
    provider,
    url,
    headers: { Authorization: `Bearer ${ctx.apiKey}` },
    body,
  });
  const text = requireText(provider, contentToText(json?.choices?.[0]?.message?.content), req.model);
  const u = json?.usage;
  const measured = typeof u?.total_tokens === 'number';
  return {
    text,
    provider,
    model: typeof json?.model === 'string' ? json.model : req.model,
    usage: {
      promptTokens: num(u?.prompt_tokens),
      completionTokens: num(u?.completion_tokens),
      totalTokens: num(u?.total_tokens),
      measured,
    },
    rateLimit: { remaining: parseRemaining(headers), retryAfterSec: parseResetSec(headers) },
  };
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
