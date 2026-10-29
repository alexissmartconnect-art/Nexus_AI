import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTtsPlaybackContext } from '../src/lib/voiceAudioCore';

test('le contexte de lecture TTS ne force pas de sampleRate (sinon grésillement entre les mots)', () => {
  const seen: unknown[] = [];
  class FakeCtx { constructor(o?: unknown) { seen.push(o); } }
  createTtsPlaybackContext(FakeCtx as any);
  assert.deepEqual(seen, [undefined]);
});

test('nexusSpeechSynthesis ne crée plus d’AudioContext à 24 kHz forcé', () => {
  const src = readFileSync(new URL('../src/lib/nexusSpeechSynthesis.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /new\s+AudioCtx\s*\(\s*\{\s*sampleRate/);
  assert.match(src, /createTtsPlaybackContext\(AudioCtx\)/);
});
