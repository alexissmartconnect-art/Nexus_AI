import type { AiAdapterContext, AiProviderResult, AiRunRequest, ProviderId } from '../types';
import { AiProviderError } from '../types';
import { callJson, classifyHttpFailure, contentToText, extractErrorMessage, parseRemaining, parseResetSec, parseRetryAfter, requireText } from './common';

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
  /** `reasoning_effort` envoyé tel quel (modèles à raisonnement : Meta Muse). */
  reasoningEffort?: string;
}

export function buildOpenAiCompatBody(
  req: AiRunRequest,
  opts: OpenAiCompatOptions = {},
  provider: ProviderId,
  stream: boolean,
): Record<string, unknown> {
  const body: Record<string, unknown> = { model: req.model, messages: toOpenAiMessages(req, { includeReasoning: opts.includeReasoning }), stream };
  if (req.temperature !== undefined) body.temperature = req.temperature;
  else if (opts.defaultTemperature !== undefined) body.temperature = opts.defaultTemperature;
  if (opts.defaultTopP !== undefined) body.top_p = opts.defaultTopP;
  if (req.maxOutputTokens !== undefined) body.max_tokens = req.maxOutputTokens;
  // gpt-oss (Groq) est un modèle à raisonnement : les jetons de réflexion comptent dans max_tokens. Mesuré en réel :
  // plafond 350 + effort par défaut → réponse coupée (finish_reason=length), effort « low » → réponse complète en ~0,3 s.
  if (provider === 'groq' && req.maxOutputTokens !== undefined && /gpt-oss/i.test(req.model)) body.reasoning_effort = 'low';
  if (opts.reasoningEffort) body.reasoning_effort = opts.reasoningEffort;
  return body;
}

/** Lit une ligne SSE OpenAI (`data: {...}`). */
export function parseOpenAiSseLine(line: string): { content?: string; reasoning?: string; model?: string; usage?: any; done?: boolean } | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return null;
  const payload = trimmed.slice(5).trim();
  if (!payload) return null;
  if (payload === '[DONE]') return { done: true };
  try {
    const json = JSON.parse(payload);
    if (json?.error) return { done: true, content: undefined, usage: { error: json.error } };
    const choice = (json?.choices || [])[0] || {};
    const delta = choice.delta || {};
    const content = typeof delta.content === 'string' ? delta.content
      : typeof choice.delta?.content === 'string' ? choice.delta.content
      : typeof choice.message?.content === 'string' && choice.finish_reason ? '' // final echo ignored
      : undefined;
    const reasoning = typeof delta.reasoning_content === 'string' ? delta.reasoning_content
      : typeof choice.message?.reasoning_content === 'string' && !choice.delta ? choice.message.reasoning_content
      : undefined;
    const model = typeof json?.model === 'string' ? json.model : undefined;
    const usage = json?.usage;
    const done = choice.finish_reason != null || payload === '[DONE]';
    return { content, reasoning, model, usage, done };
  } catch {
    return null;
  }
}

async function completeOpenAiCompatible(
  provider: ProviderId,
  url: string,
  req: AiRunRequest,
  ctx: AiAdapterContext,
  opts: OpenAiCompatOptions,
): Promise<AiProviderResult> {
  const body = buildOpenAiCompatBody(req, opts, provider, false);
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

async function streamOpenAiCompatible(
  provider: ProviderId,
  url: string,
  req: AiRunRequest,
  ctx: AiAdapterContext,
  opts: OpenAiCompatOptions,
): Promise<AiProviderResult> {
  const body = buildOpenAiCompatBody(req, opts, provider, true);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, ctx.timeoutMs));
  let response: Response;
  try {
    response = await ctx.fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctx.apiKey}`, ...(opts.extraHeaders || {}) },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timer);
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      throw new AiProviderError(provider, 'timeout', `Délai dépassé (${Math.round(ctx.timeoutMs / 1000)} s) pour ${provider}.`);
    }
    throw new AiProviderError(provider, 'network', `Connexion à ${provider} impossible : ${err?.message || 'erreur réseau'}.`);
  }

  const retryAfterSec = parseRetryAfter(response.headers.get('retry-after'));
  const remaining = parseRemaining(response.headers);
  const resetSec = parseResetSec(response.headers);
  const ctype = (response.headers.get('content-type') || '').toLowerCase();

  if (!response.ok) {
    clearTimeout(timer);
    const raw = await response.text().catch(() => '');
    const detail = extractErrorMessage(raw);
    throw classifyHttpFailure({ provider }, response.status, detail, { retryAfterSec, remaining, resetSec });
  }

  // Un JSON complet au lieu d'un flux : on le lit comme une réponse classique (repli).
  if (!ctype.includes('event-stream') && !ctype.includes('ndjson') && !ctype.includes('octet-stream')) {
    clearTimeout(timer);
    const raw = await response.text().catch(() => '');
    try {
      const json = raw ? JSON.parse(raw) : {};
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
        usage: { promptTokens: num(u?.prompt_tokens), completionTokens: num(u?.completion_tokens), totalTokens: num(u?.total_tokens), measured },
        rateLimit: { remaining, retryAfterSec: resetSec },
        ...(reasoning_content !== undefined ? { reasoning_content } : {}),
      };
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      throw new AiProviderError(provider, 'http', `${provider} a renvoyé une réponse non streamable.`, { status: response.status });
    }
  }

  if (!response.body) {
    clearTimeout(timer);
    throw new AiProviderError(provider, 'http', `${provider} n’a pas ouvert de flux.`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let reasoning = '';
  let model = req.model;
  let usage: any = undefined;
  let emitted = false;
  // Si aucun jeton n'arrive, on abandonne le flux pour basculer en une seule réponse (évite d'attendre tout le délai).
  const firstByteMs = Math.min(8_000, Math.max(1_500, Math.floor(ctx.timeoutMs / 3)));
  const firstByteTimer = setTimeout(() => {
    if (!emitted) {
      try { reader.cancel().catch(() => undefined); } catch { /* déjà fermé */ }
    }
  }, firstByteMs);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const ev = parseOpenAiSseLine(line);
        if (!ev) continue;
        if (ev.usage && ev.usage.error) {
          const detail = typeof ev.usage.error?.message === 'string' ? ev.usage.error.message : 'erreur dans le flux';
          throw classifyHttpFailure({ provider }, Number(ev.usage.error?.code) || 502, detail, { retryAfterSec, remaining, resetSec });
        }
        if (typeof ev.model === 'string' && ev.model) model = ev.model;
        if (ev.usage && ev.usage.total_tokens != null) usage = ev.usage;
        if (typeof ev.reasoning === 'string' && ev.reasoning) reasoning += ev.reasoning;
        if (typeof ev.content === 'string' && ev.content) {
          text += ev.content;
          emitted = true;
          ctx.onDelta?.(ev.content);
        }
      }
    }
  } catch (err: any) {
    if (emitted && text.trim()) {
      // Flux coupé après des jetons : on rend le partiel plutôt que de tout perdre.
      return {
        text,
        provider,
        model,
        usage: { promptTokens: num(usage?.prompt_tokens), completionTokens: num(usage?.completion_tokens), totalTokens: num(usage?.total_tokens), measured: typeof usage?.total_tokens === 'number' },
        rateLimit: { remaining, retryAfterSec: resetSec },
        ...(opts.includeReasoning ? { reasoning_content: reasoning } : {}),
      };
    }
    if (err instanceof AiProviderError) throw err;
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      throw new AiProviderError(provider, 'timeout', `Délai dépassé (${Math.round(ctx.timeoutMs / 1000)} s) pour ${provider}.`);
    }
    throw new AiProviderError(provider, 'network', `Lecture du flux ${provider} interrompue : ${err?.message || 'erreur réseau'}.`);
  } finally {
    clearTimeout(timer);
    clearTimeout(firstByteTimer);
    try { reader.releaseLock(); } catch { /* déjà fermé */ }
  }

  if (opts.stripLeadingNewline && text.startsWith('\n')) text = text.slice(1);
  // Si le flux s'est ouvert mais n'a rien produit, le relais non-flux pourra prendre le relais (aucun jeton émis).
  if (!emitted) throw new AiProviderError(provider, 'empty', `${provider} n’a envoyé aucun jeton dans le flux.`, { status: 502 });
  const measured = typeof usage?.total_tokens === 'number';
  const reasoning_content = opts.includeReasoning && (reasoning !== '' || text !== '') ? (opts.includeReasoning ? reasoning : undefined) : undefined;
  return {
    text: requireText(provider, text, req.model),
    provider,
    model,
    usage: {
      promptTokens: num(usage?.prompt_tokens),
      completionTokens: num(usage?.completion_tokens),
      totalTokens: num(usage?.total_tokens),
      measured,
    },
    rateLimit: { remaining, retryAfterSec: resetSec },
    ...(opts.includeReasoning ? { reasoning_content: reasoning } : {}),
  };
}

export async function runOpenAiCompatible(
  provider: ProviderId,
  url: string,
  req: AiRunRequest,
  ctx: AiAdapterContext,
  opts: OpenAiCompatOptions = {},
): Promise<AiProviderResult> {
  if (ctx.onDelta) {
    try {
      return await streamOpenAiCompatible(provider, url, req, ctx, opts);
    } catch (err) {
      // Jetons déjà envoyés au client : on ne relance pas un second appel (mélangerait les textes).
      // Ouverture du flux impossible (sauf auth/crédit/429/404) : repli en une seule réponse.
      if (err instanceof AiProviderError) {
        if (['credit', 'rate_limit', 'not_found', 'policy', 'config', 'unsupported'].includes(err.kind)) throw err;
        // 401 : clé clairement refusée. 403 en ouverture de flux peut signifier
        // « le flux n'est pas géré » (ex. IFM : token management) — on tente le mode bloc.
        if (err.kind === 'auth' && err.status === 401) throw err;
        // empty = flux ouvert sans jeton → repli bloc
      }
    }
  }
  return completeOpenAiCompatible(provider, url, req, ctx, opts);
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
