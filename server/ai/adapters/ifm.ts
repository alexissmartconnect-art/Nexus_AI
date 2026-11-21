import { providerApiBase } from '../../config/providerUrls';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { AiProviderError } from '../types';
import { runOpenAiCompatible } from './openaiCompat';

const BASE = providerApiBase('ifm');

/** Texte seulement : une image jointe n'est pas envoyée à IFM (le modèle ne les lit pas). */
export async function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  if (req.messages.some((m) => m.media?.some((part) => part.mimeType.startsWith('image/')))) {
    throw new AiProviderError('ifm', 'unsupported', 'IFM K2 Horizon n’accepte que du texte (pas d’images).');
  }
  const headers: Record<string, string> = {};
  if (req.sessionId) headers['X-Session-ID'] = req.sessionId;
  return runOpenAiCompatible('ifm', `${BASE}/chat/completions`, req, ctx, {
    defaultTemperature: 1.0,
    defaultTopP: 0.95,
    extraHeaders: headers,
    stripLeadingNewline: true,
    includeReasoning: true,
  });
}
