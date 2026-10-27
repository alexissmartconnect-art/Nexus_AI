import React, { useMemo, useState } from 'react';
import { Award, AlertTriangle, ChevronDown } from 'lucide-react';
import type { ExpenseRecord } from '../types';
import { usePricingCatalog } from '../lib/usePricingCatalog';
import {
  computeArbitrage,
  formatEur,
  formatIsoDateFr,
  loadSubscriptionPrefs,
  saveSubscriptionPrefs,
  type SubscriptionPrefs,
} from '../lib/subscriptionArbitrage';
import { syncAccountStateToServer } from '../lib/accountState';

export interface SubscriptionArbitrageCardProps {
  uid?: string | null;
  expenses: ExpenseRecord[];
}

/**
 * « Arbitrage Abonnements » : économie nette = abonnements cochés − dépenses API réelles du mois.
 * Tous les prix viennent du catalogue dynamique (mis à jour automatiquement chaque mois côté serveur).
 */
export const SubscriptionArbitrageCard: React.FC<SubscriptionArbitrageCardProps> = ({ uid, expenses }) => {
  const { catalog, origin } = usePricingCatalog(Boolean(uid));
  const [prefs, setPrefs] = useState<SubscriptionPrefs>(() => loadSubscriptionPrefs(uid));
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(uid);
  // Changement de compte : on relit les choix PROPRES à ce compte (jamais ceux du précédent).
  if (loadedFor !== uid) {
    setLoadedFor(uid);
    setPrefs(loadSubscriptionPrefs(uid));
  }

  const result = useMemo(() => computeArbitrage({ catalog, prefs, expenses }), [catalog, prefs, expenses]);

  const commit = (next: SubscriptionPrefs) => {
    const saved = saveSubscriptionPrefs(uid, next);
    setPrefs(saved);
    if (uid) void syncAccountStateToServer(uid, { settings: { subscriptionPrefs: saved } });
  };

  const toggle = (id: string) => {
    const selected = prefs.selected.includes(id) ? prefs.selected.filter((x) => x !== id) : [...prefs.selected, id];
    commit({ ...prefs, selected });
  };

  const setOverride = (id: string, raw: string) => {
    const overrides = { ...prefs.overrides };
    const value = Number(raw.replace(',', '.'));
    const sub = catalog.subscriptions.find((s) => s.id === id);
    if (!raw.trim() || !sub) delete overrides[id];
    else if (Number.isFinite(value) && value > 0) overrides[id] = { amount: value, currency: sub.currency };
    commit({ ...prefs, overrides });
  };

  const tone =
    result.state === 'ready' && result.netEur !== null && result.netEur < 0
      ? 'text-amber-300'
      : result.state === 'ready'
        ? 'text-emerald-300'
        : 'text-white';

  return (
    <div className="p-4 sm:p-5 rounded-2xl border border-violet-500/20 bg-violet-950/20 backdrop-blur-md" data-testid="subscription-arbitrage">
      <div className="flex items-center justify-between text-xs font-semibold text-violet-300 mb-3">
        <span className="flex items-center gap-1.5 font-mono">
          <Award className="h-4 w-4 text-violet-400" />
          Arbitrage Abonnements
        </span>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/20 text-violet-300">
          Tarifs à jour automatiquement
        </span>
      </div>

      <div className={`text-2xl sm:text-3xl font-extrabold font-mono ${tone}`} data-testid="arbitrage-headline">
        {result.headline}
      </div>
      <p className="text-xs text-zinc-400 mt-1" data-testid="arbitrage-detail">{result.detail}</p>

      <div className="flex flex-wrap gap-2 mt-3">
        {catalog.subscriptions.map((s) => {
          const checked = prefs.selected.includes(s.id);
          return (
            <label
              key={s.id}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs cursor-pointer select-none ${
                checked ? 'border-violet-400/50 bg-violet-500/15 text-white' : 'border-white/10 bg-white/[0.03] text-zinc-300'
              }`}
            >
              <input type="checkbox" checked={checked} onChange={() => toggle(s.id)} className="accent-violet-500" />
              {s.label}
            </label>
          );
        })}
      </div>

      <p className="text-[11px] text-zinc-500 mt-3" data-testid="arbitrage-updated">
        {result.pricesUpdatedAt
          ? `Tarifs mis à jour le ${formatIsoDateFr(result.pricesUpdatedAt)}`
          : `Tarifs du catalogue au ${formatIsoDateFr(catalog.catalogVersion)}`}
        {origin === 'bundled' ? ' (version embarquée)' : ''}
      </p>

      {(result.stale || result.needsAttention.length > 0) && (
        <div className="mt-2 flex items-start gap-2 text-[11px] text-amber-300" data-testid="arbitrage-warning">
          <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>
            {result.stale
              ? 'Ces tarifs n’ont pas pu être relus depuis plus de 45 jours : vérifiez-les sur les sites officiels. '
              : ''}
            {result.needsAttention.length > 0
              ? `À vérifier : ${result.needsAttention.join(', ')} (dernier prix connu conservé).`
              : ''}
          </span>
        </div>
      )}

      <details className="mt-3 group">
        <summary className="flex items-center gap-1 text-[11px] text-zinc-400 cursor-pointer list-none hover:text-zinc-200">
          <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
          Détails
        </summary>
        <div className="mt-2 space-y-2 text-[11px] text-zinc-300 font-mono">
          {result.lines.length === 0 && <p className="text-zinc-500">Aucun abonnement coché.</p>}
          {result.lines.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-1.5">
              <div>
                <span className="text-white">{l.label}</span>{' '}
                <span className="text-zinc-500">
                  {l.amount.toFixed(2).replace('.', ',')} {l.currency === 'USD' ? '$' : '€'} → {formatEur(l.monthlyEur)}
                </span>
                <div className="text-zinc-500">
                  {l.overridden ? 'Prix saisi par vous · ' : `Vérifié le ${formatIsoDateFr(l.verifiedAt)} · `}
                  <a href={l.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-300">
                    {l.sourceLabel}
                  </a>
                  {l.note ? ` · ${l.note}` : ''}
                </div>
              </div>
              <label className="flex items-center gap-1 text-zinc-400">
                Prix manuel
                <input
                  type="text"
                  inputMode="decimal"
                  defaultValue={prefs.overrides[l.id]?.amount ?? ''}
                  placeholder="auto"
                  onBlur={(e) => setOverride(l.id, e.target.value)}
                  className="w-16 px-1.5 py-0.5 rounded bg-black/40 border border-white/10 text-white"
                  aria-label={`Prix manuel ${l.label}`}
                />
              </label>
            </div>
          ))}
          <p className="text-zinc-500">
            Taux USD→EUR : {result.fxRate.toFixed(4)} ({formatIsoDateFr(result.fxDate)}, {catalog.fx.source.label}). Prix
            hors taxes locales : la TVA de votre pays peut s’ajouter. Dépenses API du mois : {result.apiExpenseCount}{' '}
            ligne{result.apiExpenseCount > 1 ? 's' : ''} suivie{result.apiExpenseCount > 1 ? 's' : ''}.
          </p>
        </div>
      </details>
    </div>
  );
};
