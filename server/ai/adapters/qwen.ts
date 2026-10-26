import { resolveProviderApiBase, providerKeyUrl } from '../../config/providerUrls';
import { AiProviderError, type AiAdapterContext, type AiProviderResult, type AiRunRequest } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

/**
 * Qwen / Alibaba Model Studio : la clé, l'hôte et les modèles sont propres à la RÉGION choisie par l'utilisateur
 * (International/Singapour par défaut, Europe/Francfort via hôte d'espace de travail, Chine/Pékin).
 */
export function qwenBaseUrl(ctx: Pick<AiAdapterContext, 'region'>): string {
  const base = resolveProviderApiBase('qwen', ctx.region?.id, ctx.region?.workspaceId);
  if (base) return base;
  throw new AiProviderError(
    'qwen',
    'config',
    `Qwen : la région Europe (Francfort) exige l'identifiant d'espace de travail Model Studio (Réglages > Qwen > Région). Crée-le ou copie-le ici : ${providerKeyUrl('qwen', 'europe')}`
  );
}

export function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const model = (req.model || 'qwen-plus').replace(/^(qwen|dashscope)\//i, '');
  return runOpenAiCompatible('qwen', `${qwenBaseUrl(ctx)}/chat/completions`, { ...req, model }, ctx);
}
