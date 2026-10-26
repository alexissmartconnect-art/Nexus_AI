import { providerApiBase } from '../../config/providerUrls';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

export function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const model = (req.model || 'gpt-4o-mini').replace(/^openai\//i, '');
  return runOpenAiCompatible('openai', `${providerApiBase('openai')}/chat/completions`, { ...req, model }, ctx);
}
