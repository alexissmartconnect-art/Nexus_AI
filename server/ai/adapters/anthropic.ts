import { providerApiBase } from '../../config/providerUrls';
import { anthropicRejectsSamplingParams, resolveAnthropicModel } from '../../../src/lib/anthropicModels';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { callJson, contentToText, parseRemaining, requireText } from './common';

export async function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const model = resolveAnthropicModel(req.model);
  const systemParts: string[] = [];
  if (req.systemInstruction) systemParts.push(req.systemInstruction);

  const messages: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const m of req.messages) {
    if (m.role === 'system') {
      if (m.content) systemParts.push(m.content);
    } else {
      messages.push({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      });
    }
  }
  if (messages.length === 0) {
    messages.push({ role: 'user', content: '...' });
  }

  const payload: Record<string, unknown> = {
    model,
    messages,
    max_tokens: req.maxOutputTokens ?? 4096,
  };
  if (systemParts.length > 0) payload.system = systemParts.join('\n\n');
  if (req.temperature !== undefined && !anthropicRejectsSamplingParams(model)) payload.temperature = req.temperature;

  const { json, headers } = await callJson(ctx, {
    provider: 'anthropic',
    url: `${providerApiBase('anthropic')}/messages`,
    headers: {
      'x-api-key': ctx.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: payload,
  });

  const block = Array.isArray(json?.content)
    ? json.content.find((c: any) => c?.type === 'text')
    : undefined;
  const text = requireText('anthropic', contentToText(block?.text ?? json?.content), model);
  const inTok = typeof json?.usage?.input_tokens === 'number' ? json.usage.input_tokens : 0;
  const outTok = typeof json?.usage?.output_tokens === 'number' ? json.usage.output_tokens : 0;
  const measured = typeof json?.usage?.input_tokens === 'number' || typeof json?.usage?.output_tokens === 'number';
  const remaining = parseRemaining(headers);

  return {
    text,
    provider: 'anthropic',
    model: typeof json?.model === 'string' ? json.model : model,
    usage: {
      promptTokens: inTok,
      completionTokens: outTok,
      totalTokens: inTok + outTok,
      measured,
    },
    rateLimit: remaining !== undefined ? { remaining } : undefined,
  };
}
