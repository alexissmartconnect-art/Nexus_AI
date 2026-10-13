import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Bot,
  RefreshCw,
  Clock,
  CheckCircle2,
  Cpu,
  Layers,
  Zap,
} from 'lucide-react';

export interface AiActivityProgressProps {
  isActive: boolean;
  label?: string;
  sublabel?: string;
  modelName?: string;
  steps?: string[];
  currentStepIndex?: number;
  variant?: 'banner' | 'overlay' | 'inline' | 'compact' | 'card';
  className?: string;
}

/**
 * Hook to automatically track elapsed seconds and cycle through steps during AI generation
 */
export function useAiActivityProgress(
  isActive: boolean,
  steps: string[] = ['Initialisation du modèle', 'Raisonnement & Analyse', 'Génération & Finalisation'],
  stepIntervalMs: number = 2500
) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);

  useEffect(() => {
    if (!isActive) {
      setElapsedSeconds(0);
      setCurrentStepIndex(0);
      return;
    }

    const start = Date.now();
    const timerInterval = setInterval(() => {
      const sec = (Date.now() - start) / 1000;
      setElapsedSeconds(sec);

      if (steps.length > 1) {
        const stepIdx = Math.min(
          Math.floor((Date.now() - start) / stepIntervalMs),
          steps.length - 1
        );
        setCurrentStepIndex(stepIdx);
      }
    }, 100);

    return () => clearInterval(timerInterval);
  }, [isActive, steps.length, stepIntervalMs]);

  return {
    elapsedSeconds: Number(elapsedSeconds.toFixed(1)),
    currentStepIndex,
    currentStepLabel: steps[currentStepIndex] || 'Traitement IA...',
  };
}

export const AiActivityProgress: React.FC<AiActivityProgressProps> = ({
  isActive,
  label = 'Traitement de l’Intelligence Artificielle en cours...',
  sublabel,
  modelName,
  steps = ['Initialisation du modèle', 'Analyse du contexte', 'Génération des données'],
  currentStepIndex: customStepIndex,
  variant = 'inline',
  className = '',
}) => {
  const { elapsedSeconds, currentStepIndex: autoStepIndex } = useAiActivityProgress(
    isActive,
    steps
  );

  const activeStepIdx = customStepIndex !== undefined ? customStepIndex : autoStepIndex;

  if (!isActive) return null;

  // Variant 1: Overlay (for Canvases, Iframe sandboxes, Code editors)
  if (variant === 'overlay') {
    return (
      <div
        className={`absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/80 backdrop-blur-md p-6 transition-all duration-300 ${className}`}
      >
        {/* Glowing Scanline Animation */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="h-0.5 w-full bg-gradient-to-r from-transparent via-cyan-400 to-transparent opacity-80 animate-pulse shadow-[0_0_15px_#22d3ee]" />
        </div>

        <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/15 bg-[#0f1120]/95 p-6 shadow-2xl space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-violet-600/20 border border-violet-500/30 text-violet-300">
                <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
                <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-500"></span>
                </span>
              </div>
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                  {label}
                </h4>
                {modelName && (
                  <span className="text-[10px] font-mono text-cyan-300">
                    Modèle : {modelName}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-xs text-zinc-300">
              <Clock className="h-3 w-3 text-cyan-400" />
              <span>{elapsedSeconds.toFixed(1)}s</span>
            </div>
          </div>

          {/* Animated Progress Bar */}
          <div className="space-y-1.5">
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div className="absolute inset-0 bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 animate-pulse" />
              <div
                className="h-full bg-cyan-400 transition-all duration-300 shadow-[0_0_10px_#22d3ee]"
                style={{
                  width: `${Math.min(
                    95,
                    ((activeStepIdx + 1) / steps.length) * 100
                  )}%`,
                }}
              />
            </div>
          </div>

          {/* Step list */}
          {steps.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {steps.map((step, idx) => {
                const isCurrent = idx === activeStepIdx;
                const isPassed = idx < activeStepIdx;
                return (
                  <div
                    key={idx}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-all ${
                      isCurrent
                        ? 'bg-cyan-500/15 border border-cyan-500/30 text-white font-medium'
                        : isPassed
                        ? 'text-emerald-400/80 bg-white/[0.02]'
                        : 'text-zinc-500 bg-white/[0.01]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {isPassed ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      ) : isCurrent ? (
                        <RefreshCw className="h-3.5 w-3.5 text-cyan-400 animate-spin shrink-0" />
                      ) : (
                        <span className="h-3.5 w-3.5 rounded-full border border-zinc-600 flex items-center justify-center text-[9px] text-zinc-500 shrink-0">
                          {idx + 1}
                        </span>
                      )}
                      <span className="text-[11px] truncate">{step}</span>
                    </div>
                    {isCurrent && (
                      <span className="text-[10px] font-mono text-cyan-400 animate-pulse">
                        En cours...
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {sublabel && (
            <p className="text-[11px] text-zinc-400 text-center italic">
              {sublabel}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Variant 2: Banner (top or bottom banner strip)
  if (variant === 'banner') {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl border border-cyan-500/30 bg-gradient-to-r from-violet-950/80 via-[#0d1224] to-cyan-950/80 p-4 shadow-xl ${className}`}
      >
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
              <RefreshCw className="h-4 w-4 animate-spin" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-white">{label}</span>
                {modelName && (
                  <span className="rounded bg-cyan-500/20 border border-cyan-500/30 px-1.5 py-0.5 text-[9px] font-mono font-semibold text-cyan-300">
                    {modelName}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5">
                {steps[activeStepIdx] || sublabel || 'Traitement en cours...'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 font-mono text-xs text-zinc-300 bg-white/5 border border-white/10 px-3 py-1.5 rounded-xl">
              <Clock className="h-3.5 w-3.5 text-cyan-400" />
              <span>{elapsedSeconds.toFixed(1)}s</span>
            </div>
          </div>
        </div>

        {/* Animated Bottom Glow Bar */}
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/10 overflow-hidden">
          <div className="h-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 animate-pulse w-full" />
        </div>
      </div>
    );
  }

  // Variant 3: Compact Pill (for buttons, headers, floating bars)
  if (variant === 'compact') {
    return (
      <div
        className={`inline-flex items-center gap-2 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-3 py-1 text-xs text-cyan-300 shadow-md ${className}`}
      >
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-cyan-400 shrink-0" />
        <span className="font-semibold">{steps[activeStepIdx] || label}</span>
        <span className="font-mono text-[11px] text-zinc-400 border-l border-cyan-500/30 pl-2">
          {elapsedSeconds.toFixed(1)}s
        </span>
      </div>
    );
  }

  // Variant 4: Card (stand-alone block)
  if (variant === 'card') {
    return (
      <div
        className={`rounded-2xl border border-cyan-500/30 bg-[#0f1122] p-4 shadow-xl space-y-3 ${className}`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
            <span className="text-xs font-bold text-white">{label}</span>
          </div>
          <span className="font-mono text-xs text-cyan-300">{elapsedSeconds.toFixed(1)}s</span>
        </div>

        <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div className="absolute inset-0 bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 animate-pulse" />
        </div>

        <div className="text-[11px] text-zinc-400 flex items-center justify-between">
          <span>{steps[activeStepIdx] || 'Traitement actif...'}</span>
          {modelName && <span className="font-mono text-zinc-500">{modelName}</span>}
        </div>
      </div>
    );
  }

  // Default: Inline
  return (
    <div
      className={`flex items-center gap-2.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2 text-xs text-cyan-200 ${className}`}
    >
      <RefreshCw className="h-4 w-4 animate-spin text-cyan-400 shrink-0" />
      <div className="flex-1 flex items-center justify-between">
        <div>
          <span className="font-semibold text-white mr-1.5">{label}</span>
          <span className="text-zinc-400 text-[11px]">
            ({steps[activeStepIdx] || 'En cours'})
          </span>
        </div>
        <span className="font-mono text-[11px] text-cyan-300 ml-2">
          {elapsedSeconds.toFixed(1)}s
        </span>
      </div>
    </div>
  );
};
