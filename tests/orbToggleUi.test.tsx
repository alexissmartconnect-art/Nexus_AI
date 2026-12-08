import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { registerHooks } from 'node:module';
import React, { act, StrictMode, useState } from 'react';

/**
 * Orbe = bouton marche/arrêt (onglet Orbe), vrai composant dans un DOM, micro et voix simulés :
 * - arrêt → écoute → arrêt, parole → tap → arrêt, réflexion → tap → arrêt (micro coupé, voix coupée, requête annulée) ;
 * - aucune erreur « Aucune parole détectée » pendant la parole ;
 * - un silence sans parole revient à l'arrêt avec un message doux qui s'efface seul (jamais en erreur) ;
 * - ré-écoute automatique après une réponse : silencieuse, et jamais après un tap « arrêter » ;
 * - un seul bouton marche/arrêt, accessible (aria-pressed, libellés), et nettoyage au démontage.
 */
test('orbe : un tap démarre/arrête tout, pas d’erreur « aucune parole » pendant la parole, nettoyage', async () => {
  if (!process.env.ORB_TOGGLE_UI_CHILD) {
    execFileSync(process.execPath, ['--import', 'tsx', '--test', 'tests/orbToggleUi.test.tsx'], { env: { ...process.env, ORB_TOGGLE_UI_CHILD: '1' }, timeout: 120000, stdio: 'pipe' });
    return;
  }
  await import('fake-indexeddb/auto');
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
  const win = dom.window as unknown as Window & typeof globalThis;
  (win as any).matchMedia = (q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false });
  (win as any).HTMLElement.prototype.scrollIntoView = function () {};
  (win as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  (win as any).IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
  const vibrations: number[] = [];
  (dom.window.navigator as any).vibrate = (ms: number) => { vibrations.push(ms); return true; };
  for (const k of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'Element', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'IS_REACT_ACT_ENVIRONMENT']) {
    Object.defineProperty(globalThis, k, { configurable: true, value: k === 'IS_REACT_ACT_ENVIRONMENT' ? true : Reflect.get(dom.window, k) });
  }
  const { db } = await import('../src/lib/firebase'); const { disableNetwork } = await import('firebase/firestore'); await disableNetwork(db);

  // Réseau simulé : la réponse IA ne vient jamais (on teste « réflexion → tap → arrêt ») ; on note le signal d'annulation.
  const aiSignals: AbortSignal[] = [];
  const hangingFetch = (_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_res, rej) => {
    const signal = init?.signal as AbortSignal | undefined;
    if (signal) aiSignals.push(signal);
    signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: hangingFetch });
  (win as any).fetch = hangingFetch;

  // Faux micro et fausse voix : on pilote leurs callbacks comme le ferait le navigateur.
  const fakes: any = { recorders: [] as any[], synths: [] as any[] };
  (globalThis as any).__orbFakes = fakes;
  registerHooks({ load(url, context, next) {
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: 'export default {}' };
    if (url.endsWith('/NexusPlasmaOrb.tsx')) return { format: 'module', shortCircuit: true, source: 'export const NexusPlasmaOrb = () => null;' };
    if (url.endsWith('/lib/voiceAudioRecorder.ts')) return { format: 'module', shortCircuit: true, source: `
      export const NO_SPEECH_IDLE_MS = 8000;
      export class VoiceAudioRecorder {
        constructor(cb) { this.callbacks = cb; this.log = []; this.startCount = 0; this.cancelCount = 0; this.status = 'idle'; this.relisten = null; this.noSpeech = null; this.soft = null; globalThis.__orbFakes.recorders.push(this); }
        static isPlainHttp() { return false; }
        static checkSupport() { return { supported: true, issues: [] }; }
        static redirectToHttps() {}
        setCallbacks(cb) { this.callbacks = cb; }
        setRelistenMode(v) { this.relisten = v; }
        setNoSpeechTimeout(v) { this.noSpeech = v; }
        setSoftSilence(v) { this.soft = v; }
        async start() { this.startCount++; this.status = 'recording'; return true; }
        async stop() { this.status = 'idle'; return null; }
        cancel() { this.cancelCount++; this.status = 'idle'; }
        getState() { return { status: this.status, interimText: '' }; }
        getAudioLevel() { return 0.5; }
        getAnalyserNode() { return null; }
      }`};
    if (url.endsWith('/lib/nexusSpeechSynthesis.ts')) return { format: 'module', shortCircuit: true, source: `
      export const TTS_FETCH_TIMEOUT_MS = 20000;
      export class StreamingSpeechSession {}
      export class NexusSpeechSynthesizer {
        constructor(cb, opts) { this.callbacks = cb; this.stopCount = 0; this.disposed = false; this.speaking = false; globalThis.__orbFakes.synths.push(this); }
        setCallbacks(cb) { this.callbacks = cb; }
        setOptions() {}
        setMuted() {}
        getIsMuted() { return false; }
        getIsSpeaking() { return this.speaking; }
        startStreamingSpeech() { return { feedChunk() {}, async endStream() {}, abort() {} }; }
        async speak() { this.speaking = true; this.callbacks.onStart?.(); }
        stop() { this.stopCount++; const was = this.speaking; this.speaking = false; if (was) this.callbacks.onEnd?.(); }
        dispose() { this.disposed = true; }
      }`};
    return next(url, context);
  } });

  const { createRoot } = await import('react-dom/client');
  const { NexusOrbHomeView } = await import('../src/components/NexusOrbHomeView');
  const doc = dom.window.document;
  const wait = (ms = 60) => act(() => new Promise((r) => setTimeout(r, ms)));
  const until = async (fn: () => boolean, label: string, tries = 150) => { for (let i = 0; i < tries; i++) { if (fn()) return; await wait(30); } assert.fail(`attente : ${label}`); };

  const Harness = () => {
    const [conv, setConv] = useState<any>({ id: 'c1', title: 'Test', messages: [], model: 'gemini-3.8-flash', created: '', profileId: 'p' });
    return (
      <NexusOrbHomeView
        conversation={conv} onUpdateConversation={(c) => setConv(c)} apiKeys={[]} onLogExpense={() => {}}
        userEmail="alex@example.com" currentUser={{ email: 'alex@example.com', displayName: 'Alex' } as any}
        onNavigateTab={() => {}} onOpenVault={() => {}} onOpenHelp={() => {}}
      />
    );
  };
  const toggle = () => doc.getElementById('orbToggleBtn') as HTMLButtonElement;
  const mode = () => toggle().getAttribute('data-orb-mode');
  const label = () => (doc.querySelector('[data-orb-status]')?.textContent || '').trim();
  const tap = async () => { await act(async () => toggle().click()); await wait(20); };
  const rec = () => fakes.recorders[fakes.recorders.length - 1];
  const synth = () => fakes.synths[fakes.synths.length - 1];

  const root = createRoot(doc.getElementById('root')!);
  try {
    try { await act(async () => root.render(<StrictMode><Harness /></StrictMode>)); } catch (e: any) { for (const x of e.errors || [e]) console.error('RENDER', x?.message, String(x?.stack).split('\n').slice(0, 4).join('|')); throw e; }
    await until(() => !!toggle(), 'orbe monté');

    // ---- Un seul bouton marche/arrêt, accessible, arrêt par défaut
    assert.equal(doc.querySelectorAll('[data-orb-toggle]').length, 1, 'un seul bouton marche/arrêt');
    assert.equal(doc.querySelectorAll('button[aria-pressed]').length, 1, 'aucun second bouton micro redondant (capsule comprise)');
    assert.equal(toggle().tagName, 'BUTTON');
    assert.equal(toggle().getAttribute('aria-pressed'), 'false');
    assert.equal(toggle().getAttribute('aria-label'), 'Appuie pour parler');
    assert.equal(mode(), 'stopped');
    assert.match(label(), /Appuie pour parler/);

    // ---- arrêt → écoute → arrêt
    await tap();
    await until(() => mode() === 'listening', 'écoute');
    assert.equal(rec().startCount, 1, 'le micro démarre une seule fois (StrictMode compris)');
    assert.equal(rec().soft, true, 'silence = pas d’erreur');
    assert.equal(toggle().getAttribute('aria-pressed'), 'true');
    assert.equal(toggle().getAttribute('aria-label'), 'Appuie pour arrêter');
    assert.match(label(), /Je t'écoute/);
    assert.ok(vibrations.length >= 1, 'retour haptique léger');
    await tap();
    await until(() => mode() === 'stopped', 'arrêt après écoute');
    assert.equal(rec().cancelCount >= 1, true, 'micro coupé sans transcription');
    assert.equal(toggle().getAttribute('aria-pressed'), 'false');
    assert.match(label(), /Appuie pour parler/);

    // ---- parle → tap → arrêt, sans ré-écoute derrière
    const starts = rec().startCount;
    await act(async () => { synth().callbacks.onStart(); });
    await until(() => mode() === 'speaking', 'parole');
    assert.match(label(), /Je parle, touche pour m'arrêter/);
    assert.equal(toggle().getAttribute('aria-pressed'), 'true');

    // Une erreur micro tardive pendant la parole ne s'affiche PAS (c'était « Aucune parole détectée » sur « Synthèse vocale »).
    await act(async () => { rec().callbacks.onStateChange({ status: 'error', errorMessage: 'Aucune parole détectée', errorActionHint: 'x', interimText: '' }); });
    await wait(30);
    assert.equal(mode(), 'speaking', 'la parole continue, pas d’erreur');
    assert.ok(!/Aucune parole/.test(doc.body.textContent || ''), 'aucun message « aucune parole » pendant la parole');

    synth().speaking = true;
    await tap();
    await until(() => mode() === 'stopped', 'arrêt après parole');
    assert.ok(synth().stopCount >= 1, 'voix coupée');
    await wait(900); // plus que le délai de ré-écoute automatique
    assert.equal(rec().startCount, starts, 'aucune ré-écoute après un tap « arrêter »');
    assert.equal(mode(), 'stopped');

    // ---- silence sans parole (tap manuel) : retour à l'arrêt + message doux, jamais une erreur
    await tap();
    await until(() => mode() === 'listening', 'écoute 2');
    await act(async () => { rec().callbacks.onSilentCut('no_speech'); });
    await until(() => mode() === 'stopped', 'retour à l’arrêt après silence');
    assert.notEqual(mode(), 'error');
    assert.match(doc.querySelector('[data-orb-soft-notice]')?.textContent || '', /rien entendu/);
    assert.equal(doc.querySelectorAll('[data-plasma-mode="error"]').length, 0);
    await until(() => !doc.querySelector('[data-orb-soft-notice]'), 'le message doux s’efface tout seul', 200);
    assert.match(label(), /Appuie pour parler/);

    // ---- ré-écoute automatique après une réponse : silencieuse
    const before = rec().startCount;
    await act(async () => { synth().callbacks.onStart(); });
    await act(async () => { synth().callbacks.onEnd(); });
    await until(() => rec().startCount === before + 1, 'ré-écoute après la réponse');
    assert.equal(rec().relisten, true);
    assert.equal(rec().noSpeech, 3000);
    await until(() => mode() === 'listening', 'écoute de la ré-écoute');
    await act(async () => { rec().callbacks.onSilentCut('no_speech'); });
    await until(() => mode() === 'stopped', 'ré-écoute sans parole : retour à l’arrêt');
    assert.equal(doc.querySelector('[data-orb-soft-notice]'), null, 'ré-écoute silencieuse : pas de message');

    // ---- réflexion → tap → arrêt, requête annulée
    await tap();
    await until(() => mode() === 'listening', 'écoute 3');
    await act(async () => { rec().callbacks.onAutoSubmit('bonjour'); });
    await until(() => mode() === 'thinking', 'réflexion');
    assert.match(label(), /Je réfléchis/);
    await until(() => aiSignals.length > 0, 'requête IA partie');
    await tap();
    await until(() => mode() === 'stopped', 'arrêt après réflexion');
    assert.ok(aiSignals.every((s) => s.aborted), 'requête annulée');

    // ---- vraie erreur (micro refusé) : brève, état « error » lisible, puis tap = nouvel essai
    const s0 = rec().startCount;
    await act(async () => { rec().callbacks.onStateChange({ status: 'error', errorMessage: 'Accès au micro refusé', errorActionHint: 'Autorise le micro', interimText: '' }); });
    await until(() => mode() === 'error', 'erreur réelle affichée');
    assert.match(label(), /touche pour réessayer/);
    assert.ok(!/Synthèse/i.test(doc.body.textContent || ''), 'jamais « Synthèse vocale » pour une erreur');
    await tap();
    await until(() => rec().startCount === s0 + 1 && mode() === 'listening', 'nouvel essai après erreur');
    await tap();
    await until(() => mode() === 'stopped', 'arrêt');

    // ---- nettoyage au démontage : micro libéré, voix coupée, requêtes annulées
    const cancels = rec().cancelCount;
    const stops = synth().stopCount;
    await act(async () => root.unmount());
    assert.ok(rec().cancelCount > cancels, 'micro libéré au démontage');
    assert.ok(synth().stopCount > stops || synth().disposed, 'voix coupée au démontage');
  } finally {
    try { await act(async () => root.unmount()); } catch {}
  }
});

test('orbVoiceUi : libellés, action du tap, anneaux et aide', async () => {
  const ui = await import('../src/lib/orbVoiceUi');
  const states = ['ambient', 'idle', 'listening', 'processing', 'thinking', 'speaking', 'error', 'disconnected'] as const;
  for (const s of states) {
    assert.equal(ui.orbTapAction(s), ui.orbIsActive(s) ? 'stop' : 'start', s);
    assert.equal(ui.orbAriaLabel(s), ui.orbIsActive(s) ? 'Appuie pour arrêter' : 'Appuie pour parler', s);
    assert.ok(!/synth/i.test(ui.orbStatusLabel(s)), `${s} ne dit jamais « Synthèse vocale »`);
  }
  assert.equal(ui.orbUiMode('error'), 'error');
  assert.equal(ui.orbStatusLabel('listening'), "Je t'écoute…");
  assert.equal(ui.orbStatusLabel('speaking'), "Je parle, touche pour m'arrêter");
  assert.equal(ui.orbStatusLabel('idle'), 'Appuie pour parler');
  assert.equal(ui.shouldIgnoreMicError('speaking'), true);
  assert.equal(ui.shouldIgnoreMicError('thinking'), true);
  assert.equal(ui.shouldIgnoreMicError('idle'), false);
  // prefers-reduced-motion : plus aucune échelle animée, seul le niveau (opacité) reste.
  assert.equal(ui.orbRingScale(1, true), 1);
  assert.ok(ui.orbRingScale(1, false) > 1.1);
  assert.ok(ui.orbRingScale(Number.NaN, false) === 1);
  assert.ok(ui.orbRingOpacity(1) > ui.orbRingOpacity(0));
  assert.equal(ui.isHelpButtonHiddenOnTab('home'), true);
  assert.equal(ui.isHelpButtonHiddenOnTab('orb'), true);
  assert.equal(ui.isHelpButtonHiddenOnTab('api_vault'), false);
});
