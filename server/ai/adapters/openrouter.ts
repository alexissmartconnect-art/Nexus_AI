import { isOpenRouterReasoningFamily } from '../../../src/lib/modelDefaults';
import { providerApiBase } from '../../config/providerUrls';
import { openRouterProviderFilter, interpretOpenRouterPolicyError, isOpenRouterFreeModel } from '../policy';
import { AiProviderError, type AiAdapterContext, type AiProviderResult, type AiRunRequest } from '../types';
import { callJson, contentToText, requireText } from './common';
import { toOpenAiMessages } from './openaiCompat';
import { extractOpenRouterWebSources, formatSourcesFooter, openRouterWebPlugin } from '../webSearch';

/** Plancher de max_tokens pour les modèles à raisonnement (réflexion + réponse). Le coût réel reste borné par le plafond quotidien. */
export const OPENROUTER_REASONING_MIN_TOKENS = 1024;
/** Plancher pour le routeur gratuit : un max trop bas (ex. 16) produit une réponse vide (observé en réel le 21/11/2026). */
export const OPENROUTER_FREE_ROUTER_MIN_TOKENS = 256;
/**
 * Plancher pour les modèles `:free` : la plupart raisonnent et décomptent la réflexion DANS max_tokens
 * (nemotron-3.5-lightning:free répond 200 vide à 20 jetons, observé le 02/12/2026). Coût : 0.
 */
export const OPENROUTER_FREE_MIN_TOKENS = 1024;
/**
 * Délai court par tentative sur une chaîne de modèles gratuits : un modèle qui ne répond pas
 * (liquid/lfm-3-1.7b:free a dépassé 60 s le 02/12/2026) est abandonné pour le suivant.
 */
export const OPENROUTER_FREE_ATTEMPT_MS = 20_000;

/** `openrouter/vendeur/modèle` (id du catalogue de l'app) → `vendeur/modèle` ; `openrouter/free` et `openrouter/auto` restent tels quels. */
export function toOpenRouterSlug(model: string): string {
  const m = String(model ?? '').trim();
  return /^openrouter\/.+\//i.test(m) ? m.replace(/^openrouter\//i, '') : m;
}

/**
 * Le filtre data_collection=deny + zdr=true est appliqué selon la DÉCISION serveur,
 * sauf exception décidée par l'opérateur : modèles gratuits OpenRouter (:free, entraînement accepté) sur contenu
 * public (voir openRouterProviderFilter). Les modèles payants gardent toujours ZDR. Une erreur de politique devient un message explicite.
 */
export async function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  // `models` : repli côté serveur OpenRouter (3 max). Un identifiant inexistant fait échouer TOUT
  // l'appel (HTTP 400) : la liste doit venir du catalogue vivant (openrouterCatalog.ts).
  const model = toOpenRouterSlug(req.model);
  const fallbacks = (req.fallbackModels ?? []).map(toOpenRouterSlug);
  const chain = fallbacks.length ? [model, ...fallbacks.filter((m) => m !== model)].slice(0, 3) : null;
  const allFree = (chain ?? [model]).every(isOpenRouterFreeModel);
  // Chaîne 100 % gratuite : tentative courte ; un modèle muet (délai) ou vide est écarté et le suivant prend le relais.
  if (!(chain && chain.length > 1 && allFree)) return runOnce(req, ctx, model, chain);

  const startedAt = Date.now();
  let remaining = chain;
  let lastError: unknown;
  while (remaining.length > 0) {
    const left = ctx.timeoutMs - (Date.now() - startedAt);
    if (left < 1000 && lastError) break;
    const isLast = remaining.length === 1;
    // Une tentative non finale reçoit au plus la moitié du budget restant (20 s max) : il en reste toujours pour les suivants.
    const timeoutMs = isLast ? Math.max(1000, left) : Math.max(1000, Math.min(Math.floor(left / 2), OPENROUTER_FREE_ATTEMPT_MS));
    try {
      return await runOnce(req, { ...ctx, timeoutMs }, remaining[0], remaining.length > 1 ? remaining : null);
    } catch (err) {
      lastError = err;
      if (!(err instanceof AiProviderError) || (err.kind !== 'timeout' && err.kind !== 'empty')) throw err;
      remaining = remaining.slice(1);
    }
  }
  throw lastError;
}

async function runOnce(req: AiRunRequest, ctx: AiAdapterContext, model: string, chain: string[] | null): Promise<AiProviderResult> {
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
    const free = (chain ?? [model]).every(isOpenRouterFreeModel);
    body.max_tokens = reasoning
      ? Math.max(req.maxOutputTokens, OPENROUTER_REASONING_MIN_TOKENS)
      : free
        ? Math.max(req.maxOutputTokens, freeRouter && !chain ? OPENROUTER_FREE_ROUTER_MIN_TOKENS : OPENROUTER_FREE_MIN_TOKENS)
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
