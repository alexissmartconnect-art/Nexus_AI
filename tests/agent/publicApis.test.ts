/** API publiques gratuites : HTTP simulé (aucun réseau), validation, cache, limite de débit, refus des données personnelles. */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PUBLIC_API_RATE, PUBLIC_API_TOOLS, addressLookupTool, companyLookupTool, exchangeRateTool, freePhotosTool,
  holidaysTool, looksPersonal, resetPublicApiState, weatherTool, wikipediaSummaryTool,
} from '../../server/agent/tools/publicApis';
import { DEFAULT_TOOLS } from '../../server/agent/tools';
import type { ToolContext } from '../../server/agent/types';
import { decision, final, makeRunnerDeps, run, scriptedLlm } from './harness';

type Route = (u: URL) => unknown;
function mockFetch(routes: Record<string, Route>) {
  const seen: string[] = [];
  const f = (async (input: any, init?: any) => {
    const u = new URL(String(input));
    seen.push(u.toString());
    assert.ok(!JSON.stringify(init?.headers || {}).match(/cookie|authorization/i), 'aucun en-tête d’identité');
    const h = routes[u.host];
    if (!h) return new Response('nope', { status: 404 });
    const body = h(u);
    if (body instanceof Response) return body;
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { f, seen };
}
function ctx(fetchImpl: typeof fetch, uid = 'u1'): ToolContext {
  return {
    uid, signal: new AbortController().signal, fetchImpl, lookup: async () => ['93.184.216.34'], keys: {},
    llm: async () => ({ text: '', provider: 'x', model: 'x', tier: 'free' }), env: {} as NodeJS.ProcessEnv,
    memory: { allowedUrls: new Set(), sources: [] } as any, options: { paidFallback: false, allowPublicImages: false },
    confirm: async () => false, now: () => Date.UTC(2026, 10, 3),
  };
}
const METEO = {
  'geocoding-api.open-meteo.com': () => ({ results: [{ name: 'Lyon', admin1: 'Auvergne-Rhône-Alpes', country: 'France', latitude: 45.7485, longitude: 4.8467 }] }),
  'api.open-meteo.com': () => ({ current: { time: '2026-11-03T10:00', temperature_2m: 12.3, weather_code: 3, wind_speed_10m: 9 }, daily: { time: ['2026-11-03'], weather_code: [61], temperature_2m_min: [8], temperature_2m_max: [14], precipitation_probability_max: [70] } }),
};

beforeEach(() => resetPublicApiState());

describe('API publiques gratuites', () => {
  it('météo : artefact structuré (actuel + jours min/max/icône/pluie) pour la carte du chat', async () => {
    const m = mockFetch(METEO);
    const r = await weatherTool.run!(ctx(m.f), { city: 'Lyon', days: 7 });
    assert.equal(r.ok, true);
    const a = r.artifact as any;
    assert.equal(a.kind, 'weather');
    assert.equal(a.name, 'Lyon');
    assert.deepEqual(a.current, { time: '2026-11-03T10:00', temp: 12.3, code: 3, icon: 'cloud', label: 'couvert', wind: 9 });
    assert.deepEqual(a.daily, [{ date: '2026-11-03', min: 8, max: 14, code: 61, icon: 'rain', label: 'pluie faible', rain: 70 }]);
    assert.match(m.seen[1], /forecast_days=7/);
  });

  it('météo : position partagée → pas de géocodage, coordonnées arrondies ~1 km ; sans ville ni position → refus', async () => {
    const m = mockFetch(METEO);
    const r = await weatherTool.run!(ctx(m.f), { latitude: 45.764043, longitude: 4.835659, days: 7 });
    assert.equal(r.ok, true);
    assert.equal(m.seen.length, 1, 'aucun appel de géocodage');
    assert.match(m.seen[0], /latitude=45\.76&longitude=4\.84&/);
    const none = await weatherTool.run!(ctx(mockFetch(METEO).f), {});
    assert.equal(none.ok, false);
  });

  it('toutes enregistrées dans le registre par défaut, côté serveur, sans confirmation', () => {
    for (const t of PUBLIC_API_TOOLS) {
      assert.ok(DEFAULT_TOOLS.includes(t), t.name);
      assert.equal(t.kind, 'server');
      assert.equal(t.confirm, 'never');
    }
  });

  it('météo : géocode puis prévisions, sortie lisible et sourcée', async () => {
    const m = mockFetch(METEO);
    const r = await weatherTool.run!(ctx(m.f), { city: 'Lyon', days: 1 });
    assert.equal(r.ok, true);
    assert.match(String(r.data), /12\.3 °C, couvert/);
    assert.match(String(r.data), /8–14 °C, pluie faible, pluie 70 %/);
    assert.match(String(r.data), /Open-Meteo/);
    assert.match(m.seen[1], /latitude=45\.748&longitude=4\.847/, 'coordonnées arrondies');
  });

  it('cache : deuxième appel identique sans réseau', async () => {
    const m = mockFetch(METEO);
    await weatherTool.run!(ctx(m.f), { city: 'Lyon' });
    await weatherTool.run!(ctx(m.f), { city: 'Lyon' });
    assert.equal(m.seen.length, 2);
  });

  it('limite de débit par compte et par outil', async () => {
    const m = mockFetch(METEO);
    for (let i = 0; i < PUBLIC_API_RATE.perMinute; i++) assert.equal((await weatherTool.run!(ctx(m.f), { city: 'Lyon' })).ok, true);
    const r = await weatherTool.run!(ctx(m.f), { city: 'Lyon' });
    assert.equal(r.ok, false);
    assert.match(r.summary, /débit/);
    assert.equal((await weatherTool.run!(ctx(m.f, 'u2'), { city: 'Lyon' })).ok, true, 'autre compte non affecté');
  });

  it('données personnelles : jamais envoyées', async () => {
    assert.ok(looksPersonal('jean.dupont@gmail.com'));
    assert.ok(looksPersonal('06 12 34 56 78'));
    assert.ok(looksPersonal('+33 6 12 34 56 78'));
    assert.ok(!looksPersonal('Boulangerie Dupont Lyon'));
    const m = mockFetch({});
    const r = await companyLookupTool.run!(ctx(m.f), { query: 'contact jean@exemple.fr' });
    assert.equal(r.ok, false);
    assert.equal(m.seen.length, 0);
  });

  it('erreur / délai du service : échec propre, sans invention', async () => {
    const m = mockFetch({ 'date.nager.at': () => new Response('x', { status: 503 }) });
    const r = await holidaysTool.run!(ctx(m.f), { country: 'FR', year: 2026 });
    assert.equal(r.ok, false);
    assert.match(String(r.data), /N'invente pas/);
  });

  it('jours fériés : validation du code pays + liste', async () => {
    const m = mockFetch({ 'date.nager.at': (u) => { assert.match(u.pathname, /2026\/FR$/); return [{ date: '2026-11-11', localName: 'Armistice 1918' }]; } });
    assert.equal((await holidaysTool.run!(ctx(m.f), { country: 'F1' })).ok, false);
    const r = await holidaysTool.run!(ctx(m.f), { country: 'fr' });
    assert.match(String(r.data), /2026-11-11 : Armistice 1918/);
  });

  it('taux de change : conversion BCE', async () => {
    const m = mockFetch({ 'api.frankfurter.dev': (u) => { assert.equal(u.searchParams.get('symbols'), 'USD,GBP'); return { date: '2026-11-02', rates: { USD: 1.1, GBP: 0.85 } }; } });
    const r = await exchangeRateTool.run!(ctx(m.f), { from: 'eur', to: 'usd, gbp', amount: 100 });
    assert.match(String(r.data), /100 EUR = 110 USD/);
    assert.match(String(r.data), /100 EUR = 85 GBP/);
  });

  it('entreprise : pas de dirigeants (personnes physiques) dans la sortie', async () => {
    const m = mockFetch({ 'recherche-entreprises.api.gouv.fr': () => ({ results: [{ nom_complet: 'ACME SAS', siren: '123456789', siege: { adresse: '1 RUE X 69001 LYON' }, activite_principale: '62.01Z', date_creation: '2020-01-01', etat_administratif: 'A', dirigeants: [{ nom: 'Secret', prenoms: 'Jean' }] }] }) });
    const r = await companyLookupTool.run!(ctx(m.f), { query: 'acme', postal_code: '69001' });
    assert.match(String(r.data), /ACME SAS — SIREN 123456789 — 1 RUE X 69001 LYON .* active/);
    assert.doesNotMatch(String(r.data), /Secret/);
    assert.match(m.seen[0], /code_postal=69001/);
  });

  it('adresse : Géoplateforme', async () => {
    const m = mockFetch({ 'data.geopf.fr': () => ({ features: [{ properties: { label: '10 Rue de Rivoli 75004 Paris', postcode: '75004', citycode: '75104', score: 0.93 }, geometry: { coordinates: [2.35, 48.85] } }] }) });
    const r = await addressLookupTool.run!(ctx(m.f), { query: '10 rue de rivoli paris' });
    assert.match(String(r.data), /75004 Paris .*GPS 48\.85, 2\.35.*93 %/);
  });

  it('Wikipédia : résumé + source autorisée', async () => {
    const m = mockFetch({ 'fr.wikipedia.org': () => ({ title: 'Lyon', extract: 'Lyon est une ville.', content_urls: { desktop: { page: 'https://fr.wikipedia.org/wiki/Lyon' } } }) });
    const c = ctx(m.f);
    const r = await wikipediaSummaryTool.run!(c, { title: 'Lyon' });
    assert.match(String(r.data), /Lyon est une ville.*CC BY-SA/s);
    assert.ok(c.memory.allowedUrls.has('https://fr.wikipedia.org/wiki/Lyon'));
  });

  it('photos libres : licences libres seulement, attribution obligatoire', async () => {
    const page = (i: number, lic: string, mime = 'image/jpeg') => ({ index: i, title: `File:Pain ${i}.jpg`, imageinfo: [{ thumburl: `https://upload.wikimedia.org/p${i}.jpg`, thumbwidth: 1280, thumbheight: 853, descriptionurl: `https://commons.wikimedia.org/wiki/File:P${i}`, mime, extmetadata: { LicenseShortName: { value: lic }, Artist: { value: '<a href="x">Marie</a>' } } }] });
    const m = mockFetch({ 'commons.wikimedia.org': () => ({ query: { pages: { a: page(2, 'CC BY-SA 4.0'), b: page(1, 'Fair use'), c: page(3, 'CC0'), d: page(4, 'CC BY 4.0', 'image/svg+xml') } } }) });
    const r = await freePhotosTool.run!(ctx(m.f), { query: 'bread', count: 4 });
    const d = String(r.data);
    assert.match(d, /p2\.jpg[\s\S]*Photo : Marie, CC BY-SA 4\.0, via Wikimedia Commons/);
    assert.match(d, /p3\.jpg/);
    assert.doesNotMatch(d, /p1\.jpg|p4\.jpg/, 'ni « fair use » ni SVG');
  });

  it('bout en bout (modèle scripté) : le mini-agent appelle la météo puis répond', async () => {
    const m = mockFetch(METEO);
    const { llm, calls } = scriptedLlm([decision('weather', { city: 'Lyon' }), (req) => final(/12\.3 °C/.test(JSON.stringify(req)) ? 'Il fait 12 °C à Lyon.' : 'rien')]);
    const deps = makeRunnerDeps({ llm, fetchImpl: m.f });
    const out = await run(deps, 'Quel temps fait-il à Lyon ?', ['weather']);
    assert.match(JSON.stringify(out), /Il fait 12 °C à Lyon/);
    assert.equal(calls.length, 2);
  });
});
