import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runGeminiTts, toTtsError, TtsError, GEMINI_TTS_MODEL } from '../server/ai/tts';
import { classifyLiveClose, describeLiveClose } from '../src/lib/liveSessionClose';

const okResp = { candidates: [{ content: { parts: [{ inlineData: { data: 'QVVESU8=' } }] } }] };
const noSleep = async () => {};

describe('TTS : la vraie cause remonte avec le bon code', () => {
  it('succès', async () => {
    const r = await runGeminiTts({ generate: async () => okResp, sleep: noSleep });
    assert.deepEqual(r, { audio: 'QVVESU8=', model: GEMINI_TTS_MODEL });
  });
  it('clé absente ⇒ 400, pas 500', () => {
    const e = toTtsError(new Error("Clé API Gemini manquante. Veuillez configurer votre clé API Gemini personnelle dans le Coffre d'API."));
    assert.equal(e.status, 400);
    assert.equal(e.code, 'MISSING_API_KEY');
  });
  it('clé refusée par Google (401/403) ⇒ 401 INVALID_API_KEY, un seul appel', async () => {
    let calls = 0;
    await assert.rejects(
      runGeminiTts({ generate: async () => { calls++; throw Object.assign(new Error('API key not valid. Please pass a valid API key.'), { status: 401 }); }, sleep: noSleep }),
      (e: any) => e instanceof TtsError && e.status === 401 && e.code === 'INVALID_API_KEY',
    );
    assert.equal(calls, 1);
  });
  it('crédit épuisé ⇒ 402 ; quota ⇒ 429, sans réessai', async () => {
    let calls = 0;
    await assert.rejects(runGeminiTts({ generate: async () => { calls++; throw Object.assign(new Error('prepayment credits are depleted'), { status: 402 }); }, sleep: noSleep }), (e: any) => e.status === 402);
    await assert.rejects(runGeminiTts({ generate: async () => { calls++; throw Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 }); }, sleep: noSleep }), (e: any) => e.status === 429);
    assert.equal(calls, 2);
  });
  it('erreur transitoire ⇒ un réessai puis succès', async () => {
    let calls = 0;
    const r = await runGeminiTts({ generate: async () => { if (++calls === 1) throw new Error('503 unavailable'); return okResp; }, sleep: noSleep });
    assert.equal(calls, 2);
    assert.equal(r.audio, 'QVVESU8=');
  });
  it('réponse sans audio ⇒ TTS_EMPTY explicite ; appel bloqué ⇒ 504 TTS_TIMEOUT', async () => {
    await assert.rejects(runGeminiTts({ generate: async () => ({ candidates: [] }), sleep: noSleep }), (e: any) => e.code === 'TTS_EMPTY');
    await assert.rejects(
      runGeminiTts({ timeoutMs: 30, attempts: 1, generate: () => new Promise(() => {}), sleep: noSleep }),
      (e: any) => e.status === 504 && e.code === 'TTS_TIMEOUT',
    );
  });
  it('la route /api/gemini/tts ne renvoie plus un 500 en dur', () => {
    const src = readFileSync('server.ts', 'utf8');
    const block = src.slice(src.indexOf("app.post('/api/gemini/tts'"), src.indexOf('// WEB CLONEUR'));
    assert.ok(!/status\(500\)/.test(block));
    assert.match(block, /toTtsError/);
  });
});

describe('Live : fermeture de session décrite d\'après la vraie cause', () => {
  it('classification', () => {
    assert.equal(classifyLiveClose({ code: 1011, reason: 'Quota exceeded for quota metric' }), 'quota');
    assert.equal(classifyLiveClose({ code: 1008, reason: 'API key not valid' }), 'auth');
    assert.equal(classifyLiveClose({ reason: 'models/x is not found' }), 'model');
    assert.equal(classifyLiveClose({ reason: 'Deadline expired before operation could complete' }), 'duration');
    assert.equal(classifyLiveClose({}), 'unknown');
  });
  it('une fermeture sans motif n\'affirme plus « durée maximale »', () => {
    const m = describeLiveClose({ code: 1006, reason: '' });
    assert.ok(!/durée maximale/i.test(m));
    assert.match(m, /sans raison indiquée/);
    assert.match(describeLiveClose({ reason: 'RESOURCE_EXHAUSTED' }), /quota/i);
  });
  it('le client utilise describeLiveClose et le serveur transmet code+motif', () => {
    assert.match(readFileSync('src/lib/liveApiClient.ts', 'utf8'), /describeLiveClose\(\{ code: data\.code/);
    assert.match(readFileSync('server/live/gateway.ts', 'utf8'), /type: 'session_closed', code:/);
  });
});

describe('TTS client', () => {
  it('délai client relevé (12 s coupait des synthèses valides) et cause journalisée', () => {
    const src = readFileSync('src/lib/nexusSpeechSynthesis.ts', 'utf8');
    assert.match(src, /TTS_FETCH_TIMEOUT_MS = 20_000/);
    assert.ok(!/abort\(\), 12000\)/.test(src));
    assert.match(src, /repli voix du navigateur/);
  });
});
