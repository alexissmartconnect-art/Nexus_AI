import { providerApiBase } from '../../config/providerUrls';
import { openRouterPrivacyProvider, interpretOpenRouterPolicyError } from '../policy';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { callJson, contentToText, requireText } from './common';
import { toOpenAiMessages } from './openaiCompat';
import { extractOpenRouterWebSources, formatSourcesFooter, openRouterWebPlugin } from '../webSearch';

/**
 * Le filtre data_collection=deny + zdr=true est appliqué selon la DÉCISION serveur,
 * sans exemption pour les modèles ':free'. Une erreur de politique devient un message explicite.
 */
export async function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  // `models` : repli côté serveur OpenRouter (3 max). Un identifiant inexistant fait échouer TOUT
  // l'appel (HTTP 400) : la liste doit venir du catalogue vivant (openrouterCatalog.ts).
  const chain = req.fallbackModels?.length ? [req.model, ...req.fallbackModels.filter((m) => m !== req.model)].slice(0, 3) : null;
  const body: Record<string, unknown> = chain
    ? { models: chain, messages: toOpenAiMessages(req), stream: false }
    : { model: req.model, messages: toOpenAiMessages(req), stream: false };
  if (req.webSearch) body.plugins = openRouterWebPlugin();
  if (ctx.decision.zeroRetention) body.provider = openRouterPrivacyProvider();
  if (req.temperature !== undefined) body.temperature = req.temperature;
  if (req.maxOutputTokens !== undefined) body.max_tokens = req.maxOutputTokens;

  const { json, headers } = await callJson(ctx, {
    provider: 'openrouter',
    url: `${providerApiBase('openrouter')}/chat/completions`,
    headers: {
      Authorization: `Bearer ${ctx.apiKey}`,
      'HTTP-Referer': 'https://cockpit.ia',
      'X-Title': 'Cockpit Multi-IA',
    },
    body,
    classify: (status, raw) => {
      const msg = interpretOpenRouterPolicyError(status, raw);
      return msg ? { kind: 'policy', message: msg } : null;
    },
  });

  const choice = json?.choices?.[0];
  const baseText = requireText('openrouter', contentToText(choice?.message?.content), req.model);
  const sources = req.webSearch ? extractOpenRouterWebSources(json) : [];
  const text = baseText + formatSourcesFooter(sources);
  const u = json?.usage;
  return {
    text,
    provider: 'openrouter',
    ...(req.webSearch ? { webSearchApplied: true, sources } : {}),
    model: typeof json?.model === 'string' ? json.model : req.model,
    usage: {
      promptTokens: num(u?.prompt_tokens),
      completionTokens: num(u?.completion_tokens),
      totalTokens: num(u?.total_tokens),
      measured: typeof u?.total_tokens === 'number',
    },
    rateLimit: { remaining: undefined, retryAfterSec: undefined, ...rl(headers) },
  };
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function rl(headers: Headers): { remaining?: number } {
  const raw = headers.get('x-ratelimit-remaining');
  const n = raw === null ? NaN : Number(raw);
  return Number.isFinite(n) ? { remaining: n } : {};
}
