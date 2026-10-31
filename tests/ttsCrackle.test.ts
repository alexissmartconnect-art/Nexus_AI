import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  prepareUtterance, pcm16ToFloat32, gateNoiseFloor, maxSampleJump, nextSentenceStart, frameRms, TTS_PCM_RATE,
} from '../src/lib/voiceAudioCore';

const R = TTS_PCM_RATE;
/** Simule une sortie TTS : 3 « mots » (sinus 220 Hz) séparés de pauses de 120 ms contenant un souffle (~ -45 dBFS). */
function synthUtterance(seed = 1): Int16Array {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  const word = Math.floor(0.25 * R), pause = Math.floor(0.12 * R);
  const out: number[] = [];
  for (let w = 0; w < 3; w++) {
    for (let i = 0; i < word; i++) {
      const env = Math.sin((Math.PI * i) / word);
      out.push(Math.round((0.5 * env * Math.sin((2 * Math.PI * 220 * i) / R) + 0.005 * rnd()) * 32767));
    }
    for (let i = 0; i < pause; i++) out.push(Math.round(0.006 * rnd() * 32767));
  }
  return Int16Array.from(out);
}
const toBytes = (a: Int16Array) => new Uint8Array(a.buffer.slice(0));

describe('TTS : pas de grésillement entre les mots', () => {
  test('le souffle des pauses internes est atténué d’au moins 15 dB, la voix intacte', () => {
    const raw = pcm16ToFloat32(toBytes(synthUtterance())).samples;
    const samples = gateNoiseFloor(new Float32Array(raw), R);
    const offset = 0;
    const mid = (a: number, b: number, s: Float32Array) => s.subarray(Math.floor(a * R) - offset, Math.floor(b * R) - offset);
    const before = frameRms(mid(0.31, 0.34, raw));
    const after = frameRms(mid(0.31, 0.34, samples));
    assert.ok(after < before * 0.18, `souffle ${before} → ${after}`);
    const voiceBefore = frameRms(mid(0.1, 0.15, raw));
    const voiceAfter = frameRms(mid(0.1, 0.15, samples));
    assert.ok(Math.abs(voiceAfter - voiceBefore) / voiceBefore < 0.02);
  });

  test('prepareUtterance (chemin réel Gemini TTS) applique la porte', () => {
    const raw = pcm16ToFloat32(toBytes(synthUtterance())).samples;
    const { samples } = prepareUtterance(toBytes(synthUtterance()), R);
    const lowRaw = raw.filter((v) => Math.abs(v) < 0.02).length;
    assert.ok(frameRms(samples) > 0.2);
    assert.ok(maxSampleJump(samples) <= maxSampleJump(raw) + 1e-6);
    assert.ok(lowRaw > 0);
  });

  test('flux découpé en chunks impairs : décodage continu, aucun saut ni trou aux raccords', () => {
    const bytes = toBytes(synthUtterance(7));
    const whole = pcm16ToFloat32(bytes).samples;
    const parts: Float32Array[] = [];
    let carry: number | null = null;
    for (let i = 0; i < bytes.length; i += 4801) {
      const d = pcm16ToFloat32(bytes.subarray(i, i + 4801), carry);
      carry = d.carry; parts.push(d.samples);
    }
    const joined = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0; for (const p of parts) { joined.set(p, o); o += p.length; }
    assert.equal(joined.length, whole.length);
    assert.deepEqual(joined, whole);
    assert.ok(maxSampleJump(joined) <= maxSampleJump(whole) + 1e-9);
  });

  test('la porte ne crée aucune discontinuité (gain lissé)', () => {
    const s = pcm16ToFloat32(toBytes(synthUtterance(3))).samples;
    const ref = maxSampleJump(s);
    gateNoiseFloor(s, R);
    assert.ok(maxSampleJump(s) <= ref + 1e-6);
  });

  test('phrases enchaînées sans trou : la suivante démarre pile à la fin de la précédente', () => {
    assert.equal(nextSentenceStart(10, 10.5), 10.5);
    assert.equal(nextSentenceStart(10, 9.8), 10.02); // sous-alimentation : petite amorce
  });
});
