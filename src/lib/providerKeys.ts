/**
 * Construction d’une carte { fournisseur → clé } à partir des enregistrements du Coffre API.
 * Normalise les alias historiques (google → gemini, claude → anthropic, dashscope → qwen)
 * et écarte les clés vides ou les libellés « placeholder » (ex. « Intégré au serveur »).
 */

export interface ApiKeyLike {
  id?: string;
  provider?: string;
  key?: string;
}

export const SUPPORTED_TEXT_PROVIDERS = [
  'gemini',
  'openrouter',
  'groq',
  'mistral',
  'openai',
  'anthropic',
  'deepseek',
  'qwen',
  'agnes',
] as const;

export type ProviderKeysMap = Partial<Record<(typeof SUPPORTED_TEXT_PROVIDERS)[number], string>>;

export function normalizeProviderId(rawProvider?: string, rawId?: string): string {
  const p = String(rawProvider || '').trim().toLowerCase();
  const id = String(rawId || '').trim().toLowerCase();
  if (p === 'google' || p === 'gemini' || id === 'k_gemini_server' || id === 'k_gemini' || id === 'k_google') return 'gemini';
  if (p === 'claude' || p === 'anthropic' || id === 'k_anthropic' || id === 'k_claude') return 'anthropic';
  if (p === 'dashscope' || p === 'alibaba' || p === 'qwen' || id === 'k_qwen' || id === 'k_dashscope') return 'qwen';
  if ((SUPPORTED_TEXT_PROVIDERS as readonly string[]).includes(p)) return p;
  for (const official of SUPPORTED_TEXT_PROVIDERS) {
    if (id === `k_${official}`) return official;
  }
  return p;
}

export function isUsableApiKey(rawKey?: string | null, provider?: string): boolean {
  if (!rawKey || typeof rawKey !== 'string') return false;
  const trimmed = rawKey.trim();
  if (trimmed.length < 8) return false;
  if (
    trimmed.includes(' ') ||
    trimmed.includes('\n') ||
    trimmed.includes('Intégré') ||
    trimmed.includes('serveur') ||
    trimmed.includes('Studio') ||
    trimmed.toLowerCase().includes('placeholder')
  ) {
    return false;
  }
  if ((provider === 'gemini' || provider === 'google') && trimmed.length < 15) return false;
  return true;
}

/** Première clé utilisable par fournisseur (les enregistrements vides n’écrasent jamais une vraie clé). */
export function buildProviderKeysMap(records: ApiKeyLike[] | undefined | null): ProviderKeysMap {
  const map: ProviderKeysMap = {};
  for (const record of records || []) {
    if (!record) continue;
    const provider = normalizeProviderId(record.provider, record.id);
    if (!(SUPPORTED_TEXT_PROVIDERS as readonly string[]).includes(provider)) continue;
    const typed = provider as keyof ProviderKeysMap;
    if (map[typed]) continue;
    if (isUsableApiKey(record.key, provider)) {
      map[typed] = String(record.key).trim();
    }
  }
  return map;
}
