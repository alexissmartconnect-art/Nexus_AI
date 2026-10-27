/**
 * Catalogue des TARIFS versionné et daté (fonctions pures, sans réseau : partagé client / serveur / tests).
 *
 *  - Chaque ligne porte sa source et sa date de vérification : aucun prix inventé.
 *  - Mise à jour automatique : l'API OpenRouter et le JSON litellm (prix par token), la BCE / open.er-api (change),
 *    et une lecture « au mieux » des pages officielles pour les abonnements (aucune API officielle n'existe).
 *  - Toute valeur extraite est VALIDÉE (bornes plausibles, variation maximale d'un mois à l'autre). Une valeur
 *    refusée ou introuvable laisse l'ancien prix en place, signalé « à vérifier » / « non vérifié ».
 */

export type Currency = 'USD' | 'EUR';

export interface PriceSource {
  url: string;
  label: string;
}

/** verified : lu sur la source officielle à `verifiedAt` · to_review : valeur lue refusée, ancien prix gardé · unverified : non relu. */
export type PriceStatus = 'verified' | 'to_review' | 'unverified';

export interface SubscriptionPrice {
  id: string;
  label: string;
  vendor: string;
  /** Prix mensuel (facturation mensuelle), dans la devise de la page lue. */
  amount: number;
  currency: Currency;
  source: PriceSource;
  /** Date (AAAA-MM-JJ) de la dernière vérification réussie de ce prix. */
  verifiedAt: string;
  verifiedBy: 'auto' | 'manual';
  status: PriceStatus;
  note?: string;
}

export interface ModelPrice {
  /** Identifiant du catalogue interne (MASTER_MODELS_CATALOG). */
  id: string;
  /** USD par million de tokens. */
  promptPerM: number;
  completionPerM: number;
  source: PriceSource;
  /** Clé lue dans la source (ex. « google/gemini-3.5-flash »). */
  sourceKey: string;
  verifiedAt: string;
}

export interface FxRate {
  base: 'USD';
  quote: 'EUR';
  rate: number;
  /** Date du taux publié par la source (AAAA-MM-JJ). */
  date: string;
  source: PriceSource;
}

export interface RefreshOutcome {
  /** Horodatage ISO de la tentative. */
  at: string;
  sources: Record<string, { ok: boolean; detail: string }>;
}

export interface PricingCatalog {
  schemaVersion: 1;
  /** Version du catalogue (date de la dernière modification du fichier de repli ou du cache). */
  catalogVersion: string;
  subscriptions: SubscriptionPrice[];
  models: ModelPrice[];
  fx: FxRate;
  lastRefresh?: RefreshOutcome;
}

/* ───────────────────────── Bornes et validation ───────────────────────── */

export const SUBSCRIPTION_MIN = 1;
export const SUBSCRIPTION_MAX = 600;
/** Variation mensuelle maximale acceptée pour un abonnement (±50 %). */
export const SUBSCRIPTION_MAX_VARIATION = 0.5;
export const MODEL_MAX_PER_M_USD = 1000;
/** Facteur maximal (×4 ou ÷4) entre deux relevés automatiques d'un même modèle. */
export const MODEL_MAX_FACTOR = 4;
export const FX_MIN = 0.5;
export const FX_MAX = 1.5;
export const FX_MAX_VARIATION = 0.15;
/** Au-delà, l'interface affiche un avertissement discret. */
export const STALE_AFTER_DAYS = 45;
/** Un cache plus vieux que cela déclenche l'actualisation (mensuelle). */
export const REFRESH_EVERY_DAYS = 30;

const DAY_MS = 86_400_000;

export function isoDate(d: Date | number = new Date()): string {
  return new Date(d).toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, to: Date | number): number {
  const from = Date.parse(fromIso.length === 10 ? `${fromIso}T00:00:00Z` : fromIso);
  if (!Number.isFinite(from)) return Infinity;
  return Math.floor((new Date(to).getTime() - from) / DAY_MS);
}

export function isStale(verifiedAt: string, now: Date | number = new Date(), maxDays = STALE_AFTER_DAYS): boolean {
  return daysBetween(verifiedAt, now) > maxDays;
}

export type Verdict<T> = { ok: true; value: T; reason?: undefined } | { ok: false; reason: string; value?: undefined };

export function toUsd(amount: number, currency: Currency, usdToEur: number): number {
  return currency === 'USD' ? amount : amount / usdToEur;
}

export function toEur(amount: number, currency: Currency, usdToEur: number): number {
  return currency === 'EUR' ? amount : amount * usdToEur;
}

/** Valide un prix d'abonnement candidat contre les bornes et le prix précédent (variation en USD si la devise change). */
export function validateSubscriptionPrice(
  candidate: { amount: number; currency: Currency },
  previous: { amount: number; currency: Currency } | undefined,
  usdToEur: number,
): Verdict<{ amount: number; currency: Currency }> {
  const { amount, currency } = candidate;
  if (currency !== 'USD' && currency !== 'EUR') return { ok: false, reason: 'devise inconnue' };
  if (!Number.isFinite(amount)) return { ok: false, reason: 'montant illisible' };
  if (amount < SUBSCRIPTION_MIN || amount > SUBSCRIPTION_MAX) {
    return { ok: false, reason: `montant hors bornes plausibles (${amount} ${currency})` };
  }
  if (previous && previous.amount > 0) {
    const was = toUsd(previous.amount, previous.currency, usdToEur);
    const now = toUsd(amount, currency, usdToEur);
    const variation = Math.abs(now - was) / was;
    if (variation > SUBSCRIPTION_MAX_VARIATION) {
      return { ok: false, reason: `variation de ${Math.round(variation * 100)} % (> ${SUBSCRIPTION_MAX_VARIATION * 100} %)` };
    }
  }
  return { ok: true, value: { amount: Math.round(amount * 100) / 100, currency } };
}

/** Valide un prix par million de tokens (USD). `previous` : dernier relevé AUTOMATIQUE du même modèle, s'il existe. */
export function validateModelPrice(
  candidate: { promptPerM: number; completionPerM: number },
  previous?: { promptPerM: number; completionPerM: number },
): Verdict<{ promptPerM: number; completionPerM: number }> {
  const { promptPerM, completionPerM } = candidate;
  if (!Number.isFinite(promptPerM) || !Number.isFinite(completionPerM)) return { ok: false, reason: 'prix illisible' };
  if (promptPerM < 0 || completionPerM < 0) return { ok: false, reason: 'prix négatif (tarif dynamique non chiffré)' };
  if (promptPerM === 0 && completionPerM === 0) return { ok: false, reason: 'prix nul (offre gratuite)' };
  if (promptPerM > MODEL_MAX_PER_M_USD || completionPerM > MODEL_MAX_PER_M_USD) return { ok: false, reason: 'prix hors bornes plausibles' };
  if (previous) {
    const checks: Array<[number, number]> = [
      [promptPerM, previous.promptPerM],
      [completionPerM, previous.completionPerM],
    ];
    for (const [next, was] of checks) {
      if (was > 0 && next > 0 && (next / was > MODEL_MAX_FACTOR || was / next > MODEL_MAX_FACTOR)) {
        return { ok: false, reason: `variation supérieure à ×${MODEL_MAX_FACTOR}` };
      }
    }
  }
  const r = (n: number) => Math.round(n * 1e6) / 1e6;
  return { ok: true, value: { promptPerM: r(promptPerM), completionPerM: r(completionPerM) } };
}

export function validateFx(candidateRate: number, previousRate?: number): Verdict<number> {
  if (!Number.isFinite(candidateRate) || candidateRate < FX_MIN || candidateRate > FX_MAX) {
    return { ok: false, reason: 'taux hors bornes plausibles' };
  }
  if (previousRate && Math.abs(candidateRate - previousRate) / previousRate > FX_MAX_VARIATION) {
    return { ok: false, reason: `variation du taux > ${FX_MAX_VARIATION * 100} %` };
  }
  return { ok: true, value: Math.round(candidateRate * 1e5) / 1e5 };
}

/* ───────────────────────── Lecture des pages (abonnements) ───────────────────────── */

const ENTITIES: Record<string, string> = { '&amp;': '&', '&nbsp;': ' ', '&euro;': '€', '&#x27;': "'", '&#39;': "'", '&quot;': '"', '&lt;': '<', '&gt;': '>', '&#36;': '$', '&#8364;': '€' };

/** HTML → texte brut, en temps linéaire (blocs script/style retirés sans regex à retour arrière). */
export function htmlToText(html: string): string {
  const lower = html.toLowerCase();
  let out = '';
  let pos = 0;
  while (pos < html.length) {
    const sIdx = lower.indexOf('<script', pos);
    const stIdx = lower.indexOf('<style', pos);
    const candidates = [sIdx, stIdx].filter((i) => i !== -1);
    if (candidates.length === 0) { out += html.slice(pos); break; }
    const start = Math.min(...candidates);
    const tag = start === sIdx ? 'script' : 'style';
    out += html.slice(pos, start);
    const end = lower.indexOf(`</${tag}`, start);
    if (end === -1) break;
    const gt = lower.indexOf('>', end);
    pos = gt === -1 ? html.length : gt + 1;
  }
  return out
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|nbsp|euro|quot|lt|gt|#x27|#39|#36|#8364);/g, (m) => ENTITIES[m] ?? m)
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SubscriptionSpec {
  id: string;
  label: string;
  vendor: string;
  source: PriceSource;
  /** Repère du plan dans le texte de la page. */
  labelPattern: RegExp;
  /** Le prix doit se trouver dans cette fenêtre après le repère. */
  windowChars: number;
  /** Coupe la fenêtre au plan suivant (évite de lire le prix d'un autre plan). */
  stopPattern?: RegExp;
  /** Le groupe 1 capture le montant ; la devise est lue dans le texte capturé ($, USD, €, EUR). */
  amountPatterns: RegExp[];
}

export function parseAmount(raw: string): number {
  const s = raw.trim();
  // « 21,99 » ou « 1 299,00 » → virgule décimale ; « 19.99 » → point décimal.
  const normalised = /,\d{1,2}$/.test(s) ? s.replace(/[\s.]/g, '').replace(',', '.') : s.replace(/[\s,]/g, '');
  return Number(normalised);
}

export function detectCurrency(matched: string): Currency | null {
  if (/€|\bEUR\b/i.test(matched)) return 'EUR';
  if (/\$|\bUSD\b/i.test(matched)) return 'USD';
  return null;
}

export type ExtractResult = { ok: true; amount: number; currency: Currency; evidence: string; reason?: undefined } | { ok: false; reason: string; amount?: undefined; currency?: undefined; evidence?: undefined };

/** Cherche le prix mensuel d'un plan dans le texte d'une page. Premier repère qui donne un prix ; sinon échec explicite. */
export function extractSubscriptionPrice(text: string, spec: SubscriptionSpec): ExtractResult {
  const flags = spec.labelPattern.flags.includes('g') ? spec.labelPattern.flags : `${spec.labelPattern.flags}g`;
  const labelRe = new RegExp(spec.labelPattern.source, flags);
  let found = false;
  let guard = 0;
  for (let m = labelRe.exec(text); m && guard < 30; m = labelRe.exec(text), guard++) {
    found = true;
    let windowText = text.slice(m.index, m.index + m[0].length + spec.windowChars);
    if (spec.stopPattern) {
      const afterLabel = windowText.slice(m[0].length);
      const stop = afterLabel.search(spec.stopPattern);
      if (stop !== -1) windowText = windowText.slice(0, m[0].length + stop);
    }
    let best: { index: number; amount: number; currency: Currency; evidence: string } | null = null;
    for (const p of spec.amountPatterns) {
      const hit = p.exec(windowText);
      if (!hit || hit[1] === undefined) continue;
      const amount = parseAmount(hit[1]);
      const currency = detectCurrency(hit[0]);
      if (!Number.isFinite(amount) || !currency) continue;
      if (!best || hit.index < best.index) best = { index: hit.index, amount, currency, evidence: hit[0].trim().slice(0, 80) };
    }
    if (best) return { ok: true, amount: best.amount, currency: best.currency, evidence: best.evidence };
  }
  return { ok: false, reason: found ? 'repère trouvé mais aucun prix mensuel lisible' : 'plan introuvable sur la page' };
}

/** Abonnements suivis : où lire le prix mensuel (pages officielles, lecture HTTP simple sans JavaScript). */
export const SUBSCRIPTION_SPECS: SubscriptionSpec[] = [
  {
    id: 'chatgpt_plus',
    label: 'ChatGPT Plus',
    vendor: 'OpenAI',
    source: { url: 'https://developers.openai.com/codex/pricing', label: 'OpenAI — tarifs ChatGPT / Codex' },
    labelPattern: /\bPlus\s+Power a few/,
    windowChars: 140,
    amountPatterns: [/\$\s?(\d{1,3}(?:\.\d{1,2})?)\s*\/\s*month/i],
  },
  {
    id: 'chatgpt_pro',
    label: 'ChatGPT Pro (à partir de)',
    vendor: 'OpenAI',
    source: { url: 'https://developers.openai.com/codex/pricing', label: 'OpenAI — tarifs ChatGPT / Codex' },
    labelPattern: /\bPro\s+Choose the Pro plan/,
    windowChars: 140,
    amountPatterns: [/From\s+\$\s?(\d{1,3}(?:\.\d{1,2})?)\s*\/\s*month/i],
  },
  {
    id: 'claude_pro',
    label: 'Claude Pro',
    vendor: 'Anthropic',
    source: { url: 'https://claude.com/pricing', label: 'Anthropic — claude.com/pricing' },
    labelPattern: /\bPro\s+For everyday work/,
    windowChars: 420,
    amountPatterns: [/\$\s?(\d{1,3}(?:\.\d{1,2})?)\s+if billed monthly/i],
  },
  {
    id: 'claude_max',
    label: 'Claude Max (à partir de)',
    vendor: 'Anthropic',
    source: { url: 'https://claude.com/pricing', label: 'Anthropic — claude.com/pricing' },
    labelPattern: /\bMax\s+For people who work with Claude all day/,
    windowChars: 120,
    amountPatterns: [/From\s+\$\s?(\d{1,3}(?:\.\d{1,2})?)/i],
  },
  {
    id: 'google_ai_plus',
    label: 'Google AI Plus',
    vendor: 'Google',
    source: { url: 'https://gemini.google/subscriptions/', label: 'Google — gemini.google/subscriptions' },
    labelPattern: /Google AI Plus/,
    windowChars: 420,
    stopPattern: /Google AI (?:Pro|Ultra)/,
    amountPatterns: [
      /€\s?(\d{1,3}(?:[.,]\d{2})?)\s*(?:EUR\s*)?\/\s*(?:mois|month|mo)\b/i,
      /(\d{1,3}(?:[.,]\d{2})?)\s*€\s*(?:EUR\s*)?\/\s*(?:mois|month|mo)\b/i,
      /\$\s?(\d{1,3}(?:\.\d{2})?)\s*(?:USD\s*)?\/\s*(?:month|mo)\b/i,
    ],
  },
  {
    id: 'google_ai_pro',
    label: 'Google AI Pro',
    vendor: 'Google',
    source: { url: 'https://gemini.google/subscriptions/', label: 'Google — gemini.google/subscriptions' },
    labelPattern: /Google AI Pro/,
    windowChars: 420,
    stopPattern: /Google AI Ultra/,
    amountPatterns: [
      /€\s?(\d{1,3}(?:[.,]\d{2})?)\s*(?:EUR\s*)?\/\s*(?:mois|month|mo)\b/i,
      /(\d{1,3}(?:[.,]\d{2})?)\s*€\s*(?:EUR\s*)?\/\s*(?:mois|month|mo)\b/i,
      /\$\s?(\d{1,3}(?:\.\d{2})?)\s*(?:USD\s*)?\/\s*(?:month|mo)\b/i,
    ],
  },
];

/* ───────────────────────── Sources machine : OpenRouter, litellm, change ───────────────────────── */

export const OPENROUTER_SOURCE: PriceSource = { url: 'https://openrouter.ai/api/v1/models', label: 'OpenRouter — /api/v1/models' };
export const LITELLM_SOURCE: PriceSource = {
  url: 'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json',
  label: 'litellm — model_prices_and_context_window.json',
};
export const ECB_SOURCE: PriceSource = { url: 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml', label: 'Banque centrale européenne' };
export const OPEN_ER_SOURCE: PriceSource = { url: 'https://open.er-api.com/v6/latest/USD', label: 'open.er-api.com' };

export interface RawPerToken { prompt: number; completion: number }

const num = (v: unknown): number => (typeof v === 'string' || typeof v === 'number' ? Number(v) : NaN);

/** OpenRouter : { data: [{ id, pricing: { prompt, completion } }] } → prix par token en USD. */
export function parseOpenRouterModels(json: unknown): Map<string, RawPerToken> {
  const out = new Map<string, RawPerToken>();
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return out;
  for (const item of data) {
    const m = item as { id?: unknown; pricing?: { prompt?: unknown; completion?: unknown } };
    if (typeof m?.id !== 'string') continue;
    const prompt = num(m.pricing?.prompt);
    const completion = num(m.pricing?.completion);
    if (Number.isFinite(prompt) && Number.isFinite(completion)) out.set(m.id, { prompt, completion });
  }
  return out;
}

/** litellm : { "<clé>": { input_cost_per_token, output_cost_per_token } } → prix par token en USD. */
export function parseLitellmPrices(json: unknown): Map<string, RawPerToken> {
  const out = new Map<string, RawPerToken>();
  if (!json || typeof json !== 'object' || Array.isArray(json)) return out;
  for (const [key, value] of Object.entries(json as Record<string, unknown>)) {
    const v = value as { input_cost_per_token?: unknown; output_cost_per_token?: unknown };
    const prompt = num(v?.input_cost_per_token);
    const completion = num(v?.output_cost_per_token);
    if (Number.isFinite(prompt) && Number.isFinite(completion)) out.set(key, { prompt, completion });
  }
  return out;
}

/** Banque centrale européenne : <Cube time="AAAA-MM-JJ"><Cube currency="USD" rate="1.16"/> → EUR par USD. */
export function parseEcbXml(xml: string): { rate: number; date: string } | null {
  const time = /<Cube[^>]*\btime=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml);
  const usd = /<Cube[^>]*\bcurrency=['"]USD['"][^>]*\brate=['"]([\d.]+)['"]/.exec(xml);
  if (!time || !usd) return null;
  const usdPerEur = Number(usd[1]);
  if (!Number.isFinite(usdPerEur) || usdPerEur <= 0) return null;
  return { rate: 1 / usdPerEur, date: time[1] };
}

/** open.er-api.com : { result: "success", time_last_update_unix, rates: { EUR } } → EUR par USD. */
export function parseOpenErApi(json: unknown): { rate: number; date: string } | null {
  const j = json as { result?: unknown; time_last_update_unix?: unknown; rates?: { EUR?: unknown } };
  if (!j || j.result !== 'success') return null;
  const rate = num(j.rates?.EUR);
  const ts = num(j.time_last_update_unix);
  if (!Number.isFinite(rate) || !Number.isFinite(ts)) return null;
  return { rate, date: isoDate(ts * 1000) };
}

export interface PricedModelRef { id: string; free?: boolean }

export interface ModelSourceKey { source: 'openrouter' | 'litellm'; key: string }

/** Où chercher le prix d'un modèle du catalogue interne (ordre : source la plus directe d'abord). */
export function modelSourceKeys(modelId: string): ModelSourceKey[] {
  if (/:free$/.test(modelId) || modelId === 'openrouter/free' || modelId === 'openrouter/auto' || modelId.startsWith('pollinations/')) return [];
  if (modelId.startsWith('openrouter/')) {
    const key = modelId.slice('openrouter/'.length);
    return [{ source: 'openrouter', key }, { source: 'litellm', key: modelId }];
  }
  if (modelId.startsWith('gemini-')) {
    return [{ source: 'litellm', key: `gemini/${modelId}` }, { source: 'openrouter', key: `google/${modelId}` }];
  }
  if (modelId.startsWith('mistral/') || modelId.startsWith('groq/')) {
    return [{ source: 'litellm', key: modelId }];
  }
  if (/^qwen[\w.-]*$/.test(modelId)) {
    return [{ source: 'litellm', key: `dashscope/${modelId}` }];
  }
  // agnes/* : aucune source publique officielle → le tarif du catalogue reste (jamais déduit d'un revendeur).
  return [];
}

const PER_M = 1_000_000;

export interface ModelRefreshReport {
  accepted: ModelPrice[];
  rejected: Array<{ id: string; reason: string }>;
  /** Modèles sans correspondance dans les sources (tarif de repli conservé). */
  unmatched: string[];
}

/** Calcule les prix à jour des modèles à partir des deux sources déjà téléchargées. Pur et déterministe. */
export function resolveModelPrices(args: {
  modelIds: string[];
  openrouter: Map<string, RawPerToken> | null;
  litellm: Map<string, RawPerToken> | null;
  previous: ModelPrice[];
  today: string;
}): ModelRefreshReport {
  const accepted: ModelPrice[] = [];
  const rejected: Array<{ id: string; reason: string }> = [];
  const unmatched: string[] = [];
  const previousById = new Map(args.previous.map((p) => [p.id, p]));
  for (const id of args.modelIds) {
    const keys = modelSourceKeys(id);
    if (keys.length === 0) continue;
    let hit: { raw: RawPerToken; src: PriceSource; key: string } | null = null;
    let lastReason = '';
    for (const k of keys) {
      const table = k.source === 'openrouter' ? args.openrouter : args.litellm;
      const raw = table?.get(k.key);
      if (!raw) continue;
      const prev = previousById.get(id);
      const verdict = validateModelPrice({ promptPerM: raw.prompt * PER_M, completionPerM: raw.completion * PER_M }, prev);
      if (verdict.ok) {
        hit = { raw, src: k.source === 'openrouter' ? OPENROUTER_SOURCE : LITELLM_SOURCE, key: k.key };
        accepted.push({ id, ...verdict.value, source: hit.src, sourceKey: k.key, verifiedAt: args.today });
        break;
      }
      lastReason = verdict.reason;
    }
    if (!hit) {
      if (lastReason) rejected.push({ id, reason: lastReason });
      else unmatched.push(id);
    }
  }
  return { accepted, rejected, unmatched };
}

/* ───────────────────────── Fusion et repli ───────────────────────── */

function laterDate(a: string, b: string): boolean {
  return Date.parse(a) > Date.parse(b);
}

/**
 * Fusion « la ligne la plus récemment vérifiée gagne » (à égalité : le cache). Permet à un nouveau fichier de repli
 * livré avec l'application de supplanter un vieux cache, et à un cache frais de supplanter le fichier de repli.
 */
export function mergeCatalogs(cache: PricingCatalog | null, fallback: PricingCatalog): PricingCatalog {
  if (!cache) return fallback;
  const subs = new Map<string, SubscriptionPrice>();
  for (const s of fallback.subscriptions) subs.set(s.id, s);
  for (const s of cache.subscriptions) {
    const f = subs.get(s.id);
    subs.set(s.id, !f || !laterDate(f.verifiedAt, s.verifiedAt) ? s : f);
  }
  const models = new Map<string, ModelPrice>();
  for (const m of fallback.models) models.set(m.id, m);
  for (const m of cache.models) {
    const f = models.get(m.id);
    models.set(m.id, !f || !laterDate(f.verifiedAt, m.verifiedAt) ? m : f);
  }
  const fx = laterDate(fallback.fx.date, cache.fx.date) ? fallback.fx : cache.fx;
  return {
    schemaVersion: 1,
    catalogVersion: laterDate(fallback.catalogVersion, cache.catalogVersion) ? fallback.catalogVersion : cache.catalogVersion,
    subscriptions: [...subs.values()],
    models: [...models.values()],
    fx,
    lastRefresh: cache.lastRefresh,
  };
}

/** Contrôle de forme d'un catalogue lu depuis le disque ou le réseau (jamais de confiance aveugle). */
export function isPricingCatalog(v: unknown): v is PricingCatalog {
  const c = v as PricingCatalog;
  if (!c || c.schemaVersion !== 1 || !Array.isArray(c.subscriptions) || !Array.isArray(c.models) || !c.fx) return false;
  if (!Number.isFinite(c.fx.rate) || typeof c.fx.date !== 'string') return false;
  const subsOk = c.subscriptions.every(
    (s) => s && typeof s.id === 'string' && Number.isFinite(s.amount) && (s.currency === 'USD' || s.currency === 'EUR') && typeof s.verifiedAt === 'string',
  );
  const modelsOk = c.models.every((m) => m && typeof m.id === 'string' && Number.isFinite(m.promptPerM) && Number.isFinite(m.completionPerM));
  return subsOk && modelsOk;
}
