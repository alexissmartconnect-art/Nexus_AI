import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { VoiceAudioRecorder } from '../src/lib/voiceAudioRecorder';

/**
 * « Aucune parole détectée » : cause = après une réponse, l'écran de l'orbe rouvrait le micro SANS le mode
 * « ré-écoute » ; 8 s de silence finissaient donc en ÉCRAN D'ERREUR, affiché alors que l'orbe était déjà revenu
 * sur « Synthèse vocale ». Désormais un silence sans parole = retour au repos + `onSilentCut` (jamais une erreur).
 */
function makeRecorder(opts: { soft: boolean; relisten?: boolean; durationMs: number }) {
  const cuts: Array<string | undefined> = [];
  const states: string[] = [];
  const recorder: any = new VoiceAudioRecorder({
    onStateChange: (s) => states.push(s.status),
    onTranscriptResult: () => {},
    onSilentCut: (reason) => cuts.push(reason),
  });
  recorder.setSoftSilence(opts.soft);
  recorder.setRelistenMode(Boolean(opts.relisten));
  const mediaRecorder = { state: 'recording', mimeType: 'audio/webm', onstop: null as null | (() => void), requestData() {}, stop() { this.state = 'inactive'; } };
  recorder.status = 'recording';
  recorder.startTime = Date.now() - opts.durationMs;
  recorder.interimText = '';
  recorder.hasDetectedSpeech = false;
  recorder.mediaRecorder = mediaRecorder;
  recorder.stream = { getTracks: () => [{ stop() {} }] };
  return { recorder, mediaRecorder, cuts, states };
}

describe('silence sans parole : jamais une erreur', () => {
  for (const [name, durationMs, reason] of [['silence long (8 s)', 8000, 'no_speech'], ['très court', 200, 'too_short']] as const) {
    test(`écoute à la demande, ${name} → retour au repos + onSilentCut`, async () => {
      const { recorder, mediaRecorder, cuts, states } = makeRecorder({ soft: true, durationMs });
      const pending = recorder.stop();
      mediaRecorder.onstop!();
      assert.equal(await pending, null);
      assert.deepEqual(cuts, [reason]);
      assert.equal(recorder.getState().status, 'idle');
      assert.equal(recorder.getState().errorMessage, null);
      assert.ok(!states.includes('error'));
    });
  }

  test('ancien comportement conservé quand le mode doux est coupé (autres écrans) : erreur « Aucune parole détectée »', async () => {
    const { recorder, mediaRecorder, cuts } = makeRecorder({ soft: false, durationMs: 8000 });
    const pending = recorder.stop();
    mediaRecorder.onstop!();
    await pending;
    assert.equal(cuts.length, 0);
    assert.equal(recorder.getState().status, 'error');
    assert.equal(recorder.getState().errorMessage, 'Aucune parole détectée');
  });

  test('mode ré-écoute : toujours silencieux', async () => {
    const { recorder, mediaRecorder, cuts } = makeRecorder({ soft: false, relisten: true, durationMs: 3000 });
    const pending = recorder.stop();
    mediaRecorder.onstop!();
    await pending;
    assert.deepEqual(cuts, ['no_speech']);
    assert.equal(recorder.getState().status, 'idle');
  });
});

describe('niveau du micro et détection de parole (cause racine de « Aucune parole détectée »)', () => {
  test('la boucle de niveau tourne même si elle est armée pendant « requesting » (avant le passage à « recording »)', async () => {
    // rAF de test : une « image » toutes les 10 ms.
    const g = globalThis as any;
    const saved = { raf: g.requestAnimationFrame, caf: g.cancelAnimationFrame, win: g.window };
    g.window = g.window ?? globalThis;
    g.requestAnimationFrame = (cb: () => void) => setTimeout(cb, 10) as unknown as number;
    g.cancelAnimationFrame = (id: number) => clearTimeout(id as unknown as NodeJS.Timeout);
    try {
      const recorder: any = new VoiceAudioRecorder({ onStateChange: () => {}, onTranscriptResult: () => {} });
      recorder.analyserNode = { frequencyBinCount: 8, getByteFrequencyData: (a: Uint8Array) => a.fill(200) };
      recorder.status = 'requesting'; // état réel de start() au moment où la boucle est armée
      recorder.startAudioLevelMeter();
      recorder.status = 'recording'; // start() passe à « recording » juste après
      await new Promise((r) => setTimeout(r, 60));
      assert.ok(recorder.getAudioLevel() > 0.5, 'le niveau suit le micro');
      assert.equal(recorder.hasDetectedSpeech, true, 'la VAD détecte la parole sans Web Speech');
      recorder.status = 'idle';
      await new Promise((r) => setTimeout(r, 30));
    } finally {
      g.requestAnimationFrame = saved.raf;
      g.cancelAnimationFrame = saved.caf;
      if (saved.win === undefined) delete g.window; else g.window = saved.win;
    }
  });
});
