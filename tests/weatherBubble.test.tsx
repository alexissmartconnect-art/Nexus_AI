// Bulle météo + carte météo : aucune requête sans lieu choisi, ville/géoloc, 7 jours, réduction persistée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { loadWeatherPrefs, weatherArgs, isWeatherArtifact, type WeatherArtifact, type WeatherLocation } from '../src/lib/weather';

const W: WeatherArtifact = {
  kind: 'weather', place: 'Lyon, Auvergne-Rhône-Alpes, France', name: 'Lyon', source: 'Open-Meteo',
  current: { time: '2026-11-03T10:00', temp: 12.3, code: 3, icon: 'cloud', label: 'couvert', wind: 9 },
  daily: Array.from({ length: 7 }, (_, i) => ({ date: `2026-11-0${3 + i}`, min: 5 + i, max: 12 + i, code: 61, icon: 'rain' as const, label: 'pluie faible', rain: 10 * i })),
};

// react-dom détecte le DOM au chargement : on l’importe après avoir posé jsdom.
async function setupDom() {
  const dom = new JSDOM('<html><body><div id="app"></div></body></html>', { url: 'https://nexus.example' });
  const keys = ['window', 'document', 'localStorage', 'navigator', 'HTMLElement', 'Event', 'IS_REACT_ACT_ENVIRONMENT'];
  const prev = keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);
  const vals: Record<string, unknown> = { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Event: dom.window.Event, IS_REACT_ACT_ENVIRONMENT: true };
  for (const k of keys) Object.defineProperty(globalThis, k, { value: vals[k], writable: true, configurable: true });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app')!);
  return { dom, root, restore: () => { act(() => root.unmount()); for (const [k, d] of prev) d ? Object.defineProperty(globalThis, k, d) : delete (globalThis as any)[k]; } };
}
const click = (el: Element | null | undefined) => act(async () => { (el as HTMLElement).dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
const byText = (t: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(t));

test('aucun appel météo tant qu’aucun lieu n’est choisi ; ville → bulle + 7 jours dépliables', async () => {
  const { root, restore } = await setupDom();
  const calls: WeatherLocation[] = [];
  const { WeatherBubble } = await import('../src/components/weather/WeatherBubble');
  try {
    await act(async () => root.render(<WeatherBubble fetcher={async (l) => { calls.push(l); return W; }} geolocation={null} />));
    assert.equal(calls.length, 0, 'rien n’est envoyé sans choix explicite');
    const input = document.querySelector('input[aria-label="Ville"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, 'Lyon'); input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await click(document.querySelector('button[aria-label="Valider la ville"]'));
    assert.deepEqual(calls, [{ kind: 'city', city: 'Lyon' }]);
    assert.match(document.body.textContent!, /Lyon.*12°/);
    assert.equal(document.querySelector('[data-testid="weather-days"]'), null, '7 jours repliés par défaut');
    await click(document.querySelector('button[aria-expanded]'));
    assert.equal(document.querySelectorAll('[data-testid="weather-days"] li').length, 7);
    assert.match(document.body.textContent!, /60%/);
    await click(document.querySelector('button[aria-label="Réduire la météo"]'));
    assert.ok(document.querySelector('[data-testid="weather-bubble-collapsed"]'));
    assert.equal(loadWeatherPrefs().collapsed, true, 'réduction mémorisée');
    assert.deepEqual(loadWeatherPrefs().location, { kind: 'city', city: 'Lyon' });
  } finally { restore(); }
});

test('géolocalisation : seulement après clic, coordonnées arrondies ; refus → message, aucun appel', async () => {
  const { root, restore } = await setupDom();
  const calls: WeatherLocation[] = [];
  const { WeatherBubble } = await import('../src/components/weather/WeatherBubble');
  let allow = false; let asked = 0;
  const geolocation = { getCurrentPosition: (ok: PositionCallback, ko?: PositionErrorCallback | null) => { asked++; allow ? ok({ coords: { latitude: 45.764043, longitude: 4.835659 } } as GeolocationPosition) : ko?.({ code: 1 } as GeolocationPositionError); } };
  try {
    await act(async () => root.render(<WeatherBubble fetcher={async (l) => { calls.push(l); return W; }} geolocation={geolocation} />));
    assert.equal(asked, 0, 'pas de demande de position au chargement');
    await click(byText('Utiliser ma position'));
    assert.equal(calls.length, 0);
    assert.match(document.body.textContent!, /Position refusée/);
    allow = true;
    await click(byText('Utiliser ma position'));
    assert.deepEqual(calls, [{ kind: 'geo', latitude: 45.76, longitude: 4.84 }]);
  } finally { restore(); }
});

test('carte météo dans le message de l’agent : compacte, 7 jours dépliables', async () => {
  const { root, restore } = await setupDom();
  const { WeatherCard } = await import('../src/components/weather/WeatherCard');
  try {
    await act(async () => root.render(<WeatherCard w={W} />));
    assert.match(document.querySelector('[data-testid="weather-card"]')!.textContent!, /Lyon.*couvert.*12°/);
    await click(byText('Prévisions 7 jours'));
    assert.equal(document.querySelectorAll('[data-testid="weather-days"] li').length, 7);
  } finally { restore(); }
});

test('préférences et arguments : stockage invalide ignoré, 7 jours demandés', () => {
  const store = { getItem: () => '{"location":{"kind":"geo","latitude":"x"},"collapsed":true}' };
  assert.deepEqual(loadWeatherPrefs(store), { location: null, collapsed: true });
  assert.deepEqual(weatherArgs({ kind: 'city', city: 'Nantes' }), { city: 'Nantes', days: 7 });
  assert.equal(isWeatherArtifact({ kind: 'image' }), false);
  assert.equal(isWeatherArtifact(W), true);
});

test('pastille (chat) : rien ne flotte sur les messages ; détail au clic, refermé par Échap', async () => {
  const { root, restore } = await setupDom();
  localStorage.setItem('nexus_weather_bubble_v1', JSON.stringify({ location: { kind: 'city', city: 'Lyon' }, collapsed: true }));
  const { WeatherBubble } = await import('../src/components/weather/WeatherBubble');
  try {
    await act(async () => root.render(<WeatherBubble variant="chip" fetcher={async () => W} geolocation={null} />));
    const chip = document.querySelector('[data-testid="weather-chip"]') as HTMLButtonElement;
    assert.ok(chip, 'pastille rendue');
    assert.match(chip.getAttribute('aria-label') || '', /Lyon 12°/, 'ville et température même si la bulle était réduite');
    assert.equal(document.querySelector('[data-testid="weather-bubble"]'), null, 'aucun panneau ouvert par défaut');
    assert.equal(document.querySelector('.fixed'), null, 'plus de position fixe au-dessus du chat');
    await click(chip);
    assert.ok(document.querySelector('[data-testid="weather-bubble"]'), 'détail ouvert au clic');
    assert.equal(chip.getAttribute('aria-expanded'), 'true');
    await act(async () => { document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' })); });
    assert.equal(document.querySelector('[data-testid="weather-bubble"]'), null, 'Échap referme');
  } finally {
    restore();
  }
});
