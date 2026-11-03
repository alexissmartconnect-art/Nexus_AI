import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { formatElapsed } from '../lib/progress';

export interface ProgressBarProps {
  /** Affiche la barre (le chronomètre démarre à l'activation). */
  active: boolean;
  /**
   * Fraction MESURÉE 0–1 (octets, éléments, étapes terminées). `null`/absent = indéterminé :
   * jamais de pourcentage inventé.
   */
  value?: number | null;
  /** Étapes réelles du traitement, ex. ['Envoi…', 'Analyse…', 'Rédaction…']. */
  stages?: string[];
  /** Index de l'étape en cours (piloté par le code, pas par un minuteur). */
  stageIndex?: number;
  /** Libellé principal (sinon l'étape en cours). */
  label?: string;
  /** Détail mesuré, ex. « 12,3 Mo / 40 Mo » ou « 3 / 8 images ». */
  detail?: string;
  /** Bouton Annuler, seulement si l'opération sait s'interrompre. */
  onCancel?: () => void;
  cancelLabel?: string;
  showElapsed?: boolean;
  compact?: boolean;
  className?: string;
  id?: string;
}

export function useElapsed(active: boolean): number {
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef<number | null>(null);
  useEffect(() => {
    if (!active) {
      startRef.current = null;
      setElapsed(0);
      return;
    }
    startRef.current = Date.now();
    setElapsed(0);
    const t = setInterval(() => setElapsed(Date.now() - (startRef.current ?? Date.now())), 1000);
    return () => clearInterval(t);
  }, [active]);
  return elapsed;
}

/** Barre de progression accessible, déterminée si la progression est connue, sinon par étapes / indéterminée. */
export const ProgressBar: React.FC<ProgressBarProps> = ({
  active,
  value,
  stages,
  stageIndex = 0,
  label,
  detail,
  onCancel,
  cancelLabel = 'Annuler',
  showElapsed = true,
  compact = false,
  className = '',
  id,
}) => {
  const elapsed = useElapsed(active);
  if (!active) return null;

  const determinate = typeof value === 'number' && Number.isFinite(value);
  const pct = determinate ? Math.round(Math.min(1, Math.max(0, value as number)) * 100) : null;
  const hasStages = !!stages && stages.length > 0;
  const idx = hasStages ? Math.min(Math.max(0, stageIndex), stages!.length - 1) : 0;
  const stageLabel = hasStages ? stages![idx] : undefined;
  const mainLabel = label || stageLabel || 'Traitement en cours…';
  const stepText = hasStages && stages!.length > 1 ? `Étape ${idx + 1}/${stages!.length}` : '';
  const valueText = [mainLabel, pct != null ? `${pct} %` : '', detail || '', stepText].filter(Boolean).join(' · ');

  return (
    <div
      id={id}
      className={`nexus-progress w-full rounded-xl border border-white/10 bg-black/30 ${compact ? 'p-2' : 'p-3'} ${className}`}
      data-progress-mode={determinate ? 'determinate' : hasStages ? 'stepped' : 'indeterminate'}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
        <span className="min-w-0 truncate font-semibold text-zinc-100" aria-live="polite">
          {mainLabel}
        </span>
        <span className="flex shrink-0 items-center gap-2 tabular-nums text-zinc-400">
          {pct != null && <span className="font-bold text-cyan-300">{pct} %</span>}
          {detail && <span>{detail}</span>}
          {stepText && <span>{stepText}</span>}
          {showElapsed && <span title="Temps écoulé">⏱ {formatElapsed(elapsed)}</span>}
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1 rounded-md border border-white/15 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-200 hover:bg-white/10"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              {cancelLabel}
            </button>
          )}
        </span>
      </div>

      <div
        role="progressbar"
        aria-label={mainLabel}
        aria-valuemin={determinate ? 0 : undefined}
        aria-valuemax={determinate ? 100 : undefined}
        aria-valuenow={pct ?? undefined}
        aria-valuetext={valueText}
        aria-busy="true"
        className={`relative flex w-full gap-1 overflow-hidden ${compact ? 'h-1.5' : 'h-2'}`}
      >
        {determinate ? (
          <div className="h-full w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-violet-500 transition-[width] duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        ) : hasStages && stages!.length > 1 ? (
          stages!.map((s, i) => (
            <div key={s + i} className="relative h-full flex-1 overflow-hidden rounded-full bg-white/10" data-stage-state={i < idx ? 'done' : i === idx ? 'current' : 'todo'}>
              {i < idx && <div className="absolute inset-0 bg-cyan-500" />}
              {i === idx && <div className="nexus-progress-indeterminate absolute inset-y-0 w-1/3 rounded-full bg-gradient-to-r from-cyan-500 to-violet-500" />}
            </div>
          ))
        ) : (
          <div className="relative h-full w-full overflow-hidden rounded-full bg-white/10">
            <div className="nexus-progress-indeterminate absolute inset-y-0 w-1/3 rounded-full bg-gradient-to-r from-cyan-500 to-violet-500" />
          </div>
        )}
      </div>

      {hasStages && stages!.length > 1 && !compact && (
        <ol className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px]">
          {stages!.map((s, i) => (
            <li key={s + i} className={i < idx ? 'text-cyan-300' : i === idx ? 'font-semibold text-white' : 'text-zinc-500'}>
              {i < idx ? '✓ ' : ''}
              {s}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};

export default ProgressBar;
