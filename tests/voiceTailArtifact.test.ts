// Fin de phrase de l'ORB : le TTS ajoute parfois une queue parasite (souffle, statique, claquement)
// après la voix. Elle est retirée sans toucher à une vraie fin de mot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripTrailingArtifact, capUtteranceDuration, prepareUtterance, FADE_OUT_MS } from '../src/lib/voiceAudioCore';

const R = 24_000;
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
const tone = (sec: number, amp = 0.4, f = 180) => Float32Array.from({ length: Math.round(sec * R) }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / R));
const noise = (sec: number, amp = 0.2) => Float32Array.from({ length: Math.round(sec * R) }, () => amp * rnd());
const silence = (sec: number) => new Float32Array(Math.round(sec * R));
const cat = (...parts: Float32Array[]) => { const o = new Float32Array(parts.reduce((a, p) => a + p.length, 0)); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
const toPcm = (f: Float32Array) => { const b = new Uint8Array(f.length * 2); const v = new DataView(b.buffer); f.forEach((x, i) => v.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, x)) * 32767), true)); return b; };

test('voix + pause + souffle/statique final ⇒ queue retirée', () => {
  const voice = tone(1);
  const out = stripTrailingArtifact(cat(voice, silence(0.1), noise(0.4)), R);
  assert.ok(out.length <= voice.length + 0.1 * R, `longueur ${out.length}`);
});

test('voix + pause + claquement saturé ⇒ retiré', () => {
  const click = tone(0.05, 1, 900);
  const out = stripTrailingArtifact(cat(tone(1), silence(0.08), click), R);
  assert.ok(out.length < R * 1.1);
});

test('voix + pause + rafale bien plus forte que la voix ⇒ retirée', () => {
  const out = stripTrailingArtifact(cat(tone(1, 0.15), silence(0.08), tone(0.2, 0.7, 300)), R);
  assert.ok(out.length < R * 1.1);
});

test('vraie fin de phrase intacte : « s » final collé à la voix, ou dernier mot après une pause', () => {
  const s1 = cat(tone(1), noise(0.12, 0.1));
  assert.equal(stripTrailingArtifact(s1, R).length, s1.length, 'fricative sans pause conservée');
  const s2 = cat(tone(1), silence(0.1), tone(0.3));
  assert.equal(stripTrailingArtifact(s2, R).length, s2.length, 'dernier mot normal conservé');
});

test('durée plafonnée selon la longueur du texte (queue hallucinée de plusieurs secondes)', () => {
  const long = tone(8);
  const capped = capUtteranceDuration(long, R, 20); // 20 car. ⇒ ≤ 2,2 + 1,2 s
  assert.ok(capped.length <= Math.ceil((20 * 0.11 + 1.2) * R));
  assert.equal(capUtteranceDuration(tone(1), R, 20).length, R, 'phrase normale non coupée');
});

test('pipeline complet : queue parasite supprimée et sortie terminée en douceur (pas de clic)', () => {
  const { samples } = prepareUtterance(toPcm(cat(tone(1), silence(0.1), noise(0.5))), R, 30);
  assert.ok(samples.length < R * 1.1);
  assert.ok(Math.abs(samples[samples.length - 1]) < 1e-3);
  const fade = Math.floor((FADE_OUT_MS / 1000) * R);
  const last = samples.subarray(samples.length - fade);
  for (let i = 1; i < last.length; i += 50) assert.ok(Math.abs(last[i]) <= 0.4 * (1 - i / last.length) + 0.02);
});
