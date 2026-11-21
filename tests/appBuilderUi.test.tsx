import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { registerHooks } from 'node:module';
import React, { act } from 'react';

/**
 * Parcours UI réel du créateur d'applis (modèle SIMULÉ, aucun appel IA) :
 * onglet « Créer une appli » → description → barre d'étapes + Annuler → aperçu en erreur (console)
 * → correction automatique → succès affiché SEULEMENT après le message « ready » de l'aperçu → sauvegarde par uid.
 */
test('UI « Créer une appli » : progression réelle, auto-correction, succès après rendu, sauvegarde par compte', async () => {
  if (!process.env.APP_BUILDER_UI_CHILD) {
    execFileSync(process.execPath, ['--import', 'tsx', '--test', 'tests/appBuilderUi.test.tsx'], { env: { ...process.env, APP_BUILDER_UI_CHILD: '1' }, timeout: 60000, stdio: 'pipe' });
    return;
  }
  await import('fake-indexeddb/auto');
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
  for (const k of ['window', 'document', 'navigator', 'localStorage', 'Element', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT']) {
    Object.defineProperty(globalThis, k, { configurable: true, value: k === 'IS_REACT_ACT_ENVIRONMENT' ? true : Reflect.get(dom.window, k) });
  }
  const { db } = await import('../src/lib/firebase'); const { disableNetwork } = await import('firebase/firestore'); await disableNetwork(db);
  (globalThis as Record<string, unknown>).__appCalls = [];
  registerHooks({ load(url, context, next) {
    if (url.endsWith('/webStudioSimpleGenerator.ts')) return { format: 'module', shortCircuit: true, source: `
const PLAN = JSON.stringify({ name: 'Mes Tâches', summary: 'Liste de tâches.', features: ['ajout'], libraries: [], files: [{ path: 'src/App.tsx', role: 'écran' }] });
const BROKEN = "=== FILE: src/App.tsx ===\\nexport default function App() { return <h1>{titre()}</h1>; }\\n=== END FILE ===";
const FIXED = "=== FILE: src/App.tsx ===\\nexport default function App() { return <h1>Mes Tâches</h1>; }\\n=== END FILE ===\\n=== SUMMARY ===\\nListe de tâches prête.";
export function makeWebChat() { return async ({ system, model }) => {
  const kind = /architecte/.test(system) ? 'plan' : /Tu corriges/.test(system) ? 'fix' : /Tu modifies/.test(system) ? 'edit' : 'code';
  globalThis.__appCalls.push({ kind, model });
  return { text: kind === 'plan' ? PLAN : kind === 'fix' ? FIXED : BROKEN, provider: 'simulé', model: 'sim-' + kind };
}; }
export function makeVisionDescriber() { return async () => []; }
export async function generateSiteFromPrompt() { throw new Error('non utilisé'); }` };
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: 'export default {}' };
    return next(url, context);
  } });
  const { createRoot } = await import('react-dom/client');
  const { ProjectAuditorView } = await import('../src/components/ProjectAuditorView');
  const { loadWebProject, webProjectStorageKey } = await import('../src/components/webStudio/webProjectStorage');
  const calls = (globalThis as unknown as { __appCalls: { kind: string; model: string }[] }).__appCalls;
  const doc = dom.window.document;
  const root = createRoot(doc.getElementById('root')!);
  const wait = (ms = 60) => act(() => new Promise((r) => setTimeout(r, ms)));
  const until = async (fn: () => boolean, label: string) => { for (let i = 0; i < 100; i++) { if (fn()) return; await wait(30); } assert.fail(`attente : ${label}`); };
  const byText = (sel: string, re: RegExp) => [...doc.querySelectorAll(sel)].find((e) => re.test(e.textContent || '')) as HTMLElement | undefined;
  const send = async (state: string, message: string) => {
    const iframe = doc.querySelector('iframe')!;
    const session = JSON.parse(iframe.srcdoc.match(/session:("[^"]+")/)![1]);
    await act(async () => dom.window.dispatchEvent(new dom.window.MessageEvent('message', { source: iframe.contentWindow, origin: 'null', data: { type: 'NX_PREVIEW_STATE', session, state, message } })));
  };
  try {
    await act(async () => root.render(<ProjectAuditorView userId="uid-A" />));
    await wait();
    // Deux points d'entrée distincts.
    assert.ok(byText('[role=tab]', /Nouveau site/));
    await act(async () => byText('[role=tab]', /Créer une appli/)!.click());
    await until(() => !!doc.getElementById('app-create-input'), 'écran Créer une appli');
    assert.ok(Object.keys(dom.window.localStorage).some((k) => k.includes('uid-A') && k.includes('web_factory_kind')), 'choix mémorisé par compte');
    const input = doc.getElementById('app-create-input') as HTMLTextAreaElement;
    await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Une liste de tâches'); input.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
    await act(async () => byText('button', /Créer l’appli/)!.click());
    // Aperçu en attente : barre d'étapes réelle + Annuler, aucun succès annoncé.
    await until(() => !!doc.querySelector('iframe'), 'aperçu monté');
    const progress = doc.querySelector('[aria-label="Étapes de création"]')!;
    assert.ok(progress, 'étapes visibles');
    assert.match(doc.body.textContent || '', /Aperçu réel/);
    assert.ok(byText('button', /Annuler/), 'bouton Annuler');
    assert.ok(!/%/.test(progress.textContent || ''), 'pas de pourcentage');
    assert.doesNotMatch(doc.body.textContent || '', /Premier rendu reçu/);
    const bundle = () => { const m = (doc.querySelector('iframe')?.srcdoc || '').match(/__PREVIEW_B64 = "([^"]+)"/); return m ? Buffer.from(m[1], 'base64').toString('utf8') : ''; };
    assert.match(bundle(), /titre\(\)/, 'l’aperçu exécute le code reçu');
    await send('error', 'titre is not defined');
    await until(() => calls.some((c) => c.kind === 'fix'), 'correction demandée');
    assert.match(doc.body.textContent || '', /Corrections 1\/3/);
    await until(() => bundle().includes('Mes Tâches'), 'code corrigé dans l’aperçu');
    assert.doesNotMatch(doc.body.textContent || '', /Premier rendu reçu/, 'pas de succès avant le rendu');
    await send('ready', 'ok');
    await until(() => /Premier rendu reçu/.test(doc.body.textContent || ''), 'succès après rendu');
    assert.match(doc.body.textContent || '', /1 correction automatique après une erreur réelle/);
    assert.equal(calls[0].model, 'auto', 'cascade gratuite d’abord');
    assert.deepEqual(calls.map((c) => c.kind), ['plan', 'code', 'fix']);
    // Sauvegarde séparée : appli de uid-A, pas de site écrasé, rien pour uid-B.
    await wait(700);
    const saved = await loadWebProject(webProjectStorageKey('uid-A', 'app'));
    assert.equal(saved?.name, 'Mes Tâches');
    assert.ok(saved?.files.some((f) => f.path === 'src/App.tsx' && f.content.includes('Mes Tâches')));
    assert.equal(saved?.revisions.length, 1);
    assert.equal(await loadWebProject(webProjectStorageKey('uid-A')), null);
    assert.equal(await loadWebProject(webProjectStorageKey('uid-B', 'app')), null);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
  }
});
