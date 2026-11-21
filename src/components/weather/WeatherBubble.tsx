import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, CloudSun, Loader2, LocateFixed, MapPin, Minus, RefreshCw } from 'lucide-react';
import { fetchWeather, fmtTemp, loadWeatherPrefs, roundCoord, saveWeatherPrefs, type WeatherArtifact, type WeatherLocation, type WeatherPrefs } from '../../lib/weather';
import { WeatherDays, WeatherGlyph } from './WeatherCard';

interface Props {
  /** Injection pour les tests. */
  fetcher?: (loc: WeatherLocation) => Promise<WeatherArtifact>;
  geolocation?: Pick<Geolocation, 'getCurrentPosition'> | null;
  className?: string;
  /** Prévisions 7 jours dépliées d’emblée. */
  defaultOpen?: boolean;
  /**
   * « chip » : petite pastille dans la barre de saisie (ville + température) ; le détail s’ouvre au clic, en
   * fenêtre au-dessus de la pastille, et se referme au clic extérieur / Échap. Ne recouvre jamais les messages
   * ni la zone de saisie tant que l’utilisateur ne l’ouvre pas.
   */
  variant?: 'floating' | 'chip';
}

/**
 * Bulle météo discrète à côté du chat. Rien n’est envoyé tant que l’utilisateur n’a pas
 * saisi une ville ou accepté explicitement la géolocalisation du navigateur.
 */
export const WeatherBubble: React.FC<Props> = ({ fetcher = fetchWeather, geolocation, className = '', defaultOpen = false, variant = 'floating' }) => {
  const isChip = variant === 'chip';
  const [popOpen, setPopOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [prefs, setPrefs] = useState<WeatherPrefs>(() => loadWeatherPrefs());
  const [data, setData] = useState<WeatherArtifact | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(defaultOpen);
  const [editing, setEditing] = useState(false);
  const [city, setCity] = useState('');
  const geo = geolocation === undefined ? (typeof navigator !== 'undefined' ? navigator.geolocation : null) : geolocation;

  const update = (p: Partial<WeatherPrefs>) => setPrefs((prev) => { const next = { ...prev, ...p }; saveWeatherPrefs(next); return next; });

  const load = useCallback(async (loc: WeatherLocation) => {
    setBusy(true); setErr(null);
    try { setData(await fetcher(loc)); } catch (e) { setErr(e instanceof Error ? e.message : 'Météo indisponible.'); } finally { setBusy(false); }
  }, [fetcher]);

  // Pastille : la température s’affiche même « réduite » (c’est sa forme compacte).
  const active = isChip || !prefs.collapsed;
  useEffect(() => { if (prefs.location && active) void load(prefs.location); }, [prefs.location, active, load]);

  // Pastille ouverte : clic extérieur ou Échap la referme.
  useEffect(() => {
    if (!isChip || !popOpen) return;
    const onDown = (e: PointerEvent) => { if (rootRef.current && !rootRef.current.contains(e.target as Node)) setPopOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPopOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [isChip, popOpen]);

  const useCity = (e: React.FormEvent) => {
    e.preventDefault();
    const c = city.trim();
    if (!c) return;
    update({ location: { kind: 'city', city: c.slice(0, 80) } });
    setEditing(false);
  };
  const useGeo = () => {
    if (!geo) { setErr('Géolocalisation indisponible sur cet appareil.'); return; }
    setBusy(true); setErr(null);
    geo.getCurrentPosition(
      (pos) => { setBusy(false); update({ location: { kind: 'geo', latitude: roundCoord(pos.coords.latitude), longitude: roundCoord(pos.coords.longitude) } }); setEditing(false); },
      () => { setBusy(false); setErr('Position refusée : saisissez une ville.'); },
      { maximumAge: 30 * 60_000, timeout: 10_000, enableHighAccuracy: false },
    );
  };

  if (!isChip && prefs.collapsed) {
    return (
      <button type="button" onClick={() => update({ collapsed: false })} aria-label="Afficher la météo" title="Météo"
        className={`rounded-full border border-white/10 bg-zinc-900/70 p-1.5 text-zinc-400 shadow backdrop-blur hover:text-zinc-100 ${className}`} data-testid="weather-bubble-collapsed">
        <CloudSun className="h-4 w-4" />
      </button>
    );
  }

  const needsLocation = !prefs.location || editing;
  const collapse = () => (isChip ? setPopOpen(false) : update({ collapsed: true }));
  const panel = (
    <aside aria-label="Météo" data-testid="weather-bubble"
      className={isChip
        ? 'absolute bottom-full right-0 z-40 mb-2 w-[min(15rem,calc(100vw-1.5rem))] rounded-2xl border border-white/10 bg-zinc-900/95 p-2 text-xs text-zinc-200 shadow-2xl backdrop-blur'
        : `w-[min(15rem,calc(100vw-1.5rem))] rounded-2xl border border-white/10 bg-zinc-900/80 p-2 text-xs text-zinc-200 shadow-lg backdrop-blur ${className}`}>
      <div className="flex items-center gap-1.5">
        {data && !needsLocation ? <WeatherGlyph icon={data.current?.icon ?? data.daily[0]?.icon ?? 'cloud'} className="h-5 w-5" /> : <CloudSun className="h-4 w-4 text-zinc-400" />}
        {data && !needsLocation ? (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-1 text-left" title="Prévisions 7 jours">
            <span className="truncate font-semibold">{data.name}</span>
            <span className="ml-auto font-bold tabular-nums">{fmtTemp(data.current?.temp ?? data.daily[0]?.max)}</span>
            {open ? <ChevronUp className="h-3.5 w-3.5 text-zinc-400" /> : <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />}
          </button>
        ) : <span className="flex-1 font-semibold">Météo</span>}
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" aria-label="Chargement" />}
        <button type="button" onClick={collapse} aria-label="Réduire la météo" title="Réduire" className="rounded p-0.5 text-zinc-500 hover:text-zinc-200"><Minus className="h-3.5 w-3.5" /></button>
      </div>

      {needsLocation && (
        <div className="mt-1.5 space-y-1.5">
          <p className="text-[10px] text-zinc-400">Aucune position n’est envoyée sans votre choix.</p>
          <form onSubmit={useCity} className="flex gap-1">
            <input value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} placeholder="Votre ville" aria-label="Ville"
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs outline-none focus:border-sky-400/60" />
            <button type="submit" className="rounded-lg bg-sky-500/80 px-2 py-1 font-semibold text-black hover:bg-sky-400" aria-label="Valider la ville"><MapPin className="h-3.5 w-3.5" /></button>
          </form>
          <button type="button" onClick={useGeo} className="inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200"><LocateFixed className="h-3 w-3" /> Utiliser ma position</button>
        </div>
      )}

      {err && <p role="alert" className="mt-1 text-[11px] text-amber-300">{err}</p>}

      {data && !needsLocation && (
        <>
          <div className="mt-0.5 pl-6 text-[10px] text-zinc-400">{data.current?.label || data.daily[0]?.label}{data.daily[0] ? ` · ${fmtTemp(data.daily[0].min)} / ${fmtTemp(data.daily[0].max)}` : ''}</div>
          {open && (
            <>
              <WeatherDays w={data} />
              <div className="mt-1 flex items-center gap-2 whitespace-nowrap text-[10px] text-zinc-500">
                <button type="button" onClick={() => { setCity(prefs.location?.kind === 'city' ? prefs.location.city : ''); setEditing(true); }} className="hover:text-zinc-200">Changer</button>
                <button type="button" onClick={() => prefs.location && void load(prefs.location)} className="inline-flex items-center gap-0.5 hover:text-zinc-200"><RefreshCw className="h-2.5 w-2.5" /> Actualiser</button>
                <button type="button" onClick={() => { update({ location: null }); setData(null); setOpen(false); }} className="hover:text-zinc-200">Oublier</button>
                <span className="ml-auto">Open-Meteo</span>
              </div>
            </>
          )}
        </>
      )}
    </aside>
  );

  if (!isChip) return panel;
  const temp = data && !editing ? fmtTemp(data.current?.temp ?? data.daily[0]?.max) : null;
  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button type="button" onClick={() => { setPopOpen((o) => !o); if (!popOpen) setOpen(true); }} aria-expanded={popOpen} aria-haspopup="dialog"
        aria-label={data ? `Météo : ${data.name} ${temp ?? ''}`.trim() : 'Météo'} title="Météo"
        data-testid="weather-chip"
        className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-zinc-300 transition-colors hover:border-sky-400/40 hover:bg-white/[0.07]">
        {data ? <WeatherGlyph icon={data.current?.icon ?? data.daily[0]?.icon ?? 'cloud'} className="h-3.5 w-3.5" /> : <CloudSun className="h-3.5 w-3.5 text-sky-300" />}
        {data ? <span className="hidden max-w-[7rem] truncate sm:inline">{data.name}</span> : <span>Météo</span>}
        {temp && <span className="font-semibold tabular-nums">{temp}</span>}
        {busy && <Loader2 className="h-3 w-3 animate-spin text-zinc-400" aria-hidden />}
      </button>
      {popOpen && panel}
    </div>
  );
};

export default WeatherBubble;
