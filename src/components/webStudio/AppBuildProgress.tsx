import React from 'react';
import { Check, Circle, Loader2, Square, Wrench } from 'lucide-react';
import type { AppPlan, AppProgressEvent } from '../../lib/appBuilder/pipeline';
import { MAX_AUTO_FIXES } from '../../lib/appBuilder/registry';
import { BTN_SECONDARY } from './webStudioUi';

const STAGES: { id: 'plan' | 'code' | 'validate' | 'render'; label: string }[] = [
  { id: 'plan', label: 'Plan' },
  { id: 'code', label: 'Code' },
  { id: 'validate', label: 'Vérification' },
  { id: 'render', label: 'Aperçu réel' },
];

/**
 * Progression RÉELLE du créateur d'applis : étapes franchies, étape en cours, temps écoulé.
 * Jamais de pourcentage : on ne sait pas combien de temps le modèle mettra.
 */
export const AppBuildProgress: React.FC<{ events: AppProgressEvent[]; elapsed: number; plan: AppPlan | null; onCancel: () => void }> = ({ events, elapsed, plan, onCancel }) => {
  const current = events[events.length - 1];
  const curId = current?.step === 'fix' ? 'validate' : current?.step;
  const curIdx = curId === 'done' ? STAGES.length : STAGES.findIndex((s) => s.id === curId);
  const fixes = events.filter((e) => e.step === 'fix').length;
  const stepStarted = current ? Math.max(0, Math.floor((Date.now() - current.at) / 1000)) : 0;
  return (
    <div role="status" aria-live="polite" className="shrink-0 space-y-2 border-b border-white/10 bg-[#0d101c] p-3 text-xs text-zinc-200">
      <div className="flex flex-wrap items-center gap-3">
        <ol className="flex flex-wrap items-center gap-2" aria-label="Étapes de création">
          {STAGES.map((s, i) => {
            const isCurrent = i === curIdx;
            const done = i < curIdx;
            return (
              <li key={s.id} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${isCurrent ? 'border-violet-400/60 bg-violet-500/20 text-white' : done ? 'border-emerald-500/40 text-emerald-300' : 'border-white/10 text-zinc-500'}`} aria-current={isCurrent ? 'step' : undefined}>
                {isCurrent ? <Loader2 className="h-3 w-3 animate-spin" /> : done ? <Check className="h-3 w-3" /> : <Circle className="h-3 w-3" />}
                {s.label}
              </li>
            );
          })}
          {fixes > 0 && (
            <li className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 px-2 py-0.5 text-amber-200">
              <Wrench className="h-3 w-3" /> Corrections {fixes}/{MAX_AUTO_FIXES}
            </li>
          )}
        </ol>
        <span className="text-zinc-400">{elapsed} s au total{current ? ` · étape en cours depuis ${stepStarted} s` : ''}</span>
        <button type="button" onClick={onCancel} className={`${BTN_SECONDARY} ml-auto`}><Square className="h-3.5 w-3.5" /> Annuler</button>
      </div>
      <p className="text-zinc-300">{current?.label || 'Démarrage…'}</p>
      {plan && (
        <details className="text-[11px] text-zinc-400" open={current?.step === 'code'}>
          <summary className="cursor-pointer text-zinc-300">Plan : {plan.name} · {plan.files.length} fichier{plan.files.length > 1 ? 's' : ''}{plan.libraries.length ? ` · ${plan.libraries.join(', ')}` : ''}</summary>
          <ul className="mt-1 list-disc pl-5">
            {plan.files.map((f) => <li key={f.path}><code>{f.path}</code>{f.role ? ` — ${f.role}` : ''}</li>)}
          </ul>
          {plan.refusedLibraries.length > 0 && <p className="mt-1 text-amber-300">Non disponibles dans l’aperçu, donc non utilisées : {plan.refusedLibraries.join(', ')}.</p>}
        </details>
      )}
    </div>
  );
};
