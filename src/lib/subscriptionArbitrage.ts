/**
 * Arbitrage abonnements : compare les abonnements mensuels IA que l'utilisateur déclare avoir (ou envisage)
 * à ce qu'il dépense réellement en API ce mois-ci. Calcul pur : les prix viennent du catalogue dynamique
 * (pricingCatalog.ts), jamais de constantes écrites ici.
 *
 *   économie nette = total des abonnements cochés (EUR) − dépenses API réelles du mois en cours (EUR)
 */
import type { ExpenseRecord } from '../types';
import {
  SUBSCRIPTION_MAX,
  SUBSCRIPTION_MIN,
  STALE_AFTER_DAYS,
  daysBetween,
  toEur,
  type Currency,
  type PricingCatalog,
} from './pricingCatalog';
import { getUserStorageKey } from './userStorageKeys';

export interface SubscriptionOverride {
  amount: number;
  currency: Currency;
}

/** Choix de l'utilisateur (propres à son compte) : abonnements cochés + prix saisis à la main. */
export interface SubscriptionPrefs {
  selected: string[];
  overrides: Record<string, SubscriptionOverride>;
  updatedAt: number;
}

export const EMPTY_PREFS: SubscriptionPrefs = { selected: [], overrides: {}, updatedAt: 0 };

export function getSubscriptionPrefsStorageKey(uid?: string | null): string {
  return getUserStorageKey(uid, 'subscription_prefs');
}

/** Nettoie une valeur lue du stockage ou du serveur : jamais d'exception, jamais de valeur hors bornes. */
export function sanitizePrefs(raw: unknown): SubscriptionPrefs {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_PREFS, overrides: {} };
  const r = raw as Record<string, unknown>;
  const selected = Array.isArray(r.selected)
    ? Array.from(new Set(r.selected.filter((x): x is string => typeof x === 'string' && /^[a-z0-9_]{1,40}$/.test(x))))
    : [];
  const overrides: Record<string, SubscriptionOverride> = {};
  if (r.overrides && typeof r.overrides === 'object') {
    for (const [id, v] of Object.entries(r.overrides as Record<string, unknown>)) {
      if (!/^[a-z0-9_]{1,40}$/.test(id) || !v || typeof v !== 'object') continue;
      const { amount, currency } = v as Record<string, unknown>;
      if (typeof amount !== 'number' || !Number.isFinite(amount)) continue;
      if (amount < SUBSCRIPTION_MIN || amount > SUBSCRIPTION_MAX) continue;
      if (currency !== 'USD' && currency !== 'EUR') continue;
      overrides[id] = { amount: Math.round(amount * 100) / 100, currency };
    }
  }
  const updatedAt = typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) && r.updatedAt > 0 ? r.updatedAt : 0;
  return { selected, overrides, updatedAt };
}

/** Fusion entre deux appareils : le choix le plus récent l'emporte en entier. */
export function mergePrefs(a: unknown, b: unknown): SubscriptionPrefs {
  const x = sanitizePrefs(a);
  const y = sanitizePrefs(b);
  return y.updatedAt > x.updatedAt ? y : x;
}

export function loadSubscriptionPrefs(uid?: string | null): SubscriptionPrefs {
  try {
    if (typeof localStorage === 'undefined') return sanitizePrefs(null);
    const raw = localStorage.getItem(getSubscriptionPrefsStorageKey(uid));
    return sanitizePrefs(raw ? JSON.parse(raw) : null);
  } catch {
    return sanitizePrefs(null);
  }
}

export function saveSubscriptionPrefs(uid: string | null | undefined, prefs: SubscriptionPrefs): SubscriptionPrefs {
  const clean = sanitizePrefs({ ...prefs, updatedAt: Date.now() });
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getSubscriptionPrefsStorageKey(uid), JSON.stringify(clean));
    }
  } catch {
    /* quota ou stockage indisponible : le choix reste en mémoire pour la session */
  }
  return clean;
}

/* ───────────────────────── Dépenses du mois ───────────────────────── */

/** Les dépenses sont datées « jj/mm/aaaa[, hh:mm:ss] » (fr-FR) ; on accepte aussi l'ISO « aaaa-mm-jj ». */
export function parseExpenseDate(raw: unknown): { year: number; month: number } | null {
  if (typeof raw !== 'string') return null;
  const fr = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(raw);
  if (fr) {
    const month = Number(fr[2]);
    return month >= 1 && month <= 12 ? { year: Number(fr[3]), month } : null;
  }
  const iso = /^\s*(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (iso) {
    const month = Number(iso[2]);
    return month >= 1 && month <= 12 ? { year: Number(iso[1]), month } : null;
  }
  return null;
}

export function monthlyApiSpendEur(expenses: ExpenseRecord[], now: Date): { totalEur: number; count: number } {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  let total = 0;
  let count = 0;
  for (const e of expenses || []) {
    const d = parseExpenseDate(e?.date);
    if (!d || d.year !== y || d.month !== m) continue;
    if (typeof e.amount !== 'number' || !Number.isFinite(e.amount) || e.amount < 0) continue;
    total += e.amount;
    count++;
  }
  return { totalEur: Math.round(total * 100000) / 100000, count };
}

/* ───────────────────────── Calcul ───────────────────────── */

export interface ArbitrageLine {
  id: string;
  label: string;
  vendor: string;
  monthlyEur: number;
  amount: number;
  currency: Currency;
  overridden: boolean;
  status: 'verified' | 'to_review' | 'unverified';
  verifiedAt: string;
  sourceUrl: string;
  sourceLabel: string;
  note?: string;
}

export type ArbitrageState = 'empty' | 'no_usage' | 'ready';

export interface ArbitrageResult {
  state: ArbitrageState;
  lines: ArbitrageLine[];
  subscriptionsTotalEur: number;
  apiSpendEur: number;
  apiExpenseCount: number;
  /** Économie nette (peut être négative) ; null tant que les dépenses API du mois ne permettent pas de comparer. */
  netEur: number | null;
  /** Date (AAAA-MM-JJ) la plus ancienne parmi les prix utilisés ; null si aucun abonnement coché. */
  pricesUpdatedAt: string | null;
  stale: boolean;
  /** Libellés des prix à revoir (page modifiée, prix refusé) ou non relus ce mois-ci. */
  needsAttention: string[];
  fxRate: number;
  fxDate: string;
  headline: string;
  detail: string;
}

export function formatEur(value: number, signed = false): string {
  const abs = Math.abs(value).toFixed(2).replace('.', ',');
  const sign = value < 0 ? '−' : signed && value > 0 ? '+' : '';
  return `${sign}${abs} €`;
}

/** « 2026-10-27 » → « 27/10/2026 ». */
export function formatIsoDateFr(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export function computeArbitrage(input: {
  catalog: PricingCatalog;
  prefs: SubscriptionPrefs;
  expenses: ExpenseRecord[];
  now?: Date;
}): ArbitrageResult {
  const now = input.now ?? new Date();
  const { catalog } = input;
  const prefs = sanitizePrefs(input.prefs);
  const rate = catalog.fx.rate;

  const byId = new Map(catalog.subscriptions.map((s) => [s.id, s]));
  const lines: ArbitrageLine[] = [];
  for (const id of prefs.selected) {
    const sub = byId.get(id);
    if (!sub) continue;
    const override = prefs.overrides[id];
    const amount = override ? override.amount : sub.amount;
    const currency = override ? override.currency : sub.currency;
    lines.push({
      id,
      label: sub.label,
      vendor: sub.vendor,
      monthlyEur: Math.round(toEur(amount, currency, rate) * 100) / 100,
      amount,
      currency,
      overridden: Boolean(override),
      status: sub.status,
      verifiedAt: sub.verifiedAt,
      sourceUrl: sub.source.url,
      sourceLabel: sub.source.label,
      note: sub.note,
    });
  }

  const subscriptionsTotalEur = Math.round(lines.reduce((s, l) => s + l.monthlyEur, 0) * 100) / 100;
  // Une saisie manuelle de l'utilisateur est « à jour » par définition ; sinon on prend la plus ancienne vérification.
  const dated = lines.filter((l) => !l.overridden).map((l) => l.verifiedAt).sort();
  const pricesUpdatedAt = lines.length === 0 ? null : (dated[0] ?? now.toISOString().slice(0, 10));
  const stale = dated.length > 0 && daysBetween(dated[0], now) > STALE_AFTER_DAYS;
  const needsAttention = lines.filter((l) => !l.overridden && l.status !== 'verified').map((l) => l.label);

  const spend = monthlyApiSpendEur(input.expenses, now);
  const base = {
    lines,
    subscriptionsTotalEur,
    apiSpendEur: spend.totalEur,
    apiExpenseCount: spend.count,
    pricesUpdatedAt,
    stale,
    needsAttention,
    fxRate: rate,
    fxDate: catalog.fx.date,
  };

  if (lines.length === 0) {
    return {
      ...base,
      state: 'empty',
      netEur: null,
      headline: 'Aucun abonnement sélectionné',
      detail: 'Cochez les abonnements IA que vous payez (ou envisagez) pour comparer avec vos dépenses API réelles.',
    };
  }

  const names = lines.map((l) => l.label.replace(/\s*\(à partir de\)\s*$/i, '')).join(', ');
  const count = lines.length;
  if (spend.count === 0) {
    return {
      ...base,
      state: 'no_usage',
      netEur: null,
      headline: `${formatEur(subscriptionsTotalEur)}/mois d'abonnements`,
      detail: `${count} abonnement${count > 1 ? 's' : ''} (${names}). Aucune dépense API suivie ce mois-ci : pas encore de comparaison possible.`,
    };
  }

  const netEur = Math.round((subscriptionsTotalEur - spend.totalEur) * 100) / 100;
  const word = netEur >= 0 ? 'Économie mensuelle' : 'Surcoût mensuel';
  return {
    ...base,
    state: 'ready',
    netEur,
    headline: `${word} : ${formatEur(netEur, true)}/mois`,
    detail: `Comparé à ${count} abonnement${count > 1 ? 's' : ''} séparé${count > 1 ? 's' : ''} (${names}) : ${formatEur(subscriptionsTotalEur)}/mois, contre ${formatEur(spend.totalEur)} de dépenses API ce mois-ci.`,
  };
}
