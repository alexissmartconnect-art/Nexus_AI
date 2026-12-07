import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BargeInGate, LiveTurnAssembler, PlaybackClock, liveReducer, type LivePhase } from '../src/lib/liveVoiceCore';

const tone = (n: number, amp: number) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(i / 3));

describe('voix en direct — tours de parole', () => {
  it('fragments regroupés : un message utilisateur + un message Nexus par échange', () => {
    const t = new LiveTurnAssembler();
    t.addUser(' Bonjour');
    t.addUser(' Nexus, quelle heure');
    t.addUser(' est-il ?');
    t.addModel('Il est');
    t.addModel(' midi.');
    assert.deepEqual(t.complete(), { user: 'Bonjour Nexus, quelle heure est-il ?', model: 'Il est midi.' });
    assert.equal(t.complete(), null, 'rien à valider deux fois');
  });

  it('interruption : l’utilisateur reprend la parole → l’échange précédent est validé tel quel', () => {
    const t = new LiveTurnAssembler();
    t.addUser('Raconte une histoire');
    t.addModel('Il était une fois');
    const done = t.addUser('Stop, plutôt la météo');
    assert.deepEqual(done, { user: 'Raconte une histoire', model: 'Il était une fois' });
    assert.deepEqual(t.current(), { user: 'Stop, plutôt la météo', model: '' });
  });
});

describe('voix en direct — horloge de lecture', () => {
  it('« parle » tant que l’audio planifié n’est pas joué (+ traîne), pas seulement pendant la génération', () => {
    const c = new PlaybackClock();
    c.addSamples(0, new Float32Array(24000 * 1.5).fill(0.2), 24000);
    c.addSamples(1.5, new Float32Array(24000 * 2.5).fill(0.3), 24000);
    assert.equal(c.isPlaying(3.9), true, 'génération finie depuis longtemps, lecture encore en cours');
    assert.equal(c.isPlaying(4.2), true, 'traîne de réverbération');
    assert.equal(c.isPlaying(4.5), false);
    assert.ok(Math.abs(c.peakLevel(0.9, 1.0) - 0.2) < 1e-6);
    assert.ok(Math.abs(c.peakLevel(1.6, 1.7) - 0.3) < 1e-6, 'latence d’écho : la trame peut contenir le début de 0,3');
    c.clear();
    assert.equal(c.isPlaying(2.0), false);
  });
});

describe('voix en direct — niveau joué par blocs de 20 ms', () => {
  it('une syllabe forte dans un chunk calme est vue à son vrai niveau (la moyenne du chunk la masquait)', () => {
    const c = new PlaybackClock();
    const chunk = new Float32Array(24000); // 1 s, quasi silencieux…
    chunk.fill(0.4, 12000, 14400); // …avec 100 ms forts au milieu
    c.addSamples(0, chunk, 24000);
    assert.ok(c.peakLevel(0.5, 0.6) >= 0.39, 'pointe vue');
    assert.ok(c.peakLevel(0.1, 0.2) < 0.01, 'début calme');
  });
});

describe('voix en direct — garde anti-écho / interruption', () => {
  const frameMs = 85;

  it('Nexus se tait : le micro passe intégralement', () => {
    const g = new BargeInGate();
    const f = tone(4096, 0.01);
    const r = g.process(f, frameMs, { playing: false, level: 0 });
    assert.equal(r.frames[0], f);
  });

  it('écho du haut-parleur pendant la lecture : envoyé en silence, aucune interruption', () => {
    const g = new BargeInGate();
    for (let i = 0; i < 20; i++) {
      // écho à 50 % du niveau joué (téléphone en haut-parleur)
      const r = g.process(tone(4096, 0.15 * 0.5 * Math.SQRT2), frameMs, { playing: true, level: 0.15 });
      assert.equal(r.bargeIn, false);
      for (const f of r.frames) assert.ok(f.every((x) => x === 0));
    }
  });

  it('pic isolé (toux, claquement) : pas d’interruption', () => {
    const g = new BargeInGate();
    const r1 = g.process(tone(4096, 0.5), frameMs, { playing: true, level: 0.1 });
    assert.deepEqual(r1.frames, []);
    const r2 = g.process(tone(4096, 0.001), frameMs, { playing: true, level: 0.1 });
    assert.equal(r2.bargeIn, false);
    assert.equal(r2.frames.length, 2);
    for (const f of r2.frames) assert.ok(f.every((x) => x === 0));
  });

  it('vraie voix par-dessus Nexus : interruption confirmée et le début de phrase n’est pas perdu', () => {
    const g = new BargeInGate();
    const a = tone(4096, 0.4);
    const b = tone(4096, 0.4);
    assert.deepEqual(g.process(a, frameMs, { playing: true, level: 0.1 }).frames, []);
    const r = g.process(b, frameMs, { playing: true, level: 0.1 });
    assert.equal(r.bargeIn, true);
    assert.deepEqual(r.frames, [a, b], 'trames retenues envoyées d’un bloc');
    const c = tone(4096, 0.05);
    assert.equal(g.process(c, frameMs, { playing: true, level: 0.1 }).frames[0], c, 'reste ouvert jusqu’à la fin de la lecture');
  });
});

describe('voix en direct — machine à états', () => {
  it('parcours nominal et arrêt', () => {
    let p: LivePhase = 'idle';
    p = liveReducer(p, { type: 'connect' });
    assert.equal(p, 'connecting');
    p = liveReducer(p, { type: 'audio_scheduled' });
    assert.equal(p, 'connecting', 'pas de parole avant que la session soit prête');
    p = liveReducer(p, { type: 'ready' });
    assert.equal(p, 'listening');
    p = liveReducer(p, { type: 'audio_scheduled' });
    assert.equal(p, 'speaking');
    p = liveReducer(p, { type: 'playback_drained' });
    assert.equal(p, 'listening');
    p = liveReducer(p, { type: 'audio_scheduled' });
    p = liveReducer(p, { type: 'interrupted' });
    assert.equal(p, 'listening');
    p = liveReducer(p, { type: 'stop' });
    assert.equal(p, 'idle');
    assert.equal(liveReducer(p, { type: 'audio_scheduled' }), 'idle', 'un chunk tardif après Stop ne rallume pas la voix');
  });

  it('erreur puis nouvelle tentative', () => {
    let p: LivePhase = liveReducer('listening', { type: 'fail' });
    assert.equal(p, 'error');
    p = liveReducer(p, { type: 'connect' });
    assert.equal(p, 'connecting');
    assert.equal(liveReducer('idle', { type: 'fail' }), 'idle', 'arrêt volontaire : pas d’écran d’erreur');
  });
});
