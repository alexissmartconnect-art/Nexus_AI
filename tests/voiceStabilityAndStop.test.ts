import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  DEFAULT_LIVE_VOICE,
  GEMINI_VOICES,
  GEMINI_VOICE_NAMES,
  getStoredLiveVoice,
  isLiveVoiceName,
  sanitizeLiveVoice,
  storeLiveVoice,
} from '../src/lib/liveVoice';
import { NexusSpeechSynthesizer } from '../src/lib/nexusSpeechSynthesis';
import { createUserAbortError, executeOrchestratedChat, executeOrchestratedChatParallel } from '../src/lib/orchestratorEngine';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function waitFor(cond: () => boolean, timeoutMs = 2000): Promise<void> {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      if (cond()) return resolve();
      if (Date.now() - t0 > timeoutMs) return reject(new Error('waitFor timeout'));
      setTimeout(tick, 10);
    };
    tick();
  });
}

describe('Voix Gemini — source unique et stabilité', () => {
  it('catalogue cohérent : 5 voix uniques, défaut inclus', () => {
    assert.equal(GEMINI_VOICES.length, 5);
    assert.equal(new Set(GEMINI_VOICE_NAMES).size, 5);
    assert.ok(isLiveVoiceName(DEFAULT_LIVE_VOICE));
    for (const v of GEMINI_VOICES) {
      assert.ok(v.label.length > 0 && v.description.length > 0);
    }
  });

  it('sanitizeLiveVoice ramène toute valeur à une voix valide', () => {
    assert.equal(sanitizeLiveVoice('Kore'), 'Kore');
    assert.equal(sanitizeLiveVoice('inconnue'), DEFAULT_LIVE_VOICE);
    assert.equal(sanitizeLiveVoice(undefined), DEFAULT_LIVE_VOICE);
    assert.equal(sanitizeLiveVoice(null), DEFAULT_LIVE_VOICE);
  });

  it('getStoredLiveVoice renvoie toujours une voix valide', () => {
    assert.ok(isLiveVoiceName(getStoredLiveVoice()));
    storeLiveVoice('Charon');
    assert.ok(isLiveVoiceName(getStoredLiveVoice()));
  });

  it('plus aucune liste de voix ni défaut divergents codés en dur dans les écrans', () => {
    for (const file of [
      'src/components/OrchestratorView.tsx',
      'src/components/NexusVoiceOrbScreen.tsx',
      'src/components/NexusOrbHomeView.tsx',
      'src/lib/liveApiClient.ts',
      'src/lib/nexusSpeechSynthesis.ts',
    ]) {
      const src = read(file);
      assert.ok(!/\|\|\s*'Puck'/.test(src), `${file} : défaut Puck divergent`);
      assert.ok(!/\[(?:'Zephyr'|'Puck')[^\]]*'(?:Kore|Charon|Fenrir)'/.test(src), `${file} : liste de voix en dur`);
    }
  });

  it('serveur TTS : un seul modèle (pas de changement de timbre), langue épinglée', () => {
    const server = read('server.ts');
    assert.ok(!server.includes('ttsCandidateModels'));
    assert.match(read('server/ai/tts.ts'), /GEMINI_TTS_MODEL = 'gemini-3\.8-flash-lite-tts'/);
    assert.match(server, /runGeminiTts\(/);
    assert.ok((server.match(/languageCode/g) || []).length >= 2);
    assert.match(server, /sanitizeLiveVoice\(voiceName\)/);
  });

  it('client Live : fin de session Google prise en compte (plus de micro dans le vide)', () => {
    const client = read('src/lib/liveApiClient.ts');
    assert.match(client, /data\.type === 'session_closed'/);
    assert.match(client, /intentionalClose/);
  });
});

describe('Synthèse vocale — Stop fiable et voix verrouillée par réponse', () => {
  function makeSynth() {
    const state = { played: 0, browser: 0, ended: false };
    const synth = new NexusSpeechSynthesizer({ onEnd: () => { state.ended = true; } }, {});
    (synth as any).playAudioBuffer = async () => { state.played += 1; };
    (synth as any).speakWithBrowserTts = async () => { state.browser += 1; return true; };
    return { synth, state };
  }

  it('stop() pendant la récupération TTS : aucun son ne démarre ensuite', async () => {
    const { synth, state } = makeSynth();
    (synth as any).fetchPcmAudioBuffer = () =>
      new Promise((resolve) => setTimeout(() => resolve({} as AudioBuffer), 30));
    const speaking = synth.speak('Bonjour, ceci est un test de lecture.');
    synth.stop();
    const ok = await speaking;
    assert.equal(ok, false);
    assert.equal(state.played, 0);
    assert.equal(state.browser, 0);
  });

  it('Gemini TTS en panne dès la 1re phrase : toute la réponse bascule sur la voix navigateur (une seule voix)', async () => {
    const { synth, state } = makeSynth();
    (synth as any).fetchPcmAudioBuffer = async () => null;
    const session = synth.startStreamingSpeech({ voiceName: 'Kore' });
    session.feedChunk('Première phrase. Deuxième phrase.');
    await session.endStream();
    await waitFor(() => state.ended);
    assert.equal(state.played, 0);
    assert.equal(state.browser, 2);
  });

  it('échec TTS en milieu de réponse : on garde la voix Gemini, la phrase est sautée à l’oral (pas de voix robotique intercalée)', async () => {
    const { synth, state } = makeSynth();
    let calls = 0;
    (synth as any).fetchPcmAudioBuffer = async () => {
      calls += 1;
      return calls === 1 ? ({} as AudioBuffer) : null;
    };
    const session = synth.startStreamingSpeech({ voiceName: 'Zephyr' });
    session.feedChunk('Première phrase. Deuxième phrase.');
    await session.endStream();
    await waitFor(() => state.ended);
    assert.equal(state.played, 1);
    assert.equal(state.browser, 0);
  });
});

describe('Bouton Stop — moteur de chat', () => {
  it('createUserAbortError est reconnu comme AbortError', () => {
    const err = createUserAbortError();
    assert.ok(err instanceof Error);
    assert.equal(err.name, 'AbortError');
  });

  it('signal déjà annulé : rejet AbortError immédiat, zéro appel réseau', async () => {
    let fetchCalls = 0;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => { fetchCalls += 1; throw new Error('ne doit pas être appelé'); }) as typeof fetch;
    try {
      const controller = new AbortController();
      controller.abort();
      const opts = {
        messages: [{ id: 'm1', role: 'user' as const, content: 'Bonjour' }],
        selectedModel: 'gemini-3.8-flash',
        apiKeys: [],
        signal: controller.signal,
      } as any;
      await assert.rejects(executeOrchestratedChat(opts), (err: any) => err?.name === 'AbortError');
      await assert.rejects(executeOrchestratedChatParallel(opts), (err: any) => err?.name === 'AbortError');
      assert.equal(fetchCalls, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('les écrans ne relancent pas le repli après un stop (gardes)', () => {
    const chat = read('src/components/OrchestratorView.tsx');
    assert.match(chat, /const userAborted = abortControllerRef\.current\?\.signal\.aborted/);
    assert.match(chat, /if \(userAborted && !streamedText\.trim\(\)\)/);
    for (const file of ['src/components/NexusVoiceOrbScreen.tsx', 'src/components/NexusOrbHomeView.tsx']) {
      const src = read(file);
      assert.match(src, /const queryController = abortControllerRef\.current/);
      assert.match(src, /queryController\.signal\.aborted/);
      assert.ok(!/signal: abortControllerRef\.current\.signal/.test(src), `${file} relit le ref après annulation`);
    }
  });

  it('fermer l’écran vocal termine la session Live (garde)', () => {
    const orb = read('src/components/NexusVoiceOrbScreen.tsx');
    assert.match(orb, /Fermer l'écran DOIT terminer la conversation Live/);
    assert.match(orb, /clearRelistenTimeout/);
    // Le stop Live couvre aussi les états transitoires (connecting/interrupted)
    assert.match(orb, /liveClientRef\.current && liveClientState !== 'disconnected'/);
  });
});
