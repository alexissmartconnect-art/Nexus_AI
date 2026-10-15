import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

export function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const model = (req.model || 'qwen-plus').replace(/^(qwen|dashscope)\//i, '');
  return runOpenAiCompatible(
    'qwen',
    'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',
    { ...req, model },
    ctx
  );
}
