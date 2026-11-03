import React from 'react';
import { ProgressBar } from './ProgressBar';

export interface AiActivityProgressProps {
  isActive: boolean;
  label?: string;
  sublabel?: string;
  modelName?: string;
  /** Étapes du traitement. Elles n'avancent que si `currentStepIndex` est fourni par le code. */
  steps?: string[];
  currentStepIndex?: number;
  /** Fraction mesurée 0–1, si connue. */
  value?: number | null;
  onCancel?: () => void;
  variant?: 'banner' | 'overlay' | 'inline' | 'compact' | 'card';
  className?: string;
}

/**
 * Attente d'une génération IA. Avant : les étapes avançaient toutes les 2,5 s et la barre montait
 * jusqu'à 95 % sans lien avec le travail réel. Désormais : étapes réelles si `currentStepIndex` est
 * fourni, sinon barre indéterminée honnête + temps écoulé, et la liste des étapes n'est qu'indicative.
 */
export const AiActivityProgress: React.FC<AiActivityProgressProps> = ({
  isActive,
  label = 'Traitement IA en cours…',
  sublabel,
  modelName,
  steps,
  currentStepIndex,
  value,
  onCancel,
  variant = 'inline',
  className = '',
}) => {
  if (!isActive) return null;
  const tracked = currentStepIndex !== undefined && !!steps?.length;
  const bar = (
    <div className="space-y-1.5">
      <ProgressBar
        active
        label={label}
        stages={tracked ? steps : undefined}
        stageIndex={currentStepIndex}
        value={value}
        onCancel={onCancel}
        compact={variant === 'compact' || variant === 'banner'}
      />
      {(modelName || sublabel) && (
        <p className="px-1 text-[10px] text-zinc-400">
          {modelName && <span className="font-mono text-cyan-300">Modèle : {modelName}</span>}
          {modelName && sublabel ? ' · ' : ''}
          {sublabel}
        </p>
      )}
      {!tracked && steps && steps.length > 0 && variant !== 'compact' && (
        <p className="px-1 text-[10px] text-zinc-500">Étapes : {steps.join(' → ')}</p>
      )}
    </div>
  );
  if (variant === 'overlay') {
    return (
      <div className={`absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-6 backdrop-blur-md ${className}`}>
        <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0f1120]/95 p-4 shadow-2xl">{bar}</div>
      </div>
    );
  }
  return <div className={className}>{bar}</div>;
};

export default AiActivityProgress;
