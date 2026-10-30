import { HF_ROUTER_BASE, hfWireModel, resolveHfModel, sharedHfCatalog } from '../huggingfaceCatalog';
import { AiProviderError, type AiAdapterContext, type AiProviderResult, type AiRunRequest } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

/**
 * Hugging Face Inference Providers (routeur compatible OpenAI). Jeton HF de l'utilisateur (BYOK).
 * Modèle retiré : remplacé par un successeur du catalogue vivant AVANT l'appel, puis une seconde fois après un 404.
 */
export async function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const url = `${HF_ROUTER_BASE}/chat/completions`;
  const entries = await sharedHfCatalog.list(ctx.fetchImpl).catch(() => null);
  const resolved = resolveHfModel(req.model, entries);
  try {
    return await runOpenAiCompatible('huggingface', url, { ...req, model: hfWireModel(req.model, resolved) }, ctx);
  } catch (err) {
    if (!(err instanceof AiProviderError) || err.kind !== 'not_found') throw err;
    const fallback = resolveHfModel('', (entries ?? []).filter((e) => e.id !== resolved));
    if (!fallback || fallback === resolved) throw err;
    return runOpenAiCompatible('huggingface', url, { ...req, model: hfWireModel(req.model, fallback) }, ctx);
  }
}
