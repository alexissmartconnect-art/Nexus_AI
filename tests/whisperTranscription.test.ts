import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { transcribeWithWhisperCompatible, extensionForAudioMime } from '../server/ai/whisper';
import { AiProviderError } from '../server/ai/types';

describe('Transcription Whisper (repli micro quand Gemini est en 402)', () => {
  test('extension d’après le type MIME (paramètres codecs ignorés)', () => {
    assert.equal(extensionForAudioMime('audio/webm;codecs=opus'), 'webm');
    assert.equal(extensionForAudioMime('audio/mp4'), 'mp4');
    assert.equal(extensionForAudioMime('audio/mpeg'), 'mp3');
    assert.equal(extensionForAudioMime(''), 'webm');
  });

  test('envoie un multipart file+model et renvoie le texte transcrit', async () => {
    let seenUrl = '';
    let seenAuth = '';
    let seenForm: FormData | null = null;
    const fakeFetch = (async (url: string, init: any) => {
      seenUrl = url;
      seenAuth = init.headers.Authorization;
      seenForm = init.body as FormData;
      return new Response(JSON.stringify({ text: '  Bonjour le micro  ' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    const text = await transcribeWithWhisperCompatible({
      provider: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      apiKey: 'gsk_test',
      model: 'whisper-large-v3-turbo',
      audio: Buffer.from([1, 2, 3, 4]),
      mimeType: 'audio/webm;codecs=opus',
      fetchImpl: fakeFetch,
    });

    assert.equal(text, 'Bonjour le micro');
    assert.equal(seenUrl, 'https://api.groq.com/openai/v1/audio/transcriptions');
    assert.equal(seenAuth, 'Bearer gsk_test');
    assert.ok(seenForm);
    assert.equal((seenForm as unknown as FormData).get('model'), 'whisper-large-v3-turbo');
    const file = (seenForm as unknown as FormData).get('file') as File;
    assert.equal(file.name, 'audio.webm');
  });

  test('401 = AiProviderError auth (l’appelant peut basculer), jamais de fausse transcription', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ error: { message: 'Invalid API Key' } }), { status: 401 })) as unknown as typeof fetch;

    await assert.rejects(
      () =>
        transcribeWithWhisperCompatible({
          provider: 'groq',
          baseUrl: 'https://api.groq.com/openai/v1',
          apiKey: 'gsk_invalide',
          model: 'whisper-large-v3-turbo',
          audio: Buffer.from([1]),
          mimeType: 'audio/webm',
          fetchImpl: fakeFetch,
        }),
      (err: unknown) => err instanceof AiProviderError && err.kind === 'auth' && err.status === 401
    );
  });

  test('réponse non JSON = erreur explicite', async () => {
    const fakeFetch = (async () => new Response('<html>oops</html>', { status: 200 })) as unknown as typeof fetch;
    await assert.rejects(
      () =>
        transcribeWithWhisperCompatible({
          provider: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'sk_test',
          model: 'whisper-1',
          audio: Buffer.from([1]),
          mimeType: 'audio/mp4',
          fetchImpl: fakeFetch,
        }),
      (err: unknown) => err instanceof AiProviderError && err.kind === 'http'
    );
  });
});
