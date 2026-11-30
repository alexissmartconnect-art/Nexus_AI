/**
 * Tarifs des modèles média (vidéo d'abord, puis image, audio, texte) et estimation AVANT appel.
 *
 * Module pur (aucun import Node) : le serveur et l'interface l'utilisent à l'identique.
 * Lecture simple : `tariffs.get(id)`, `tariffs.list(kind?)`. Une source dynamique de tarifs peut la remplacer
 * via `setTariffSource()` sans toucher aux appelants.
 * Les montants sont en USD au tarif public, convertis en EUR avec USD_TO_EUR et ARRONDIS AU-DESSUS (jamais sous-estimés).
 */
import { OPENROUTER_VIDEO_SNAPSHOT } from './openrouterVideoSnapshot';
import { GEMINI_PRICING_SOURCE, GEMINI_VIDEO_MODELS, GEMINI_VIDEO_PRICE_PER_SECOND_USD } from './geminiOfficialPricing';

export const MEDIA_USD_TO_EUR = 0.92; // identique à USD_TO_EUR de pricing.ts (non importé pour garder ce module léger)

export type MediaKind = 'video' | 'image' | 'audio' | 'text';
/** second : $/s de sortie · image : $/image · item : $ par génération · mtok : $/million de jetons (usd.in / usd.out). */
export type BillingUnit = 'second' | 'image' | 'item' | 'mtok';

export interface ModelTariff {
  /** `<fournisseur>:<modèle>`, p. ex. `openrouter:google/veo-3.1-lite`. */
  id: string;
  provider: string;
  model: string;
  kind: MediaKind;
  label: string;
  unit: BillingUnit;
  /** Gratuit pour l'utilisateur AUJOURD'HUI (palier gratuit ou promotion). */
  free: boolean;
  /** USD par unité, par résolution (clé minuscule) ; 'default' si le prix ne dépend pas de la résolution. */
  usd: Record<string, number>;
  /** Variante AVEC audio, si le prix diffère. */
  usdAudio?: Record<string, number>;
  /** Prix public quand le modèle est gratuit par promotion (affiché, jamais facturé). */
  listUsd?: Record<string, number>;
  minUsd?: number;
  resolutions?: string[];
  minSeconds?: number;
  maxSeconds?: number;
  /** Durées exactes autorisées (sinon toute valeur entière entre min et max). */
  durations?: number[];
  supportsAudio?: boolean;
  confidence: 'exact' | 'approx';
  note?: string;
}

export interface EstimateQuery {
  seconds?: number;
  resolution?: string;
  audio?: boolean;
  count?: number;
  tokensIn?: number;
  tokensOut?: number;
}

export interface CostEstimate {
  modelId: string;
  kind: MediaKind;
  free: boolean;
  usd: number;
  eur: number;
  /** Valeur au prix public quand c'est gratuit par promotion. */
  listEur: number;
  approx: boolean;
  detail: string;
}

export class EstimateError extends Error {
  constructor(message: string, readonly code: 'UNKNOWN_MODEL' | 'BAD_OPTION') {
    super(message);
  }
}

const ceilTo = (v: number, step: number) => Number((Math.ceil(v / step - 1e-9) * step).toFixed(6));
export const usdToEur = (usd: number) => ceilTo(usd * MEDIA_USD_TO_EUR, 0.001);

function pickRate(map: Record<string, number> | undefined, resolution: string | undefined): number | undefined {
  if (!map) return undefined;
  const r = (resolution || '').toLowerCase();
  if (r && map[r] !== undefined) return map[r];
  return map.default;
}

export function estimateCost(t: ModelTariff, q: EstimateQuery = {}): CostEstimate {
  const res = (q.resolution || '').toLowerCase();
  if (t.resolutions?.length && res && !t.resolutions.some((x) => x.toLowerCase() === res)) {
    throw new EstimateError(`Résolution ${q.resolution} non proposée par ${t.label} (${t.resolutions.join(', ')}).`, 'BAD_OPTION');
  }
  let seconds = 0;
  if (t.unit === 'second') {
    seconds = Number(q.seconds);
    if (!Number.isFinite(seconds) || seconds <= 0) throw new EstimateError('Durée requise (en secondes).', 'BAD_OPTION');
    if (t.durations?.length && !t.durations.includes(seconds)) throw new EstimateError(`Durée ${seconds} s non proposée par ${t.label} (${t.durations.join(', ')} s).`, 'BAD_OPTION');
    if ((t.minSeconds !== undefined && seconds < t.minSeconds) || (t.maxSeconds !== undefined && seconds > t.maxSeconds)) {
      throw new EstimateError(`Durée ${seconds} s hors limites pour ${t.label} (${t.minSeconds ?? 1}–${t.maxSeconds ?? '∞'} s).`, 'BAD_OPTION');
    }
  }
  const compute = (rates: Record<string, number> | undefined): number => {
    const withAudio = q.audio && t.usdAudio ? t.usdAudio : undefined;
    const rate = pickRate(withAudio ?? rates, q.resolution) ?? pickRate(rates, q.resolution);
    if (rate === undefined) throw new EstimateError(`Pas de tarif pour ${t.label}${q.resolution ? ` en ${q.resolution}` : ''}.`, 'BAD_OPTION');
    switch (t.unit) {
      case 'second': return rate * seconds;
      case 'image': return rate * Math.max(1, q.count ?? 1);
      case 'item': return rate * Math.max(1, q.count ?? 1);
      case 'mtok': {
        const out = pickRate({ default: t.usd.out ?? 0 }, undefined) ?? 0;
        const inn = t.usd.in ?? 0;
        return ((q.tokensIn ?? 0) / 1e6) * inn + ((q.tokensOut ?? 0) / 1e6) * out;
      }
    }
  };
  const usdList = t.free ? compute(t.listUsd ?? t.usd) : 0;
  let usd = t.free ? 0 : compute(t.usd);
  if (!t.free && t.minUsd !== undefined) usd = Math.max(usd, t.minUsd);
  const unitTxt = t.unit === 'second' ? `${seconds} s` : t.unit === 'image' ? `${Math.max(1, q.count ?? 1)} image(s)` : t.unit === 'item' ? 'forfait' : 'jetons';
  return {
    modelId: t.id, kind: t.kind, free: t.free,
    usd, eur: t.free ? 0 : usdToEur(usd),
    listEur: t.free ? usdToEur(usdList) : usdToEur(usd),
    approx: t.confidence === 'approx',
    detail: `${t.label} · ${unitTxt}${q.resolution ? ` · ${q.resolution}` : ''}${q.audio ? ' · audio' : ''}`,
  };
}

// ---------------------------------------------------------------------------
// OpenRouter : pricing_skus hétérogènes -> tarif par seconde et par résolution
// ---------------------------------------------------------------------------

const PIXELS: Record<string, [number, number]> = {
  '480p': [854, 480], '768p': [1366, 768], '720p': [1280, 720], '1080p': [1920, 1080], '2k': [2560, 1440], '4k': [3840, 2160],
};

/** Prix USD/s pour une résolution (et avec/sans audio) lu dans pricing_skus ; undefined si non déterminable. */
export function orSkuUsdPerSecond(skus: Record<string, string>, res: string, audio: boolean): number | undefined {
  const num = (k: string): number | undefined => {
    const v = skus[k];
    if (v === undefined) return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };
  const r = res === 'default' ? '' : res;
  const sfx = r ? `_${r}` : '';
  const firstOf = (keys: string[], div = 1): number | undefined => {
    for (const k of keys) { const n = num(k); if (n !== undefined) return n / div; }
    return undefined;
  };
  const cents = firstOf([`cents_per_video_output_second${sfx}`, `cents_per_second_output${sfx}`, 'cents_per_second_output'], 100);
  if (cents !== undefined) return cents;
  const dollars = firstOf(audio
    ? [`duration_seconds_with_audio${sfx}`, 'duration_seconds_with_audio', `text_to_video_duration_seconds${sfx}`, `duration_seconds${sfx}`, 'duration_seconds_without_audio' + sfx, 'duration_seconds_without_audio', 'duration_seconds']
    : [`duration_seconds_without_audio${sfx}`, `text_to_video_duration_seconds${sfx}`, `duration_seconds${sfx}`, 'duration_seconds_without_audio', 'duration_seconds']);
  if (dollars !== undefined) return dollars;
  const px = PIXELS[r || '720p'];
  const perToken = firstOf(audio
    ? [`video_tokens${sfx}`, 'video_tokens']
    : [`video_tokens_without_audio${sfx}`, `video_tokens${sfx}`, 'video_tokens_without_audio', 'video_tokens']);
  if (perToken !== undefined && px) return perToken * ((px[0] * px[1] * 24) / 1024); // formule officielle OpenRouter
  return undefined;
}

export function tariffsFromOpenRouterVideoModels(models: any[], note = 'Tarif OpenRouter (pricing_skus)'): ModelTariff[] {
  const out: ModelTariff[] = [];
  for (const m of models || []) {
    if (!m || typeof m.id !== 'string') continue;
    const skus: Record<string, string> = m.skus ?? m.pricing_skus ?? {};
    const resList: string[] = (m.resolutions ?? m.supported_resolutions) || [];
    const resKeys = resList.length ? resList.map((x) => String(x).toLowerCase()) : ['default'];
    const audioCapable = (m.audio ?? m.generate_audio) !== false && (m.audio ?? m.generate_audio) !== null;
    const usd: Record<string, number> = {};
    const usdAudio: Record<string, number> = {};
    for (const r of resKeys) {
      const base = orSkuUsdPerSecond(skus, r, false);
      if (base === undefined) continue;
      usd[r] = base;
      const withAudio = orSkuUsdPerSecond(skus, r, true);
      if (withAudio !== undefined && Math.abs(withAudio - base) > 1e-12) usdAudio[r] = withAudio;
    }
    if (!Object.keys(usd).length) continue;
    const dur: number[] = ((m.durations ?? m.supported_durations) || []).map(Number).filter(Number.isFinite).sort((a: number, b: number) => a - b);
    const sparse = dur.length > 0 && dur.length < dur[dur.length - 1] - dur[0] + 1;
    const minCents = Number(skus.minimum_cents_per_generation);
    out.push({
      id: `openrouter:${m.id}`, provider: 'openrouter', model: m.id, kind: 'video',
      label: String(m.name || m.id).replace(/^[^:]+:\s*/, ''),
      unit: 'second', free: false, usd, usdAudio: Object.keys(usdAudio).length ? usdAudio : undefined,
      resolutions: resKeys[0] === 'default' ? undefined : resKeys,
      minSeconds: dur[0], maxSeconds: dur[dur.length - 1], durations: sparse ? dur : undefined,
      supportsAudio: audioCapable && Object.keys(usdAudio).length > 0,
      minUsd: Number.isFinite(minCents) && minCents > 0 ? minCents / 100 : undefined,
      confidence: 'exact', note,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Table intégrée
// ---------------------------------------------------------------------------

export const GEMINI_THINKING_NOTE = '≈ : jetons de réflexion du modèle non inclus (quelques centimes en plus, coût réel inscrit dans Coûts).';

/** Vidéo Google (API Gemini, clé de l'utilisateur) : prix dérivés de la grille officielle, audio natif inclus ; ≈ car la réflexion s'ajoute. */
export function geminiVideoTariffs(): ModelTariff[] {
  return Object.values(GEMINI_VIDEO_MODELS).filter((m) => m.clip).map((m) => {
    const usd = { ...GEMINI_VIDEO_PRICE_PER_SECOND_USD[m.id] } as Record<string, number>;
    const resolutions = Object.keys(usd);
    return {
      id: `gemini:${m.id}`, provider: 'gemini', model: m.id, kind: 'video' as const, label: m.label,
      unit: 'second' as const, free: false, usd, usdAudio: usd, resolutions, minSeconds: m.minSeconds, maxSeconds: m.maxSeconds,
      // ≈ : la grille donne les jetons vidéo par seconde ; les jetons de réflexion (facturés en plus) ne sont connus qu'après.
      supportsAudio: true, confidence: 'approx' as const,
      note: `${m.note} ${GEMINI_THINKING_NOTE} Source : ${GEMINI_PRICING_SOURCE}`,
    };
  });
}

const FREE_AGNES_RES = ['720p'];

export const BUILTIN_VIDEO_TARIFFS: ModelTariff[] = [
  {
    id: 'agnes:agnes-video-2.5-flash', provider: 'agnes', model: 'agnes-video-2.5-flash', kind: 'video', label: 'Agnes Video 2.5 Flash',
    unit: 'second', free: true, usd: { '720p': 0 }, listUsd: { '720p': 0.025 }, resolutions: FREE_AGNES_RES, minSeconds: 4, maxSeconds: 12,
    confidence: 'exact', note: 'Gratuit pendant la promotion Agnes (prix public 0,025 $/s). 720P uniquement, 1 requête/minute.',
  },
  {
    id: 'agnes:agnes-video-2.5', provider: 'agnes', model: 'agnes-video-2.5', kind: 'video', label: 'Agnes Video 2.5',
    unit: 'second', free: false, usd: { '720p': 0.025, '1080p': 0.04, '1k': 0.04, '2k': 0.055 }, resolutions: ['720p', '1080p', '1k', '2k'], minSeconds: 4, maxSeconds: 12,
    confidence: 'exact', note: 'Payant : 0,025 $/s en 720P, 0,04 $/s en 1080P/1K, 0,055 $/s en 2K.',
  },
  {
    id: 'minimax:video-01', provider: 'minimax', model: 'video-01', kind: 'video', label: 'MiniMax Video-01 (Hailuo)',
    unit: 'item', free: false, usd: { default: 0.5 }, minSeconds: 6, maxSeconds: 6, durations: [6],
    confidence: 'approx', note: 'Modèle historique, absent de la grille officielle : ≈ 0,42–0,50 $ la vidéo de 6 s chez les revendeurs. Estimation prudente.',
  },
  {
    id: 'fal:fal-ai/kling-video/v2.1/master/text-to-video', provider: 'fal', model: 'fal-ai/kling-video/v2.1/master/text-to-video', kind: 'video', label: 'Kling 2.1 Master (fal)',
    unit: 'second', free: false, usd: { default: 0.28 }, minSeconds: 5, maxSeconds: 10, durations: [5, 10],
    confidence: 'exact', note: 'fal.ai : 1,40 $ pour 5 s, 0,28 $ par seconde.',
  },
  ...geminiVideoTariffs(),
  ...tariffsFromOpenRouterVideoModels(OPENROUTER_VIDEO_SNAPSHOT, 'Tarif OpenRouter du 27/10/2026'),
];

// ---------------------------------------------------------------------------
// Lecture simple (remplaçable par une source dynamique)
// ---------------------------------------------------------------------------

export interface TariffSource {
  get(id: string): ModelTariff | undefined;
  list(kind?: MediaKind): ModelTariff[];
}

export class TariffRegistry implements TariffSource {
  private readonly map = new Map<string, ModelTariff>();
  constructor(initial: ModelTariff[] = []) { this.upsert(initial); }
  upsert(list: ModelTariff[]): void { for (const t of list) this.map.set(t.id, t); }
  get(id: string): ModelTariff | undefined { return this.map.get(id); }
  list(kind?: MediaKind): ModelTariff[] { return [...this.map.values()].filter((t) => !kind || t.kind === kind); }
}

export const builtinTariffs = new TariffRegistry(BUILTIN_VIDEO_TARIFFS);
let activeSource: TariffSource = builtinTariffs;
export function setTariffSource(src: TariffSource): void { activeSource = src; }
export function resetTariffSource(): void { activeSource = builtinTariffs; }

export const tariffs: TariffSource = {
  get: (id) => activeSource.get(id),
  list: (kind) => activeSource.list(kind),
};

/** Montant lisible : « 0,45 € », « < 0,01 € » ; l'approximation est annoncée par « ≈ ». */
export function formatEur(eur: number, approx = false): string {
  if (eur <= 0) return '0 €';
  const txt = eur < 0.01 ? '< 0,01' : eur.toFixed(2).replace('.', ',');
  return `${approx ? '≈ ' : ''}${txt} €`;
}
