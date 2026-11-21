import React from 'react';
import { IA_EVAL_LABEL, type CompetencyRadar } from '../../lib/wildcard/types';
import { radarAxisPoints, radarPolygonPoints } from '../../lib/wildcard/analytics';

interface Props {
  competencies: CompetencyRadar;
}

export const WildCardRadar: React.FC<Props> = ({ competencies }) => {
  const axes = [competencies.skill1, competencies.skill2, competencies.influenceNetwork, competencies.crisisResilience];
  const cx = 160;
  const cy = 160;
  const r = 110;
  const rings = [0.25, 0.5, 0.75, 1];
  const ends = radarAxisPoints(cx, cy, r, 4);
  const polygon = radarPolygonPoints(axes.map((a) => a.score), cx, cy, r);
  const labelPos = radarAxisPoints(cx, cy, r + 36, 4);

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div className="flex justify-center rounded-2xl border border-white/10 bg-white/5 p-3">
        <svg viewBox="-24 -8 368 336" width="320" height="292" role="img" aria-label="Radar de compétences" data-testid="wildcard-radar">
          {rings.map((t) => (
            <polygon
              key={t}
              fill="none"
              className="stroke-white/15"
              strokeWidth="1"
              points={radarPolygonPoints([100, 100, 100, 100], cx, cy, r * t)}
            />
          ))}
          {ends.map((p, i) => (
            <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} className="stroke-white/20" strokeWidth="1" />
          ))}
          <polygon points={polygon} className="fill-cyan-400/25 stroke-cyan-300" strokeWidth="2" />
          {labelPos.map((p, i) => {
            const anchor = Math.abs(p.x - cx) < 12 ? 'middle' : p.x < cx ? 'end' : 'start';
            const label = axes[i].name.length > 26 ? `${axes[i].name.slice(0, 25)}…` : axes[i].name;
            return (
              <text key={axes[i].key} x={p.x} y={p.y} textAnchor={anchor} className="fill-zinc-200" fontSize="10">
                {label}
              </text>
            );
          })}
        </svg>
      </div>
      <ul className="space-y-3">
        {axes.map((a) => (
          <li key={a.key} className="rounded-xl border border-white/10 bg-black/40 p-3">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-medium text-white">{a.name}</span>
              <span className="font-mono text-cyan-200">{a.score == null ? 'n/d' : `${a.score}/100`}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-white/10">
              <div className="h-full rounded-full bg-cyan-400" style={{ width: `${a.score ?? 0}%` }} />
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
