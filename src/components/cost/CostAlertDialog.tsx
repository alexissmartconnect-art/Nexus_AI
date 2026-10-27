import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Sliders } from 'lucide-react';
import { setCostPrompter, type CostPrompt } from '../../lib/costGuardClient';
import { formatEur } from '../../lib/mediaTariffs';

type Answer = { proceed: boolean; caps?: { perGenerationEur: number; perDayEur: number } };

/**
 * Alerte compacte « payant » : message clair, Annuler / Continuer. Le choix des plafonds est replié sous « Personnaliser »
 * et n'apparaît ouvert que si le payant est désactivé (plafond à 0 €).
 */
export const CostAlertDialog: React.FC<{ prompt: CostPrompt; onAnswer: (a: Answer) => void }> = ({ prompt, onAnswer }) => {
  const { quote } = prompt;
  const disabled = quote.blocked?.code === 'PAID_DISABLED';
  const [open, setOpen] = useState(disabled);
  const [perGen, setPerGen] = useState(String(Math.max(quote.caps.perGenerationEur, Math.ceil(quote.estimate.eur * 2 * 100) / 100 || 0.5)));
  const [perDay, setPerDay] = useState(String(Math.max(quote.caps.perDayEur, 2)));
  const needsCaps = !quote.allowed && !!quote.blocked;
  const proceedRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { proceedRef.current?.focus(); }, []);

  const caps = (() => {
    const g = Number(perGen.replace(',', '.')); const d = Number(perDay.replace(',', '.'));
    return Number.isFinite(g) && Number.isFinite(d) && g > 0 && d > 0 ? { perGenerationEur: g, perDayEur: d } : null;
  })();
  const canContinue = needsCaps ? !!caps && (caps.perGenerationEur >= quote.estimate.eur) : true;

  return (
    <div role="dialog" aria-modal="true" aria-label="Génération payante" data-testid="cost-alert"
      className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center bg-black/60 p-3" onKeyDown={(e) => { if (e.key === 'Escape') onAnswer({ proceed: false }); }}>
      <div className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-[#0e101a] p-4 shadow-2xl space-y-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
          <p className="text-sm text-white leading-snug" data-testid="cost-alert-message">{quote.message}</p>
        </div>
        <p className="text-[11px] text-zinc-400">
          Estimation arrondie au-dessus. Aujourd’hui : {formatEur(quote.spentTodayEur)} dépensés
          {quote.caps.perDayEur > 0 ? ` sur ${formatEur(quote.caps.perDayEur)}` : ' (payant désactivé par défaut)'}.
        </p>
        <button type="button" onClick={() => setOpen(!open)} className="flex items-center gap-1.5 text-[11px] text-cyan-300 hover:text-cyan-200">
          <Sliders className="h-3 w-3" /> Personnaliser
        </button>
        {open && (
          <div className="grid grid-cols-2 gap-2" data-testid="cost-caps">
            <label className="text-[11px] text-zinc-400">Max par génération (€)
              <input inputMode="decimal" value={perGen} onChange={(e) => setPerGen(e.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1 text-xs text-white" />
            </label>
            <label className="text-[11px] text-zinc-400">Max par jour (€)
              <input inputMode="decimal" value={perDay} onChange={(e) => setPerDay(e.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1 text-xs text-white" />
            </label>
          </div>
        )}
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={() => onAnswer({ proceed: false })} data-testid="cost-cancel"
            className="flex-1 rounded-xl border border-white/15 py-2 text-xs font-bold text-zinc-200 hover:bg-white/5">Annuler</button>
          <button ref={proceedRef} type="button" disabled={!canContinue} data-testid="cost-continue"
            onClick={() => onAnswer({ proceed: true, caps: needsCaps && caps ? caps : undefined })}
            className="flex-1 rounded-xl bg-amber-500 py-2 text-xs font-bold text-black hover:bg-amber-400 disabled:opacity-40">
            {needsCaps ? 'Autoriser et continuer' : 'Continuer'}
          </button>
        </div>
      </div>
    </div>
  );
};

/** À monter une fois à la racine : branche l'alerte sur le garde-fou (vidéo et texte). */
export const CostAlertHost: React.FC = () => {
  const [pending, setPending] = useState<{ prompt: CostPrompt; resolve: (a: Answer) => void } | null>(null);
  const answer = useCallback((a: Answer) => {
    setPending((cur) => { cur?.resolve(a); return null; });
  }, []);
  useEffect(() => {
    setCostPrompter((prompt) => new Promise<Answer>((resolve) => {
      setPending((cur) => { cur?.resolve({ proceed: false }); return { prompt, resolve }; });
    }));
    return () => setCostPrompter(null);
  }, []);
  return pending ? <CostAlertDialog prompt={pending.prompt} onAnswer={answer} /> : null;
};
