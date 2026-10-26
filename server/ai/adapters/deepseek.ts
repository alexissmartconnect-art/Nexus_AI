import { providerApiBase } from '../../config/providerUrls';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

export function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const model = (req.model || 'deepseek-chat').replace(/^deepseek\//i, '');
  return runOpenAiCompatible('deepseek', `${providerApiBase('deepseek')}/chat/completions`, { ...req, model }, ctx);
}
