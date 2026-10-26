import { test, describe, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePcmMimeRate, pcm16ToFloat32, hasWavHeader, applyEdgeFades, trimSilence, prepareUtterance,
  scheduleChunk, downsampleTo16k, float32ToPcm16Bytes, micOutputRate, TtsBreaker,
  findSpeechBoundary, VoiceStageTimer, gateMicFrame, frameRms, FADE_IN_MS, FADE_OUT_MS, STREAM_LEAD_SEC,
} from '../src/lib/voiceAudioCore';
import { VoiceAudioRecorder } from '../src/lib/voiceAudioRecorder';

const pcm = (...vals: number[]) => {
  const b = new Uint8Array(vals.length * 2);
  const v = new DataView(b.buffer);
  vals.forEach((x, i) => v.setInt16(i * 2, x, true));
  return b;
};

describe('PCM decode / alignment', () => {
  test('even length decodes little-endian signed', () => {
    const { samples, carry } = pcm16ToFloat32(pcm(0, 16384, -16384, -32768));
    assert.equal(carry, null);
    assert.deepEqual(Array.from(samples), [0, 0.5, -0.5, -1]);
  });

  test('odd length never throws and returns the orphan byte as carry', () => {
    const odd = new Uint8Array([0x00, 0x40, 0x7f]); // 1 sample + 1 orphan byte
    const { samples, carry } = pcm16ToFloat32(odd);
    assert.equal(samples.length, 1);
    assert.equal(carry, 0x7f);
  });

  test('carry is re-attached to the next chunk so no sample is shifted', () => {
    const full = pcm(1000, -2000, 3000, -4000);
    const a = pcm16ToFloat32(full.subarray(0, 5)); // cut mid-sample
    const b = pcm16ToFloat32(full.subarray(5), a.carry);
    const joined = [...a.samples, ...b.samples];
    assert.deepEqual(joined, Array.from(pcm16ToFloat32(full).samples));
    assert.equal(b.carry, null);
  });

  test('WAV header is skipped instead of being played as a click', () => {
    const header = new Uint8Array(44);
    header.set([0x52, 0x49, 0x46, 0x46], 0);
    header.set([0x57, 0x41, 0x56, 0x45], 8);
    const data = pcm(8192, 8192);
    const bytes = new Uint8Array(header.length + data.length);
    bytes.set(header); bytes.set(data, 44);
    assert.ok(hasWavHeader(bytes));
    assert.deepEqual(Array.from(pcm16ToFloat32(bytes).samples), [0.25, 0.25]);
    assert.ok(!hasWavHeader(data));
  });

  test('mime rate parsing', () => {
    assert.equal(parsePcmMimeRate('audio/L16;codec=pcm;rate=24000'), 24000);
    assert.equal(parsePcmMimeRate('audio/pcm;rate=16000'), 16000);
    assert.equal(parsePcmMimeRate('audio/pcm'), 24000);
    assert.equal(parsePcmMimeRate('audio/pcm;rate=12'), 24000);
    assert.equal(parsePcmMimeRate(undefined), 24000);
  });
});

describe('Fades / trimming', () => {
  test('edge fades start and end at exactly 0 and leave the middle untouched', () => {
    const rate = 24000;
    const n = 24000; // 1 s
    const s = new Float32Array(n).fill(0.8);
    applyEdgeFades(s, rate);
    assert.equal(s[0], 0);
    assert.equal(s[n - 1], 0);
    assert.equal(s[n >> 1], Math.fround(0.8));
    const inLen = Math.floor((FADE_IN_MS / 1000) * rate);
    const outLen = Math.floor((FADE_OUT_MS / 1000) * rate);
    assert.ok(s[inLen - 1] > 0 && s[inLen - 1] < Math.fround(0.8));
    assert.equal(s[inLen], Math.fround(0.8));
    for (let i = 1; i < inLen; i++) assert.ok(s[i] >= s[i - 1], 'monotonic ramp up');
  });

  test('fades on a tiny buffer never overlap or throw', () => {
    const s = new Float32Array(10).fill(1);
    applyEdgeFades(s, 24000);
    assert.equal(s[0], 0);
    assert.equal(s[9], 0);
    assert.doesNotThrow(() => applyEdgeFades(new Float32Array(0), 24000));
  });

  test('trimSilence removes leading/trailing near-silence but keeps a margin', () => {
    const rate = 24000;
    const s = new Float32Array(rate); // 1 s of silence
    for (let i = 12000; i < 12100; i++) s[i] = 0.5;
    const t = trimSilence(s, rate);
    const margin = Math.floor(0.03 * rate);
    assert.equal(t.length, 100 + 2 * margin);
    assert.ok(t.length < s.length / 4);
  });

  test('trimSilence on all-silence caps at 50 ms', () => {
    assert.equal(trimSilence(new Float32Array(24000), 24000).length, 1200);
  });

  test('prepareUtterance: odd bytes ok, edges are zero, source buffer not mutated', () => {
    const vals = new Array(2400).fill(0).map((_, i) => (i > 100 && i < 2300 ? 12000 : 0));
    const bytes = pcm(...vals);
    const odd = new Uint8Array(bytes.length + 1); odd.set(bytes);
    const { samples, sampleRate } = prepareUtterance(odd, 24000);
    assert.equal(sampleRate, 24000);
    assert.equal(samples[0], 0);
    assert.equal(samples[samples.length - 1], 0);
    assert.equal(bytes[2 * 1000 + 1], new Uint8Array(pcm(12000))[1]);
  });
});

describe('Chunk scheduling', () => {
  test('contiguous chunks have no gap and no overlap', () => {
    let next = 0;
    const a = scheduleChunk(10, next, 0.2); // first: starts after lead
    assert.equal(a.startsSegment, true);
    assert.ok(Math.abs(a.startTime - (10 + STREAM_LEAD_SEC)) < 1e-9);
    const b = scheduleChunk(10.05, a.nextPlayTime, 0.2);
    assert.equal(b.startsSegment, false);
    assert.equal(b.startTime, a.nextPlayTime);
    assert.ok(Math.abs(b.nextPlayTime - (a.startTime + 0.4)) < 1e-9);
  });

  test('underrun restarts a new segment with a lead (so a fade-in is applied, no pop)', () => {
    const a = scheduleChunk(0, 0, 0.1);
    const late = scheduleChunk(a.nextPlayTime + 0.5, a.nextPlayTime, 0.1);
    assert.equal(late.startsSegment, true);
    assert.ok(late.startTime > a.nextPlayTime + 0.5);
  });
});

describe('Mic path', () => {
  test('downsample 48k → 16k yields 1/3 samples and preserves DC level', () => {
    const input = new Float32Array(4800).fill(0.25);
    const out = downsampleTo16k(input, 48000);
    assert.equal(out.length, 1600);
    assert.ok(Math.abs(out[100] - 0.25) < 1e-6);
  });

  test('44.1k → 16k length is floor(n*16/44.1)', () => {
    const out = downsampleTo16k(new Float32Array(4410), 44100);
    assert.equal(out.length, Math.floor(4410 / (44100 / 16000)));
  });

  test('already 16k is passthrough; slower context is labelled with its real rate', () => {
    const input = new Float32Array(10);
    assert.equal(downsampleTo16k(input, 16000), input);
    assert.equal(micOutputRate(48000), 16000);
    assert.equal(micOutputRate(44100), 16000);
    assert.equal(micOutputRate(8000), 8000);
  });

  test('float32ToPcm16Bytes clamps and is little-endian', () => {
    const b = float32ToPcm16Bytes(new Float32Array([0, 1, -1, 2, -2]));
    const v = new DataView(b.buffer);
    assert.equal(b.length, 10);
    assert.equal(v.getInt16(0, true), 0);
    assert.equal(v.getInt16(2, true), 32767);
    assert.equal(v.getInt16(4, true), -32768);
    assert.equal(v.getInt16(6, true), 32767);
    assert.equal(v.getInt16(8, true), -32768);
  });

  test('echo gate: quiet frames silenced only while the model speaks; loud voice passes (barge-in)', () => {
    const quiet = new Float32Array(256).fill(0.005);
    const loud = new Float32Array(256).fill(0.2);
    assert.equal(frameRms(quiet) < 0.02, true);
    assert.ok(gateMicFrame(quiet, true).every((x) => x === 0));
    assert.equal(gateMicFrame(quiet, false), quiet);
    assert.equal(gateMicFrame(loud, true), loud);
  });
});

describe('TTS circuit breaker', () => {
  test('opens on quota (429) for 45 s then closes; success resets', () => {
    let t = 1000;
    const br = new TtsBreaker(() => t);
    assert.equal(br.isOpen(), false);
    br.recordFailure(429);
    assert.equal(br.isOpen(), true);
    t += 44_000; assert.equal(br.isOpen(), true);
    t += 2_000; assert.equal(br.isOpen(), false);
    br.recordFailure(403); assert.equal(br.isOpen(), true);
    br.recordSuccess(); assert.equal(br.isOpen(), false);
  });

  test('non-hard statuses do not open it', () => {
    const br = new TtsBreaker(() => 0);
    br.recordFailure(200); br.recordFailure(418);
    assert.equal(br.isOpen(), false);
    assert.equal(TtsBreaker.cooldownFor(500), 15_000);
    assert.equal(TtsBreaker.cooldownFor(0), 15_000);
  });
});

describe('Sentence streaming boundaries', () => {
  test('cuts at sentence end', () => {
    const r = findSpeechBoundary('Bonjour Alex. Comment', false)!;
    assert.equal('Bonjour Alex. Comment'.slice(0, r.end), 'Bonjour Alex.');
    assert.equal(r.skip, 1);
  });

  test('waits when there is no boundary yet', () => {
    assert.equal(findSpeechBoundary('Bonjour Alex et', false), null);
  });

  test('first utterance may cut at a comma to start speaking earlier', () => {
    const txt = 'Bien sûr, je peux vous aider avec cela dès maintenant, voyons';
    const first = findSpeechBoundary(txt, true)!;
    assert.ok(first, 'cuts on comma');
    assert.ok(txt.slice(0, first.end).endsWith(','));
    assert.ok(first.end < txt.length);
    const later = findSpeechBoundary(txt, false);
    assert.equal(later, null, 'later utterances wait for a full sentence unless very long');
  });

  test('does not split decimals like 3.5', () => {
    assert.equal(findSpeechBoundary('La version 3.5 est', false), null);
  });
});

describe('Stage timer', () => {
  test('records first mark per stage, relative ms, no text', () => {
    let t = 100;
    const tm = new VoiceStageTimer(() => t);
    t = 350; tm.mark('llm_first_token');
    t = 900; tm.mark('first_audio');
    t = 950; tm.mark('first_audio');
    assert.deepEqual(tm.summary(), { llm_first_token: 250, first_audio: 800 });
  });

  test('log writes to console only', () => {
    const spy = mock.method(console, 'info', () => {});
    new VoiceStageTimer(() => 0).log();
    assert.equal(spy.mock.callCount(), 0);
    const t = new VoiceStageTimer(() => 0); t.mark('x'); t.log();
    assert.equal(spy.mock.callCount(), 1);
    spy.mock.restore();
  });
});

describe('VAD silence countdown (VoiceAudioRecorder)', () => {
  test('quiet frames repeatedly asking to arm do NOT postpone the deadline; it fires once and auto-stops', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    (globalThis as any).window = { setTimeout: (...a: any[]) => (globalThis.setTimeout as any)(...a) };
    try {
      const rec: any = new VoiceAudioRecorder({} as any);
      rec.status = 'recording';
      rec.hasDetectedSpeech = true;
      rec.silenceDurationMs = 700;
      let stops = 0;
      rec.stop = async () => { stops++; };
      // the level meter calls this on every animation frame (~16 ms)
      for (let elapsed = 0; elapsed < 600; elapsed += 16) {
        rec.triggerSilenceCountdown();
        mock.timers.tick(16);
      }
      assert.equal(stops, 0);
      for (let i = 0; i < 10; i++) { rec.triggerSilenceCountdown(); mock.timers.tick(16); }
      assert.equal(stops, 1, 'fired ~700 ms after the first quiet frame');
      // and it can arm again afterwards
      rec.triggerSilenceCountdown();
      assert.notEqual(rec.silenceTimeoutId, null);
    } finally {
      delete (globalThis as any).window;
      mock.timers.reset();
    }
  });

  test('a newly recognised word restarts the countdown', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    (globalThis as any).window = { setTimeout: (...a: any[]) => (globalThis.setTimeout as any)(...a) };
    try {
      const rec: any = new VoiceAudioRecorder({} as any);
      rec.status = 'recording'; rec.hasDetectedSpeech = true; rec.silenceDurationMs = 700;
      let stops = 0; rec.stop = async () => { stops++; };
      rec.triggerSilenceCountdown();
      mock.timers.tick(500);
      rec.triggerSilenceCountdown(true);
      mock.timers.tick(500);
      assert.equal(stops, 0);
      mock.timers.tick(250);
      assert.equal(stops, 1);
    } finally {
      delete (globalThis as any).window;
      mock.timers.reset();
    }
  });
});
