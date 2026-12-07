import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { registerHooks } from 'node:module';
import React, { act, StrictMode, useState } from 'react';

/**
 * Boîte à skills dans le vrai chat et la vraie boîte (DOM, StrictMode, réseau simulé) :
 * bouton sous une réponse réussie uniquement → fiche pré-remplie (IA gratuite, secrets masqués avant l'envoi)
 * → enregistrement par compte → boîte (recherche, édition, variables, utilisation, suppression confirmée)
 * → appel depuis le chat par son nom, via le routeur unique.
 */
test('boîte à skills : bouton, fiche, enregistrement par compte, boîte, appel depuis le chat', async () => {
  if (!process.env.SKILLS_UI_CHILD) {
    execFileSync(process.execPath, ['--import', 'tsx', '--test', 'tests/skillBoxUi.test.tsx'], { env: { ...process.env, SKILLS_UI_CHILD: '1' }, timeout: 120000, stdio: 'pipe' });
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
  for (const k of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'Element', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'IS_REACT_ACT_ENVIRONMENT', 'File', 'Blob']) {
    Object.defineProperty(globalThis, k, { configurable: true, value: k === 'IS_REACT_ACT_ENVIRONMENT' ? true : Reflect.get(dom.window, k) });
  }
  const { db } = await import('../src/lib/firebase'); const { disableNetwork } = await import('firebase/firestore'); await disableNetwork(db);

  const FAKE_KEY = 'sk-or-v1-' + 'a1b2c3d4e5f6'.repeat(4);
  const aiBodies: string[] = [];
  const chatCalls: string[] = [];
  const sse = (text: string) => new Response(new ReadableStream({ start(c) {
    const enc = new TextEncoder();
    c.enqueue(enc.encode(`data: ${JSON.stringify({ text, provider: 'gemini', model: 'sim' })}\n\n`));
    c.enqueue(enc.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
    c.close();
  } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(typeof input === 'string' ? input : (input as Request).url ?? input);
    if (url.includes('/api/ai/run')) {
      const body = String(init?.body ?? '');
      aiBodies.push(body);
      if (/Tu transformes une demande/.test(body)) return Response.json({ text: '{"name":"Post LinkedIn","description":"Un post pro et court","instruction":"Écris un post LinkedIn sur {sujet}, ton pro, 120 mots.","settings":"ton pro"}', provider: 'gemini', model: 'sim' });
      chatCalls.push(url);
      return sse('ok');
    }
    return new Response(JSON.stringify({ error: 'hors test' }), { status: 503, headers: { 'content-type': 'application/json' } });
  };
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fakeFetch });
  (win as any).fetch = fakeFetch;
  (win as any).confirm = () => true;

  registerHooks({ load(url, context, next) {
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: 'export default {}' };
    if (url.endsWith('/NexusHolographicOrb3D.tsx')) return { format: 'module', shortCircuit: true, source: 'export const NexusHolographicOrb3D = () => null;' };
    return next(url, context);
  } });

  const { createRoot } = await import('react-dom/client');
  const { OrchestratorView } = await import('../src/components/OrchestratorView');
  const { SkillsBoxView } = await import('../src/components/SkillsBoxView');
  const { NEXUS_ROUTE_EVENT } = await import('../src/lib/toolRouting');
  const { loadLocalSkills } = await import('../src/lib/skillBoxStore');
  const doc = dom.window.document;
  const routes: any[] = [];
  dom.window.addEventListener(NEXUS_ROUTE_EVENT, (e: Event) => routes.push((e as CustomEvent).detail));
  const wait = (ms = 60) => act(() => new Promise((r) => setTimeout(r, ms)));
  const until = async (fn: () => boolean, label: string) => { for (let i = 0; i < 150; i++) { if (fn()) return; await wait(30); } assert.fail(`attente : ${label}`); };
  const setValue = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    const proto = el.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
    await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value); el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
  };
  const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click());
  const byText = (sel: string, re: RegExp) => [...doc.querySelectorAll(sel)].find((e) => re.test(e.textContent || '')) as HTMLElement | undefined;
  const UID = 'uid-skill-ui';

  let latestConv: any = null;
  const Harness = () => {
    const [conv, setConv] = useState<any>({
      id: 'c1', title: 'Test', model: 'gemini-3.8-flash', created: '', profileId: 'p',
      messages: [
        { id: 'm1', role: 'user', content: `écris un post LinkedIn sur mes chats, ma clé ${FAKE_KEY}`, time: '10:00' },
        { id: 'm2', role: 'assistant', content: 'Voici un post LinkedIn pour tes chats…', model: 'Gemini 3.5 Flash', time: '10:00' },
        { id: 'm3', role: 'user', content: 'encore', time: '10:01' },
        { id: 'm4', role: 'assistant', content: '⚠️ **Erreur lors de la génération**\n\n`quota`', model: 'x', time: '10:01' },
      ],
    });
    latestConv = conv;
    return (
      <OrchestratorView
        conversations={[conv]} activeConversationId="c1" onSelectConversation={() => {}} onNewConversation={() => {}}
        onDeleteConversation={() => {}} onUpdateConversation={(c) => setConv(c)} apiKeys={[]} onLogExpense={() => {}}
        onOpenVault={() => {}} userId={UID}
      />
    );
  };
  const type = async (text: string) => {
    await setValue(doc.querySelector('textarea') as HTMLTextAreaElement, text);
    await click(doc.getElementById('sendMessageBtn'));
  };

  const root = createRoot(doc.getElementById('root')!);
  try {
    await act(async () => root.render(<StrictMode><Harness /></StrictMode>));
    await until(() => !!doc.getElementById('sendMessageBtn'), 'chat monté');

    // 1. Bouton uniquement sous la réponse réussie (pas sous l'erreur, pas sous les messages de l'utilisateur).
    assert.equal(doc.querySelectorAll('[data-testid=add-skill-button]').length, 1);
    await click(doc.querySelector('[data-testid=add-skill-button]'));
    await until(() => !!doc.querySelector('[data-testid=skill-save-dialog]'), 'fiche ouverte');

    // 2. Fiche pré-remplie ; l'IA gratuite rédige la consigne ; le secret n'est jamais parti vers l'IA.
    await until(() => /Consigne rédigée par l’IA/.test(doc.querySelector('[data-testid=skill-gen-status]')?.textContent || ''), 'consigne générée');
    assert.equal((doc.getElementById('skill-name') as HTMLInputElement).value, 'Post LinkedIn');
    assert.match((doc.getElementById('skill-instruction') as HTMLTextAreaElement).value, /\{sujet\}/);
    assert.match(doc.querySelector('[data-testid=skill-variables]')?.textContent || '', /\{sujet\}/);
    assert.equal(aiBodies.length, 1);
    assert.ok(!aiBodies[0].includes(FAKE_KEY), 'la clé n’est pas envoyée à l’IA');
    assert.equal((doc.getElementById('skill-target') as HTMLSelectElement).value, 'chat');

    // 3. L'utilisateur modifie puis enregistre : stocké sous SON uid uniquement.
    await setValue(doc.getElementById('skill-desc') as HTMLInputElement, 'Mon post pro');
    await click(byText('button', /Enregistrer le skill/));
    await until(() => !!doc.querySelector('[data-testid=skill-saved]'), 'skill enregistré');
    const mine = loadLocalSkills(UID);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].description, 'Mon post pro');
    assert.deepEqual(loadLocalSkills('autre-uid'), []);
    assert.ok(!JSON.stringify(localStorage).includes(FAKE_KEY));
    await click(byText('button', /Ouvrir la boîte à skills/));
    assert.deepEqual(routes.at(-1), { type: 'tab', tab: 'skills_box' });

    // 4. Appel depuis le chat : variable manquante → aucun envoi ; valeur fournie → route chat, même conversation.
    const before = routes.length;
    await type('utilise mon skill Post LinkedIn');
    await until(() => latestConv.messages.some((m: any) => m.model === 'Boîte à skills' && /besoin de/.test(m.content)), 'variable manquante signalée');
    assert.equal(routes.length, before, 'rien n’est envoyé sans la variable');
    await type('/Post LinkedIn sujet=les chats');
    await until(() => routes.length > before, 'skill lancé');
    assert.deepEqual(routes.at(-1), { type: 'chat', prompt: 'Écris un post LinkedIn sur les chats, ton pro, 120 mots.', autoSend: true, keepConversation: true });
    await wait(100);
    assert.equal(chatCalls.length, 0, 'le chat ne double pas l’envoi : un seul chemin, le routeur');
    // Une commande intégrée n'est pas détournée.
    await type('/credits');
    await wait(100);
    assert.equal(routes.length, before + 1);
  } finally {
    await act(async () => root.unmount());
  }

  // 5. La boîte : liste, recherche, utilisation avec variables, modification, création avec secret, suppression confirmée.
  const root2 = createRoot(doc.getElementById('root')!);
  try {
    await act(async () => root2.render(<StrictMode><SkillsBoxView userId={UID} /></StrictMode>));
    await until(() => doc.querySelectorAll('[data-testid=skill-card]').length === 1, 'skill listé');
    assert.equal(doc.querySelectorAll('[data-testid=skills-box]').length, 1, 'une seule boîte');
    await setValue(doc.querySelector('input[aria-label="Rechercher un skill"]') as HTMLInputElement, 'zzz');
    assert.equal(doc.querySelectorAll('[data-testid=skill-card]').length, 0);
    await setValue(doc.querySelector('input[aria-label="Rechercher un skill"]') as HTMLInputElement, 'linkedin');
    assert.equal(doc.querySelectorAll('[data-testid=skill-card]').length, 1);

    const r0 = routes.length;
    await click(doc.querySelector('button[aria-label^="Utiliser"]'));
    await until(() => !!doc.querySelector('[data-testid=skill-variables-form]'), 'champs de variables');
    await click(byText('button', /^Lancer$/)); // variable vide : rien ne part
    assert.equal(routes.length, r0);
    await setValue(doc.querySelector('input[aria-label="Valeur de sujet"]') as HTMLInputElement, 'mon chien');
    await click(byText('button', /^Lancer$/));
    await until(() => routes.length === r0 + 1, 'route lancée');
    assert.deepEqual(routes.at(-1), { type: 'chat', prompt: 'Écris un post LinkedIn sur mon chien, ton pro, 120 mots.', autoSend: true });
    assert.equal(loadLocalSkills(UID)[0].usedCount, 2, "une fois depuis le chat, une fois depuis la boîte");

    // Création manuelle avec un secret : masqué à l'enregistrement.
    await click(byText('button', /Nouveau skill/));
    await until(() => !!doc.querySelector('[data-testid=skill-editor]'), 'éditeur');
    await setValue(doc.getElementById('skill-name') as HTMLInputElement, 'Site resto');
    await setValue(doc.getElementById('skill-instruction') as HTMLTextAreaElement, `Fais un site pour {resto}. api_key = ${FAKE_KEY}`);
    assert.match(doc.querySelector('[data-testid=skill-masked]')?.textContent || '', /masqué/);
    const sel = doc.getElementById('skill-target') as HTMLSelectElement;
    await act(async () => { sel.value = 'web:site'; sel.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
    await click(byText('button', /^Enregistrer$/));
    await until(() => loadLocalSkills(UID).length === 2, 'skill créé');
    const created = loadLocalSkills(UID).find((s) => s.name === 'Site resto')!;
    assert.ok(!created.instruction.includes(FAKE_KEY));
    assert.deepEqual(created.target, { type: 'web_studio', kind: 'site' });

    // Utiliser ce skill → Usine Web, consigne pré-remplie, aucun appel IA.
    await setValue(doc.querySelector('input[aria-label="Rechercher un skill"]') as HTMLInputElement, 'resto');
    await click(doc.querySelector('button[aria-label="Utiliser Site resto"]'));
    await setValue(doc.querySelector('input[aria-label="Valeur de resto"]') as HTMLInputElement, 'Chez Luc');
    await click(byText('button', /^Lancer$/));
    await until(() => routes.at(-1)?.type === 'web_studio', 'Usine Web ouverte');
    assert.equal(routes.at(-1).kind, 'site');
    assert.match(routes.at(-1).prompt, /^Fais un site pour Chez Luc\./);

    // Suppression : confirmation obligatoire ; « Non » ne supprime rien.
    await click(doc.querySelector('button[aria-label="Supprimer Site resto"]'));
    assert.ok(doc.querySelector('[role=alertdialog]'));
    await click(byText('[role=alertdialog] button', /^Non$/));
    assert.equal(loadLocalSkills(UID).length, 2);
    await click(doc.querySelector('button[aria-label="Supprimer Site resto"]'));
    await click(byText('[role=alertdialog] button', /Oui, supprimer/));
    await until(() => loadLocalSkills(UID).length === 1, 'skill supprimé');
    assert.equal(chatCalls.length, 0, 'aucun appel IA pendant l’usage de la boîte');
  } finally {
    await act(async () => root2.unmount());
  }
});
