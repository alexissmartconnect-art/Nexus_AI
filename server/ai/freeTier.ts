/**
 * Gratuit d'abord : classement free/paid d'un candidat, cooldown par fournisseur+clé+modèle,
 * plafond de dépense payante, rotation optionnelle entre paliers gratuits.
 *
 * Aucun état ici ne contient de clé : la clé n'entre que sous forme d'empreinte SHA-256 tronquée
 * (cf. breakerKey).
 */
import { createHash } from 'node:crypto';
import { MASTER_MODELS_CATALOG, getUsdToEur } from '../../src/lib/pricing';
import type { AiProviderError, ProviderId } from './types';
import { sharedHfCatalog } from './huggingfaceCatalog';
import { metaPricePerM } from './metaCatalog';

export type Tier = 'free' | 'paid';

/** Modèles Mistral de la cascade gratuite (plan « Experiment »), par ordre de préférence. */
export const MISTRAL_FREE_MODELS = ['ministral-14b-latest', 'ministral-8b-latest'] as const;
export function isMistralFreeModel(model: string): boolean {
  const m = String(model || '').toLowerCase().replace(/^mistral\//, '');
  return MISTRAL_FREE_MODELS.some((f) => m === f || m.startsWith(`${f.replace(/-latest$/, '')}-`));
}

/** Modèles dont le palier gratuit est avéré (quota gratuit du fournisseur). */
const FREE_QWEN = /^qwen3\.8-flash/i;
const FREE_AGNES = /^agnes-(image-|video-)?[\d.]+-flash/i;

/**
 * Palier d'un candidat. Un modèle inconnu est PAYANT par prudence (jamais de dépense cachée).
 * Surcharges : AI_AGNES_TIER=free|paid, AI_QWEN_TIER=free|paid.
 */
/** Modèles Z.ai gratuits (docs.z.ai/guides/overview/pricing : GLM-4.7-Flash, GLM-4.5-Flash, GLM-4.6V-Flash). */
export function isZaiFreeModel(model: string): boolean {
  return /^(?:zai\/)?glm-(?:4\.7|4\.5|4\.6v)-flash$/i.test(String(model || '').trim());
}

export function tierOf(provider: ProviderId, model: string, env: NodeJS.ProcessEnv = process.env): Tier {
  const m = String(model || '').toLowerCase();
  switch (provider) {
    case 'openrouter':
      return m === 'openrouter/free' || m.endsWith(':free') ? 'free' : 'paid';
    case 'gemini':
      // Le palier gratuit Gemini couvre flash / flash-lite ; les modèles « pro » sont payants.
      return /pro/.test(m) ? 'paid' : 'free';
    case 'mistral':
      // L'offre gratuite Mistral n'inclut plus l'API (2026) : toujours payant, jamais présenté comme gratuit.
      return 'paid';
    case 'groq':
    case 'cloudflare':
    case 'ifm':
      return 'free';
    case 'pollinations':
      return 'paid';
    case 'meta':
      // Aucun palier gratuit permanent chez Meta (muse-ember-1.1 : promotion jusqu'au 15/12/2026, volontairement ignorée).
      return 'paid';
    case 'zai':
      // Seuls les modèles « Flash » (pas FlashX) sont gratuits chez Z.ai ; GLM-5.x, 4.6V, FlashX… sont payants.
      return isZaiFreeModel(m) ? 'free' : 'paid';
    case 'qwen': {
      const forced = (env.AI_QWEN_TIER || '').toLowerCase();
      if (forced === 'free' || forced === 'paid') return forced;
      return FREE_QWEN.test(m) ? 'free' : 'paid';
    }
    case 'agnes': {
      const forced = (env.AI_AGNES_TIER || '').toLowerCase();
      if (forced === 'free' || forced === 'paid') return forced;
      // Modèles image/texte/vidéo « flash » d'Agnes : gratuits (promotion en cours chez Agnes, vérifiée par appel réel).
      if (FREE_AGNES.test(m)) return 'free';
      const entry = MASTER_MODELS_CATALOG.find((e: any) => e.id === `agnes/${m}` || e.id === m) as any;
      return entry?.freeTier === true || entry?.cost === 'free' ? 'free' : 'paid';
    }
    case 'huggingface': {
      // Compte HF gratuit : 0 crédit inclus (docs pricing, 30/10/2026) ⇒ PAYANT par défaut (alerte de coût).
      // AI_HF_TIER=free : à activer seulement si le compte est PRO et que ses 2 $/mois de crédits couvrent l'usage.
      const forced = (env.AI_HF_TIER || '').toLowerCase();
      if (forced === 'free' || forced === 'paid') return forced;
      return sharedHfCatalog.isFree(m) ? 'free' : 'paid';
    }
    default:
      return 'paid';
  }
}

/** Candidats gratuits d'abord, payants ensuite ; l'ordre relatif est conservé (tri stable). */
export function orderFreeFirst<T extends { provider: ProviderId; model: string }>(
  candidates: T[],
  env: NodeJS.ProcessEnv = process.env,
  pinnedLeading = 0
): T[] {
  const head = candidates.slice(0, pinnedLeading);
  const rest = candidates.slice(pinnedLeading);
  return [
    ...head,
    ...rest.filter((c) => tierOf(c.provider, c.model, env) === 'free'),
    ...rest.filter((c) => tierOf(c.provider, c.model, env) !== 'free'),
  ];
}


/**
 * Rang dans la cascade gratuite. Seuls les extrêmes sont réordonnés :
 * ZDR / sans entraînement (≤ 20) d'abord, Cloudflare (≥ 90) en dernier filet
 * de secours. Le milieu (Gemini, Groq, OpenRouter…) garde l'ordre de candidatesFor
 * (ex. flash puis flash-lite avant Groq).
 */
export const FREE_CASCADE_RANK: Partial<Record<ProviderId, number>> = {
  ifm: 10,
  zai: 20,
  groq: 40,
  qwen: 50,
  openrouter: 60,
  gemini: 80,
  cloudflare: 90,
};

export function orderFreeCascade<T extends { provider: ProviderId; model: string }>(
  candidates: T[],
  env: NodeJS.ProcessEnv = process.env,
  pinnedLeading = 0,
): T[] {
  const head = candidates.slice(0, pinnedLeading);
  const rest = candidates.slice(pinnedLeading);
  const free = rest.filter((c) => tierOf(c.provider, c.model, env) === 'free');
  const paid = rest.filter((c) => tierOf(c.provider, c.model, env) !== 'free');
  const front: T[] = [];
  const mid: T[] = [];
  const tail: T[] = [];
  for (const c of free) {
    const rank = FREE_CASCADE_RANK[c.provider] ?? 70;
    if (rank <= 20) front.push(c);
    else if (rank >= 90) tail.push(c);
    else mid.push(c);
  }
  return [...head, ...front, ...mid, ...tail, ...paid];
}

/** Rotation circulaire des candidats gratuits (répartition de charge, opt-in AI_FREE_ROTATION=round_robin). */
let rotationCounter = 0;
export function rotateFree<T extends { provider: ProviderId; model: string }>(candidates: T[], env: NodeJS.ProcessEnv = process.env, pinnedLeading = 0): T[] {
  if ((env.AI_FREE_ROTATION || '').toLowerCase() !== 'round_robin') return candidates;
  const head = candidates.slice(0, pinnedLeading);
  const rest = candidates.slice(pinnedLeading);
  const free = rest.filter((c) => tierOf(c.provider, c.model, env) === 'free');
  const paid = rest.filter((c) => tierOf(c.provider, c.model, env) !== 'free');
  if (free.length > 1) {
    const shift = rotationCounter++ % free.length;
    return [...head, ...free.slice(shift), ...free.slice(0, shift), ...paid];
  }
  return candidates;
}

// ---------------------------------------------------------------------------
// Cooldown par fournisseur + empreinte de clé + modèle
// ---------------------------------------------------------------------------

export interface CooldownEntry {
  until: number;
  reason: string;
  kind: string;
}

export class CooldownStore {
  private readonly entries = new Map<string, CooldownEntry>();
  constructor(private readonly now: () => number = () => Date.now()) {}

  static key(provider: ProviderId, apiKey: string, model: string): string {
    const fp = createHash('sha256').update(apiKey).digest('hex').slice(0, 12);
    return `${provider}:${fp}:${model}`;
  }

  static accountKey(provider: ProviderId, apiKey: string): string {
    return CooldownStore.key(provider, apiKey, '*');
  }

  set(key: string, seconds: number, kind: string, reason: string): void {
    this.entries.set(key, { until: this.now() + Math.max(1, seconds) * 1000, reason, kind });
  }

  /** Entrée active pour ce modèle OU pour tout le compte (crédit épuisé), sinon null. */
  active(provider: ProviderId, apiKey: string, model: string): (CooldownEntry & { remainingSec: number }) | null {
    for (const key of [CooldownStore.key(provider, apiKey, model), CooldownStore.accountKey(provider, apiKey)]) {
      const e = this.entries.get(key);
      if (!e) continue;
      if (e.until <= this.now()) {
        this.entries.delete(key);
        continue;
      }
      return { ...e, remainingSec: Math.ceil((e.until - this.now()) / 1000) };
    }
    return null;
  }

  clear(): void {
    this.entries.clear();
  }
}

export const sharedCooldowns = new CooldownStore();

/**
 * Durée de pause après une erreur : lue dans Retry-After / x-ratelimit-reset-*, sinon valeur par défaut.
 * 429 « par jour » → au moins 1 h ; crédit épuisé → 30 min pour tout le compte ; modèle introuvable → 6 h.
 */
export function cooldownPlan(err: AiProviderError, env: NodeJS.ProcessEnv = process.env): { seconds: number; scope: 'model' | 'account' } | null {
  const num = (v: string | undefined, d: number) => (Number(v) > 0 ? Number(v) : d);
  switch (err.kind) {
    case 'rate_limit': {
      const advertised = err.retryAfterSec ?? err.resetSec;
      const daily = /per day|daily|\bRPD\b|PerDay/i.test(err.message);
      let seconds = advertised !== undefined ? advertised : num(env.AI_RATE_LIMIT_COOLDOWN_SEC, 60);
      if (daily) seconds = Math.max(seconds, 3600);
      return { seconds: Math.min(Math.max(seconds, 5), 86_400), scope: 'model' };
    }
    case 'credit':
      // Quota gratuit épuisé sur UN modèle (Model Studio : AllocationQuota.FreeTierOnly) : on ne bloque pas les autres modèles.
      // Gemini : un 429 « quota » vise UN modèle (ou l'outil googleSearch), pas tout le compte (mesuré 02/11/2026 :
      // 3.x en 429 sur la recherche web pendant que 2.5-flash et la vision répondaient).
      // Plafond de dépenses du PROJET Gemini atteint : tous les modèles de la clé sont bloqués jusqu'au relèvement.
      if (err.provider === 'gemini' && /spending cap|spend cap|plafond de dépenses/i.test(err.message)) return { seconds: num(env.AI_CREDIT_COOLDOWN_SEC, 1800), scope: 'account' };
      if (err.provider === 'gemini' && err.status === 429) return { seconds: num(env.AI_CREDIT_COOLDOWN_SEC, 1800), scope: 'model' };
      if (/quota gratuit épuisé/i.test(err.message)) return { seconds: num(env.AI_CREDIT_COOLDOWN_SEC, 1800), scope: 'model' };
      return { seconds: num(env.AI_CREDIT_COOLDOWN_SEC, 1800), scope: 'account' };
    case 'not_found':
      return { seconds: num(env.AI_NOT_FOUND_COOLDOWN_SEC, 21_600), scope: 'model' };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Plafond de dépense payante
// ---------------------------------------------------------------------------

function parisDay(ms: number): string {
  return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date(ms));
}

export interface PaidDecision {
  allowed: boolean;
  spentEur: number;
  capEur: number;
  message?: string;
}

export class PaidBudgetGuard {
  private day = '';
  private spent = 0;
  constructor(private readonly now: () => number = () => Date.now()) {}

  static capEur(env: NodeJS.ProcessEnv = process.env): number {
    const raw = env.AI_PAID_BUDGET_EUR_PER_DAY;
    if (raw === undefined || raw === '') return 0.5;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : 0.5;
  }

  private roll(): void {
    const today = parisDay(this.now());
    if (today !== this.day) {
      this.day = today;
      this.spent = 0;
    }
  }

  spentToday(): number {
    this.roll();
    return this.spent;
  }

  /** Refuse si la dépense du jour + l'estimation de cet appel dépasse le plafond. */
  check(estimatedEur: number, env: NodeJS.ProcessEnv = process.env): PaidDecision {
    this.roll();
    const cap = PaidBudgetGuard.capEur(env);
    if (this.spent + estimatedEur > cap) {
      return {
        allowed: false,
        spentEur: this.spent,
        capEur: cap,
        message: `Budget payant plafonné (${this.spent.toFixed(3)} € / ${cap.toFixed(2)} € aujourd'hui) : étape payante refusée, aucune dépense engagée.`,
      };
    }
    return { allowed: true, spentEur: this.spent, capEur: cap };
  }

  record(eur: number): void {
    this.roll();
    if (Number.isFinite(eur) && eur > 0) this.spent += eur;
  }

  reset(): void {
    this.day = '';
    this.spent = 0;
  }
}

export const sharedPaidBudget = new PaidBudgetGuard();

/** Estimation prudente (haute) du coût d'un appel avant de l'engager. */
export function estimateCallEur(model: string, promptChars: number, maxOutputTokens: number | undefined): number {
  const entry = MASTER_MODELS_CATALOG.find((m: any) => m.id === model || m.id.endsWith(`/${model}`)) as any;
  const hf = entry ? null : sharedHfCatalog.price(model);
  const meta = entry || hf ? null : metaPricePerM(model);
  const promptPerM = entry?.pricing?.promptPerM ?? hf?.inputPerM ?? meta?.inputPerM ?? 2;
  const completionPerM = entry?.pricing?.completionPerM ?? hf?.outputPerM ?? meta?.outputPerM ?? 8;
  const promptTokens = Math.ceil(promptChars / 3);
  const outTokens = maxOutputTokens && maxOutputTokens > 0 ? maxOutputTokens : 2048;
  return ((promptTokens / 1_000_000) * promptPerM + (outTokens / 1_000_000) * completionPerM) * getUsdToEur();
}

/** Remet à zéro l'état partagé du processus (pauses, dépense du jour) — tests et administration. */
export function resetSharedAiState(): void {
  sharedCooldowns.clear();
  sharedPaidBudget.reset();
}
