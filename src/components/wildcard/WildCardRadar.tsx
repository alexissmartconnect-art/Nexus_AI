import React, { useId } from 'react';
import { IA_EVAL_LABEL, type CompetencyRadar } from '../../lib/wildcard/types';
import { radarAxisPoints, radarPolygonPoints } from '../../lib/wildcard/analytics';

interface Props {
  competencies: CompetencyRadar;
}

const CX = 200;
const CY = 200;
const RADIUS = 168;
const RINGS = [25, 50, 75, 100] as const;

export const WildCardRadar: React.FC<Props> = ({ competencies }) => {
  const axes = [competencies.skill1, competencies.skill2, competencies.influenceNetwork, competencies.crisisResilience];
  const ends = radarAxisPoints(CX, CY, RADIUS, 4);
  const polygon = radarPolygonPoints(axes.map((a) => a.score), CX, CY, RADIUS);
  const filterId = useId().replace(/:/g, '');

  return (
    <div className="grid gap-5">
      <style>{`
        @keyframes wc-radar-pop {
          0% { transform: scale(0.12); opacity: 0; }
          65% { transform: scale(1.05); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes wc-radar-glow {
          0%, 100% { opacity: 0.85; }
          50% { opacity: 1; }
        }
        .wc-radar-poly {
          transform-box: fill-box;
          transform-origin: center;
          animation: wc-radar-pop 0.75s cubic-bezier(0.22, 1, 0.36, 1) both, wc-radar-glow 2.8s ease-in-out 0.75s infinite;
        }
        .wc-radar-bar { transform-origin: left center; animation: wc-radar-pop 0.55s ease-out both; }
      `}</style>
      <div className="mx-auto w-full max-w-[640px] rounded-2xl border border-cyan-400/20 bg-white/5 p-3 sm:p-4">
        <div className="grid grid-cols-[minmax(5.75rem,1.05fr)_minmax(0,2.4fr)_minmax(5.75rem,1.05fr)] grid-rows-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2">
          <p className="col-start-2 row-start-1 text-center text-[13px] font-semibold leading-tight text-zinc-100 sm:text-sm">
            {axes[0].name}
          </p>
          <p className="col-start-1 row-start-2 self-center text-right text-[13px] font-semibold leading-tight text-zinc-100 sm:text-sm">
            {axes[3].name}
          </p>
          <div className="col-start-2 row-start-2">
            <svg viewBox="0 0 400 400" className="h-auto w-full" role="img" aria-label="Radar de compétences" data-testid="wildcard-radar">
              <defs>
                <filter id={`glow-${filterId}`} x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur in="SourceGraphic" stdDeviation="3.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              {RINGS.map((tick) => (
                <g key={tick}>
                  <polygon
                    fill="none"
                    className="stroke-cyan-400/25"
                    strokeWidth={tick === 100 ? 1.6 : 1}
                    points={radarPolygonPoints([100, 100, 100, 100], CX, CY, RADIUS * (tick / 100))}
                  />
                  <text
                    x={CX + 6}
                    y={CY - RADIUS * (tick / 100) + 4}
                    className="fill-cyan-200/90"
                    fontSize="13"
                    fontFamily="ui-monospace, monospace"
                  >
                    {tick}
                  </text>
                </g>
              ))}
              {ends.map((p, i) => (
                <line key={i} x1={CX} y1={CY} x2={p.x} y2={p.y} className="stroke-cyan-400/30" strokeWidth="1" />
              ))}
              <polygon
                points={polygon}
                className="wc-radar-poly fill-cyan-400/30 stroke-cyan-300"
                strokeWidth="2.5"
                filter={`url(#glow-${filterId})`}
              />
            </svg>
          </div>
          <p className="col-start-3 row-start-2 self-center text-left text-[13px] font-semibold leading-tight text-zinc-100 sm:text-sm">
            {axes[1].name}
          </p>
          <p className="col-start-2 row-start-3 text-center text-[13px] font-semibold leading-tight text-zinc-100 sm:text-sm">
            {axes[2].name}
          </p>
        </div>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {axes.map((a, i) => (
          <li key={a.key} className="rounded-xl border border-white/10 bg-black/40 p-3">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-medium text-white">{a.name}</span>
              <span className="shrink-0 font-mono text-cyan-200">{a.score == null ? 'n/d' : `${a.score}/100`}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-white/10">
              <div
                className="wc-radar-bar h-full rounded-full bg-cyan-400"
                style={{ width: `${a.score ?? 0}%`, animationDelay: `${120 + i * 80}ms` }}
              />
            </div>
            <p className="mt-2 text-[11px] uppercase tracking-wider text-amber-200">{IA_EVAL_LABEL}</p>
            <p className="mt-1 text-xs text-zinc-400">{a.justification || 'Pas de justification fournie.'}</p>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default WildCardRadar;
