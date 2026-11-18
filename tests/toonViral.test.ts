import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseToonStory, scenePrompt, storyRequest, TOON_PHASES } from '../src/lib/toonViral';

const data = { titre: 'La panne', personnage: 'une renarde à veste jaune', scenes: Array.from({ length: 6 }, (_, i) => ({ action: `action ${i}`, dialogue: `réplique ${i}`, raccord: `état ${i}` })) };
describe('Histoire virale', () => {
  it('intègre les idées, le style et la description au scénario français', () => {
    const prompt = storyRequest('un entretien', 'bonjour chef', '3D', 'veste jaune');
    for (const text of ['un entretien', 'bonjour chef', '3D', 'veste jaune', 'français', 'six séquences']) assert.ok(prompt.includes(text));
    assert.equal(TOON_PHASES.length, 6);
  });
  it('accepte six scènes complètes et refuse les réponses incomplètes', () => {
    assert.deepEqual(parseToonStory('```json\n' + JSON.stringify(data) + '\n```'), data);
    assert.throws(() => parseToonStory('invalide'));
    assert.throws(() => parseToonStory(JSON.stringify({ ...data, scenes: data.scenes.slice(0, 5) })));
    assert.throws(() => parseToonStory(JSON.stringify({ ...data, scenes: data.scenes.map(s => ({ ...s, dialogue: '' })) })));
  });
  it('conserve le raccord précédent et ne place pas les métadonnées dans le dialogue', () => {
    const prompt = scenePrompt(data, 1, '3D');
    for (const text of ['état 0', 'action 1', 'réplique 1', 'renarde', '9:16', 'Aucun texte incrusté']) assert.ok(prompt.includes(text));
    assert.throws(() => scenePrompt(data, 6, '3D'));
  });
});

import { exportToonMontage } from '../src/lib/toonMontage';
describe('Montage local', () => {
  it('refuse un montage incomplet avant toute lecture', async () => {
    await assert.rejects(exportToonMontage([], () => {}), /six clips/);
  });
  it('signale un navigateur incompatible au lieu de simuler un export', async () => {
    await assert.rejects(exportToonMontage(Array(6).fill({}) as File[], () => {}), /navigateur/);
  });
});

import { requestToonStory } from '../src/lib/toonViral';
it('envoie vraiment l’image et les idées au scénariste vision gratuit', async () => {
  let body: any;
  const fetchImpl: typeof fetch = async (_url, init) => {
    body = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ tier: 'free', text: JSON.stringify(data) }), { status: 200 });
  };
  const result = await requestToonStory({ image: 'data:image/png;base64,YQ==', idea: 'le gag', dialogue: 'bonjour', style: '3D', description: '', apiKeys: { gemini: 'test' }, fetchImpl });
  assert.deepEqual(result, data);
  assert.equal(body.strategy, 'FREE');
  assert.equal(body.attachments[0].dataUrl, 'data:image/png;base64,YQ==');
  assert.match(body.messages[0].content, /le gag/);
  assert.match(body.messages[0].content, /bonjour/);
  assert.equal(body.apiKeys.gemini, 'test');
});
it('refuse une image non prise en charge et une réponse payante', async () => {
  const opts = { image: 'data:image/svg+xml;base64,YQ==', idea: 'x', dialogue: '', style: '3D', description: '' };
  await assert.rejects(requestToonStory(opts), /image PNG/);
  const fetchImpl: typeof fetch = async () => new Response(JSON.stringify({ tier: 'paid', text: JSON.stringify(data) }));
  await assert.rejects(requestToonStory({ ...opts, image: 'data:image/png;base64,YQ==', fetchImpl }), /non gratuite/);
});

it('raccorde la piste sonore des clips et les voix importées au flux enregistré', async () => {
  const saved = new Map<string, PropertyDescriptor | undefined>();
  const install = (name: string, value: unknown) => { saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name)); Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); };
  const connections: string[] = [];
  let capturedTracks: any[] = [];
  class FakeVideo {
    preload = ''; playsInline = false; duration = 10; currentTime = 0; videoWidth = 720; videoHeight = 1280; readyState = 4; paused = false; ended = false; error = null;
    onloadedmetadata: (() => void) | null = null; onerror: (() => void) | null = null;
    set src(_value: string) { queueMicrotask(() => this.onloadedmetadata?.()); }
    async play() { this.paused = false; this.currentTime = 10; }
    pause() { this.paused = true; }
    removeAttribute() {} load() {}
  }
  class FakeCanvas { width = 0; height = 0; getContext() { return { drawImage() {} }; } captureStream() { return { getVideoTracks: () => [{ kind: 'video', stop() {} }] }; } }
  class FakeAudioContext {
    state = 'running';
    async resume() {} async close() {}
    createMediaStreamDestination() { return { stream: { getAudioTracks: () => [{ kind: 'audio', stop() {} }] } }; }
    createMediaElementSource() { return { connect: () => connections.push('clip') }; }
    async decodeAudioData() { return { duration: 2 }; }
    createBufferSource() { return { buffer: null, connect: () => connections.push('voix'), start() {}, stop() {}, disconnect() {} }; }
  }
  class FakeStream { constructor(tracks: any[]) { capturedTracks = tracks; } getTracks() { return capturedTracks; } }
  class FakeRecorder {
    static isTypeSupported(type: string) { return type === 'video/webm'; }
    state = 'inactive'; ondataavailable: any; onerror: any; onstop: any;
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable({ data: new Blob(['video']) }); this.onstop(); }
  }
  try {
    install('HTMLCanvasElement', FakeCanvas); install('AudioContext', FakeAudioContext); install('MediaStream', FakeStream); install('MediaRecorder', FakeRecorder);
    install('document', { createElement: (tag: string) => tag === 'video' ? new FakeVideo() : new FakeCanvas() });
    install('requestAnimationFrame', (fn: () => void) => { queueMicrotask(fn); return 1; }); install('cancelAnimationFrame', () => {});
    const files = Array.from({ length: 6 }, (_, i) => new File(['clip'], `clip${i}.mp4`, { type: 'video/mp4' }));
    const voice = new File(['voix'], 'voix.wav', { type: 'audio/wav' });
    const progress: number[] = [];
    const result = await exportToonMontage(files, i => progress.push(i), [voice]);
    assert.deepEqual(progress, [0, 1, 2, 3, 4, 5]);
    assert.equal(connections.filter(c => c === 'clip').length, 6);
    assert.equal(connections.filter(c => c === 'voix').length, 1);
    assert.deepEqual(capturedTracks.map(t => t.kind), ['video', 'audio']);
    assert.equal(result.extension, 'webm'); assert.ok(result.blob.size);
  } finally {
    for (const [name, desc] of saved) { if (desc) Object.defineProperty(globalThis, name, desc); else delete (globalThis as any)[name]; }
  }
});
