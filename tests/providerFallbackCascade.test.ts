import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createProviderKeyCollector } from '../server/ai/providerKeys';
import { transcribeAudioWithFallbacks } from '../server/ai/transcription';

const baseDeps = {
  resolveAccountKeys: async () => ({ groq: 'gsk_vault_groq_key_123456', gemini: 'AIzaSy-vault-gemini-key-1234567890' }),
  isAdminUser: () => false,
  allowServerFallback: false,
  isValidGeminiKey: (k?: string | null) => Boolean(k && k.trim().length >= 15 && !k.includes(' ')),
  env: { GEMINI_API_KEY: 'AIzaSy-server-gemini-key-123456789', GROQ_API_KEY: 'gsk_server_groq' } as NodeJS.ProcessEnv,
};

describe('Collecte des clés (analyseur vidéo + micro)', () => {
  test('les clés explicites du client gagnent sur le coffre, sans exception si Gemini absent', async () => {
    const collect = createProviderKeyCollector(baseDeps);
    const map = await collect(undefined, { groq: 'gsk_client_groq_key_999' });
    assert.equal(map.groq, 'gsk_client_groq_key_999');
    assert.equal(map.gemini, 'AIzaSy-vault-gemini-key-1234567890');
  });

  test('les clés serveur ne sont exposées qu’aux admins avec fallback activé', async () => {
    const noVault = { ...baseDeps, resolveAccountKeys: async () => ({}) };
    const asUser = await createProviderKeyCollector(noVault)(undefined);
    assert.equal(asUser.gemini, undefined);
    assert.equal(asUser.groq, undefined);

    const asAdmin = await createProviderKeyCollector({
      ...noVault,
      isAdminUser: () => true,
      allowServerFallback: true,
    })({ headers: {} } as never);
    assert.equal(asAdmin.gemini, 'AIzaSy-server-gemini-key-123456789');
    assert.equal(asAdmin.groq, 'gsk_server_groq');
  });

  test('une clé Gemini invalide est écartée (jamais envoyée à Google)', async () => {
    const collect = createProviderKeyCollector({ ...baseDeps, resolveAccountKeys: async () => ({}) });
    const map = await collect(undefined, { gemini: 'trop courte' });
    assert.equal(map.gemini, undefined);
  });
});

describe('Cascade de transcription micro', () => {
  test('sans aucune clé : 400 actionnable (dictée navigateur gratuite), aucune fausse transcription', async () => {
    const outcome = await transcribeAudioWithFallbacks({
      providerKeys: {},
      base64Data: Buffer.from('audio-de-test').toString('base64'),
      cleanMime: 'audio/webm',
    });
    assert.equal(outcome.status, 400);
    assert.equal(outcome.body.ok, false);
    assert.equal(outcome.body.code, 'MISSING_TRANSCRIPTION_KEY');
    assert.match(String(outcome.body.hint), /Chrome|Edge/);
  });
});
