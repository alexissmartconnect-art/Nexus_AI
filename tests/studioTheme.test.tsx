import { test } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { LaptekThemeProvider, useLaptekTheme } from '../src/context/LaptekThemeContext';
import { initialStudioTheme, LOCAL_THEME_CHOICE_KEY } from '../src/lib/studioTheme';
import { applyAccountSettingsToRuntime } from '../src/lib/accountState';
import { clearTransientStoragePreservingAccount } from '../src/lib/userStorageKeys';

test('theme stays locally selected despite late cloud restore; toggles remain usable in StrictMode', async () => {
  const dom = new JSDOM('<html><head><meta name="theme-color"></head><body><div id="app"></div></body></html>', { url: 'https://nexus.example' });
  const keys = ['window', 'document', 'localStorage', 'CustomEvent', 'IS_REACT_ACT_ENVIRONMENT'];
  const previous = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, CustomEvent: dom.window.CustomEvent, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
  const root = createRoot(document.getElementById('app')!);
  let context: ReturnType<typeof useLaptekTheme>;
  function Probe() { context = useLaptekTheme(); return <span>{context.theme}</span>; }
  const events: string[] = [];
  window.addEventListener('cockpit_account_settings_changed', (e: Event) => events.push((e as CustomEvent).detail.theme));
  try {
    assert.equal(initialStudioTheme(), 'dark');
    localStorage.setItem('nexus_theme_mode', 'dark');
    assert.equal(initialStudioTheme(), 'dark');
    assert.equal(localStorage.getItem(LOCAL_THEME_CHOICE_KEY), 'dark');
    await act(async () => root.render(<React.StrictMode><LaptekThemeProvider><Probe /></LaptekThemeProvider></React.StrictMode>));
    await act(async () => applyAccountSettingsToRuntime('test-user', { theme: 'light' }, false));
    assert.equal(context!.theme, 'dark');
    assert.equal(localStorage.getItem('laptek_studio_theme'), 'dark');
    assert.equal(document.documentElement.dataset.theme, 'dark');
    await act(async () => context!.toggleTheme());
    assert.equal(context!.theme, 'light');
    assert.deepEqual(events, ['light'], 'one sync event per explicit action, even in StrictMode');
    await act(async () => applyAccountSettingsToRuntime('test-user', { theme: 'dark' }, false));
    assert.equal(context!.theme, 'light');
    assert.equal(localStorage.getItem('nexus_theme_mode'), 'light');
    await act(async () => { context!.toggleTheme(); context!.toggleTheme(); });
    assert.equal(context!.theme, 'light', 'rapid toggles do not read stale React state');
    await act(async () => context!.setTheme('dark'));
    clearTransientStoragePreservingAccount();
    assert.equal(initialStudioTheme(), 'dark', 'interface recovery preserves the preference');
    assert.equal(localStorage.getItem('laptek_studio_theme'), 'dark');
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    keys.forEach((key, i) => { if (previous[i]) Object.defineProperty(globalThis, key, previous[i]!); else delete (globalThis as any)[key]; });
  }
});
