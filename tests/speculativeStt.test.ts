import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SpeculativeTranscription, SPECULATIVE_STT_AFTER_MS, SPECULATIVE_STT_MAX_PER_RECORDING } from '../src/lib/speculativeStt';
import { VOICE_SILENCE_MS } from '../src/lib/voiceLatency';

const base = { hasSpeech: true, hasAudio: true };

describe('Transcription spéculative', () => {
  it('part avant la fin de la fenêtre de silence, jamais après la parole en cours', () => {
    assert.ok(SPECULATIVE_STT_AFTER_MS < VOICE_SILENCE_MS, 'doit précéder l\'envoi automatique');
    const s = new SpeculativeTranscription();
    assert.equal(s.shouldStart({ ...base, lastVoiceAt: 1000, now: 1000 + SPECULATIVE_STT_AFTER_MS - 1 }), false);
    assert.equal(s.shouldStart({ ...base, lastVoiceAt: 1000, now: 1000 + SPECULATIVE_STT_AFTER_MS }), true);
    assert.equal(s.shouldStart({ hasSpeech: false, hasAudio: true, lastVoiceAt: 0, now: 5000 }), false);
    assert.equal(s.shouldStart({ hasSpeech: true, hasAudio: false, lastVoiceAt: 1000, now: 5000 }), false);
  });
  it('un seul départ par silence', () => {
    const s = new SpeculativeTranscription();
    s.start(1000, async () => 'bonjour');
    assert.equal(s.shouldStart({ ...base, lastVoiceAt: 1000, now: 2000 }), false);
  });
  it('résultat repris seulement si la voix n\'est pas revenue ; sinon jeté', async () => {
    const s = new SpeculativeTranscription();
    s.start(1000, async () => 'bonjour');
    assert.equal(await s.take(1000), 'bonjour');
    assert.equal(s.take(1300), null, 'la voix a repris : résultat périmé');
  });
  it('reprise de parole puis nouvelle pause : une nouvelle transcription part', () => {
    const s = new SpeculativeTranscription();
    s.start(1000, async () => 'a');
    assert.equal(s.shouldStart({ ...base, lastVoiceAt: 2000, now: 2000 + SPECULATIVE_STT_AFTER_MS }), true);
  });
  it('plafond par enregistrement ; reset le remet à zéro', () => {
    const s = new SpeculativeTranscription();
    for (let i = 1; i <= SPECULATIVE_STT_MAX_PER_RECORDING; i++) s.start(i * 1000, async () => 'x');
    assert.equal(s.shouldStart({ ...base, lastVoiceAt: 99_000, now: 100_000 }), false);
    s.reset();
    assert.equal(s.shouldStart({ ...base, lastVoiceAt: 99_000, now: 100_000 }), true);
  });
  it('un échec spéculatif ne provoque aucune erreur non gérée', async () => {
    const s = new SpeculativeTranscription();
    s.start(1000, async () => { throw new Error('quota'); });
    await assert.rejects(s.take(1000)!);
  });
});
