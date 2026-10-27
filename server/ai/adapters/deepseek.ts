import { normalizeDeepseekDirectModel } from '../../../src/lib/modelDefaults';
import { providerApiBase } from '../../config/providerUrls';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

export function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const model = normalizeDeepseekDirectModel(req.model);
  return runOpenAiCompatible('deepseek', `${providerApiBase('deepseek')}/chat/completions`, { ...req, model }, ctx);
}
