import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { VoiceAudioRecorder } from '../src/lib/voiceAudioRecorder';

describe('VoiceAudioRecorder stop concurrency', () => {
  for (const first of ['automatic', 'manual'] as const) {
    test(`${first} stop completes once when another stop overlaps`, async () => {
      const transcripts: string[] = [];
      const submissions: string[] = [];
      let trackStops = 0;
      let recorderStops = 0;
      const recorder: any = new VoiceAudioRecorder({
        onStateChange: () => {},
        onTranscriptResult: (text) => transcripts.push(text),
        onAutoSubmit: (text) => submissions.push(text),
      });
      const mediaRecorder = {
        state: 'recording',
        mimeType: 'audio/webm',
        onstop: null as null | (() => void),
        requestData() {},
        stop() { recorderStops++; this.state = 'inactive'; },
      };
      recorder.status = 'recording';
      recorder.startTime = Date.now();
      recorder.interimText = 'bonjour';
      recorder.mediaRecorder = mediaRecorder;
      recorder.stream = { getTracks: () => [{ stop: () => { trackStops++; } }] };

      const pending = first === 'automatic' ? recorder.autoStop('test') : recorder.stop();
      assert.equal(recorderStops, 1);
      const concurrent = first === 'automatic' ? recorder.stop() : recorder.autoStop('test');
      assert.equal(await concurrent, first === 'automatic' ? null : undefined);
      assert.equal(recorderStops, 1);

      mediaRecorder.onstop!();
      assert.equal(await pending, first === 'automatic' ? undefined : 'bonjour');
      assert.deepEqual(transcripts, ['bonjour']);
      assert.deepEqual(submissions, ['bonjour']);
      assert.equal(trackStops, 1);
      assert.equal(recorder.getState().status, 'idle');
      assert.equal(recorder.stopInFlight, false);
    });
  }

  test('releases the stop guard if a callback throws', async () => {
    const recorder: any = new VoiceAudioRecorder({
      onStateChange: () => {},
      onTranscriptResult: () => { throw new Error('callback failed'); },
    });
    recorder.status = 'recording';
    recorder.interimText = 'bonjour';
    await assert.rejects(recorder.stop(), /callback failed/);
    assert.equal(recorder.stopInFlight, false);
  });

  test('cancel() pendant la transcription : rien n’est soumis (orbe fermé)', async () => {
    const submissions: string[] = [];
    const recorder: any = new VoiceAudioRecorder({
      onStateChange: () => {},
      onTranscriptResult: () => {},
      onAutoSubmit: (text) => submissions.push(text),
    });
    let finish!: (t: string) => void;
    recorder.transcribeAudioBlobWithFallback = () => new Promise<string>((r) => { finish = r; });
    recorder.status = 'recording';
    recorder.startTime = Date.now() - 3000;
    recorder.hasDetectedSpeech = true;
    recorder.audioChunks = [new Blob([new Uint8Array(4000)], { type: 'audio/webm' })];
    const pending = recorder.stop();
    await new Promise((r) => setTimeout(r, 5));
    recorder.cancel();
    finish('Bonjour Nexus');
    assert.equal(await pending, null);
    assert.deepEqual(submissions, []);
  });

  test('cancel() pendant la demande d’autorisation du micro : piste rendue, pas d’enregistrement', async () => {
    let release!: () => void;
    let trackStops = 0;
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        mediaDevices: {
          getUserMedia: () => new Promise((resolve) => {
            release = () => resolve({ getTracks: () => [{ stop: () => { trackStops++; } }] });
          }),
        },
      },
    });
    try {
      const recorder: any = new VoiceAudioRecorder({ onStateChange: () => {}, onTranscriptResult: () => {} });
      recorder.setupWebSpeechApi = () => false;
      const started = recorder.start();
      await new Promise((r) => setTimeout(r, 5));
      recorder.cancel();
      release();
      assert.equal(await started, false);
      assert.equal(trackStops, 1);
      assert.equal(recorder.getState().status, 'idle');
    } finally {
      if (saved) Object.defineProperty(globalThis, 'navigator', saved); else delete (globalThis as any).navigator;
    }
  });
});
