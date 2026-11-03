// Régressions constatées en ligne (03/11/2026) : présélections MCP vides, bannière cloud qui
// recouvrait la saisie du chat, compactage qui pouvait bloquer l'envoi, synchro Firestore désactivée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { classifyCloudLoadError, hydrateWorkspace, syncStatusMessage } from '../src/lib/workspaceSync';
import { withCompactionTimeout } from '../src/lib/chatCompaction';
import { MCP_PRESETS } from '../server/mcp/presets';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

async function mountDom() {
  const dom = new JSDOM('<html><body><div id="app"></div></body></html>', { url: 'https://nexus.example' });
  const keys = ['window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Node'] as const;
  const vals: any = { window: dom.window, document: dom.window.document, navigator: dom.window.navigator, localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node };
  const prev = keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);
  for (const k of keys) Object.defineProperty(globalThis, k, { value: vals[k], writable: true, configurable: true });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app')!);
  return { dom, root, restore: () => { act(() => root.unmount()); for (const [k, d] of prev) d ? Object.defineProperty(globalThis, k, d) : delete (globalThis as any)[k]; } };
}

test('Connecteurs MCP : les présélections « en un clic » s’affichent même si /api/mcp/servers répond 401', async () => {
  const { dom, root, restore } = await mountDom();
  const prevFetch = globalThis.fetch;
  (globalThis as any).fetch = async () => new Response(JSON.stringify({ ok: false, error: 'Authentification du compte requise.' }), { status: 401 });
  try {
    const { default: Panel } = await import('../src/components/McpConnectorsPanel');
    await act(async () => { root.render(React.createElement(Panel)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const text = dom.window.document.body.textContent || '';
    for (const p of MCP_PRESETS.slice(0, 3)) assert.ok(text.includes(p.name), `présélection ${p.name} visible`);
    assert.match(text, /reconnecte-toi/);
  } finally {
    (globalThis as any).fetch = prevFetch;
    restore();
  }
});

test('Cloud : « API Firestore désactivée » est reconnue et expliquée (pas une erreur générique)', () => {
  const disabled = Object.assign(new Error('Cloud Firestore API has not been used in project gen-lang-client-0 before or it is disabled.'), { code: 'permission-denied' });
  assert.equal(classifyCloudLoadError(disabled), 'firestore_disabled');
  assert.equal(classifyCloudLoadError({ code: 'permission-denied', message: 'Missing or insufficient permissions.' }), 'permission');
  assert.equal(classifyCloudLoadError({ code: 'unavailable', message: 'client is offline' }), 'offline');
  assert.equal(classifyCloudLoadError(new Error('boom')), 'error');
  const local = { notes: [], customPrompts: [], notesTombstones: {}, promptsTombstones: {} } as any;
  const h = hydrateWorkspace(local, { ok: false, reason: 'firestore_disabled' });
  assert.equal(h.canPushToCloud, false, 'jamais d’écriture après un échec de chargement');
  assert.deepEqual(h.status, { kind: 'load_failed', reason: 'firestore_disabled' });
  assert.match(syncStatusMessage(h.status)!, /Firestore du projet n'est pas activée/);
  assert.match(syncStatusMessage({ kind: 'load_failed' })!, /impossible de charger/);
});

test('Bannière de synchro : en haut de l’écran (ne recouvre plus la zone de saisie) et masquable', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const i = app.indexOf('id="cloudSyncBanner"');
  assert.ok(i > 0);
  const block = app.slice(app.lastIndexOf("<div", i), app.indexOf("Masquer", i) + 60);
  assert.match(block, /className="fixed top-3 /);
  assert.doesNotMatch(block, /bottom-16|bottom-5/);
  assert.match(block, /Masquer l'alerte de synchronisation/);
});

test('Chat : un compactage trop lent n’empêche pas l’envoi (délai puis historique complet)', async () => {
  const t0 = Date.now();
  await assert.rejects(withCompactionTimeout(new Promise(() => {}), 30), /compactage trop long/);
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(await withCompactionTimeout(Promise.resolve('ok'), 30), 'ok');
  const view = readFileSync(new URL('../src/components/OrchestratorView.tsx', import.meta.url), 'utf8');
  assert.match(view, /await withCompactionTimeout\(compactHistory\(/);
});
