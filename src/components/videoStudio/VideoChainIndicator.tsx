import React from 'react';

export type VideoChainStep = 'histoire' | 'fenetres' | 'maestro' | 'studio';

const STEPS: { id: VideoChainStep; label: string }[] = [
  { id: 'histoire', label: 'Histoire' },
  { id: 'fenetres', label: 'Fenêtres' },
  { id: 'maestro', label: 'Maestro/Hailuo' },
  { id: 'studio', label: 'Studio' },
];

/** Petite chaîne visible et lisible sur téléphone : Histoire → Fenêtres → Maestro/Hailuo → Studio. */
export function VideoChainIndicator({ current, done = [] }: { current?: VideoChainStep; done?: VideoChainStep[] }) {
  return (
    <nav aria-label="Chaîne de création vidéo" data-testid="video-chain" className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] sm:text-xs text-zinc-400">
      {STEPS.map((s, i) => {
        const isDone = done.includes(s.id);
        const isCurrent = current === s.id;
        return (
          <span key={s.id} className="inline-flex items-center gap-1.5">
            {i > 0 && <span aria-hidden="true" className="text-zinc-600">→</span>}
            <span
              data-testid={`video-chain-step-${s.id}`}
              className={
                isCurrent
                  ? 'rounded-md bg-violet-500/20 px-1.5 py-0.5 font-bold text-violet-200'
                  : isDone
                    ? 'font-semibold text-zinc-200'
                    : 'text-zinc-500'
              }
            >
              {s.label}
            </span>
          </span>
        );
      })}
    </nav>
  );
}
