import React from 'react';
import { Wrench } from 'lucide-react';
import type { AppPlan, AppProgressEvent } from '../../lib/appBuilder/pipeline';
import { MAX_AUTO_FIXES } from '../../lib/appBuilder/registry';
import { ProgressShell } from '../progress/ProgressShell';
import { formatDuration } from '../../lib/teamProgress';

const STAGES: { id: 'plan' | 'code' | 'validate' | 'render'; label: string }[] = [
  { id: 'plan', label: 'Plan' },
  { id: 'code', label: 'Code' },
  { id: 'validate', label: 'Vérification' },
  { id: 'render', label: 'Aperçu réel' },
];

/**
 * Progression RÉELLE du créateur d'applis (cadre partagé avec l'équipe) : étapes franchies sur 4, étape en
 * cours, temps écoulé. Aucun pourcentage de temps : on ne sait pas combien de temps le modèle mettra.
 */
export const AppBuildProgress: React.FC<{ events: AppProgressEvent[]; elapsed: number; plan: AppPlan | null; onCancel: () => void }> = ({ events, elapsed, plan, onCancel }) => {
  const current = events[events.length - 1];
  const curId = current?.step === 'fix' ? 'validate' : current?.step;
  const curIdx = curId === 'done' ? STAGES.length : Math.max(0, STAGES.findIndex((s) => s.id === curId));
  const fixes = events.filter((e) => e.step === 'fix').length;
  const stepStarted = current ? Math.max(0, Date.now() - current.at) : 0;
  return (
    <div className="shrink-0 border-b border-white/10 bg-[#0a0d18] p-2">
      <ProgressShell
        title="Création de l’appli"
        phases={STAGES}
        phasesLabel="Étapes de création"
        currentPhase={curIdx}
        state={curId === 'done' ? 'done' : 'running'}
        done={Math.min(curIdx, STAGES.length)}
        total={STAGES.length}
        unit={{ one: 'étape', many: 'étapes' }}
        elapsedLabel={`${formatDuration(elapsed * 1000)}${current ? ` · étape en cours depuis ${formatDuration(stepStarted)}` : ''}`}
        onStop={onCancel}
        detail={
          <>
            {current?.label || 'Démarrage…'}
            {fixes > 0 && (
              <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-amber-500/40 px-2 py-0.5 text-[11px] text-amber-200">
                <Wrench className="h-3 w-3" aria-hidden="true" /> Corrections {fixes}/{MAX_AUTO_FIXES}
              </span>
            )}
          </>
        }
      >
        {plan && (
          <details className="mt-1.5 text-[11px] text-zinc-400" open={current?.step === 'code'}>
            <summary className="cursor-pointer text-zinc-300">Plan : {plan.name} · {plan.files.length} fichier{plan.files.length > 1 ? 's' : ''}{plan.libraries.length ? ` · ${plan.libraries.join(', ')}` : ''}</summary>
            <ul className="mt-1 list-disc pl-5">
              {plan.files.map((f) => <li key={f.path} className="break-all"><code>{f.path}</code>{f.role ? ` — ${f.role}` : ''}</li>)}
            </ul>
            {plan.refusedLibraries.length > 0 && <p className="mt-1 text-amber-300">Non disponibles dans l’aperçu, donc non utilisées : {plan.refusedLibraries.join(', ')}.</p>}
          </details>
        )}
      </ProgressShell>
    </div>
  );
};
