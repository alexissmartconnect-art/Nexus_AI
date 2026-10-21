/** Mapping du catalogue Google vers les modèles réellement appelables par l'adaptateur texte. */
export interface GeminiApiModel {
  name?: unknown;
  displayName?: unknown;
  description?: unknown;
  inputTokenLimit?: unknown;
  outputTokenLimit?: unknown;
  supportedGenerationMethods?: unknown;
  supportedActions?: unknown;
}

export interface GeminiCompatibleCatalogModel {
  id: string;
  label: string;
  name: string;
  provider: 'gemini';
  tagline: string;
  description: string;
  maxTokens: number;
  maxOutputTokens: number;
  capabilities: string[];
  caps: string[];
  tier: 1;
  cost: 'paid';
  costStatus: 'unknown';
  contextWindow: string;
  contextWindowNum?: number;
  isLive: true;
  status: 'available';
  isFreeTier: false;
  isOfficial: true;
}

/**
 * Ne publie que les modèles que la clé Google de l'utilisateur peut réellement appeler
 * pour de la génération texte. Les noms de modèle sont normalisés pour être réutilisables
 * directement dans l'endpoint Interactions ou generateContent.
 */
export function mapGeminiApiModel(model: GeminiApiModel): GeminiCompatibleCatalogModel | null {
  const rawName = typeof model.name === 'string' ? model.name.trim() : '';
  const id = rawName.replace(/^models\//i, '');
  if (!/^(gemini|learnlm|gemma)(?:[-/]|$)/i.test(id)) return null;
  // This adapter returns text; specialized embedding, image, audio, and live models use other APIs.
  if (/(embedding|image|tts|transcrib|\blive\b|lyria|robotics)/i.test(id)) return null;

  const methods = [model.supportedGenerationMethods, model.supportedActions]
    .filter(Array.isArray)
    .flatMap((list) => list.filter((method): method is string => typeof method === 'string'));
  const supportsGenerateContent = methods.some((method) => /^(generatecontent|generate_content)$/i.test(method));
  const supportsInteractions = methods.some((method) => /interaction/i.test(method));
  if (!supportsGenerateContent && !supportsInteractions) return null;

  const displayName = typeof model.displayName === 'string' && model.displayName.trim()
    ? model.displayName.trim()
    : id;
  const description = typeof model.description === 'string' && model.description.trim()
    ? model.description.trim()
    : `Modèle Google ${id}, listé comme compatible avec l’API de génération Gemini.`;
  const inputLimit = positiveInteger(model.inputTokenLimit);
  const outputLimit = positiveInteger(model.outputTokenLimit);

  return {
    id,
    label: displayName,
    name: displayName,
    provider: 'gemini',
    tagline: 'Disponible via l’API Google Gemini',
    description,
    maxTokens: inputLimit ?? 0,
    maxOutputTokens: outputLimit ?? 8192,
    capabilities: ['text'],
    caps: ['text'],
    tier: 1,
    cost: 'paid',
    costStatus: 'unknown',
    contextWindow: inputLimit ? `${inputLimit.toLocaleString('fr-FR')} tokens` : 'Non précisé',
    ...(inputLimit ? { contextWindowNum: inputLimit } : {}),
    isLive: true,
    status: 'available',
    isFreeTier: false,
    isOfficial: true,
  };
}

function positiveInteger(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}
