import type { AiAdapterContext, AiProviderResult, AiRunRequest, ProviderId } from '../types';
import { callJson, contentToText, parseRemaining, parseResetSec, requireText } from './common';

/** Messages au format OpenAI (system inclus si fourni). */
export function toOpenAiMessages(req: AiRunRequest, opts: { pdfAsFile?: boolean; includeReasoning?: boolean } = {}): { role: string; content: unknown }[] {
  const out: { role: string; content: unknown }[] = [];
  if (req.systemInstruction) out.push({ role: 'system', content: req.systemInstruction });
  for (const m of req.messages) {
    if (!m.media?.length || m.role !== 'user') {
      const row: { role: string; content: unknown; reasoning_content?: string } = { role: m.role, content: m.content };
      // IFM : rejouer reasoning_content y compris une chaîne vide (ne pas envoyer null, ne pas omettre).
      if (opts.includeReasoning && m.role === 'assistant' && m.reasoning_content !== undefined) row.reasoning_content = m.reasoning_content;
      out.push(row);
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
export interface OpenAiCompatOptions {
  defaultTemperature?: number;
  defaultTopP?: number;
  extraHeaders?: Record<string, string>;
  /** Retire un seul \n en tête du texte (réponses IFM K2 Horizon). */
  stripLeadingNewline?: boolean;
  includeReasoning?: boolean;
}

export async function runOpenAiCompatible(
  provider: ProviderId,
  url: string,
  req: AiRunRequest,
  ctx: AiAdapterContext,
  opts: OpenAiCompatOptions = {},
): Promise<AiProviderResult> {
  const body: Record<string, unknown> = { model: req.model, messages: toOpenAiMessages(req, { includeReasoning: opts.includeReasoning }), stream: false };
  if (req.temperature !== undefined) body.temperature = req.temperature;
  else if (opts.defaultTemperature !== undefined) body.temperature = opts.defaultTemperature;
  if (opts.defaultTopP !== undefined) body.top_p = opts.defaultTopP;
  if (req.maxOutputTokens !== undefined) body.max_tokens = req.maxOutputTokens;
  // gpt-oss (Groq) est un modèle à raisonnement : les jetons de réflexion comptent dans max_tokens. Mesuré en réel :
  // plafond 350 + effort par défaut → réponse coupée (finish_reason=length), effort « low » → réponse complète en ~0,3 s.
  if (provider === 'groq' && req.maxOutputTokens !== undefined && /gpt-oss/i.test(req.model)) body.reasoning_effort = 'low';

  const { json, headers } = await callJson(ctx, {
    provider,
    url,
    headers: { Authorization: `Bearer ${ctx.apiKey}`, ...(opts.extraHeaders || {}) },
    body,
  });
  let text = requireText(provider, contentToText(json?.choices?.[0]?.message?.content), req.model);
  if (opts.stripLeadingNewline && text.startsWith('\n')) text = text.slice(1);
  const rawReasoning = json?.choices?.[0]?.message?.reasoning_content;
  const reasoning_content = opts.includeReasoning && typeof rawReasoning === 'string' ? rawReasoning : undefined;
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
    ...(reasoning_content !== undefined ? { reasoning_content } : {}),
  };
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
