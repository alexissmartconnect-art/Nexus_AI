import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { LiveApiClient, type LiveClientState } from '../src/lib/liveApiClient';

/** Navigateur simulé : horloge audio pilotée, sockets et micro inspectables. */
let clock = 0;
let sockets: FakeWebSocket[] = [];
let tracksStopped = 0;
let contextsClosed = 0;
let releaseMic: (() => void) | null = null;
let holdMic = false;
let processors: any[] = [];

class FakeAudioContext {
  state = 'running';
  sampleRate: number;
  destination = {};
  constructor(opts?: { sampleRate?: number }) { this.sampleRate = opts?.sampleRate ?? 48000; }
  get currentTime() { return clock; }
  resume = async () => {};
  close = async () => { this.state = 'closed'; contextsClosed += 1; };
  createAnalyser() { return { fftSize: 256, connect() {}, disconnect() {}, getByteFrequencyData() {} }; }
  createGain() { return { gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
  createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
  createScriptProcessor() { const p = { connect() {}, disconnect() {}, onaudioprocess: null as any }; processors.push(p); return p; }
  createBuffer(_c: number, n: number) { const d = new Float32Array(n); return { getChannelData: () => d }; }
  createBufferSource() { return { buffer: null, connect() {}, disconnect() {}, start() {}, stop() {}, onended: null }; }
}

class FakeWebSocket {
  static OPEN = 1;
  readyState = 1;
  sent: any[] = [];
  onopen: any = null; onmessage: any = null; onerror: any = null; onclose: any = null;
  constructor() { sockets.push(this); queueMicrotask(() => this.onopen?.()); }
  send(d: string) { this.sent.push(JSON.parse(d)); }
  close() { this.readyState = 3; }
  serve(frame: any) { this.onmessage?.({ data: JSON.stringify(frame) }); }
}

const pcmBase64 = (seconds: number, amp = 0.3) => {
  const n = Math.round(seconds * 24000);
  const b = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(amp * 32767 * Math.sin(i / 5)), i * 2);
  return b.toString('base64');
};
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const saved: Record<string, PropertyDescriptor | undefined> = {};
beforeEach(() => {
  clock = 0; sockets = []; tracksStopped = 0; contextsClosed = 0; holdMic = false; releaseMic = null; processors = [];
  for (const k of ['window', 'WebSocket', 'navigator', 'requestAnimationFrame', 'cancelAnimationFrame']) saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
  const def = (k: string, value: unknown) => Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
  def('window', { location: { protocol: 'https:', host: 'nexus.test' }, AudioContext: FakeAudioContext });
  def('WebSocket', FakeWebSocket);
  def('requestAnimationFrame', () => 1);
  def('cancelAnimationFrame', () => {});
  def('navigator', {
    mediaDevices: {
      getUserMedia: () => new Promise((resolve) => {
        const stream = { getTracks: () => [{ stop: () => { tracksStopped += 1; } }] };
        if (holdMic) releaseMic = () => resolve(stream); else resolve(stream);
      }),
    },
  });
});
afterEach(() => {
  for (const [k, d] of Object.entries(saved)) {
    if (d) Object.defineProperty(globalThis, k, d); else delete (globalThis as any)[k];
  }
});

function makeClient() {
  const states: LiveClientState[] = [];
  const turns: any[] = [];
  const errors: string[] = [];
  const client = new LiveApiClient({ voiceName: 'Kore', apiKey: 'k' }, {
    onStateChange: (s) => states.push(s),
    onTurn: (t) => turns.push(t),
    onAudioLevel: () => {},
    onError: (e) => errors.push(e),
  });
  return { client, states, turns, errors };
}

describe('LiveApiClient — comportement', () => {
  it('reste « parle » jusqu’à la fin RÉELLE de la lecture, pas jusqu’à turn_complete', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const flush = () => new Promise((r) => setImmediate(r));
    const { client, states } = makeClient();
    await client.connect();
    await flush();
    const ws = sockets[0];
    assert.equal(ws.sent[0].type, 'init');
    assert.equal(ws.sent[0].model, 'live', 'le serveur choisit le modèle depuis l’API');
    ws.serve({ type: 'ready', model: 'gemini-4-live' });
    ws.serve({ type: 'audio', audio: pcmBase64(1.0) });
    ws.serve({ type: 'audio', audio: pcmBase64(1.0) });
    ws.serve({ type: 'turn_complete' });
    assert.equal(client.getState(), 'speaking', 'génération finie mais 2 s de voix restent à jouer');

    // Pendant la lecture : l'écho (même niveau que la voix jouée × 0,5) part en silence.
    const echo = Float32Array.from({ length: 4096 }, (_, i) => 0.1 * Math.sin(i / 5));
    clock = 0.5;
    processors[0].onaudioprocess({ inputBuffer: { sampleRate: 48000, getChannelData: () => echo } });
    const lastAudio = ws.sent.filter((m) => m.audio).pop();
    assert.ok(lastAudio, 'flux micro continu');
    assert.ok(Buffer.from(lastAudio.audio, 'base64').every((b: number) => b === 0), 'écho envoyé en silence');

    clock = 1.9;
    t.mock.timers.tick(1900);
    assert.equal(client.getState(), 'speaking', 'encore 0,16 s de voix');
    clock = 2.3;
    t.mock.timers.tick(400);
    assert.equal(client.getState(), 'listening', 'écoute dès que la lecture est terminée');
    assert.deepEqual(states.slice(0, 3), ['connecting', 'listening', 'speaking']);
    client.disconnect();
  });

  it('un seul message par échange, enregistré à la fin du tour', async () => {
    const { client, turns } = makeClient();
    await client.connect();
    await tick();
    const ws = sockets[0];
    ws.serve({ type: 'ready', model: 'gemini-4-live' });
    for (const t of [' Quelle', ' est la capitale', ' de la France ?']) ws.serve({ type: 'user_transcript', text: t });
    for (const t of ['La capitale', ' est Paris.']) ws.serve({ type: 'model_transcript', text: t });
    assert.equal(turns.length, 0);
    ws.serve({ type: 'turn_complete' });
    assert.deepEqual(turns, [{ user: 'Quelle est la capitale de la France ?', model: 'La capitale est Paris.' }]);
    client.disconnect();
  });

  it('interruption : coupe la voix tout de suite et repasse en écoute', async () => {
    const { client } = makeClient();
    await client.connect();
    await tick();
    const ws = sockets[0];
    ws.serve({ type: 'ready', model: 'gemini-4-live' });
    ws.serve({ type: 'audio', audio: pcmBase64(3) });
    assert.equal(client.getState(), 'speaking');
    ws.serve({ type: 'interrupted' });
    assert.equal(client.getState(), 'listening');
    client.disconnect();
  });

  it('Stop pendant la demande d’autorisation du micro : micro rendu, aucune connexion ouverte', async () => {
    holdMic = true;
    const { client, states } = makeClient();
    const p = client.connect();
    client.disconnect();
    releaseMic!();
    await p;
    await tick();
    assert.equal(tracksStopped, 1, 'piste micro arrêtée');
    assert.equal(sockets.length, 0, 'aucun WebSocket');
    assert.equal(client.getState(), 'disconnected');
    assert.equal(states.at(-1), 'disconnected');
  });

  it('nettoyage garanti : arrêt = micro coupé, deux contextes fermés, ancien socket sans effet', async () => {
    const { client, errors } = makeClient();
    await client.connect();
    await tick();
    const old = sockets[0];
    client.disconnect();
    assert.equal(tracksStopped, 1);
    assert.equal(contextsClosed, 2);
    await client.connect();
    await tick();
    old.onclose?.({ code: 1006 });
    old.serve({ type: 'error', error: 'vieux' });
    assert.deepEqual(errors, [], 'l’ancienne session ne peut plus afficher d’erreur');
    sockets[1].serve({ type: 'ready', model: 'gemini-4-live' });
    assert.equal(client.getState(), 'listening');
    client.disconnect();
  });

  it('fermeture Google : message clair, micro libéré', async () => {
    const { client, errors } = makeClient();
    await client.connect();
    await tick();
    sockets[0].serve({ type: 'ready', model: 'gemini-4-live' });
    sockets[0].serve({ type: 'session_closed', code: 1011, reason: 'RESOURCE_EXHAUSTED' });
    assert.equal(client.getState(), 'error');
    assert.equal(errors.length, 1);
    assert.match(errors[0], /quota/i);
    assert.equal(tracksStopped, 1);
  });
});
