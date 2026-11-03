/** Météo côté client : préférences de lieu (jamais envoyées sans choix explicite) et appel à l’outil serveur Open-Meteo. */
export type WeatherIcon = 'sun' | 'partly' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm';
export interface WeatherDay { date: string; min: number | null; max: number | null; code: number; icon: WeatherIcon; label: string; rain: number | null }
export interface WeatherArtifact {
  kind: 'weather';
  place: string;
  name: string;
  source: 'Open-Meteo';
  current: { time: string; temp: number | null; code: number; icon: WeatherIcon; label: string; wind: number | null } | null;
  daily: WeatherDay[];
}

/** Lieu choisi par l’utilisateur : une ville saisie, ou sa position (après autorisation du navigateur). */
export type WeatherLocation = { kind: 'city'; city: string } | { kind: 'geo'; latitude: number; longitude: number };
export interface WeatherPrefs { location: WeatherLocation | null; collapsed: boolean }

const KEY = 'nexus_weather_bubble_v1';
const DEFAULT_PREFS: WeatherPrefs = { location: null, collapsed: false };

function validLocation(l: unknown): WeatherLocation | null {
  const o = l as Record<string, unknown> | null;
  if (!o || typeof o !== 'object') return null;
  if (o.kind === 'city' && typeof o.city === 'string' && o.city.trim()) return { kind: 'city', city: o.city.trim().slice(0, 80) };
  if (o.kind === 'geo' && Number.isFinite(o.latitude) && Number.isFinite(o.longitude)) return { kind: 'geo', latitude: roundCoord(o.latitude as number), longitude: roundCoord(o.longitude as number) };
  return null;
}

/** ~1 km : suffisant pour la météo, ne stocke pas d’adresse précise. */
export const roundCoord = (n: number) => Math.round(n * 100) / 100;

export function loadWeatherPrefs(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): WeatherPrefs {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const p = JSON.parse(raw);
    return { location: validLocation(p?.location), collapsed: p?.collapsed === true };
  } catch { return { ...DEFAULT_PREFS }; }
}

export function saveWeatherPrefs(p: WeatherPrefs, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try { storage?.setItem(KEY, JSON.stringify({ location: validLocation(p.location), collapsed: p.collapsed })); } catch { /* stockage indisponible */ }
}

export function weatherArgs(loc: WeatherLocation): Record<string, unknown> {
  return loc.kind === 'city' ? { city: loc.city, days: 7 } : { latitude: loc.latitude, longitude: loc.longitude, days: 7 };
}

export function isWeatherArtifact(a: unknown): a is WeatherArtifact {
  const o = a as WeatherArtifact | null;
  return !!o && o.kind === 'weather' && Array.isArray(o.daily);
}

/** Appelle l’outil météo serveur. Ne doit être appelé qu’avec un lieu choisi par l’utilisateur. */
export async function fetchWeather(loc: WeatherLocation, fetchImpl: typeof fetch = fetch): Promise<WeatherArtifact> {
  const res = await fetchImpl('/api/agent/public-tools/weather', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    cache: 'no-store',
    body: JSON.stringify({ args: weatherArgs(loc) }),
  });
  const body = await res.json().catch(() => null);
  if (res.status === 401) throw new Error('Connectez-vous pour afficher la météo.');
  if (!res.ok || !body?.ok || !isWeatherArtifact(body.artifact)) throw new Error(body?.text || body?.error?.message || 'Météo indisponible.');
  return body.artifact;
}

export function formatDayLabel(date: string, index: number): string {
  if (index === 0) return 'Auj.';
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  const s = d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const fmtTemp = (t: number | null | undefined) => (typeof t === 'number' ? `${Math.round(t)}°` : '–');
