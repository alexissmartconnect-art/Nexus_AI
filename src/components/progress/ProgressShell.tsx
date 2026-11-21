import React from 'react';
import { Check, Square } from 'lucide-react';

export type ProgressRunState = 'running' | 'done' | 'stopped' | 'failed';

export interface ProgressShellProps {
  title: string;
  phases: { id: string; label: string }[];
  /** Index de la phase réelle en cours (phases.length = tout est fini). */
  currentPhase: number;
  state: ProgressRunState;
  /** Compteur réel (tâches ou étapes). Sans total connu, aucune valeur chiffrée n'est affichée. */
  done?: number;
  total?: number | null;
  unit?: { one: string; many: string };
  elapsedLabel: string;
  onStop?: () => void;
  /** Libellé accessible de la liste des phases. */
  phasesLabel?: string;
  /** Détail réel de l'étape en cours (ex. « Écriture du code »). */
  detail?: React.ReactNode;
  children?: React.ReactNode;
}

const STATE_LABEL: Record<Exclude<ProgressRunState, 'running'>, string> = {
  done: 'Terminé',
  stopped: 'Arrêté',
  failed: 'Échec',
};

/**
 * Cadre de progression partagé (équipe / projet lourd, créateur d'applis) : une barre globale chiffrée
 * UNIQUEMENT avec un total réel, les phases, le temps réel et un bouton Stop visible.
 */
export const ProgressShell: React.FC<ProgressShellProps> = ({
  title, phases, currentPhase, state, done = 0, total = null, unit = { one: 'tâche', many: 'tâches' }, elapsedLabel, onStop, phasesLabel = 'Étapes', detail, children,
}) => {
  const running = state === 'running';
  const hasTotal = typeof total === 'number' && total > 0;
  const ratio = hasTotal ? Math.min(1, done / (total as number)) : 0;
  const countLabel = hasTotal ? `${done}/${total} ${(total as number) > 1 ? unit.many : unit.one}` : running ? 'Préparation…' : '';
  const barTone = state === 'failed' ? 'bg-rose-500' : state === 'stopped' ? 'bg-zinc-500' : state === 'done' ? 'bg-emerald-500' : 'bg-violet-500';
  return (
    <section
      className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#0d101c] p-3 text-xs text-zinc-200"
      aria-label={title}
      data-progress-state={state}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="min-w-0 truncate text-[13px] font-semibold text-white">{title}</h3>
        <span className="tabular-nums text-zinc-300" role="status" aria-live="polite">
          {[countLabel, elapsedLabel].filter(Boolean).join(' · ')}
          {!running && <span className={`ml-2 font-semibold ${state === 'done' ? 'text-emerald-300' : state === 'failed' ? 'text-rose-300' : 'text-zinc-300'}`}>{STATE_LABEL[state]}</span>}
        </span>
        {running && onStop && (
          <button
            type="button"
            onClick={onStop}
            className="ml-auto inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-500/10 px-2.5 py-1 font-semibold text-rose-200 hover:bg-rose-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <Square className="h-3 w-3" aria-hidden="true" /> Stop
          </button>
        )}
      </div>

      {hasTotal ? (
        <div
          role="progressbar"
          aria-label={`Avancement : ${countLabel}`}
          aria-valuemin={0}
          aria-valuemax={total as number}
          aria-valuenow={done}
          aria-valuetext={countLabel}
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10"
        >
          <div className={`h-full rounded-full ${barTone} transition-[width] duration-500 ease-out motion-reduce:transition-none`} style={{ width: `${Math.round(ratio * 100)}%` }} />
        </div>
      ) : (
        // Total inconnu (le plan n'est pas encore prêt) : barre sans valeur, jamais de pourcentage.
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true" data-indeterminate="true">
          {running && <div className="h-full w-full rounded-full bg-violet-500/25 motion-safe:animate-pulse" />}
        </div>
      )}

      <ol className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5" aria-label={phasesLabel}>
        {phases.map((p, i) => {
          const isCurrent = running && i === currentPhase;
          const isDone = i < currentPhase || (state === 'done' && i <= currentPhase);
          return (
            <li
              key={p.id}
              aria-current={isCurrent ? 'step' : undefined}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                isCurrent ? 'border-violet-400/60 bg-violet-500/15 text-white' : isDone ? 'border-emerald-500/30 text-emerald-300' : 'border-white/10 text-zinc-500'
              }`}
            >
              {isDone ? <Check className="h-3 w-3" aria-hidden="true" /> : <span className={`h-1.5 w-1.5 rounded-full ${isCurrent ? 'bg-violet-300 motion-safe:animate-pulse' : 'bg-zinc-600'}`} aria-hidden="true" />}
              {p.label}
            </li>
          );
        })}
      </ol>
      {detail && <p className="mt-1.5 min-w-0 break-words text-zinc-300">{detail}</p>}
      {children}
    </section>
  );
};
