import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

export function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  return runOpenAiCompatible('mistral', 'https://api.mistral.ai/v1/chat/completions', req, ctx);
}
