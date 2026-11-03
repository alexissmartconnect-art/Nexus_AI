import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractGeminiTranscript, transcribeAudioWithFallbacks, GEMINI_STT_MODELS } from '../server/ai/transcription';
import { AiProviderError } from '../server/ai/types';

const base = { providerKeys: { gemini: 'g', groq: 'q' }, base64Data: 'QUJD', cleanMime: 'audio/webm' };

describe('STT : parsing et chaîne', () => {
  it('extrait le texte d\'une partie audioTranscription.text (gemini-3.5-transcribe), response.text vide', () => {
    const r = { text: '', candidates: [{ content: { parts: [{ audioTranscription: { text: ' bonjour le monde ' } }] } }] };
    assert.equal(extractGeminiTranscript(r), 'bonjour le monde');
    assert.equal(extractGeminiTranscript({ text: ' ok ' }), 'ok');
    assert.equal(extractGeminiTranscript({ candidates: [{ content: { parts: [{ text: 'a' }, { text: 'b' }] } }] }), 'a b');
    assert.equal(extractGeminiTranscript({}), '');
  });

  it('chaîne : gemini-3.5-flash-lite d\'abord, plus aucun modèle mort', () => {
    assert.equal(GEMINI_STT_MODELS[0], 'gemini-3.5-flash-lite');
    assert.ok(!GEMINI_STT_MODELS.some((m) => /3\.8-flash|3\.1-flash-lite|2\.[05]/.test(m)));
  });

  it('flash-lite répond : un seul appel', async () => {
    const seen: string[] = [];
    const out = await transcribeAudioWithFallbacks(base, { generate: async (m) => { seen.push(m); return { text: 'salut' }; } });
    assert.equal(out.status, 200);
    assert.deepEqual(out.body, { ok: true, text: 'salut', provider: 'gemini', model: 'gemini-3.5-flash-lite' });
    assert.deepEqual(seen, ['gemini-3.5-flash-lite']);
  });

  it('flash-lite 429 ⇒ gemini-3.5-transcribe, texte lu dans audioTranscription', async () => {
    const out = await transcribeAudioWithFallbacks(base, {
      generate: async (m) => {
        if (m === 'gemini-3.5-flash-lite') throw Object.assign(new Error('429 quota exceeded'), { status: 429 });
        return { text: '', candidates: [{ content: { parts: [{ audioTranscription: { text: 'texte transcrit' } }] } }] };
      },
    });
    assert.equal(out.body.text, 'texte transcrit');
    assert.equal(out.body.model, 'gemini-3.5-transcribe');
  });

  it('clé Groq présente ⇒ Groq whisper-large-v3-turbo EN PREMIER (latence), Gemini jamais appelé', async () => {
    const models: string[] = [];
    let geminiCalls = 0;
    const out = await transcribeAudioWithFallbacks(base, {
      generate: async () => { geminiCalls++; return { text: 'gemini' }; },
      whisper: async (o) => { models.push(o.model); return 'depuis groq'; },
    });
    assert.equal(out.body.provider, 'groq');
    assert.equal(out.body.text, 'depuis groq');
    assert.deepEqual(models, ['whisper-large-v3-turbo']);
    assert.equal(geminiCalls, 0);
    assert.equal(out.body.warning, undefined);
  });

  it('Groq en échec ⇒ repli Gemini', async () => {
    const out = await transcribeAudioWithFallbacks(base, {
      generate: async () => ({ candidates: [{ content: { parts: [{ text: 'via gemini' }] } }] }),
      whisper: async () => { throw new AiProviderError('groq', 'http', 'down', { status: 500 }); },
    });
    assert.equal(out.body.provider, 'gemini');
    assert.equal(out.body.text, 'via gemini');
  });

  it('un appel Gemini qui ne répond jamais est interrompu puis on bascule', async () => {
    const out = await transcribeAudioWithFallbacks(base, {
      timeoutMs: 40,
      generate: (_m, _p, _k, signal) => new Promise((_res, rej) => signal.addEventListener('abort', () => rej(new Error('abort')))),
      whisper: async () => 'groq après délai',
    });
    assert.equal(out.body.text, 'groq après délai');
  });

  it('tout échoue : erreur honnête, jamais de transcription simulée', async () => {
    const out = await transcribeAudioWithFallbacks(base, {
      generate: async () => { throw new Error('503'); },
      whisper: async () => { throw new AiProviderError('groq', 'http', 'down', { status: 500 }); },
    });
    assert.equal(out.body.ok, false);
    assert.ok(out.status >= 400);
    assert.equal(out.body.text, undefined);
  });

  it('aucune clé : 400 MISSING_TRANSCRIPTION_KEY', async () => {
    const out = await transcribeAudioWithFallbacks({ ...base, providerKeys: {} });
    assert.equal(out.status, 400);
    assert.equal(out.body.code, 'MISSING_TRANSCRIPTION_KEY');
  });
});
