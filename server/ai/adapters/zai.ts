import { providerApiBase, resolveProviderApiBase } from '../../config/providerUrls';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

/** API internationale api.z.ai (région Chine : open.bigmodel.cn), compatible OpenAI. */
export async function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const resolved = resolveProviderApiBase('zai', ctx.region?.id, ctx.region?.workspaceId);
  const base = (resolved || providerApiBase('zai')).replace(/\/+$/, '');
  return runOpenAiCompatible('zai', `${base}/chat/completions`, req, ctx);
}
