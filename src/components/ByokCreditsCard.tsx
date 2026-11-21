import React, { useCallback, useEffect, useState } from 'react';
import { ProgressBar } from './ProgressBar';
import { Wallet, RefreshCw, ExternalLink, Gauge } from 'lucide-react';

interface Metric { label: string; value: number; unit: string; of?: number }
export interface ByokProviderBalance {
  provider: string;
  name: string;
  available: boolean;
  kind: 'balance' | 'rate_limit' | 'none';
  metrics: Metric[];
  note: string;
  consoleUrl: string;
  probeable?: boolean;
  checkedAt: string;
}

const fmt = (m: Metric) => {
  const money = m.unit === 'USD' ? '$' : m.unit === 'CNY' ? '¥' : m.unit === 'EUR' ? '€' : '';
  const v = m.value.toLocaleString('fr-FR', { maximumFractionDigits: money ? 2 : 0 });
  const of = m.of !== undefined ? ` / ${m.of.toLocaleString('fr-FR', { maximumFractionDigits: money ? 2 : 0 })}` : '';
  return money ? `${v}${of} ${money}` : `${v}${of} ${m.unit}`;
};

export const ByokCreditsCard: React.FC<{ uid?: string | null; fetchImpl?: typeof fetch }> = ({ uid, fetchImpl }) => {
  const [rows, setRows] = useState<ByokProviderBalance[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [at, setAt] = useState<string | null>(null);

  const load = useCallback(async (probe = false) => {
    if (!uid) return;
    setLoading(true);
    setError(null);
    try {
      const f = fetchImpl || fetch;
      const res = await f(`/api/credits/byok${probe ? '?probe=limits' : ''}`, { headers: { Accept: 'application/json' } });
      const body = await res.json();
      if (!res.ok || !body?.ok) throw new Error(body?.error || 'Lecture impossible');
      setRows(body.data.providers);
      setAt(body.data.generatedAt);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lecture impossible');
    } finally {
      setLoading(false);
    }
  }, [uid, fetchImpl]);

  useEffect(() => { void load(false); }, [load]);

  const anyProbeable = rows?.some((r) => r.probeable);

  return (
    <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.03] space-y-3" data-testid="byok-credits">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <Wallet className="h-4 w-4 text-emerald-400" /> Crédit restant par fournisseur (vos clés)
        </h2>
        <div className="flex items-center gap-2">
          {anyProbeable && (
            <button onClick={() => void load(true)} disabled={loading} className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-zinc-200 flex items-center gap-1 cursor-pointer" title="Un appel de 1 jeton sur un modèle gratuit, pour lire les quotas Groq / Mistral">
              <Gauge className="h-3.5 w-3.5" /> Vérifier les quotas
            </button>
          )}
          <button onClick={() => void load(false)} disabled={loading} aria-label="Actualiser" className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 hover:bg-white/15 text-zinc-200 cursor-pointer">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>
      <ProgressBar id="creditsProgress" active={loading} compact label="Lecture des crédits auprès des fournisseurs…" />
      {!uid && <p className="text-xs text-zinc-400">Connectez-vous pour voir le crédit de vos propres clés.</p>}
      {error && <p className="text-xs text-rose-300">{error}</p>}
      {uid && rows && rows.length === 0 && <p className="text-xs text-zinc-400">Aucune clé personnelle enregistrée dans le Coffre.</p>}
      {rows && rows.length > 0 && (
        <ul className="divide-y divide-white/5">
          {rows.map((r) => (
            <li key={r.provider} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-zinc-100">{r.name}</div>
                <div className="text-[11px] text-zinc-400">{r.note}</div>
              </div>
              <div className="flex items-center gap-3 flex-wrap justify-end">
                {r.available ? (
                  r.metrics.map((m) => (
                    <span key={m.label} className="text-xs font-mono text-emerald-300" title={m.label}>
                      <span className="text-zinc-400">{m.label} : </span>{fmt(m)}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-zinc-400 italic">non disponible via l'API</span>
                )}
                <a href={r.consoleUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-sky-300 hover:underline flex items-center gap-1">
                  Console <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
      {at && <p className="text-[10px] text-zinc-500">Chiffres renvoyés par les fournisseurs, mis en cache 5 min (relevé : {new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}).</p>}
    </div>
  );
};
