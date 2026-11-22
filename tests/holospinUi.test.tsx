import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { registerHooks } from 'node:module';
import React, { act } from 'react';

// Parcours UI avec fournisseurs simulés : aucun appel externe ni consommation de crédit.
test('HoloSpin utilise les clés du compte pour le prompt, l’image et le suivi vidéo', async () => {
  if (!process.env.HOLO_UI_CHILD) {
    const env: NodeJS.ProcessEnv = { ...process.env, HOLO_UI_CHILD: '1' };
    delete env.NODE_TEST_CONTEXT;
    execFileSync(process.execPath, ['--require', './tests/setup/noExternalNetwork.cjs', '--import', 'tsx', '--test', '--test-force-exit', 'tests/holospinUi.test.tsx'], { env, timeout: 60000, stdio: 'pipe' });
    return;
  }
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://nexus.example/', pretendToBeVisual: true });
  for (const key of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'Element', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT']) {
    Object.defineProperty(globalThis, key, { configurable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : Reflect.get(dom.window, key) });
  }
  const referenceData = `data:image/png;base64,${Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(128, 1)]).toString('base64')}`;
  Object.defineProperty(globalThis, 'FileReader', { configurable: true, value: class {
    result = referenceData; onload: (() => void) | null = null; onerror: (() => void) | null = null;
    readAsDataURL() { queueMicrotask(() => this.onload?.()); }
  } });
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: class {
    width = 64; height = 64; onload: (() => void) | null = null; onerror: (() => void) | null = null;
    set src(_value: string) { queueMicrotask(() => this.onload?.()); }
  } });
  dom.window.HTMLCanvasElement.prototype.getContext = (() => null) as any;
  registerHooks({ load(url, context, next) {
    if (url.endsWith('/HologramFanSimulator.tsx') || url.endsWith('/SmartphoneSimulator.tsx')) {
      return { format: 'module', shortCircuit: true, source: `import React from 'react'; export const HologramFanSimulator = ({mediaUrl, previewLabel}) => React.createElement('div', {id:'preview', 'data-url':mediaUrl || ''}, previewLabel); export const SmartphoneSimulator = HologramFanSimulator;` };
    }
    return next(url, context);
  } });
  const calls: Array<{ url: string; body: any; headers: any }> = [];
  const response = (value: any, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
  let polls = 0;
  const fetchMock: typeof fetch = async (input, init) => {
    const url = String(input); const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, body, headers: init?.headers });
    if (url.startsWith('/api/cost/models')) return response({ models: [
      { id: 'agnes:agnes-video-2.5-flash', provider: 'agnes', model: 'agnes-video-2.5-flash', label: 'Flash', free: true, durations: [], minSeconds: 4, maxSeconds: 12 },
      { id: 'agnes:agnes-video-2.5', provider: 'agnes', model: 'agnes-video-2.5', label: 'Pro', free: false, durations: [], minSeconds: 4, maxSeconds: 12 },
    ] });
    if (url === '/api/cost/quote') return response({ modelId: 'agnes:agnes-video-2.5', kind: 'video', label: 'Pro', free: false, estimate: { eur: 1, approx: true }, caps: { perGenerationEur: 2, perDayEur: 10 }, spentTodayEur: 0, remainingTodayEur: 10, allowed: true, message: 'Payant' });
    if (url === '/api/ai/run') return response({ text: 'Optimized robot', tier: 'free' });
    if (url === '/api/media/generate-image') return response({ ok: true, imageUrl: 'https://cdn.example/image.png', creditInfo: 'Image Agnes' });
    if (url === '/api/media/reference-image') return response({ ok: true, path: '/api/media/reference-image/abcdefghijklmnopqrstuv' });
    if (url === '/api/media/generate-video') return response({ ok: true, taskId: 'job123', creditInfo: 'Vidéo Agnes' });
    if (url.startsWith('/api/media/agnes-video/status')) {
      polls++;
      return polls === 1 ? response({ ok: false, error: 'Réseau interrompu' }, 503) : response({ ok: true, status: 'completed', videoUrl: 'https://cdn.example/video.mp4' });
    }
    throw new Error(`Requête inattendue : ${url}`);
  };
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fetchMock });
  const { createRoot } = await import('react-dom/client');
  const { HoloSpinStudioView } = await import('../src/components/HoloSpinStudioView');
  const { setCostPrompter } = await import('../src/lib/costGuardClient');
  const doc = dom.window.document;
  const root = createRoot(doc.getElementById('root')!);
  const keys = [
    { id: 'a', provider: 'agnes' as const, service: 'Agnes', key: 'agnes-test-key', date: '' },
    { id: 'g', provider: 'google' as const, service: 'Google', key: 'google-test-key', date: '' },
    { id: 'p', provider: 'pollinations' as const, service: 'Pollinations', key: 'sk_test_pollinations', date: '' },
  ];
  const button = (text: string) => [...doc.querySelectorAll('button')].find((e) => e.textContent?.includes(text)) as HTMLButtonElement;
  const waitFor = async (fn: () => boolean, label: string) => { for (let i = 0; i < 100; i++) { if (fn()) return; await act(() => new Promise((r) => setTimeout(r, 10))); } assert.fail(label); };
  try {
    await act(async () => root.render(<HoloSpinStudioView userId="user-A" apiKeys={keys} />));
    const fileInput = doc.querySelector('input[accept="image/png,image/jpeg,image/webp"]') as HTMLInputElement;
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [new dom.window.File([Buffer.from('test')], 'portrait.png', { type: 'image/png' })] });
    await act(async () => fileInput.dispatchEvent(new dom.window.Event('change', { bubbles: true })));
    await waitFor(() => doc.body.textContent?.includes('portrait.png') === true, 'photo de référence chargée');
    const character = [...doc.querySelectorAll('textarea')].find((e) => e.parentElement?.textContent?.includes('Modifier le personnage'))!;
    const characterSetter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => { characterSetter.call(character, 'robe de mère Noël, bras ouverts'); character.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
    await act(async () => button('Générer / Optimiser').click());
    await waitFor(() => !!calls.find((c) => c.url === '/api/ai/run'), 'appel prompt');
    assert.equal(calls.find((c) => c.url === '/api/ai/run')?.body.apiKeys.agnes, 'agnes-test-key');
    await waitFor(() => doc.body.textContent?.includes('Optimized robot') === true, 'prompt optimisé');
    await act(async () => button('Générer rendu 3D').click());
    await waitFor(() => doc.getElementById('preview')?.getAttribute('data-url') === 'https://cdn.example/image.png', 'aperçu image');
    const image = calls.find((c) => c.url === '/api/media/generate-image')!;
    assert.equal(image.body.customApiKey, 'agnes-test-key');
    assert.equal(image.headers['x-gemini-api-key'], 'google-test-key');
    assert.match(image.body.prompt, /robe de mère Noël, bras ouverts/);
    assert.deepEqual(image.body.images, [referenceData]);
    assert.match(image.body.prompt, /preserve recognizable identity/);
    await act(async () => button('Générer animation vidéo').click());
    await waitFor(() => !!button('Reprendre le suivi vidéo'), 'suivi en pause');
    const pendingKey = Object.keys(dom.window.localStorage).find((k) => k.includes('user-A') && k.includes('holospin_pending_video'))!;
    assert.match(dom.window.localStorage.getItem(pendingKey)!, /job123/);
    assert.doesNotMatch(dom.window.localStorage.getItem(pendingKey)!, /agnes-test-key/);
    await act(async () => button('Reprendre le suivi vidéo').click());
    await waitFor(() => doc.getElementById('preview')?.getAttribute('data-url') === 'https://cdn.example/video.mp4', 'aperçu vidéo');
    assert.equal(dom.window.localStorage.getItem(pendingKey), null);
    const video = calls.find((c) => c.url === '/api/media/generate-video')!;
    assert.equal(video.body.customApiKey, 'agnes-test-key'); assert.equal(video.body.mode, 'reference'); assert.deepEqual(video.body.images, ['https://nexus.example/api/media/reference-image/abcdefghijklmnopqrstuv']); assert.match(video.body.prompt, /^Optimized robot, geometry and details:/); assert.match(video.body.prompt, /robe de mère Noël, bras ouverts/); assert.match(video.body.prompt, /LED DISPLAY SOURCE CONTENT:/); assert.match(image.body.prompt, /centered circular active display area/);
    assert.equal(calls.filter((c) => c.url === '/api/media/generate-video').length, 1);
    const poll = calls.find((c) => c.url.startsWith('/api/media/agnes-video/status'))!;
    assert.equal(poll.headers['x-api-key'], 'agnes-test-key'); assert.match(poll.url, /video_id=job123/);
    const libraryKey = Object.keys(dom.window.localStorage).find((k) => k.includes('user-A') && k.includes('holospin') && !k.includes('pending'))!;
    assert.ok(libraryKey); assert.match(dom.window.localStorage.getItem(libraryKey)!, /video\.mp4/);
    assert.doesNotMatch(JSON.stringify(dom.window.localStorage), /agnes-test-key/);
    // La géométrie suit l’effet et le support, reste modifiable puis peut être rétablie.
    const geometry = () => [...doc.querySelectorAll('textarea')].find((e) => e.parentElement?.textContent?.includes('Pièces / géométrie'))!;
    assert.match(geometry().value, /zone de contact/);
    await act(async () => button('Vue éclatée').click());
    assert.match(geometry().value, /Composants propres au sujet/);
    assert.doesNotMatch(doc.body.textContent!, /Optimized robot/);
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => { setter.call(geometry(), 'pièce personnelle'); geometry().dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
    assert.equal(geometry().value, 'pièce personnelle');
    await act(async () => button('Rétablir automatique').click());
    assert.match(geometry().value, /Composants propres au sujet/);
    await act(async () => button('Smartphone').click());
    assert.match(geometry().value, /format vertical/);
    assert.match(doc.body.textContent!, /PHONE WALLPAPER OUTPUT/);
    await act(async () => button('Générer rendu 3D').click());
    await waitFor(() => calls.filter((c) => c.url === '/api/media/generate-image').length === 2, 'image smartphone');
    const phoneImage = calls.filter((c) => c.url === '/api/media/generate-image')[1];
    assert.equal(phoneImage.body.aspectRatio, '9:16');
    assert.match(phoneImage.body.prompt, /PHONE WALLPAPER OUTPUT/);
    assert.doesNotMatch(phoneImage.body.prompt, /LED DISPLAY SOURCE CONTENT/);
    // Pollinations est sélectionné et accepté explicitement, jamais appelé silencieusement.
    const provider = doc.getElementById('holo-image-provider') as HTMLSelectElement;
    await act(async () => { provider.value = 'pollinations'; provider.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
    await act(async () => button('Générer rendu 3D').click());
    assert.equal(calls.filter((c) => c.url === '/api/media/generate-image').length, 2);
    assert.match(doc.body.textContent!, /Confirme les frais possibles/);
    const consent = [...doc.querySelectorAll('label')].find((el) => el.textContent?.includes('J’accepte l’envoi du prompt'))!.querySelector('input')!;
    await act(async () => consent.click());
    await act(async () => button('Générer rendu 3D').click());
    await waitFor(() => calls.filter((c) => c.url === '/api/media/generate-image').length === 3, 'image Pollinations');
    const pollinations = calls.filter((c) => c.url === '/api/media/generate-image')[2];
    assert.equal(pollinations.body.engine, 'pollinations');
    assert.equal(pollinations.body.pollinationsCostConsent, true);
    assert.equal(pollinations.body.pollinationsApiKey, 'sk_test_pollinations');
    assert.deepEqual(pollinations.body.images, [referenceData]);
    assert.match(pollinations.body.prompt, /robe de mère Noël, bras ouverts/);
    // Le choix payant ouvre le dialogue du Studio et un refus ne lance aucune nouvelle tâche.
    let asked = false;
    setCostPrompter(async () => { asked = true; return { proceed: false }; });
    const select = doc.getElementById('holo-video-model') as HTMLSelectElement;
    await waitFor(() => select.options.length === 2, 'catalogue vidéo');
    await act(async () => { select.value = 'agnes:agnes-video-2.5'; select.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
    await act(async () => button('Générer animation vidéo').click());
    await waitFor(() => asked, 'demande de confirmation');
    assert.equal(calls.filter((c) => c.url === '/api/media/generate-video').length, 1, 'refus : aucune création supplémentaire');
    setCostPrompter(null);
  } finally { await act(async () => root.unmount()); dom.window.close(); }
});
