import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';
import { registerHooks } from 'node:module';
import React, { act } from 'react';
import { loadWebProject, webProjectStorageKey } from '../src/components/webStudio/webProjectStorage';

// Exercices de navigation réels dans React, sans fournisseur IA ni réseau.
test('le studio sauvegarde un modèle puis le restaure après démontage et rechargement', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
  const prev: Record<string, any> = {};
  for (const k of ['window', 'document', 'navigator', 'localStorage', 'Element', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT']) { prev[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { configurable:true, writable:true, value: k === 'IS_REACT_ACT_ENVIRONMENT' ? true : (dom.window as any)[k] }); }
  dom.window.confirm = () => true;
  const hooks = registerHooks({ load(url, context, next) { if (url.endsWith('.css')) return { format: 'module', source: 'export default {}', shortCircuit: true }; return next(url, context); } });
  const { createRoot } = await import('react-dom/client');
  const { WebFactoryStudioView } = await import('../src/components/webStudio/WebFactoryStudioView');
  let root = createRoot(dom.window.document.getElementById('root')!);
  try {
    await act(async () => { root.render(<WebFactoryStudioView userId="restore-ui-user" />); await new Promise(r => setTimeout(r, 100)); });
    let button: HTMLButtonElement | undefined;
    for (let i = 0; i < 30 && !button; i++) {
      await act(async () => { await new Promise(r => setTimeout(r, 100)); });
      button = [...dom.window.document.querySelectorAll('button')].find(b => b.textContent?.includes('Forma · Studio premium WebGL'));
    }
    assert.ok(button, 'modèle accessible');
    await act(async () => { button.click(); await new Promise(r => setTimeout(r, 700)); });
    await new Promise(r => setTimeout(r, 200));
    const saved = await loadWebProject(webProjectStorageKey('restore-ui-user'));
    assert.equal(saved?.name, 'Forma');
    assert.ok(saved?.files.find(f => f.path === 'script.js')?.content.includes("getContext('webgl'"));
    await act(async () => root.unmount());
    root = createRoot(dom.window.document.getElementById('root')!);
    await act(async () => { root.render(<WebFactoryStudioView userId="restore-ui-user" />); await new Promise(r => setTimeout(r, 120)); });
    await act(async () => { await new Promise(r => setTimeout(r, 100)); });
    assert.match(dom.window.document.body.textContent || '', /Forma/);
    assert.equal(dom.window.document.querySelector('[role="tab"][aria-selected="true"]')?.textContent, 'Modifier');
    await act(async () => { await new Promise(r => setTimeout(r, 600)); });
    assert.equal((await loadWebProject(webProjectStorageKey('restore-ui-user')))?.writeId, saved?.writeId, 'la simple restauration ne réécrit pas le projet');
    const code = [...dom.window.document.querySelectorAll('button')].find(b => b.title === 'Afficher ou masquer le code du site');
    assert.ok(code);
    await act(async () => { code.click(); });
    await act(async () => { await new Promise(r => setTimeout(r, 1000)); });
    const resaved = await loadWebProject(webProjectStorageKey('restore-ui-user'));
    assert.ok(resaved?.revisions.some(r => r.prompt === 'Avant édition du code'));
    assert.notEqual(resaved?.writeId, saved?.writeId);
    assert.doesNotMatch(dom.window.document.body.textContent || '', /Sauvegarde locale impossible/);
  } finally {
    await act(async () => root.unmount()); dom.window.close(); hooks.deregister();
    for (const [k, d] of Object.entries(prev)) { if (d) Object.defineProperty(globalThis, k, d); else delete (globalThis as any)[k]; }
  }
});
