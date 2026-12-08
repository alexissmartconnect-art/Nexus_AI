import { providerApiBase } from '../../config/providerUrls';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { AiProviderError } from '../types';
import { normalizeGeminiModel, VERIFIED_MODELS } from '../../config/models';
import { callJson, requireText } from './common';
import { extractGeminiGroundingSources, formatSourcesFooter } from '../webSearch';
import { parseRecommendedModel } from '../modelResolver';
import { geminiStreamSupported, markGeminiStreamUnsupported, runGeminiStream } from './geminiStream';

type GeminiContent = { type: 'text'; text: string };
type GeminiInputStep = { type: 'user_input' | 'model_output'; content: GeminiContent[] };

const LEGACY_MODEL_FALLBACKS: Record<string, string> = {
  'gemini-2.5-flash': VERIFIED_MODELS.gemini.flash,
  'gemini-2.5-flash-lite': VERIFIED_MODELS.gemini.flashLite,
  'gemini-2.5-pro': VERIFIED_MODELS.gemini.pro,
  'gemini-3.7-flash': VERIFIED_MODELS.gemini.flash,
};

export async function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const requestedModel = normalizeGeminiModel(req.model);
  const fallbackModel = LEGACY_MODEL_FALLBACKS[requestedModel.toLowerCase()];
  const modelCandidates = fallbackModel && fallbackModel !== requestedModel
    ? [requestedModel, fallbackModel]
    : [requestedModel];
  // Modèle retiré (404 « no longer available … use models/X ») : UNE nouvelle tentative avec le modèle recommandé
  // par Google ; l'orchestrateur mémorise ensuite le remplacement (par uid + clé).
  let recommendationUsed = false;
  const tryRecommended = (err: unknown, model: string): boolean => {
    if (recommendationUsed || !(err instanceof AiProviderError) || err.kind !== 'not_found') return false;
    const recommended = parseRecommendedModel(err.message, model);
    if (!recommended || modelCandidates.includes(recommended)) return false;
    recommendationUsed = true;
    modelCandidates.push(recommended);
    return true;
  };
  const messages = req.messages.filter((message) => message.role !== 'system');
  const systemInstruction = [
    req.systemInstruction,
    ...req.messages.filter((message) => message.role === 'system').map((message) => message.content),
  ].filter((part): part is string => typeof part === 'string' && part.trim().length > 0).join('\n\n');
  const input: GeminiInputStep[] = messages.map((message) => ({
    type: message.role === 'assistant' ? 'model_output' : 'user_input',
    content: [{ type: 'text', text: message.content }],
  }));

  let lastCompatibilityError: unknown;
  for (let index = 0; index < modelCandidates.length; index += 1) {
    const model = modelCandidates[index];
    // Recherche web demandée (grounding googleSearch) ou pièces jointes (inlineData : images, PDF natif) :
    // generateContent est le chemin documenté et stable.
    if (req.webSearch || req.messages.some((m) => m.media?.length)) {
      try {
        return await runGenerateContent(model, req, systemInstruction, ctx);
      } catch (err) {
        if (tryRecommended(err, model) || (index < modelCandidates.length - 1 && isApiCompatibilityError(err))) {
          lastCompatibilityError = err;
          continue;
        }
        throw err;
      }
    }
    // Réponse vocale en flux (onDelta branché) : premier jeton en ~0,4 s au lieu d'attendre toute la réponse (Interactions ≈ 1,2 s).
    // Compat/panne à l'ouverture (rien n'a été envoyé au client) → on retombe sur le chemin habituel ci-dessous.
    if (ctx.onDelta && geminiStreamSupported(model)) {
      try {
        return await runGeminiStream(model, req, systemInstruction, ctx);
      } catch (err) {
        if (!(err instanceof AiProviderError)) throw err;
        if (['credit', 'rate_limit', 'policy', 'config', 'timeout'].includes(err.kind) || (err.kind === 'auth' && err.status === 401)) throw err;
        if (isApiCompatibilityError(err)) markGeminiStreamUnsupported(model);
      }
    }
    try {
      // Prefer the Interactions API (required by newer Gemini models such as 3.8 Flash).
      return await runInteractions(model, input, systemInstruction, req, ctx);
    } catch (err) {
      if (!isApiCompatibilityError(err)) throw err;
      try {
        // Keep older and third-party API-listed models working if they only expose generateContent.
        return await runGenerateContent(model, req, systemInstruction, ctx);
      } catch (generateContentError) {
        if (tryRecommended(generateContentError, model) || (index < modelCandidates.length - 1 && isApiCompatibilityError(generateContentError))) {
          lastCompatibilityError = generateContentError;
          continue;
        }
        throw generateContentError;
      }
    }
  }

  throw lastCompatibilityError instanceof Error
    ? lastCompatibilityError
    : new AiProviderError('gemini', 'http', 'Aucun modèle Gemini compatible n’a répondu.');
}

async function runInteractions(
  model: string,
  input: GeminiInputStep[],
  systemInstruction: string,
  req: AiRunRequest,
  ctx: AiAdapterContext
): Promise<AiProviderResult> {
  const generationConfig = {
    ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
    ...(req.maxOutputTokens !== undefined ? { max_output_tokens: req.maxOutputTokens } : {}),
  };
  const body: Record<string, unknown> = { model, input };
  if (systemInstruction) body.system_instruction = systemInstruction;
  if (Object.keys(generationConfig).length > 0) body.generation_config = generationConfig;

  const { json } = await callJson(ctx, {
    provider: 'gemini',
    url: `${providerApiBase('gemini')}/interactions`,
    headers: { 'x-goog-api-key': ctx.apiKey },
    body,
  });

  const text = requireText('gemini', interactionOutputText(json), model);
  const usage = json?.usage;
  return {
    text,
    provider: 'gemini',
    model,
    usage: {
      promptTokens: num(usage?.total_input_tokens),
      // Les jetons de réflexion sont facturés au tarif de sortie : ils comptent dans la sortie.
      completionTokens: num(usage?.total_output_tokens) + num(usage?.total_thought_tokens),
      ...(typeof usage?.total_thought_tokens === 'number' ? { thoughtsTokens: usage.total_thought_tokens } : {}),
      totalTokens: num(usage?.total_tokens),
      measured:
        typeof usage?.total_tokens === 'number' ||
        typeof usage?.total_input_tokens === 'number' ||
        typeof usage?.total_output_tokens === 'number',
    },
  };
}

async function runGenerateContent(
  model: string,
  req: AiRunRequest,
  systemInstruction: string,
  ctx: AiAdapterContext
): Promise<AiProviderResult> {
  const contents = req.messages
    .filter((message) => message.role !== 'system')
    .map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [
        ...(message.content ? [{ text: message.content }] : []),
        ...(message.media ?? []).map((media) => ({ inlineData: { mimeType: media.mimeType, data: media.data } })),
      ],
    }))
    .filter((c) => c.parts.length > 0);
  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      ...(req.maxOutputTokens !== undefined ? { maxOutputTokens: req.maxOutputTokens } : {}),
    },
  };
  if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };
  if (req.webSearch) body.tools = [{ googleSearch: {} }];

  const url = `${providerApiBase('gemini')}/models/${encodeURIComponent(model)}:generateContent`;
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
  const joined = parts.map((part: any) => (typeof part?.text === 'string' ? part.text : '')).join('');
  const baseText = requireText('gemini', joined, model);
  const sources = req.webSearch ? extractGeminiGroundingSources(json) : [];
  const text = baseText + formatSourcesFooter(sources);
  const usage = json?.usageMetadata;
  return {
    text,
    provider: 'gemini',
    model,
    ...(req.webSearch ? { webSearchApplied: true, sources } : {}),
    usage: {
      promptTokens: num(usage?.promptTokenCount),
      // thoughtsTokenCount (modèles qui réfléchissent) est facturé au tarif de sortie.
      completionTokens: num(usage?.candidatesTokenCount) + num(usage?.thoughtsTokenCount),
      ...(typeof usage?.thoughtsTokenCount === 'number' ? { thoughtsTokens: usage.thoughtsTokenCount } : {}),
      totalTokens: num(usage?.totalTokenCount),
      measured: typeof usage?.totalTokenCount === 'number',
    },
  };
}

function interactionOutputText(response: any): string {
  if (typeof response?.output_text === 'string' && response.output_text.trim()) return response.output_text;
  const steps: any[] = Array.isArray(response?.steps) ? response.steps : [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (step?.type === 'user_input') break;
    if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
    return step.content
      .map((part: any) => (part?.type === 'text' && typeof part.text === 'string' ? part.text : ''))
      .join('');
  }
  return '';
}

function isApiCompatibilityError(error: unknown): boolean {
  return error instanceof AiProviderError && [400, 404, 405, 501].includes(error.status ?? 0);
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
