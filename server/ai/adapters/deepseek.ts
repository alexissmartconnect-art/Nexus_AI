import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

export function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const model = (req.model || 'deepseek-chat').replace(/^deepseek\//i, '');
  return runOpenAiCompatible('deepseek', 'https://api.deepseek.com/chat/completions', { ...req, model }, ctx);
}
