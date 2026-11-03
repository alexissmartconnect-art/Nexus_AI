/**
 * API publiques GRATUITES et sans clé (sélection vérifiée le 03/11/2026, liste github.com/public-apis/public-apis) :
 *   météo (Open-Meteo), jours fériés (Nager.Date), taux de change BCE (Frankfurter), entreprises françaises
 *   (recherche-entreprises.api.gouv.fr), adresses françaises (Géoplateforme IGN, ex-API Adresse),
 *   résumé Wikipédia, photos libres (Wikimedia Commons, avec attribution).
 * Règles : appel côté serveur via safeFetchWithTimeout (anti-SSRF), délai court, cache mémoire, limite de débit
 * par compte, arguments validés, AUCUNE donnée personnelle transmise (pas d'identité, pas d'e-mail/téléphone,
 * User-Agent générique).
 */
import { safeFetchWithTimeout } from '../../security/ssrf';
import type { AgentTool, ToolContext, ToolOutcome, WeatherArtifact, WeatherDay, WeatherIcon } from '../types';

const UA = 'NexusIII/1.0 (+https://rosybrown-bee-361798.hostingersite.com)';
const TIMEOUT_MS = 8_000;
const MAX_BYTES = 600_000;

// ---------------------------------------------------------------------------
// Cache + limite de débit (mémoire, par processus)
// ---------------------------------------------------------------------------
const cache = new Map<string, { until: number; value: unknown }>();
const CACHE_MAX = 500;
const hits = new Map<string, number[]>();
export const PUBLIC_API_RATE = { perMinute: 20 };

export function resetPublicApiState(): void {
  cache.clear();
  hits.clear();
}

function rateLimited(uid: string, tool: string, now: number): boolean {
  const k = `${uid}:${tool}`;
  const recent = (hits.get(k) || []).filter((t) => now - t < 60_000);
  if (recent.length >= PUBLIC_API_RATE.perMinute) {
    hits.set(k, recent);
    return true;
  }
  recent.push(now);
  hits.set(k, recent);
  return false;
}

/** Refuse un texte qui ressemble à une donnée personnelle (e-mail, téléphone, IBAN, n° sécu) : jamais envoyé dehors. */
export function looksPersonal(s: string): boolean {
  return /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(s)
    || /(?:\+|00)\d[\d .-]{7,}\d|\b0[1-9](?:[ .-]?\d{2}){4}\b/.test(s)
    || /\bFR\d{2}[ ]?(?:\d{4}[ ]?){5}/i.test(s)
    || /\b[12]\d{2}(0[1-9]|1[0-2])\d{8,10}\b/.test(s);
}

export async function getJson(ctx: ToolContext, url: string, ttlSec: number): Promise<any> {
  const now = ctx.now();
  const c = cache.get(url);
  if (c && c.until > now) return c.value;
  const res = await safeFetchWithTimeout(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: ctx.signal }, TIMEOUT_MS, 2, { fetchImpl: ctx.fetchImpl, lookup: ctx.lookup });
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error('réponse trop volumineuse');
  const value = JSON.parse(text);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(url, { until: now + ttlSec * 1000, value });
  return value;
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

/** Source citée quand l'outil réussit : la donnée vient d'un service en direct, pas de la mémoire du modèle. */
const LIVE_SOURCE: Record<string, { url: string; title: string }> = {
  weather: { url: 'https://open-meteo.com', title: 'Open-Meteo' },
  public_holidays: { url: 'https://date.nager.at', title: 'Nager.Date' },
  exchange_rate: { url: 'https://frankfurter.dev', title: 'Frankfurter (BCE)' },
  company_lookup_fr: { url: 'https://recherche-entreprises.api.gouv.fr', title: 'Annuaire des entreprises (data.gouv)' },
  address_lookup_fr: { url: 'https://geoservices.ign.fr', title: 'Géoplateforme IGN' },
  free_photos: { url: 'https://commons.wikimedia.org', title: 'Wikimedia Commons' },
};

function guarded(name: string, run: (ctx: ToolContext, args: Record<string, unknown>) => Promise<ToolOutcome>) {
  return async (ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutcome> => {
    for (const v of Object.values(args)) {
      if (typeof v === 'string' && looksPersonal(v)) {
        return { ok: false, summary: 'Refusé : donnée personnelle', data: "Refusé : la requête contient une donnée personnelle (e-mail, téléphone…) qui ne doit pas être envoyée à un service externe. Reformule sans elle." };
      }
    }
    if (rateLimited(ctx.uid, name, ctx.now())) {
      return { ok: false, summary: 'Limite de débit', data: `Trop d'appels à ${name} en une minute : réessaie un peu plus tard ou réponds avec ce que tu as.` };
    }
    try {
      const out = await run(ctx, args);
      const src = LIVE_SOURCE[name];
      if (out.ok && src && ctx.memory?.sources && !ctx.memory.sources.some((x) => x.url === src.url)) {
        ctx.memory.sources.push({ ...src, date: new Date(ctx.now()).toISOString().slice(0, 10), kind: 'page' });
      }
      return out;
    } catch (e: any) {
      return { ok: false, summary: `${name} indisponible`, data: `Service ${name} indisponible (${clean(e?.message, 80)}). N'invente pas la donnée : dis qu'elle n'a pas pu être obtenue.` };
    }
  };
}

// ---------------------------------------------------------------------------
// Météo — Open-Meteo (géocodage + prévisions, sans clé, CC BY 4.0)
// ---------------------------------------------------------------------------
const WMO: Record<number, string> = { 0: 'ciel clair', 1: 'plutôt clair', 2: 'partiellement nuageux', 3: 'couvert', 45: 'brouillard', 48: 'brouillard givrant', 51: 'bruine légère', 53: 'bruine', 55: 'bruine dense', 61: 'pluie faible', 63: 'pluie', 65: 'forte pluie', 66: 'pluie verglaçante', 67: 'forte pluie verglaçante', 71: 'neige faible', 73: 'neige', 75: 'forte neige', 77: 'grains de neige', 80: 'averses', 81: 'averses', 82: 'fortes averses', 85: 'averses de neige', 86: 'fortes averses de neige', 95: 'orage', 96: 'orage avec grêle', 99: 'orage avec forte grêle' };

/** Icône simple (clé courte) pour un code WMO : partagée avec la carte météo du client. */
export function wmoIcon(code: number): WeatherIcon {
  if (code === 0 || code === 1) return 'sun';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  if (code >= 51 && code <= 82) return 'rain';
  return 'cloud';
}

export const weatherTool: AgentTool = {
  name: 'weather',
  description: "Météo actuelle et prévisions (jusqu'à 7 jours : min/max, ciel, risque de pluie) pour une ville, via Open-Meteo (gratuit). Donne le nom de la ville.",
  args: {
    city: { type: 'string', max: 80, description: 'Ville (ex. « Lyon », « Bordeaux, France »).' },
    days: { type: 'number', integer: true, min: 1, max: 7, description: 'Nombre de jours de prévision (défaut 3).' },
    latitude: { type: 'number', min: -90, max: 90, description: 'Latitude (seulement si l’utilisateur a partagé sa position).' },
    longitude: { type: 'number', min: -180, max: 180, description: 'Longitude (avec latitude).' },
  },
  kind: 'server',
  confirm: 'never',
  timeoutMs: 20_000,
  label: (a) => ({ label: a.city ? `Météo à ${clean(a.city, 60)}` : 'Météo à ma position', spoken: 'Je regarde la météo.' }),
  run: guarded('weather', async (ctx, a) => {
    const city = clean(a.city ?? '', 80).split(',')[0].trim();
    const days = Math.min(7, Math.max(1, Number(a.days) || 3));
    const hasPos = Number.isFinite(Number(a.latitude)) && Number.isFinite(Number(a.longitude)) && a.latitude !== undefined && a.longitude !== undefined;
    let lat: string; let lon: string; let where: string; let name: string;
    if (hasPos) {
      // Position arrondie (~1 km) : assez pour la météo, sans adresse précise.
      lat = Number(a.latitude).toFixed(2); lon = Number(a.longitude).toFixed(2);
      where = name = city || 'Ma position';
    } else {
      if (!city) return { ok: false, summary: 'Ville manquante', data: 'Indique une ville.' };
      const geo = await getJson(ctx, `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=fr&format=json`, 86_400);
      const place = geo?.results?.[0];
      if (!place) return { ok: false, summary: 'Ville introuvable', data: `Ville « ${city} » introuvable dans Open-Meteo.` };
      lat = Number(place.latitude).toFixed(3); lon = Number(place.longitude).toFixed(3);
      where = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
      name = String(place.name);
    }
    const w = await getJson(ctx, `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=${days}`, 900);
    const cur = w?.current;
    const lines = [`Météo ${where} (source Open-Meteo, CC BY 4.0).`];
    if (cur) lines.push(`Maintenant (${cur.time}) : ${cur.temperature_2m} °C, ${WMO[cur.weather_code] ?? `code ${cur.weather_code}`}, vent ${cur.wind_speed_10m} km/h.`);
    const d = w?.daily;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const daily: WeatherDay[] = [];
    if (Array.isArray(d?.time)) d.time.slice(0, 7).forEach((t: string, i: number) => {
      const code = Number(d.weather_code?.[i]);
      daily.push({ date: String(t).slice(0, 10), min: num(d.temperature_2m_min?.[i]), max: num(d.temperature_2m_max?.[i]), code, icon: wmoIcon(code), label: WMO[code] ?? '', rain: num(d.precipitation_probability_max?.[i]) });
      lines.push(`${t} : ${d.temperature_2m_min[i]}–${d.temperature_2m_max[i]} °C, ${WMO[code] ?? ''}, pluie ${d.precipitation_probability_max?.[i] ?? '?'} %.`);
    });
    if (!cur && !daily.length) return { ok: false, summary: 'Météo indisponible', data: 'Open-Meteo n’a renvoyé aucune donnée.' };
    const ccode = Number(cur?.weather_code);
    const artifact: WeatherArtifact = {
      kind: 'weather', place: clean(where, 120), name: clean(name, 60), source: 'Open-Meteo',
      current: cur ? { time: String(cur.time), temp: num(cur.temperature_2m), code: ccode, icon: wmoIcon(ccode), label: WMO[ccode] ?? '', wind: num(cur.wind_speed_10m) } : null,
      daily,
    };
    return { ok: true, summary: `Météo ${name}`, data: lines.join('\n'), artifact };
  }),
};

// ---------------------------------------------------------------------------
// Jours fériés — Nager.Date
// ---------------------------------------------------------------------------
export const holidaysTool: AgentTool = {
  name: 'public_holidays',
  description: "Jours fériés officiels d'un pays pour une année (Nager.Date, gratuit). Code pays ISO à 2 lettres (FR, BE, CH…).",
  args: {
    country: { type: 'string', required: true, max: 2, description: 'Code pays ISO 3166-1 alpha-2 (ex. FR).' },
    year: { type: 'number', integer: true, min: 1975, max: 2100, description: 'Année (défaut : année en cours).' },
  },
  kind: 'server',
  confirm: 'never',
  timeoutMs: 15_000,
  label: (a) => ({ label: `Jours fériés ${clean(a.country, 2).toUpperCase()}`, spoken: 'Je regarde les jours fériés.' }),
  run: guarded('public_holidays', async (ctx, a) => {
    const cc = clean(a.country, 2).toUpperCase();
    if (!/^[A-Z]{2}$/.test(cc)) return { ok: false, summary: 'Code pays invalide', data: 'Code pays invalide (2 lettres, ex. FR).' };
    const year = Number(a.year) || new Date(ctx.now()).getUTCFullYear();
    const rows = await getJson(ctx, `https://date.nager.at/api/v3/PublicHolidays/${year}/${cc}`, 86_400);
    if (!Array.isArray(rows) || !rows.length) return { ok: false, summary: 'Aucun jour férié', data: `Aucun jour férié trouvé pour ${cc} en ${year}.` };
    const lines = rows.map((r: any) => `${r.date} : ${r.localName}${r.counties?.length ? ` (régional : ${r.counties.join(', ')})` : ''}`);
    return { ok: true, summary: `${rows.length} jours fériés ${cc} ${year}`, data: `Jours fériés ${cc} ${year} (source Nager.Date) :\n${lines.join('\n')}` };
  }),
};

// ---------------------------------------------------------------------------
// Taux de change BCE — Frankfurter
// ---------------------------------------------------------------------------
export const exchangeRateTool: AgentTool = {
  name: 'exchange_rate',
  description: 'Taux de change de référence de la BCE (Frankfurter, gratuit, mis à jour chaque jour ouvré) et conversion optionnelle.',
  args: {
    from: { type: 'string', required: true, max: 3, description: 'Devise source ISO (ex. EUR).' },
    to: { type: 'string', required: true, max: 40, description: 'Devise(s) cible(s), séparées par des virgules (ex. USD,GBP).' },
    amount: { type: 'number', min: 0, max: 1e12, description: 'Montant à convertir (défaut 1).' },
  },
  kind: 'server',
  confirm: 'never',
  timeoutMs: 15_000,
  label: (a) => ({ label: `Taux ${clean(a.from, 3).toUpperCase()} → ${clean(a.to, 20).toUpperCase()}`, spoken: 'Je regarde le taux de change.' }),
  run: guarded('exchange_rate', async (ctx, a) => {
    const from = clean(a.from, 3).toUpperCase();
    const to = clean(a.to, 40).toUpperCase().split(/[,\s]+/).filter((c) => /^[A-Z]{3}$/.test(c) && c !== from).slice(0, 8);
    if (!/^[A-Z]{3}$/.test(from) || !to.length) return { ok: false, summary: 'Devise invalide', data: 'Codes devise invalides (3 lettres ISO, ex. EUR, USD).' };
    const amount = Number(a.amount) > 0 ? Number(a.amount) : 1;
    const j = await getJson(ctx, `https://api.frankfurter.dev/v1/latest?base=${from}&symbols=${to.join(',')}`, 3_600);
    const rates = j?.rates || {};
    const lines = Object.entries(rates).map(([c, r]) => `${amount} ${from} = ${Number((amount * Number(r)).toFixed(4))} ${c} (taux ${r})`);
    if (!lines.length) return { ok: false, summary: 'Taux indisponible', data: 'Taux indisponible pour ces devises.' };
    return { ok: true, summary: `Taux ${from} du ${j.date}`, data: `Taux de référence BCE du ${j.date} (source Frankfurter) :\n${lines.join('\n')}` };
  }),
};

// ---------------------------------------------------------------------------
// Entreprises françaises — recherche-entreprises.api.gouv.fr (données publiques SIRENE)
// ---------------------------------------------------------------------------
export const companyLookupTool: AgentTool = {
  name: 'company_lookup_fr',
  description: "Recherche une entreprise française dans l'annuaire public (recherche-entreprises.api.gouv.fr) : SIREN, adresse du siège, activité, date de création, état. Par nom ou numéro SIREN/SIRET.",
  args: {
    query: { type: 'string', required: true, max: 120, description: "Nom de l'entreprise ou numéro SIREN/SIRET." },
    postal_code: { type: 'string', max: 5, description: 'Code postal pour affiner (optionnel).' },
  },
  kind: 'server',
  confirm: 'never',
  timeoutMs: 15_000,
  label: (a) => ({ label: `Recherche entreprise « ${clean(a.query, 60)} »`, spoken: "Je cherche l'entreprise." }),
  run: guarded('company_lookup_fr', async (ctx, a) => {
    const q = clean(a.query, 120);
    const cp = clean(a.postal_code, 5);
    const url = `https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(q)}&per_page=5${/^\d{5}$/.test(cp) ? `&code_postal=${cp}` : ''}`;
    const j = await getJson(ctx, url, 21_600);
    const rows = Array.isArray(j?.results) ? j.results.slice(0, 5) : [];
    if (!rows.length) return { ok: false, summary: 'Aucune entreprise', data: `Aucune entreprise trouvée pour « ${q} ».` };
    // Seules les données de l'établissement (pas les dirigeants : personnes physiques).
    const lines = rows.map((r: any) => {
      const s = r.siege || {};
      return `- ${r.nom_complet} — SIREN ${r.siren} — ${s.adresse || s.libelle_commune || 'adresse non publiée'} — activité ${r.activite_principale || '?'} — créée le ${r.date_creation || '?'} — ${r.etat_administratif === 'A' ? 'active' : 'fermée'}`;
    });
    return { ok: true, summary: `${rows.length} entreprise(s)`, data: `Annuaire des entreprises (source recherche-entreprises.api.gouv.fr) :\n${lines.join('\n')}` };
  }),
};

// ---------------------------------------------------------------------------
// Adresses françaises — Géoplateforme IGN (successeur de l'API Adresse)
// ---------------------------------------------------------------------------
export const addressLookupTool: AgentTool = {
  name: 'address_lookup_fr',
  description: 'Vérifie / géocode une adresse ou une commune française (Base Adresse Nationale via la Géoplateforme IGN) : adresse normalisée, code postal, coordonnées GPS.',
  args: {
    query: { type: 'string', required: true, max: 200, description: 'Adresse ou commune (ex. « 10 rue de Rivoli Paris »).' },
  },
  kind: 'server',
  confirm: 'never',
  timeoutMs: 15_000,
  label: (a) => ({ label: `Adresse « ${clean(a.query, 60)} »`, spoken: "Je vérifie l'adresse." }),
  run: guarded('address_lookup_fr', async (ctx, a) => {
    const q = clean(a.query, 200);
    if (q.length < 3) return { ok: false, summary: 'Adresse trop courte', data: 'Adresse trop courte.' };
    const j = await getJson(ctx, `https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(q)}&limit=3`, 86_400);
    const feats = Array.isArray(j?.features) ? j.features : [];
    if (!feats.length) return { ok: false, summary: 'Adresse introuvable', data: `Adresse « ${q} » introuvable.` };
    const lines = feats.map((f: any) => {
      const p = f.properties || {};
      const [lon, lat] = f.geometry?.coordinates || [];
      return `- ${p.label} (code postal ${p.postcode ?? '?'}, INSEE ${p.citycode ?? '?'}, GPS ${lat}, ${lon}, fiabilité ${Math.round((p.score ?? 0) * 100)} %)`;
    });
    return { ok: true, summary: feats[0].properties?.label || 'Adresse trouvée', data: `Base Adresse Nationale (source Géoplateforme IGN) :\n${lines.join('\n')}` };
  }),
};

// ---------------------------------------------------------------------------
// Wikipédia — résumé d'un article
// ---------------------------------------------------------------------------
export const wikipediaSummaryTool: AgentTool = {
  name: 'wikipedia_summary',
  description: "Résumé d'un article Wikipédia (titre exact ou proche), avec lien. Gratuit, licence CC BY-SA.",
  args: {
    title: { type: 'string', required: true, max: 150, description: "Titre de l'article (ex. « Tour Eiffel »)." },
    lang: { type: 'enum', values: ['fr', 'en'], description: 'Langue (défaut fr).' },
  },
  kind: 'server',
  confirm: 'never',
  timeoutMs: 15_000,
  label: (a) => ({ label: `Wikipédia : ${clean(a.title, 60)}`, spoken: 'Je consulte Wikipédia.' }),
  run: guarded('wikipedia_summary', async (ctx, a) => {
    const lang = a.lang === 'en' ? 'en' : 'fr';
    const title = clean(a.title, 150).replace(/\s+/g, '_');
    const j = await getJson(ctx, `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}?redirect=true`, 21_600);
    if (!j?.extract) return { ok: false, summary: 'Article introuvable', data: `Article Wikipédia « ${title} » introuvable.` };
    const url = j.content_urls?.desktop?.page || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}`;
    ctx.memory.allowedUrls.add(url);
    ctx.memory.sources?.push({ url, title: j.title, kind: 'page' });
    return { ok: true, summary: `Wikipédia : ${j.title}`, data: `${j.title} — ${j.extract}\nSource : ${url} (Wikipédia, CC BY-SA 4.0)` };
  }),
};

// ---------------------------------------------------------------------------
// Photos libres — Wikimedia Commons (Openverse écarté : 504/délai dépassé au test du 03/11/2026)
// ---------------------------------------------------------------------------
const FREE_LICENSE = /^(cc0|public domain|pd|cc by(-sa)? ?\d(\.\d)?|cc-by(-sa)?-\d(\.\d)?)/i;
const stripHtml = (s: unknown) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

export interface FreePhoto { url: string; width?: number; height?: number; title: string; author: string; license: string; licenseUrl?: string; pageUrl: string; attribution: string }

export function parseCommonsPhotos(json: any): FreePhoto[] {
  const pages = Object.values(json?.query?.pages || {}) as any[];
  pages.sort((x, y) => (x.index ?? 0) - (y.index ?? 0));
  const out: FreePhoto[] = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    const meta = ii?.extmetadata || {};
    const license = stripHtml(meta.LicenseShortName?.value);
    if (!ii?.thumburl || !FREE_LICENSE.test(license) || !/^image\/(jpeg|png|webp)$/.test(ii.mime || 'image/jpeg')) continue;
    const author = stripHtml(meta.Artist?.value).slice(0, 120) || 'auteur inconnu';
    const title = String(p.title || '').replace(/^File:/, '').replace(/\.[a-z]+$/i, '');
    out.push({
      url: ii.thumburl, width: ii.thumbwidth, height: ii.thumbheight, title, author, license,
      licenseUrl: stripHtml(meta.LicenseUrl?.value) || undefined,
      pageUrl: ii.descriptionurl,
      attribution: `Photo : ${author}, ${license}, via Wikimedia Commons`,
    });
  }
  return out;
}

export const freePhotosTool: AgentTool = {
  name: 'free_photos',
  description: "Trouve des photos libres de droits (Wikimedia Commons : CC0, domaine public, CC BY, CC BY-SA) pour illustrer un site ou un document. Chaque photo vient avec son attribution OBLIGATOIRE à afficher.",
  args: {
    query: { type: 'string', required: true, max: 80, description: 'Sujet en anglais de préférence (ex. « bakery bread »).' },
    count: { type: 'number', integer: true, min: 1, max: 8, description: 'Nombre de photos (défaut 4).' },
  },
  kind: 'server',
  confirm: 'never',
  timeoutMs: 15_000,
  label: (a) => ({ label: `Photos libres : ${clean(a.query, 50)}`, spoken: 'Je cherche des photos libres.' }),
  run: guarded('free_photos', async (ctx, a) => {
    const q = clean(a.query, 80);
    const n = Math.min(8, Math.max(1, Number(a.count) || 4));
    const j = await getJson(ctx, `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(`${q} filetype:bitmap`)}&gsrlimit=${Math.min(20, n * 3)}&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=1280`, 21_600);
    const photos = parseCommonsPhotos(j).slice(0, n);
    if (!photos.length) return { ok: false, summary: 'Aucune photo libre', data: `Aucune photo libre trouvée pour « ${q} ».` };
    const lines = photos.map((p) => `- ${p.url}\n  titre : ${p.title}\n  attribution à afficher : ${p.attribution} (${p.pageUrl})`);
    return { ok: true, summary: `${photos.length} photo(s) libre(s)`, data: `Photos libres (Wikimedia Commons). Affiche TOUJOURS l'attribution sous ou près de la photo.\n${lines.join('\n')}` };
  }),
};

export const PUBLIC_API_TOOLS: AgentTool[] = [weatherTool, holidaysTool, exchangeRateTool, companyLookupTool, addressLookupTool, wikipediaSummaryTool, freePhotosTool];
