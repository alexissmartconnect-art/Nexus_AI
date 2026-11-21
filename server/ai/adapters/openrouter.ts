import { isOpenRouterReasoningFamily } from '../../../src/lib/modelDefaults';
import { providerApiBase } from '../../config/providerUrls';
import { openRouterProviderFilter, interpretOpenRouterPolicyError } from '../policy';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { callJson, contentToText, requireText } from './common';
import { toOpenAiMessages } from './openaiCompat';
import { extractOpenRouterWebSources, formatSourcesFooter, openRouterWebPlugin } from '../webSearch';

/** Plancher de max_tokens pour les modèles à raisonnement (réflexion + réponse). Le coût réel reste borné par le plafond quotidien. */
export const OPENROUTER_REASONING_MIN_TOKENS = 1024;
/** Plancher pour le routeur gratuit : un max trop bas (ex. 16) produit une réponse vide (observé en réel le 21/11/2026). */
export const OPENROUTER_FREE_ROUTER_MIN_TOKENS = 256;

/** `openrouter/vendeur/modèle` (id du catalogue de l'app) → `vendeur/modèle` ; `openrouter/free` et `openrouter/auto` restent tels quels. */
export function toOpenRouterSlug(model: string): string {
  const m = String(model ?? '').trim();
  return /^openrouter\/.+\//i.test(m) ? m.replace(/^openrouter\//i, '') : m;
}

/**
 * Le filtre data_collection=deny + zdr=true est appliqué selon la DÉCISION serveur,
 * sauf exception pour les modèles gratuits OpenRouter sur contenu public (voir openRouterProviderFilter). Une erreur de politique devient un message explicite.
 */
export async function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  // `models` : repli côté serveur OpenRouter (3 max). Un identifiant inexistant fait échouer TOUT
  // l'appel (HTTP 400) : la liste doit venir du catalogue vivant (openrouterCatalog.ts).
  const model = toOpenRouterSlug(req.model);
  const fallbacks = (req.fallbackModels ?? []).map(toOpenRouterSlug);
  const chain = fallbacks.length ? [model, ...fallbacks.filter((m) => m !== model)].slice(0, 3) : null;
  const body: Record<string, unknown> = chain
    ? { models: chain, messages: toOpenAiMessages(req, { pdfAsFile: true }), stream: false }
    : { model, messages: toOpenAiMessages(req, { pdfAsFile: true }), stream: false };
  // Kimi / DeepSeek V4 raisonnent : leurs jetons de réflexion sont décomptés DANS max_tokens. Sans réglage, une petite
  // limite donne une réponse vide (finish_reason=length). On borne l'effort et on garantit un plancher de jetons.
  const reasoning = isOpenRouterReasoningFamily(model);
  if (reasoning) body.reasoning = { effort: 'low' };
  if (req.webSearch) body.plugins = openRouterWebPlugin();
  // PDF : moteur d'analyse « pdf-text » (gratuit) imposé — le moteur par défaut peut être l'OCR payant.
  if (req.messages.some((m) => m.media?.some((x) => x.mimeType === 'application/pdf'))) {
    body.plugins = [...((body.plugins as unknown[]) ?? []), { id: 'file-parser', pdf: { engine: 'pdf-text' } }];
  }
  const privacyFilter = openRouterProviderFilter(chain ?? [model], ctx.decision);
  if (privacyFilter) body.provider = privacyFilter;
  if (req.temperature !== undefined) body.temperature = req.temperature;
  if (req.maxOutputTokens !== undefined) {
    const freeRouter = model === 'openrouter/free' || model === 'free';
    body.max_tokens = reasoning
      ? Math.max(req.maxOutputTokens, OPENROUTER_REASONING_MIN_TOKENS)
      : freeRouter
        ? Math.max(req.maxOutputTokens, OPENROUTER_FREE_ROUTER_MIN_TOKENS)
        : req.maxOutputTokens;
  }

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
