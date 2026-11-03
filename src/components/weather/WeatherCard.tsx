import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, Sun, Wind } from 'lucide-react';
import { fmtTemp, formatDayLabel, type WeatherArtifact, type WeatherIcon as IconKey } from '../../lib/weather';

const ICONS: Record<IconKey, React.ComponentType<{ className?: string }>> = {
  sun: Sun, partly: CloudSun, cloud: Cloud, fog: CloudFog, rain: CloudRain, snow: CloudSnow, storm: CloudLightning,
};
const TINT: Record<IconKey, string> = {
  sun: 'text-amber-300', partly: 'text-amber-200', cloud: 'text-zinc-300', fog: 'text-zinc-400', rain: 'text-sky-300', snow: 'text-cyan-100', storm: 'text-violet-300',
};

export const WeatherGlyph: React.FC<{ icon: IconKey; className?: string }> = ({ icon, className = 'h-4 w-4' }) => {
  const I = ICONS[icon] ?? Cloud;
  return <I className={`${className} ${TINT[icon] ?? ''}`} aria-hidden="true" />;
};

/** Liste des prévisions jour par jour (min/max, ciel, risque de pluie). */
export const WeatherDays: React.FC<{ w: WeatherArtifact }> = ({ w }) => (
  <ul className="mt-1.5 space-y-0.5" aria-label="Prévisions sur 7 jours" data-testid="weather-days">
    {w.daily.map((d, i) => (
      <li key={d.date} className="grid grid-cols-[2.6rem_1.25rem_1fr_auto] items-center gap-1.5 text-[11px]" title={d.label}>
        <span className="text-zinc-400">{formatDayLabel(d.date, i)}</span>
        <WeatherGlyph icon={d.icon} className="h-3.5 w-3.5" />
        <span className="tabular-nums text-zinc-200"><span className="text-zinc-400">{fmtTemp(d.min)}</span> / {fmtTemp(d.max)}</span>
        <span className="inline-flex items-center gap-0.5 tabular-nums text-sky-300/90"><Droplets className="h-3 w-3" aria-hidden="true" />{typeof d.rain === 'number' ? `${d.rain}%` : '–'}</span>
      </li>
    ))}
  </ul>
);

/** Carte météo compacte affichée dans les messages quand l’agent utilise l’outil météo. */
export const WeatherCard: React.FC<{ w: WeatherArtifact; defaultOpen?: boolean }> = ({ w, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  const today = w.daily[0];
  const icon = w.current?.icon ?? today?.icon ?? 'cloud';
  return (
    <div className="mt-2 max-w-xs rounded-xl border border-sky-500/25 bg-sky-500/5 p-2.5 text-xs" data-testid="weather-card">
      <div className="flex items-center gap-2">
        <WeatherGlyph icon={icon} className="h-7 w-7" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-zinc-100" title={w.place}>{w.name}</div>
          <div className="text-[11px] text-zinc-400">{w.current?.label || today?.label}</div>
        </div>
        <div className="text-right">
          <div className="text-lg font-bold tabular-nums text-zinc-50">{fmtTemp(w.current?.temp ?? today?.max)}</div>
          {today && <div className="text-[10px] tabular-nums text-zinc-400">{fmtTemp(today.min)} / {fmtTemp(today.max)}</div>}
        </div>
      </div>
      {w.current?.wind != null && <div className="mt-1 flex items-center gap-1 text-[10px] text-zinc-400"><Wind className="h-3 w-3" aria-hidden="true" /> {Math.round(w.current.wind)} km/h</div>}
      {w.daily.length > 1 && (
        <>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 hover:text-sky-200">
            {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />} {open ? 'Masquer' : `Prévisions ${w.daily.length} jours`}
          </button>
          {open && <WeatherDays w={w} />}
        </>
      )}
      <div className="mt-1 text-[9px] text-zinc-500">Source : Open-Meteo (CC BY 4.0)</div>
    </div>
  );
};
