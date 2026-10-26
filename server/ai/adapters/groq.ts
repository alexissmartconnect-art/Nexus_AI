import { providerApiBase } from '../../config/providerUrls';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { GROQ_GPT_OSS_120B, redirectDeadModel, stripRoutingPrefix } from '../../../src/lib/modelDefaults';
import { runOpenAiCompatible } from './openaiCompat';

export function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  // Préfixe de routage « groq/ » retiré, modèle retiré (llama-3.3…, mixtral…) redirigé avant l'appel.
  const model = stripRoutingPrefix(redirectDeadModel(req.model || GROQ_GPT_OSS_120B), 'groq');
  return runOpenAiCompatible('groq', `${providerApiBase('groq')}/chat/completions`, { ...req, model }, ctx);
}
