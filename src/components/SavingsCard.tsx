import React, { useMemo, useState } from 'react';
import { PiggyBank } from 'lucide-react';
import type { Conversation } from '../types';
import {
  REFERENCE_PRICES, REFERENCE_STORAGE_KEY, DEFAULT_REFERENCE_ID, computeSavings, formatEur,
  usageRowsFromConversations, type SavingsPeriod,
} from '../lib/savings';

const PERIODS: SavingsPeriod[] = ['jour', 'semaine', 'mois'];

function readRef(): string {
  try { return localStorage.getItem(REFERENCE_STORAGE_KEY) || DEFAULT_REFERENCE_ID; } catch { return DEFAULT_REFERENCE_ID; }
}

export const SavingsCard: React.FC<{ conversations: Conversation[] }> = ({ conversations }) => {
  const [period, setPeriod] = useState<SavingsPeriod>('jour');
  const [refId, setRefId] = useState<string>(readRef);
  const rows = useMemo(() => usageRowsFromConversations(conversations), [conversations]);
  const report = useMemo(() => computeSavings(rows, { referenceId: refId, period }), [rows, refId, period]);
  const max = Math.max(1e-9, ...report.buckets.map((b) => Math.max(b.referenceEur, b.actualEur)));

  const changeRef = (id: string) => {
    setRefId(id);
    try { localStorage.setItem(REFERENCE_STORAGE_KEY, id); } catch { /* stockage indisponible */ }
  };

  return (
    <div className="p-5 rounded-2xl border border-emerald-500/20 bg-emerald-950/10 space-y-4" data-testid="savings-card">
      <div className="flex flex-col items-stretch gap-2 min-w-0 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-sm font-bold text-white flex items-center gap-2 min-w-0">
          <PiggyBank className="h-4 w-4 shrink-0 text-emerald-400" /> Économies réalisées vs tout en API payante
        </h2>
        <label className="text-xs text-zinc-300 flex min-w-0 w-full sm:w-auto items-center gap-2">
          <span className="shrink-0">Référence</span>
          <select aria-label="Modèle de référence" value={report.reference.id} onChange={(e) => changeRef(e.target.value)} className="bg-zinc-900 border border-white/10 rounded-lg px-2 py-1 text-xs text-white min-w-0 flex-1 max-w-full">
            {REFERENCE_PRICES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3 rounded-xl bg-white/[0.04]">
          <div className="text-[11px] text-zinc-400">Économisé</div>
          <div className="text-2xl font-extrabold font-mono text-emerald-300" data-testid="savings-total">{formatEur(report.totalSavedEur)}</div>
        </div>
        <div className="p-3 rounded-xl bg-white/[0.04]">
          <div className="text-[11px] text-zinc-400">Coût réel</div>
          <div className="text-lg font-bold font-mono text-white">{formatEur(report.totalActualEur)}</div>
        </div>
        <div className="p-3 rounded-xl bg-white/[0.04]">
          <div className="text-[11px] text-zinc-400">Si tout via {report.reference.label}</div>
          <div className="text-lg font-bold font-mono text-white">{formatEur(report.totalReferenceEur)}</div>
        </div>
      </div>

      <div className="flex items-center gap-1">
        {PERIODS.map((p) => (
          <button key={p} onClick={() => setPeriod(p)} className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${p === period ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/5 text-zinc-300 hover:bg-white/10'}`}>
            Par {p}
          </button>
        ))}
      </div>

      {report.calls === 0 ? (
        <p className="text-xs text-zinc-400">Aucun appel mesuré pour l'instant : discutez dans le Chat pour voir vos économies.</p>
      ) : (
        <>
          <div className="flex items-end gap-2 h-32" role="img" aria-label="Graphique coût réel et coût de référence par période">
            {report.buckets.map((b) => (
              <div key={b.key} className="flex-1 min-w-0 flex flex-col items-center gap-1" title={`${b.label} : économisé ${formatEur(b.savedEur)}`}>
                <div className="w-full flex items-end gap-0.5 h-24">
                  <div className="flex-1 rounded-t bg-zinc-500/60" style={{ height: `${(b.referenceEur / max) * 100}%` }} />
                  <div className="flex-1 rounded-t bg-emerald-400" style={{ height: `${Math.max(b.actualEur > 0 ? 2 : 0, (b.actualEur / max) * 100)}%` }} />
                </div>
                <span className="text-[10px] text-zinc-400 truncate w-full text-center">{b.label}</span>
              </div>
            ))}
          </div>
          <div className="flex gap-4 text-[11px] text-zinc-400">
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-zinc-500/60" /> Référence payante</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" /> Coût réel</span>
          </div>

          <table className="w-full text-xs">
            <thead>
              <tr className="text-zinc-400 text-left">
                <th className="py-1 font-medium">Modèle</th>
                <th className="py-1 font-medium text-right">Appels</th>
                <th className="py-1 font-medium text-right">Jetons</th>
                <th className="py-1 font-medium text-right">Coût réel</th>
                <th className="py-1 font-medium text-right">Économisé</th>
              </tr>
            </thead>
            <tbody>
              {report.byModel.map((m) => (
                <tr key={m.model} className="border-t border-white/5">
                  <td className="py-1 text-zinc-100 truncate max-w-[14rem]">{m.model}{m.free && <span className="ml-1.5 text-[10px] text-emerald-300">gratuit</span>}</td>
                  <td className="py-1 text-right font-mono">{m.calls}</td>
                  <td className="py-1 text-right font-mono">{m.tokens.toLocaleString('fr-FR')}</td>
                  <td className="py-1 text-right font-mono">{formatEur(m.actualEur)}</td>
                  <td className={`py-1 text-right font-mono ${m.savedEur >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{formatEur(m.savedEur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <p className="text-[10px] text-zinc-500">
        Tarif de référence : {report.reference.inputUsdPerM} $ / {report.reference.outputUsdPerM} $ par million de jetons (entrée / sortie), relevé le {report.reference.checkedOn} sur{' '}
        <a href={report.reference.source} target="_blank" rel="noopener noreferrer" className="underline">{new URL(report.reference.source).hostname}</a>
        , converti au taux {report.usdToEur.toFixed(2)} €/$. Source des appels : vos conversations (jetons mesurés ou estimés par l'app).
        {report.skippedUnknownCost > 0 && ` ${report.skippedUnknownCost} appel(s) ignoré(s) : coût réel inconnu.`}
      </p>
    </div>
  );
};
