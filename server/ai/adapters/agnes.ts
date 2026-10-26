import { providerApiBase } from '../../config/providerUrls';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { AGNES_FLASH, redirectDeadModel } from '../../../src/lib/modelDefaults';
import { runOpenAiCompatible } from './openaiCompat';

export function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const model = redirectDeadModel(req.model || AGNES_FLASH).replace(/^agnes\//i, '');
  return runOpenAiCompatible('agnes', `${providerApiBase('agnes')}/chat/completions`, { ...req, model }, ctx);
}
