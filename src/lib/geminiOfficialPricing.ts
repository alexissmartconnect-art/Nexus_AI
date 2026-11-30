/**
 * Grille OFFICIELLE Gemini API, palier payant (USD par million de jetons), relevée sur
 * https://ai.google.dev/gemini-api/docs/pricing le 30/11/2026. Module pur (client + serveur + tests).
 * Aucun prix inventé : un modèle absent de la grille renvoie `null` (« tarif non communiqué »).
 * Les jetons de réflexion (thoughtsTokenCount) sont facturés au tarif de sortie.
 */
export const GEMINI_PRICING_SOURCE = 'https://ai.google.dev/gemini-api/docs/pricing';
export const GEMINI_PRICING_VERIFIED_AT = '2026-11-30';

export interface GeminiTokenPrice {
  inputPerM: number;
  outputPerM: number;
  note?: string;
}

const FLASH_2026: GeminiTokenPrice = { inputPerM: 0.75, outputPerM: 3.75, note: 'tarif jusqu’au 31/12/2026 (1,50 $ / 7,50 $ à partir du 01/01/2027)' };

export const GEMINI_PAID_TOKEN_PRICES: Record<string, GeminiTokenPrice> = {
  'gemini-3.8-flash': FLASH_2026,
  'gemini-3.6-flash': FLASH_2026,
  // gemini-3.5-flash n'a plus de ligne propre : l'API répond avec modelVersion « gemini-3.6-flash » (appel réel du 30/11/2026).
  'gemini-3.5-flash': { ...FLASH_2026, note: `servi par gemini-3.6-flash ; ${FLASH_2026.note}` },
  'gemini-3.5-flash-lite': { inputPerM: 0.3, outputPerM: 2.5 },
  'gemini-3.1-flash-lite': { inputPerM: 0.25, outputPerM: 1.5, note: 'entrée audio : 0,50 $' },
  'gemini-3.1-pro-preview': { inputPerM: 2, outputPerM: 12, note: 'prompts ≤ 200k jetons' },
  'gemini-omni-1.2-flash': { inputPerM: 1.5, outputPerM: 9, note: 'sortie vidéo : 12 $ / M jetons (voir prix par seconde)' },
};

/**
 * Vidéo Gemini Omni Flash : prix effectif par seconde publié (5 792 jetons/s en 720p au tarif standard).
 * Veo 3.1 Preview a été arrêté dans l'API Gemini le 22/10/2026 : plus de prix Veo sur la grille.
 */
export const GEMINI_VIDEO_PRICE_PER_SECOND_USD: Record<string, Partial<Record<'360p' | '720p' | '1080p' | '4k', number>>> = {
  'gemini-omni-1.2-flash': { '360p': 0.023, '720p': 0.07, '1080p': 0.104, '4k': 0.209 },
  // Routé vers 1.2 (et facturé au tarif 1.2) à partir du 03/12/2026.
  'gemini-omni-1.1-flash': { '720p': 0.1 },
};

export interface MeasuredTokens {
  promptTokens?: number;
  /** Sortie facturée, réflexion INCLUSE. */
  completionTokens?: number;
}

/** Coût USD au tarif payant officiel ; null si le modèle n'est pas sur la grille ou si les jetons ne sont pas communiqués. */
export function geminiPaidCostUsd(model: string | undefined | null, tokens: MeasuredTokens | null | undefined): number | null {
  const price = GEMINI_PAID_TOKEN_PRICES[String(model ?? '').trim().toLowerCase().replace(/^(?:gemini|google|models)\//, '')];
  if (!price || !tokens) return null;
  const input = tokens.promptTokens;
  const output = tokens.completionTokens;
  if (typeof input !== 'number' || typeof output !== 'number') return null;
  return (input / 1_000_000) * price.inputPerM + (output / 1_000_000) * price.outputPerM;
}

/** Prix d'une vidéo (USD) à confirmer AVANT de la lancer ; null si le modèle ou la résolution n'est pas publié. */
export function geminiVideoCostUsd(model: string, seconds: number, resolution: '360p' | '720p' | '1080p' | '4k' = '720p'): number | null {
  const perSecond = GEMINI_VIDEO_PRICE_PER_SECOND_USD[model]?.[resolution];
  if (perSecond === undefined || !(seconds > 0)) return null;
  return Number((perSecond * seconds).toFixed(4));
}
