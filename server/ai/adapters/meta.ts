import { providerApiBase } from '../../config/providerUrls';
import { metaBaseModelId, metaReasoningEffort } from '../metaCatalog';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

/**
 * Meta Muse (Meta Model API), clé de l'utilisateur (BYOK). Un seul chemin : l'endpoint Chat Completions compatible OpenAI,
 * sans état côté serveur (« the API does not retain state between requests », dev.meta.ai/docs/protocols/chat-completions) ;
 * flux SSE, erreurs (402 facturation, 429…) et usage passent par l'adaptateur partagé.
 * Modèle retiré (404) : l'orchestrateur le remplace par un successeur de la liste vivante GET /v1/models de la clé (liveCatalog).
 * Une variante « -contributor » (entraînement sur le contenu) est toujours ramenée à son modèle Standard.
 */
export function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const model = metaBaseModelId(req.model).replace(/-contributor$/i, '');
  return runOpenAiCompatible('meta', `${providerApiBase('meta')}/chat/completions`, { ...req, model }, ctx, {
    reasoningEffort: metaReasoningEffort(),
  });
}
