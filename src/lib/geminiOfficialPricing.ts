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
 * VIDÉO — modèles de génération vidéo de l'API Gemini (relevé du 30/11/2026) :
 *   https://ai.google.dev/gemini-api/docs/pricing (prix) · https://ai.google.dev/gemini-api/docs/video (liste)
 *   · https://ai.google.dev/gemini-api/docs/omni (capacités).
 * Veo 3.1 Preview (veo-3.1-generate-preview, -fast-, -lite-) a été ARRÊTÉ dans l'API Gemini le 22/10/2026 : plus aucun prix Veo ici.
 * Facturation officielle = jetons de sortie vidéo × prix du million de jetons ; le nombre de jetons par seconde est publié
 * par résolution, d'où un prix par seconde EXACT (pas l'arrondi « ≈ 0,07 $/s » de la page).
 */
export type GeminiVideoResolution = '360p' | '720p' | '1080p' | '4k';

export interface GeminiVideoModel {
  id: string;
  label: string;
  /** Prix du million de jetons de sortie vidéo (USD, palier payant ; pas de palier gratuit). */
  videoOutputPerM: number;
  /** Prix du million de jetons d'entrée (texte / image / vidéo) et de sortie texte (réflexion incluse). */
  inputPerM: number;
  textOutputPerM: number;
  /** Jetons de sortie facturés par seconde de vidéo, par résolution (valeurs publiées). */
  tokensPerSecond: Partial<Record<GeminiVideoResolution, number>>;
  minSeconds: number;
  maxSeconds: number;
  /** Génération clip par clip (Interactions API) ; false = monde interactif en temps réel (non branché). */
  clip: boolean;
  note: string;
}

export const GEMINI_VIDEO_MODELS: Record<string, GeminiVideoModel> = {
  'gemini-omni-1.2-flash': {
    id: 'gemini-omni-1.2-flash', label: 'Gemini Omni 1.2 Flash (Google)', videoOutputPerM: 12, inputPerM: 1.5, textOutputPerM: 9,
    tokensPerSecond: { '360p': 1931, '720p': 5792, '1080p': 8688, '4k': 17376 }, minSeconds: 3, maxSeconds: 15, clip: true,
    note: 'Audio natif inclus. 1080p et 4K sont suréchantillonnés. Palier payant uniquement.',
  },
  'gemini-omni-1.1-flash': {
    id: 'gemini-omni-1.1-flash', label: 'Gemini Omni 1.1 Flash (Google)', videoOutputPerM: 17.5, inputPerM: 1.5, textOutputPerM: 9,
    tokensPerSecond: { '720p': 5792 }, minSeconds: 3, maxSeconds: 10, clip: true,
    note: 'Génération précédente : à partir du 03/12/2026, routé vers gemini-omni-1.2-flash et facturé au tarif 1.2.',
  },
  'genie-4': {
    id: 'genie-4', label: 'Genie 4 (monde interactif, Google)', videoOutputPerM: 17.5, inputPerM: 1.5, textOutputPerM: 9,
    tokensPerSecond: { '720p': 5760 }, minSeconds: 1, maxSeconds: 3600, clip: false,
    note: 'Monde interactif 16:9 à 24 i/s en temps réel (WebRTC), audio inclus, ≈ 6,05 $/min. Pas un générateur de clip : non branché.',
  },
};

/** Prix par seconde (USD) dérivés des jetons publiés : 5 792 × 12 $/M = 0,069504 $/s en 720p, etc. */
export const GEMINI_VIDEO_PRICE_PER_SECOND_USD: Record<string, Partial<Record<GeminiVideoResolution, number>>> = Object.fromEntries(
  Object.values(GEMINI_VIDEO_MODELS).map((m) => [
    m.id,
    Object.fromEntries(Object.entries(m.tokensPerSecond).map(([res, tps]) => [res, Number((((tps as number) * m.videoOutputPerM) / 1_000_000).toFixed(6))])),
  ])
);

const normVideoModel = (model: string) => String(model ?? '').trim().toLowerCase().replace(/^(?:gemini|google|models)[:/]/, '');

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

/** Prix d'une vidéo (USD) à confirmer AVANT de la lancer ; null si le modèle ou la résolution n'est pas publié (« prix non communiqué »). */
export function geminiVideoCostUsd(model: string, seconds: number, resolution: string = '720p'): number | null {
  const perSecond = GEMINI_VIDEO_PRICE_PER_SECOND_USD[normVideoModel(model)]?.[String(resolution).toLowerCase() as GeminiVideoResolution];
  if (perSecond === undefined || !(seconds > 0)) return null;
  return Number((perSecond * seconds).toFixed(4));
}

/** Coût RÉEL d'une vidéo à partir des jetons renvoyés par l'API (entrée, sortie vidéo, réflexion) ; null si non communiqué. */
export function geminiVideoRealCostUsd(
  model: string,
  usage: { inputTokens?: number; outputTokens?: number; thoughtTokens?: number } | null | undefined
): number | null {
  const m = GEMINI_VIDEO_MODELS[normVideoModel(model)];
  if (!m || !usage || typeof usage.outputTokens !== 'number') return null;
  const usd = ((usage.inputTokens ?? 0) * m.inputPerM + usage.outputTokens * m.videoOutputPerM + (usage.thoughtTokens ?? 0) * m.textOutputPerM) / 1_000_000;
  return Number(usd.toFixed(6));
}
