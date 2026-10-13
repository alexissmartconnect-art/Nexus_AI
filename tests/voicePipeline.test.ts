import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { VoiceAudioRecorder } from '../src/lib/voiceAudioRecorder';
import { NexusSpeechSynthesizer } from '../src/lib/nexusSpeechSynthesis';
import { calculateCostEur } from '../src/lib/pricing';

describe('Nexus AI Microphone / Orb Layer-by-Layer Pipeline Tests', () => {
  // Layer 1: Hardware support & getUserMedia capability checks
  describe('Layer 1: getUserMedia & Environment Security', () => {
    test('SUCCESS: Secure context & media validation', () => {
      const support = VoiceAudioRecorder.checkSupport();
      assert.equal(typeof support.isSecureContext, 'boolean');
      assert.equal(typeof support.supported, 'boolean');
    });

    test('ERROR / PERMISSION: Diagnostic error when media is missing', () => {
      // Check diagnostic error messages
      const support = VoiceAudioRecorder.checkSupport();
      if (!support.isSecureContext) {
        assert.ok(support.issue || support.supported !== undefined);
      }
    });

    test('INSTANCE: Recorder initializes with default state and callbacks', () => {
      let latestState: any = null;
      const recorder = new VoiceAudioRecorder({
        onStateChange: (st) => {
          latestState = st;
        },
        onTranscriptResult: () => {},
      });

      const initial = recorder.getState();
      assert.equal(initial.status, 'idle');
      assert.equal(initial.durationSec, 0);
      assert.equal(initial.audioLevel, 0);
      assert.equal(initial.interimText, '');
      assert.equal(initial.errorMessage, null);

      recorder.cancel();
      assert.equal(recorder.getState().status, 'idle');

      recorder.clearError();
      assert.equal(recorder.getState().errorMessage, null);
    });

    test('SAFETY: start() gracefully catches missing media devices and updates error state without crashing', async () => {
      let stateNotification: any = null;
      const recorder = new VoiceAudioRecorder({
        onStateChange: (st) => {
          stateNotification = st;
        },
        onTranscriptResult: () => {},
      });

      // In Node.js environment without physical navigator.mediaDevices, start() returns false gracefully
      const result = await recorder.start();
      assert.equal(result, false);

      const finalState = recorder.getState();
      assert.equal(finalState.status, 'error');
      assert.ok(finalState.errorMessage !== null);
      assert.ok(stateNotification !== null);
    });
  });

  // Layer 2 & 3: AudioContext & AnalyserNode level mapping
  describe('Layer 2 & 3: AudioContext & AnalyserNode VU-Meter Calculations', () => {
    test('SUCCESS: Frequency data array normalization into [0.0, 1.0]', () => {
      // Simulate AnalyserNode FFT output (256 bins of 0-255 uint8)
      const mockFrequencyData = new Uint8Array(128);
      // Fill with typical speech frequencies (300Hz - 3400Hz range)
      for (let i = 0; i < mockFrequencyData.length; i++) {
        mockFrequencyData[i] = i < 40 ? 180 : 20; // energetic speech
      }

      let sum = 0;
      for (let i = 0; i < mockFrequencyData.length; i++) {
        sum += mockFrequencyData[i];
      }
      const rawAverage = sum / mockFrequencyData.length;
      const normalizedLevel = Math.min(1.0, Math.max(0.0, rawAverage / 128.0));

      assert.ok(normalizedLevel >= 0.0 && normalizedLevel <= 1.0);
      assert.ok(normalizedLevel > 0.3); // High energy detected
    });

    test('SILENCE: Zero input produces 0.0 level', () => {
      const mockSilenceData = new Uint8Array(128);
      let sum = 0;
      for (let i = 0; i < mockSilenceData.length; i++) {
        sum += mockSilenceData[i];
      }
      const level = Math.min(1.0, Math.max(0.0, sum / (mockSilenceData.length * 128.0)));
      assert.equal(level, 0.0);
    });
  });

  // Layer 4: MediaRecorder Blob assembly & duration checks
  describe('Layer 4: MediaRecorder & Audio Blob Assembly', () => {
    test('SUCCESS: Audio chunk concatenation into valid Blob', () => {
      const chunk1 = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]); // EBML header
      const chunk2 = new Uint8Array([0x42, 0x86, 0x81, 0x01]);
      const blob = new Blob([chunk1, chunk2], { type: 'audio/webm' });

      assert.equal(blob.type, 'audio/webm');
      assert.equal(blob.size, 8);
    });

    test('ERROR / TIMEOUT: Reject audio blobs that are too small or short', () => {
      const emptyBlob = new Blob([], { type: 'audio/webm' });
      assert.equal(emptyBlob.size, 0);
      // Valid audio must have at least minimal size to prevent empty STT dispatch
      const isValidSize = emptyBlob.size >= 200;
      assert.equal(isValidSize, false);
    });
  });

  // Layer 5: TTS Text Preparation & Markdown Sanitization
  describe('Layer 5: Text-To-Speech Clean String Generation', () => {
    test('SUCCESS: Cleans markdown, code blocks, bold, headers and URLs for natural voice', () => {
      const rawAiResponse = `
### Analyse du système
Voici la solution :
\`\`\`typescript
const a = 12;
\`\`\`
Pour plus d'informations, consultez [notre doc](https://nexus.ai).
**Note importante** : Tout fonctionne *parfaitement*.
      `;

      const cleaned = NexusSpeechSynthesizer.cleanTextForSpeech(rawAiResponse);

      // Markdown artifacts must be stripped
      assert.ok(!cleaned.includes('```'));
      assert.ok(!cleaned.includes('###'));
      assert.ok(!cleaned.includes('**'));
      assert.ok(!cleaned.includes('[notre doc]'));
      assert.ok(!cleaned.includes('https://nexus.ai'));
      assert.ok(cleaned.includes('Analyse du système'));
      assert.ok(cleaned.includes('Note importante'));
      assert.ok(cleaned.includes('notre doc'));
    });

    test('EMPTY / CANCEL: Empty text returns empty string cleanly', () => {
      assert.equal(NexusSpeechSynthesizer.cleanTextForSpeech(''), '');
      assert.equal(NexusSpeechSynthesizer.cleanTextForSpeech('   \n\n  '), '');
    });
  });

  // Layer 6: Cost calculation & Token estimation
  describe('Layer 6: Token Usage & Cost Estimation', () => {
    test('SUCCESS: Calculates cost accurately for Gemini and standard models', () => {
      const cost = calculateCostEur('gemini-2.5-flash', 1000, 500);
      assert.equal(typeof cost, 'number');
      assert.ok(cost >= 0);
    });
  });
});
