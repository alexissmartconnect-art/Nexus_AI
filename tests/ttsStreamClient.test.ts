import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TtsStreamFetch, readTtsNdjson } from '../src/lib/ttsStreamClient';
import {
  LineSplitter, PcmStreamDecoder, planStreamSegment, prepareStreamSegment, prepareSamples,
  STREAM_HEAD_SEC, STREAM_HOLD_SEC, STREAM_LOW_WATER_SEC, FADE_IN_MS, FADE_OUT_MS, maxSampleJump,
} from '../src/lib/voiceAudioCore';

const RATE = 24_000;
const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64');
function pcmBytes(samples: number[]): Uint8Array {
  const b = new Uint8Array(samples.length * 2);
  samples.forEach((v, i) => { const x = Math.max(-32768, Math.min(32767, Math.round(v * 32768))); b[2 * i] = x & 0xff; b[2 * i + 1] = (x >> 8) & 0xff; });
  return b;
}
const tone = (n: number, amp = 0.3, hz = 200) => Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE));
function streamOf(lines: string[], chunkSize = 7): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(lines.join('\n') + '\n');
  let off = 0;
  return new ReadableStream({ pull(c) { if (off >= bytes.length) return c.close(); c.enqueue(bytes.subarray(off, off + chunkSize)); off += chunkSize; } });
}

describe('TTS en flux : découpe et décodage', () => {
  it('LineSplitter garde la ligne incomplète pour le prochain morceau', () => {
    const s = new LineSplitter();
    assert.deepEqual(s.push('{"a":1}\n{"b"'), ['{"a":1}']);
    assert.deepEqual(s.push(':2}\n'), ['{"b":2}']);
    assert.deepEqual(s.push('{"c":3}'), []);
    assert.deepEqual(s.flush(), ['{"c":3}']);
  });
  it('PcmStreamDecoder : un morceau coupé au milieu d\'un échantillon ne décale rien', () => {
    const full = pcmBytes([0.1, -0.2, 0.3, -0.4]);
    const d = new PcmStreamDecoder();
    const a = d.push(full.subarray(0, 3));
    const b = d.push(full.subarray(3));
    const joined = Float32Array.from([...a, ...b]);
    const ref = new PcmStreamDecoder().push(full);
    assert.deepEqual(Array.from(joined), Array.from(ref));
  });
  it('PcmStreamDecoder saute un en-tête WAV du 1er morceau seulement', () => {
    const wav = new Uint8Array(44); wav.set([0x52, 0x49, 0x46, 0x46], 0); wav.set([0x57, 0x41, 0x56, 0x45], 8);
    const withHeader = new Uint8Array([...wav, ...pcmBytes([0.5, 0.5])]);
    assert.equal(new PcmStreamDecoder().push(withHeader).length, 2);
  });
});

describe('TTS en flux : réception NDJSON', () => {
  it('accumule les morceaux, lit la cadence du mime et signale la fin normale', async () => {
    const f = new TtsStreamFetch();
    const lines = [JSON.stringify({ a: b64(pcmBytes(tone(1000))), m: 'audio/l16; rate=16000; channels=1' }), JSON.stringify({ a: b64(pcmBytes(tone(500))) }), JSON.stringify({ d: 1 })];
    await readTtsNdjson(streamOf(lines), f);
    assert.equal(f.samples, 1500);
    assert.equal(f.rate, 16000);
    assert.equal(f.done, true);
    assert.equal(f.truncated, false);
    assert.equal(f.failed, false);
    assert.equal(f.slice(900, 1100).length, 200);
  });
  it('flux coupé sans marque de fin : tronqué mais l\'audio reçu est gardé', async () => {
    const f = new TtsStreamFetch();
    await readTtsNdjson(streamOf([JSON.stringify({ a: b64(pcmBytes(tone(800))) })]), f);
    assert.equal(f.truncated, true);
    assert.equal(f.failed, false);
    assert.equal(f.samples, 800);
  });
  it('ligne d\'erreur après le début : tronqué ; erreur sans audio : failed', async () => {
    const a = new TtsStreamFetch();
    await readTtsNdjson(streamOf([JSON.stringify({ a: b64(pcmBytes(tone(100))) }), JSON.stringify({ e: 'TTS_FAILED' })]), a);
    assert.equal(a.truncated, true);
    assert.equal(a.failed, false);
    const b = new TtsStreamFetch();
    await readTtsNdjson(streamOf([JSON.stringify({ e: 'TTS_FAILED' })]), b);
    assert.equal(b.failed, true);
  });
  it('waitForChange se réveille à l\'arrivée d\'un morceau, ou au délai', async () => {
    const f = new TtsStreamFetch();
    const t0 = Date.now();
    setTimeout(() => f.push(new Float32Array(10).fill(0.1)), 30);
    await f.waitForChange(2000);
    assert.ok(Date.now() - t0 < 500);
    const t1 = Date.now();
    await f.waitForChange(40);
    assert.ok(Date.now() - t1 >= 30);
  });
});

describe('TTS en flux : planificateur de lecture', () => {
  const base = { rate: RATE, aheadSec: 0, done: false };
  it('rien avant l\'amorce, puis l\'amorce part sans attendre la fin du flux', () => {
    assert.equal(planStreamSegment({ ...base, received: Math.floor(STREAM_HEAD_SEC * RATE) - 1, scheduled: 0 }), null);
    const p = planStreamSegment({ ...base, received: Math.floor(STREAM_HEAD_SEC * RATE), scheduled: 0 });
    assert.deepEqual(p, { from: 0, to: Math.floor(STREAM_HEAD_SEC * RATE), final: false });
  });
  it('flux terminé avant l\'amorce (phrase très courte) : tout part, nettoyé', () => {
    assert.deepEqual(planStreamSegment({ ...base, received: 3000, scheduled: 0, done: true }), { from: 0, to: 3000, final: true });
  });
  it('morceaux suivants : seulement quand la file se vide, en gardant la réserve de fin', () => {
    const hold = Math.floor(STREAM_HOLD_SEC * RATE);
    const scheduled = 10_800;
    const received = scheduled + hold + 6000;
    assert.equal(planStreamSegment({ ...base, received, scheduled, aheadSec: STREAM_LOW_WATER_SEC + 0.2 }), null, 'file encore pleine');
    assert.deepEqual(planStreamSegment({ ...base, received, scheduled, aheadSec: 0.1 }), { from: scheduled, to: scheduled + 6000, final: false });
    assert.equal(planStreamSegment({ ...base, received: scheduled + hold + 100, scheduled, aheadSec: 0 }), null, 'trop peu pour un morceau');
  });
  it('à la fin du flux, le reste (réserve comprise) part en dernier morceau', () => {
    assert.deepEqual(planStreamSegment({ ...base, received: 40_000, scheduled: 12_000, done: true }), { from: 12_000, to: 40_000, final: true });
    assert.equal(planStreamSegment({ ...base, received: 12_000, scheduled: 12_000, done: true }), null);
  });
});

describe('TTS en flux : les morceaux se raccordent sans clic ni perte', () => {
  it('amorce + milieu + fin recollés = phrase continue (aucun saut au raccord, rampes aux seuls bords)', () => {
    const voice = Float32Array.from(tone(RATE * 2, 0.4, 180));
    const head = prepareStreamSegment(voice.subarray(0, 12_000), RATE, 'head');
    const mid = prepareStreamSegment(voice.subarray(12_000, 30_000), RATE, 'middle');
    const fin = prepareStreamSegment(voice.subarray(30_000), RATE, 'final', { textLength: 80, scheduledBefore: 30_000 });
    const joined = Float32Array.from([...head, ...mid, ...fin]);
    assert.ok(joined.length > 40_000, 'rien d\'important retranché');
    // Le seul saut possible est la pente d'un sinus de 180 Hz (≈ 0,04) ; un clic de raccord le dépasserait nettement.
    const seam = (a: Float32Array, b: Float32Array) => Math.abs(b[0] - a[a.length - 1]);
    assert.ok(seam(head, mid) < 0.1, `raccord amorce/milieu ${seam(head, mid)}`);
    assert.ok(seam(mid, fin) < 0.1, `raccord milieu/fin ${seam(mid, fin)}`);
    assert.ok(maxSampleJump(joined.subarray(1000, joined.length - 1000)) < 0.1);
    assert.ok(head[0] === 0 && Math.abs(head[Math.floor((FADE_IN_MS / 1000) * RATE) + 5]) > 0.01, 'rampe d\'entrée');
    assert.ok(Math.abs(fin[fin.length - 1]) < 0.01, 'rampe de sortie');
  });
  it('le parasite de fin de phrase est retiré dans le dernier morceau (comme avant, en un bloc)', () => {
    const speech = tone(RATE, 0.3, 180);
    const gap = new Array(Math.floor(0.12 * RATE)).fill(0);
    const noise = Array.from({ length: Math.floor(0.4 * RATE) }, (_, i) => (i % 2 ? 0.5 : -0.5));
    const all = Float32Array.from([...speech, ...gap, ...noise]);
    const asOne = prepareSamples(all, RATE, 20);
    const hold = Math.floor(STREAM_HOLD_SEC * RATE);
    const split = all.length - hold; // le parasite est entièrement dans la réserve
    const parts = [prepareStreamSegment(all.subarray(0, split), RATE, 'head'), prepareStreamSegment(all.subarray(split), RATE, 'final', { textLength: 20, scheduledBefore: split })];
    const total = parts[0].length + parts[1].length;
    assert.ok(Math.abs(total - asOne.length) < RATE * 0.12, `longueur en flux ${total} vs en bloc ${asOne.length}`);
    assert.ok(total < all.length - RATE * 0.3, 'le parasite est retiré');
  });
  it('plafond de durée : la phrase entière ne dépasse jamais le plafond, même découpée', () => {
    const long = Float32Array.from(tone(RATE * 10, 0.3, 200));
    const head = prepareStreamSegment(long.subarray(0, 20_000), RATE, 'head');
    const fin = prepareStreamSegment(long.subarray(20_000), RATE, 'final', { textLength: 10, scheduledBefore: 20_000 });
    const capSamples = Math.floor(((10 * 110 + 1200) / 1000) * RATE);
    assert.ok(head.length + fin.length <= capSamples + RATE * 0.1);
  });
});
