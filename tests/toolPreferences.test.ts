import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  FAVORITES_KEY, RECENTS_KEY, LAYOUT_KEY, DEFAULT_LAYOUT_PREFERENCES, MAX_RECENT_TOOLS,
  getFavoriteToolIds, toggleFavoriteToolId, getRecentToolIds, pushRecentToolId, clearRecentToolIds,
  getToolsLayoutPreferences, saveToolsLayoutPreferences, TOOL_PREFERENCES_EVENT,
} from '../src/lib/toolPreferences';
import { SYSTEM_TOOLS_CATALOG } from '../src/lib/toolsCatalog';

const dom = new JSDOM('', { url: 'https://nexus.test' });
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
const originalEvent = Object.getOwnPropertyDescriptor(globalThis, 'CustomEvent');
Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true });
Object.defineProperty(globalThis, 'CustomEvent', { value: dom.window.CustomEvent, configurable: true });
const storage = dom.window.localStorage;
beforeEach(() => storage.clear());
after(() => {
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow); else delete (globalThis as any).window;
  if (originalEvent) Object.defineProperty(globalThis, 'CustomEvent', originalEvent); else delete (globalThis as any).CustomEvent;
  dom.window.close();
});

for (const raw of ['{', 'null', 'true', '42', '"arena"', '{}', '{"length":2}', '[null,{},1,"inconnu"]']) {
  test(`stockage corrompu ${raw} : aucun crash ni identifiant parasite`, () => {
    storage.setItem(FAVORITES_KEY, raw);
    storage.setItem(RECENTS_KEY, raw);
    storage.setItem(LAYOUT_KEY, raw);
    assert.deepEqual(getFavoriteToolIds(), []);
    assert.deepEqual(getRecentToolIds(), []);
    assert.deepEqual(getToolsLayoutPreferences(), DEFAULT_LAYOUT_PREFERENCES);
  });
}

test('favoris filtrés et dédupliqués, identifiants inconnus ignorés à l’écriture', () => {
  storage.setItem(FAVORITES_KEY, JSON.stringify(['arena', 'arena', null, 'budget', '__proto__']));
  assert.deepEqual(getFavoriteToolIds(), ['arena', 'budget']);
  assert.deepEqual(toggleFavoriteToolId('inconnu'), ['arena', 'budget']);
  assert.deepEqual(toggleFavoriteToolId('arena'), ['budget']);
  assert.deepEqual(toggleFavoriteToolId('arena'), ['budget', 'arena']);
});

test('récents bornés à la lecture et à l’écriture, dernier usage en tête', () => {
  storage.setItem(RECENTS_KEY, JSON.stringify(SYSTEM_TOOLS_CATALOG.map((tool) => tool.id)));
  assert.equal(getRecentToolIds().length, MAX_RECENT_TOOLS);
  const recents = pushRecentToolId('arena');
  assert.equal(recents[0], 'arena');
  assert.equal(recents.length, MAX_RECENT_TOOLS);
  assert.deepEqual(pushRecentToolId('arena'), recents);
  assert.deepEqual(pushRecentToolId('inconnu'), recents);
  clearRecentToolIds();
  assert.deepEqual(getRecentToolIds(), []);
});

test('layout : enums et booléen validés, champs inconnus supprimés', () => {
  storage.setItem(LAYOUT_KEY, JSON.stringify({ groupMode: 'function', sortMode: 'invalide', density: [], showShortcutsPanel: 'false', unknown: 1 }));
  assert.deepEqual(getToolsLayoutPreferences(), { ...DEFAULT_LAYOUT_PREFERENCES, groupMode: 'function' });
  assert.deepEqual(saveToolsLayoutPreferences({ density: 'compact', showShortcutsPanel: true }), {
    ...DEFAULT_LAYOUT_PREFERENCES, groupMode: 'function', density: 'compact', showShortcutsPanel: true,
  });
  const first = getToolsLayoutPreferences();
  first.density = 'confortable';
  assert.equal(getToolsLayoutPreferences().density, 'compact');
});

test('un événement local n’est émis qu’après persistance réussie', () => {
  const keys: string[] = [];
  const listener = (event: any) => keys.push(event.detail.key);
  dom.window.addEventListener(TOOL_PREFERENCES_EVENT, listener);
  try {
    toggleFavoriteToolId('arena');
    assert.deepEqual(keys, [FAVORITES_KEY]);
    const proto = dom.window.Storage.prototype;
    const original = proto.setItem;
    proto.setItem = () => { throw new Error('QuotaExceededError'); };
    try {
      assert.throws(() => toggleFavoriteToolId('budget'), /Préférences non enregistrées.*QuotaExceededError/);
      assert.throws(() => saveToolsLayoutPreferences({ density: 'compact' }), /QuotaExceededError/);
      assert.deepEqual(keys, [FAVORITES_KEY]);
      assert.deepEqual(getFavoriteToolIds(), ['arena']);
    } finally { proto.setItem = original; }
  } finally { dom.window.removeEventListener(TOOL_PREFERENCES_EVENT, listener); }
});

test('localStorage interdit : lecture sûre, écriture explicitement refusée', () => {
  const descriptor = Object.getOwnPropertyDescriptor(dom.window, 'localStorage');
  Object.defineProperty(dom.window, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  try {
    assert.deepEqual(getFavoriteToolIds(), []);
    assert.deepEqual(getRecentToolIds(), []);
    assert.deepEqual(getToolsLayoutPreferences(), DEFAULT_LAYOUT_PREFERENCES);
    assert.throws(() => toggleFavoriteToolId('arena'), /SecurityError/);
  } finally { Object.defineProperty(dom.window, 'localStorage', descriptor); }
});
