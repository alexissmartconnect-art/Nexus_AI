import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

export function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  return runOpenAiCompatible('groq', 'https://api.groq.com/openai/v1/chat/completions', req, ctx);
}
