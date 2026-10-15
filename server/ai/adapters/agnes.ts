import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

export function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const model = (req.model || 'agnes-2.5-flash').replace(/^agnes\//i, '');
  return runOpenAiCompatible('agnes', 'https://apihub.agnes-ai.com/v1/chat/completions', { ...req, model }, ctx);
}
