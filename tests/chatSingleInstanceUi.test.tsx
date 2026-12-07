import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { registerHooks } from 'node:module';
import React, { act, StrictMode, useState } from 'react';

/**
 * Double chat caché ? Parcours réel du chat principal (OrchestratorView) dans un DOM, en StrictMode, réseau simulé :
 * - un message normal = UN SEUL appel /api/ai/run, et une seule zone de saisie de chat montée ;
 * - « fais-moi un site … » = AUCUN appel IA dans le chat, UNE demande vers l'Usine Web (studio unique) ;
 * - l'Usine Web reçoit la demande, l'affiche pré-remplie, une seule fois, avec un seul studio monté.
 */
test('chat : un message = un appel, une instance ; site/appli = une seule redirection vers l’Usine Web', async () => {
  if (!process.env.CHAT_SINGLE_UI_CHILD) {
    execFileSync(process.execPath, ['--import', 'tsx', '--test', 'tests/chatSingleInstanceUi.test.tsx'], { env: { ...process.env, CHAT_SINGLE_UI_CHILD: '1' }, timeout: 120000, stdio: 'pipe' });
    return;
  }
  await import('fake-indexeddb/auto');
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
  const win = dom.window as unknown as Window & typeof globalThis;
  (win as any).matchMedia = (q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false });
  (win as any).HTMLElement.prototype.scrollIntoView = function () {};
  (win as any).HTMLElement.prototype.scrollTo = function () {};
  (win as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  (win as any).IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
  for (const k of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'Element', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'IS_REACT_ACT_ENVIRONMENT']) {
    Object.defineProperty(globalThis, k, { configurable: true, value: k === 'IS_REACT_ACT_ENVIRONMENT' ? true : Reflect.get(dom.window, k) });
  }
  const { db } = await import('../src/lib/firebase'); const { disableNetwork } = await import('firebase/firestore'); await disableNetwork(db);

  // Réseau simulé : on compte chaque appel IA du chat. Tout le reste échoue proprement (aucun service réel).
  const aiCalls: string[] = [];
  const sse = (text: string) => new Response(new ReadableStream({ start(c) {
    const enc = new TextEncoder();
    c.enqueue(enc.encode(`data: ${JSON.stringify({ text, provider: 'gemini', model: 'sim' })}\n\n`));
    c.enqueue(enc.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
    c.close();
  } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  const fakeFetch = async (input: RequestInfo | URL) => {
    const url = String(typeof input === 'string' ? input : (input as Request).url ?? input);
    if (url.includes('/api/ai/run')) { aiCalls.push(url); return sse('Bonjour, je suis là.'); }
    return new Response(JSON.stringify({ error: 'hors test' }), { status: 503, headers: { 'content-type': 'application/json' } });
  };
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fakeFetch });
  (win as any).fetch = fakeFetch;

  registerHooks({ load(url, context, next) {
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: 'export default {}' };
    // WebGL absent de jsdom : l'orbe 3D décorative est remplacée par un élément vide (aucune logique de chat dedans).
    if (url.endsWith('/NexusHolographicOrb3D.tsx')) return { format: 'module', shortCircuit: true, source: 'export const NexusHolographicOrb3D = () => null;' };
    return next(url, context);
  } });

  const { createRoot } = await import('react-dom/client');
  const { OrchestratorView } = await import('../src/components/OrchestratorView');
  const { NEXUS_ROUTE_EVENT } = await import('../src/lib/toolRouting');
  const doc = dom.window.document;
  const routes: any[] = [];
  dom.window.addEventListener(NEXUS_ROUTE_EVENT, (e: Event) => routes.push((e as CustomEvent).detail));
  const wait = (ms = 60) => act(() => new Promise((r) => setTimeout(r, ms)));
  const until = async (fn: () => boolean, label: string) => { for (let i = 0; i < 150; i++) { if (fn()) return; await wait(30); } assert.fail(`attente : ${label}`); };

  let latestConv: any = null;
  const Harness = () => {
    const [conv, setConv] = useState<any>({ id: 'c1', title: 'Test', messages: [], model: 'gemini-3.8-flash', created: '', profileId: 'p' });
    latestConv = conv;
    return (
      <OrchestratorView
        conversations={[conv]} activeConversationId="c1" onSelectConversation={() => {}} onNewConversation={() => {}}
        onDeleteConversation={() => {}} onUpdateConversation={(c) => setConv(c)} apiKeys={[]} onLogExpense={() => {}}
        onOpenVault={() => {}} userId="uid-chat"
      />
    );
  };
  const root = createRoot(doc.getElementById('root')!);
  const type = async (text: string) => {
    const input = doc.querySelector('textarea') as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(input, text);
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    await act(async () => (doc.getElementById('sendMessageBtn') as HTMLButtonElement).click());
  };
  try {
    await act(async () => root.render(<StrictMode><Harness /></StrictMode>));
    await until(() => !!doc.getElementById('sendMessageBtn'), 'chat monté');
    // Une seule zone de chat et un seul bouton d'envoi : pas de second chat (même caché en CSS).
    assert.equal(doc.querySelectorAll('#sendMessageBtn').length, 1, 'un seul bouton d’envoi');
    assert.equal(doc.querySelectorAll('[role=tablist][aria-label="Étapes"]').length, 0, 'aucun studio web dans le chat');
    assert.equal(doc.querySelectorAll('iframe').length, 0, 'aucun aperçu de studio caché');

    await type('bonjour, explique-moi la photosynthèse');
    await until(() => latestConv.messages.some((m: any) => m.role === 'assistant' && /je suis là/.test(m.content)), 'réponse du chat');
    await wait(150);
    assert.equal(aiCalls.length, 1, 'un message = un seul appel IA (StrictMode compris)');
    assert.equal(latestConv.messages.filter((m: any) => m.role === 'user').length, 1, 'un seul message utilisateur enregistré');
    assert.equal(routes.length, 0, 'une question ne redirige pas');

    await type('fais-moi un site pour ma boulangerie');
    await until(() => routes.length > 0, 'redirection Usine Web');
    await wait(150);
    assert.equal(aiCalls.length, 1, 'aucun appel IA supplémentaire : le chat ne génère pas de site en parallèle');
    assert.equal(routes.length, 1, 'une seule redirection');
    assert.deepEqual(routes[0], { type: 'web_studio', kind: 'site', mode: 'create', prompt: 'fais-moi un site pour ma boulangerie' });
    const last = latestConv.messages[latestConv.messages.length - 1];
    assert.equal(last.model, 'Usine Web');
    assert.match(last.content, /Usine Web/);
    assert.equal(doc.querySelectorAll('iframe').length, 0, 'toujours aucun studio dans le chat');

    await type('crée une appli de recettes');
    await until(() => routes.length > 1, 'redirection appli');
    assert.equal(routes[1].kind, 'app');
    assert.equal(aiCalls.length, 1);
  } finally {
    await act(async () => root.unmount());
  }

  // ---------------------------------------------------------- côté Usine Web : demande reçue une fois, un seul studio
  const { ProjectAuditorView } = await import('../src/components/ProjectAuditorView');
  const root2 = createRoot(doc.getElementById('root')!);
  const handled: string[] = [];
  const studioCount = () => doc.querySelectorAll('[role=tablist][aria-label="Étapes"]').length;
  try {
    const req = { id: 'req-site-1', kind: 'site' as const, mode: 'create' as const, prompt: 'fais-moi un site pour ma boulangerie' };
    await act(async () => root2.render(<StrictMode><ProjectAuditorView userId="uid-chat" request={req} onRequestHandled={(id) => handled.push(id)} /></StrictMode>));
    await until(() => (doc.getElementById('web-create-input') as HTMLTextAreaElement | null)?.value === req.prompt, 'demande pré-remplie (site)');
    assert.equal(studioCount(), 1, 'un seul studio monté');
    assert.deepEqual(handled, ['req-site-1'], 'demande consommée une seule fois (StrictMode compris)');
    assert.equal(aiCalls.length, 1, 'pré-remplir ne lance aucune génération');
    // L'utilisateur retouche la demande : un nouveau rendu avec la même demande ne l'écrase pas.
    const input = doc.getElementById('web-create-input') as HTMLTextAreaElement;
    await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'mon texte'); input.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
    await act(async () => root2.render(<StrictMode><ProjectAuditorView userId="uid-chat" request={req} onRequestHandled={(id) => handled.push(id)} /></StrictMode>));
    await wait();
    assert.equal((doc.getElementById('web-create-input') as HTMLTextAreaElement).value, 'mon texte');

    // Demande d'appli : bascule sur « Créer une appli », pré-remplie, toujours un seul studio.
    const appReq = { id: 'req-app-1', kind: 'app' as const, mode: 'create' as const, prompt: 'crée une appli de recettes' };
    await act(async () => root2.render(<StrictMode><ProjectAuditorView userId="uid-chat" request={appReq} onRequestHandled={(id) => handled.push(id)} /></StrictMode>));
    await until(() => (doc.getElementById('app-create-input') as HTMLTextAreaElement | null)?.value === appReq.prompt, 'demande pré-remplie (appli)');
    assert.equal(studioCount(), 1, 'un seul studio monté après bascule');
    assert.equal(doc.querySelector('[role=tab][aria-selected=true]')?.textContent?.includes('Créer une appli'), true);
    assert.deepEqual(handled, ['req-site-1', 'req-app-1']);
    assert.equal(aiCalls.length, 1);
  } finally {
    await act(async () => root2.unmount());
  }
});
