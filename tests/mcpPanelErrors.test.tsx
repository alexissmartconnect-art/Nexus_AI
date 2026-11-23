import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';

test('le panneau signale un test MCP en erreur même si le serveur répond HTTP 200', async () => {
  // Initialiser Firestore avant de créer window, puis couper son réseau.
  const { db } = await import('../src/lib/firebase');
  const { disableNetwork, terminate } = await import('firebase/firestore');
  await disableNetwork(db);
  const saved = new Map<string, PropertyDescriptor | undefined>();
  for (const key of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'Element', 'HTMLElement', 'CustomEvent', 'IS_REACT_ACT_ENVIRONMENT', 'fetch']) saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://nexus.example/' });
  for (const key of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'Element', 'HTMLElement', 'CustomEvent']) {
    Object.defineProperty(globalThis, key, { configurable: true, value: Reflect.get(dom.window, key) });
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });
  let failed = false;
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: async (path: string) => {
    if (path === '/api/mcp/servers') return Response.json({ ok: true, servers: [{ id: 's', name: 'Test MCP', url: 'https://mcp.example.com', enabled: true, status: failed ? 'error' : 'ok', statusDetail: failed ? 'Service indisponible' : '', tools: [] }] });
    if (path === '/api/mcp/servers/s/test') { failed = true; return Response.json({ ok: false, status: 'error', detail: 'Service indisponible' }); }
    throw new Error(`Appel inattendu ${path}`);
  } });
  const { createRoot } = await import('react-dom/client');
  const { default: Panel } = await import('../src/components/McpConnectorsPanel');
  const root = createRoot(dom.window.document.getElementById('root')!);
  try {
    await act(async () => { root.render(<Panel />); });
    const button = [...dom.window.document.querySelectorAll('button')].find((el) => el.textContent?.includes('Tester la connexion'));
    assert.ok(button);
    await act(async () => { button.click(); });
    const notice = dom.window.document.querySelector('[role="status"]');
    assert.match(notice?.textContent || '', /Service indisponible/);
    assert.match(notice?.className || '', /border-red/);
    assert.match(dom.window.document.querySelector('ul[aria-label="Connecteurs branchés"]')?.textContent || '', /Erreur/);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    await terminate(db);
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
