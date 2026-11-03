/**
 * Économies réalisées : coût réel des appels vs coût contrefactuel si chaque appel était passé
 * par un modèle payant de référence (tarif catalogue officiel, daté et sourcé ci-dessous).
 * Source des appels : l'historique de conversation de l'utilisateur (messages assistant avec usage),
 * qui inclut les appels gratuits — contrairement au journal de dépenses qui ne garde que les payants.
 */
import type { Conversation } from '../types';
import { displayCostEur, getUsdToEur } from './pricing';

export interface ReferencePrice {
  id: string;
  label: string;
  inputUsdPerM: number;
  outputUsdPerM: number;
  source: string;
  checkedOn: string;
}

/** Tarifs publics « standard » (USD / 1M jetons), relevés le 2026-11-03. */
export const REFERENCE_PRICES: ReferencePrice[] = [
  {
    id: 'gpt-4o-mini',
    label: 'OpenAI GPT-4o mini',
    inputUsdPerM: 0.15,
    outputUsdPerM: 0.6,
    source: 'https://openai.com/api/pricing/',
    checkedOn: '2026-11-03',
  },
  {
    id: 'gemini-3.5-flash',
    label: 'Google Gemini 3.5 Flash (palier payant)',
    inputUsdPerM: 1.5,
    outputUsdPerM: 9.0,
    source: 'https://ai.google.dev/gemini-api/docs/pricing',
    checkedOn: '2026-11-03',
  },
];

export const DEFAULT_REFERENCE_ID = 'gpt-4o-mini';
export const REFERENCE_STORAGE_KEY = 'nexus_savings_reference_model';

export function getReference(id?: string | null): ReferencePrice {
  return REFERENCE_PRICES.find((r) => r.id === id) || REFERENCE_PRICES.find((r) => r.id === DEFAULT_REFERENCE_ID)!;
}

export interface UsageRow {
  at: number;
  model: string;
  provider?: string;
  tokensIn: number;
  tokensOut: number;
  /** Coût réel en € (0 pour un modèle gratuit), undefined si inconnu. */
  actualEur?: number;
}

/** Extrait les appels mesurés (ou estimés par l'app) depuis les conversations. */
export function usageRowsFromConversations(conversations: Conversation[]): UsageRow[] {
  const rows: UsageRow[] = [];
  for (const conv of conversations || []) {
    const convAt = Date.parse(conv.created || '') || 0;
    for (const m of conv.messages || []) {
      if (m.role !== 'assistant' || !m.usage || !m.model) continue;
      const tIn = Math.max(0, Number(m.usage.promptTokens) || 0);
      const tOut = Math.max(0, Number(m.usage.candidatesTokens) || 0);
      if (tIn + tOut === 0) continue;
      const idMs = Number(/^msg_(\d{12,})/.exec(m.id || '')?.[1]);
      const at = Number.isFinite(idMs) && idMs > 0 ? idMs : convAt;
      if (!at) continue;
      const fromMsg = typeof m.usage.estimatedCostEur === 'number' ? m.usage.estimatedCostEur : undefined;
      rows.push({
        at,
        model: m.model,
        provider: m.provider,
        tokensIn: tIn,
        tokensOut: tOut,
        actualEur: fromMsg ?? displayCostEur(m.model, tIn, tOut, m.provider),
      });
    }
  }
  return rows;
}

export function referenceCostEur(ref: ReferencePrice, tokensIn: number, tokensOut: number, usdToEur = getUsdToEur()): number {
  return ((tokensIn * ref.inputUsdPerM + tokensOut * ref.outputUsdPerM) / 1_000_000) * usdToEur;
}

export type SavingsPeriod = 'jour' | 'semaine' | 'mois';

export interface SavingsBucket {
  key: string;
  label: string;
  actualEur: number;
  referenceEur: number;
  savedEur: number;
  calls: number;
}

export interface SavingsByModel {
  model: string;
  calls: number;
  tokens: number;
  actualEur: number;
  referenceEur: number;
  savedEur: number;
  free: boolean;
}

export interface SavingsReport {
  reference: ReferencePrice;
  usdToEur: number;
  totalActualEur: number;
  totalReferenceEur: number;
  totalSavedEur: number;
  calls: number;
  /** Appels ignorés faute de coût réel connu (jamais devinés). */
  skippedUnknownCost: number;
  buckets: SavingsBucket[];
  byModel: SavingsByModel[];
}

const pad = (n: number) => String(n).padStart(2, '0');

function bucketOf(at: number, period: SavingsPeriod): { key: string; label: string } {
  const d = new Date(at);
  if (period === 'jour') {
    return { key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, label: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}` };
  }
  if (period === 'mois') {
    return { key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, label: d.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }) };
  }
  // Semaine : lundi de la semaine.
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return { key: `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`, label: `sem. ${pad(monday.getDate())}/${pad(monday.getMonth() + 1)}` };
}

export function computeSavings(
  rows: UsageRow[],
  opts: { referenceId?: string | null; period: SavingsPeriod; usdToEur?: number; maxBuckets?: number },
): SavingsReport {
  const reference = getReference(opts.referenceId);
  const usdToEur = opts.usdToEur ?? getUsdToEur();
  const buckets = new Map<string, SavingsBucket>();
  const models = new Map<string, SavingsByModel>();
  let skipped = 0;
  for (const r of rows) {
    if (typeof r.actualEur !== 'number' || !Number.isFinite(r.actualEur)) {
      skipped++;
      continue;
    }
    const refEur = referenceCostEur(reference, r.tokensIn, r.tokensOut, usdToEur);
    const b = bucketOf(r.at, opts.period);
    const bucket = buckets.get(b.key) || { ...b, actualEur: 0, referenceEur: 0, savedEur: 0, calls: 0 };
    bucket.actualEur += r.actualEur;
    bucket.referenceEur += refEur;
    bucket.savedEur = bucket.referenceEur - bucket.actualEur;
    bucket.calls++;
    buckets.set(b.key, bucket);
    const m = models.get(r.model) || { model: r.model, calls: 0, tokens: 0, actualEur: 0, referenceEur: 0, savedEur: 0, free: true };
    m.calls++;
    m.tokens += r.tokensIn + r.tokensOut;
    m.actualEur += r.actualEur;
    m.referenceEur += refEur;
    m.savedEur = m.referenceEur - m.actualEur;
    if (r.actualEur > 0) m.free = false;
    models.set(r.model, m);
  }
  const sortedBuckets = [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key)).slice(-(opts.maxBuckets ?? 12));
  const all = [...models.values()];
  const totalActualEur = all.reduce((s, m) => s + m.actualEur, 0);
  const totalReferenceEur = all.reduce((s, m) => s + m.referenceEur, 0);
  return {
    reference,
    usdToEur,
    totalActualEur,
    totalReferenceEur,
    totalSavedEur: totalReferenceEur - totalActualEur,
    calls: all.reduce((s, m) => s + m.calls, 0),
    skippedUnknownCost: skipped,
    buckets: sortedBuckets,
    byModel: all.sort((a, b) => b.savedEur - a.savedEur),
  };
}

export function formatEur(v: number): string {
  const abs = Math.abs(v);
  const digits = abs === 0 ? 2 : abs < 0.01 ? 5 : abs < 1 ? 4 : 2;
  return `${v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} €`;
}
