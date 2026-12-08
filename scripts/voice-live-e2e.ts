/**
 * Test RÉEL de bout en bout de la voix en direct (coût ≈ 0,01 $ par exécution, clé Gemini payante).
 *
 *   node --import tsx scripts/voice-live-e2e.ts           (lit GEMINI_API_KEY_PAID ou GEMINI_API_KEY)
 *
 * Chaîne testée, sans rien simuler côté Google :
 *  1. une question parlée est synthétisée par Gemini TTS (voix « Kore », française) ;
 *  2. elle est « dite » au VRAI client navigateur (src/lib/liveApiClient.ts) par un faux micro en temps réel,
 *     à 48 kHz comme un téléphone, avec un écho du haut-parleur réinjecté à 50 % (haut-parleur de téléphone) ;
 *  3. le client parle à la VRAIE passerelle /api/live (server/live/gateway.ts) qui ouvre la session Gemini Live
 *     par le même code que le serveur (openGeminiLive : modèle choisi depuis l'API, attente de setupComplete) ;
 *  4. on vérifie la transcription, la réponse, l'absence de fausse interruption par l'écho, puis on analyse
 *     l'audio réellement planifié pour la lecture : trous entre chunks, sauts d'échantillons, saturation, silences.
 *  5. second échange : l'utilisateur coupe la parole à Nexus (barge-in) → la voix doit s'arrêter.
 *
 * Identité : la passerelle exige une identité vérifiée ; ce script local (127.0.0.1) lui injecte un vérificateur
 * qui n'accepte qu'un jeton aléatoire généré à chaque exécution. Le serveur de production n'est pas concerné.
 * Aucune clé n'est affichée. Sortie : JSON de mesures + verdict.
 */
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { WebSocket as NodeWebSocket } from 'ws';
import { GoogleGenAI, Modality } from '@google/genai';
import { attachLiveGateway } from '../server/live/gateway';
import { openGeminiLive } from '../server/live/geminiLiveSession';
import { sanitizeLiveVoice, LIVE_SPEECH_LANGUAGE } from '../src/lib/liveVoice';
import { pcm16ToFloat32, frameRms, maxSampleJump } from '../src/lib/voiceAudioCore';

const API_KEY = (process.env.GEMINI_API_KEY_PAID || process.env.GEMINI_API_KEY || '').trim();
if (!API_KEY) {
  console.error('GEMINI_API_KEY_PAID (ou GEMINI_API_KEY) manquante.');
  process.exit(2);
}
const MIC_RATE = 48_000;
const OUT_RATE = 24_000;
const FRAME = 4096;
const ECHO_GAIN = 0.5;

// ---------------------------------------------------------------------------------------------
// 1. Paroles synthétiques (Gemini TTS) → 48 kHz
// ---------------------------------------------------------------------------------------------
const ai = new GoogleGenAI({ apiKey: API_KEY });
async function speech(text: string): Promise<Float32Array> {
  const r: any = await ai.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: { parts: [{ text }] },
    config: { responseModalities: [Modality.AUDIO], speechConfig: { languageCode: 'fr-FR', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } },
  });
  const part = r.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
  if (!part) throw new Error('TTS sans audio');
  const s24 = pcm16ToFloat32(Buffer.from(part.inlineData.data, 'base64')).samples; // en-tête WAV sauté
  const out = new Float32Array(s24.length * 2);
  for (let i = 0; i < out.length; i++) {
    const x = i / 2;
    const a = Math.floor(x);
    out[i] = (s24[a] ?? 0) * (1 - (x - a)) + (s24[a + 1] ?? s24[a] ?? 0) * (x - a);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// 2. Faux navigateur temps réel autour du VRAI LiveApiClient
// ---------------------------------------------------------------------------------------------
const t0 = performance.now();
const nowSec = () => (performance.now() - t0) / 1000;
interface Played { start: number; samples: Float32Array; stoppedAt: number | null; arrivedAt: number }
const played: Played[] = [];
let micQueue: Float32Array[] = [];
const processors: any[] = [];

class RtAudioContext {
  state = 'running';
  sampleRate: number;
  destination = {};
  constructor(opts?: { sampleRate?: number }) { this.sampleRate = opts?.sampleRate ?? MIC_RATE; }
  get currentTime() { return nowSec(); }
  resume = async () => {};
  close = async () => { this.state = 'closed'; };
  createAnalyser() { return { fftSize: 256, connect() {}, disconnect() {}, getByteFrequencyData() {} }; }
  createGain() { return { gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
  createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
  createScriptProcessor() { const p = { connect() {}, disconnect() {}, onaudioprocess: null as any }; processors.push(p); return p; }
  createBuffer(_c: number, n: number) { const d = new Float32Array(n); return { getChannelData: () => d }; }
  createBufferSource() {
    const src: any = { buffer: null, onended: null, connect() {}, disconnect() {} };
    let entry: Played | null = null;
    src.start = (when: number) => { entry = { start: when, samples: Float32Array.from(src.buffer.getChannelData(0)), stoppedAt: null, arrivedAt: nowSec() }; played.push(entry); };
    src.stop = (when?: number) => { if (entry && entry.stoppedAt === null) entry.stoppedAt = when ?? nowSec(); };
    return src;
  }
}

/** Ce que le haut-parleur émet à l'instant t (pour l'écho réinjecté dans le micro). */
function speakerAt(t: number): number {
  for (let i = played.length - 1; i >= 0; i--) {
    const p = played[i];
    const idx = Math.floor((t - p.start) * OUT_RATE);
    if (idx >= 0 && idx < p.samples.length && (p.stoppedAt === null || t < p.stoppedAt)) return p.samples[idx];
  }
  return 0;
}

const token = randomBytes(24).toString('hex');
class BrowserLikeWebSocket extends NodeWebSocket {
  constructor(url: string) { super(url, { headers: { 'x-id-token': token } }); }
}

const def = (k: string, value: unknown) => Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
async function main() {
  // Passerelle réelle sur un port local éphémère.
  const server = http.createServer();
  let sessionModel = '';
  attachLiveGateway(server, {
    isOriginAllowed: () => true,
    verifyToken: async (t) => (t === token ? ({ sub: 'e2e-local' } as never) : null),
    isAdmin: () => false,
    isValidApiKey: (k) => typeof k === 'string' && k.length > 20,
    serverKey: () => '',
    sanitizeVoice: sanitizeLiveVoice,
    connectLive: async (p) => {
      const s = await openGeminiLive({ GoogleGenAI: GoogleGenAI as any, apiKey: p.apiKey, uid: p.uid, thinking: p.thinking, voiceName: p.voiceName, languageCode: LIVE_SPEECH_LANGUAGE, systemInstruction: p.systemInstruction, callbacks: p.callbacks });
      sessionModel = s.model;
      return s as any;
    },
    log: () => {},
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;

  def('window', { location: { protocol: 'http:', host: `127.0.0.1:${port}` }, AudioContext: RtAudioContext });
  def('WebSocket', BrowserLikeWebSocket);
  def('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 16) as unknown as number);
  def('cancelAnimationFrame', (id: number) => clearTimeout(id as unknown as NodeJS.Timeout));
  def('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } });
  const { LiveApiClient } = await import('../src/lib/liveApiClient');

  const question = await speech('Bonjour Nexus. Quelle est la capitale de la France ? Réponds en une seule phrase courte.');
  const story = await speech('Raconte-moi une longue histoire de dragon, avec beaucoup de détails.');
  const stop = await speech('Stop, arrête-toi. Dis-moi plutôt bonjour.');

  const states: Array<[number, string]> = [];
  const turns: any[] = [];
  const errors: string[] = [];
  let serverInterrupts = 0;
  const client = new LiveApiClient(
    { voiceName: 'Zephyr', apiKey: API_KEY, systemInstruction: 'Tu es Nexus. Réponds en français, brièvement.' },
    {
      onStateChange: (s) => states.push([+nowSec().toFixed(2), s]),
      onTurn: (t) => turns.push(t),
      onAudioLevel: () => {},
      onError: (e) => errors.push(e),
    }
  );
  // Compte les interruptions envoyées par Google (fausse interruption = écho entendu comme une voix).
  const origServe = (client as any).onServerFrame.bind(client);
  (client as any).onServerFrame = (d: any) => { if (d?.type === 'interrupted') serverInterrupts += 1; return origServe(d); };

  // Ouvertures de la garde anti-écho côté client (une ouverture = le micro a laissé passer une « voix » par-dessus Nexus).
  let gateOpenings = 0;
  const gate = (client as any).gate;
  const origProcess = gate.process.bind(gate);
  gate.process = (...a: any[]) => { const r = origProcess(...a); if (r.bargeIn) gateOpenings += 1; return r; };

  const connectT0 = performance.now();
  await client.connect();
  const waitFor = async (cond: () => boolean, ms: number) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 20)); return cond(); };
  if (!(await waitFor(() => client.getState() === 'listening', 20_000))) throw new Error(`session non prête : ${errors.join(' | ')}`);

  const connectMs = Math.round(performance.now() - connectT0);

  // Faux micro temps réel : trames de 4096 échantillons à 48 kHz, écho du haut-parleur ajouté.
  let micBuffer = new Float32Array(0);
  const say = (s: Float32Array) => { const n = new Float32Array(micBuffer.length + s.length); n.set(micBuffer); n.set(s, micBuffer.length); micBuffer = n; };
  const frameSec = FRAME / MIC_RATE;
  let micT = nowSec();
  let lastSpeechSampleAt = 0;
  const micTimer = setInterval(() => {
    while (micT + frameSec <= nowSec()) {
      const f = new Float32Array(FRAME);
      const take = Math.min(FRAME, micBuffer.length);
      f.set(micBuffer.subarray(0, take));
      micBuffer = micBuffer.subarray(take);
      for (let i = 0; i < take; i++) if (Math.abs(f[i]) > 0.01) lastSpeechSampleAt = micT + i / MIC_RATE;
      for (let i = 0; i < FRAME; i++) f[i] += ECHO_GAIN * speakerAt(micT + i / MIC_RATE);
      micT += frameSec;
      processors[0]?.onaudioprocess?.({ inputBuffer: { sampleRate: MIC_RATE, getChannelData: () => f } });
    }
  }, 20);

  // --- Échange 1 : question, écho réinjecté pendant toute la réponse -------------------------------
  const turn1Start = nowSec();
  say(new Float32Array(MIC_RATE / 2));
  say(question);
  const firstAnswered = await waitFor(() => turns.length >= 1, 30_000);
  const speechEnd1 = lastSpeechSampleAt;
  await waitFor(() => client.getState() === 'listening', 15_000);
  const interruptsTurn1 = serverInterrupts;
  const gateOpeningsTurn1 = gateOpenings;
  const turn1End = nowSec();

  // --- Échange 2 : longue histoire, puis l'utilisateur coupe la parole ----------------------------
  const turn2Start = nowSec();
  say(story);
  const spoke = await waitFor(() => client.getState() === 'speaking', 30_000);
  const speechEnd2 = lastSpeechSampleAt;
  await new Promise((r) => setTimeout(r, 2500));
  const bargeAt = nowSec();
  say(stop.map((x) => x * 1.3));
  const interrupted = await waitFor(() => serverInterrupts > interruptsTurn1, 10_000);
  const stopLatencyMs = interrupted ? Math.round((nowSec() - bargeAt) * 1000) : null;
  await waitFor(() => turns.length >= 3, 30_000);
  await waitFor(() => client.getState() === 'listening', 15_000);

  clearInterval(micTimer);
  client.disconnect();
  server.close();

  // ---------------------------------------------------------------------------------------------
  // Analyse de l'audio planifié pendant l'échange 1 (aucune interruption attendue)
  // ---------------------------------------------------------------------------------------------
  const t1 = played.filter((p) => p.start >= turn1Start && p.start < turn1End).sort((a, b) => a.start - b.start);
  let gaps = 0;
  let overlaps = 0;
  let worstBoundaryJump = 0;
  for (let i = 1; i < t1.length; i++) {
    const prevEnd = t1[i - 1].start + t1[i - 1].samples.length / OUT_RATE;
    const delta = (t1[i].start - prevEnd) * OUT_RATE;
    if (delta > 1) gaps += 1;
    if (delta < -1) overlaps += 1;
    const a = t1[i - 1].samples;
    worstBoundaryJump = Math.max(worstBoundaryJump, Math.abs(t1[i].samples[0] - a[a.length - 1]));
  }
  const all = new Float32Array(t1.reduce((n, p) => n + p.samples.length, 0));
  let off = 0;
  for (const p of t1) { all.set(p.samples, off); off += p.samples.length; }
  let clipped = 0;
  for (const x of all) if (Math.abs(x) >= 0.999) clipped += 1;
  let longestSilenceMs = 0;
  let run = 0;
  for (const x of all) { if (Math.abs(x) < 0.0015) { run += 1; longestSilenceMs = Math.max(longestSilenceMs, (run / OUT_RATE) * 1000); } else run = 0; }
  const intraJump = maxSampleJump(all);

  // Coût estimé (tarifs officiels Gemini Live, payant) : entrée audio 3 $/M, sortie audio 12 $/M, 25 jetons/s.
  const inSec = (question.length + story.length + stop.length) / MIC_RATE + (turn1End - turn1Start);
  const outSec = played.reduce((n, p) => n + p.samples.length, 0) / OUT_RATE;
  const costUsd = (inSec * 25 * 3 + outSec * 25 * 12) / 1e6 + 0.0005 /* TTS des 3 phrases + texte système */;

  const firstArrival = (from: number) => played.filter((p) => p.arrivedAt >= from).sort((a, b) => a.arrivedAt - b.arrivedAt)[0];
  const ms = (x: number) => Math.round(x * 1000);
  const fa1 = firstArrival(turn1Start);
  const fa2 = firstArrival(turn2Start);
  const latency = {
    connectToListeningMs: connectMs,
    turn1_endOfSpeechToFirstAudioMs: fa1 ? ms(fa1.arrivedAt - speechEnd1) : null,
    turn2_endOfSpeechToFirstAudioMs: fa2 ? ms(fa2.arrivedAt - speechEnd2) : null,
  };
  const report = {
    latency,
    model: sessionModel,
    turn1: {
      user: turns[0]?.user ?? null,
      model: turns[0]?.model ?? null,
      falseInterruptionsFromEcho: interruptsTurn1,
      echoGateOpenings: gateOpeningsTurn1,
      chunks: t1.length,
      audioSec: +(all.length / OUT_RATE).toFixed(2),
      gapsBetweenChunks: gaps,
      overlaps,
      worstBoundaryJump: +worstBoundaryJump.toFixed(4),
      maxSampleJumpInside: +intraJump.toFixed(4),
      clippedSamples: clipped,
      longestSilenceMs: Math.round(longestSilenceMs),
      rms: +frameRms(all).toFixed(3),
    },
    bargeIn: { modelWasSpeaking: spoke, interruptedByGoogle: interrupted, stopLatencyMs, turns: turns.slice(1).map((t) => ({ user: t.user, model: t.model.slice(0, 120) })) },
    states: states.map(([t, s]) => `${t}s ${s}`),
    errors,
    estimatedCostUsd: +costUsd.toFixed(4),
  };
  const ok =
    firstAnswered &&
    /capitale/i.test(report.turn1.user || '') &&
    /paris/i.test(report.turn1.model || '') &&
    interruptsTurn1 === 0 &&
    gaps === 0 &&
    overlaps === 0 &&
    clipped === 0 &&
    worstBoundaryJump < Math.max(0.2, intraJump) &&
    longestSilenceMs < 1200 &&
    interrupted &&
    errors.length === 0;
  console.log(JSON.stringify({ ok, ...report }, null, 1));
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error('ÉCHEC :', String(e?.message || e).replace(/AIza[0-9A-Za-z_-]{20,}/g, '[clé masquée]'));
  process.exit(1);
});
