import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyProviderBillingError,
  isNonRetryableWithSameKey,
} from '../src/lib/providerBillingErrors';
import { buildProviderKeysMap, normalizeProviderId, isUsableApiKey } from '../src/lib/providerKeys';

describe('Erreurs de facturation fournisseur (402 prepayment Gemini)', () => {
  const RAW_GOOGLE_402 =
    '{"error":{"code":402,"message":"Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing. Learn more at https://ai.google.dev/gemini-api/docs/billing#prepay. ","status":"RESOURCE_EXHAUSTED"}}';

  test('le JSON brut Google 402 est traduit en message français actionnable (jamais affiché tel quel)', () => {
    const classified = classifyProviderBillingError(new Error(RAW_GOOGLE_402), 'gemini');
    assert.equal(classified.kind, 'billing_depleted');
    assert.equal(classified.code, 'GEMINI_BILLING_DEPLETED');
    assert.equal(classified.status, 402);
    assert.match(classified.message, /Crédits prépayés Gemini épuisés/);
    assert.doesNotMatch(classified.message, /prepayment credits are depleted/i);
    assert.match(classified.hint, /NOUVELLE clé API dans un NOUVEAU projet/);
    assert.equal(classified.actionUrl, 'https://aistudio.google.com/apikey');
    assert.equal(classified.fallbackToOtherProvider, true);
  });

  test('un 402 doit arrêter la cascade du même fournisseur (même clé = même échec)', () => {
    assert.equal(isNonRetryableWithSameKey(new Error(RAW_GOOGLE_402), 'gemini'), true);
    assert.equal(isNonRetryableWithSameKey(new Error('API key not valid. Please pass a valid API key.'), 'gemini'), true);
    assert.equal(isNonRetryableWithSameKey(new Error('socket hang up'), 'gemini'), false);
  });

  test('429 RESOURCE_EXHAUSTED hors facturation = quota, avec repli possible', () => {
    const err = new Error('{"error":{"code":429,"message":"Quota exceeded for metric","status":"RESOURCE_EXHAUSTED"}}');
    const classified = classifyProviderBillingError(err, 'gemini');
    assert.equal(classified.kind, 'rate_limit');
    assert.equal(classified.status, 429);
    assert.equal(classified.fallbackToOtherProvider, true);
  });

  test('clé invalide = 401 avec consigne Coffre API', () => {
    const classified = classifyProviderBillingError(new Error('Gemini a refusé la clé (HTTP 401).'), 'gemini');
    assert.equal(classified.kind, 'auth');
    assert.equal(classified.status, 401);
    assert.match(classified.hint, /Coffre API/);
  });

  test('clé manquante = 400 MISSING_API_KEY', () => {
    const classified = classifyProviderBillingError(
      new Error('Clé API Gemini manquante. Veuillez configurer votre clé API Gemini personnelle dans le Coffre d\'API.'),
      'gemini'
    );
    assert.equal(classified.kind, 'missing_key');
    assert.equal(classified.code, 'MISSING_API_KEY');
    assert.equal(classified.status, 400);
  });

  test('erreur inconnue : jamais de JSON brut renvoyé à l’utilisateur', () => {
    const classified = classifyProviderBillingError(new Error('{"error":{"code":500,"message":"internal boom"}}'), 'gemini');
    assert.equal(classified.kind, 'other');
    assert.doesNotMatch(classified.message, /^\{/);
  });
});

describe('Carte des clés fournisseurs (repli automatique)', () => {
  test('normalise les alias google/claude/dashscope et écarte les placeholders', () => {
    const map = buildProviderKeysMap([
      { id: 'k_gemini_server', provider: 'google', key: 'AIzaSy-une-cle-gemini-de-test-123456' },
      { id: 'k_groq', provider: 'groq', key: 'gsk_une_cle_groq_de_test' },
      { id: 'k_anthropic', provider: 'claude', key: 'Intégré au serveur' },
      { id: 'k_qwen', provider: 'dashscope', key: 'sk-qwen-test-key-123456' },
      { id: 'k_openrouter', provider: 'openrouter', key: '' },
    ]);
    assert.equal(map.gemini, 'AIzaSy-une-cle-gemini-de-test-123456');
    assert.equal(map.groq, 'gsk_une_cle_groq_de_test');
    assert.equal(map.anthropic, undefined);
    assert.equal(map.qwen, 'sk-qwen-test-key-123456');
    assert.equal(map.openrouter, undefined);
  });

  test('la première vraie clé gagne, un enregistrement vide ne l’écrase pas', () => {
    const map = buildProviderKeysMap([
      { provider: 'groq', key: '' },
      { provider: 'groq', key: 'gsk_deuxieme_cle_valide' },
      { provider: 'groq', key: 'gsk_troisieme' },
    ]);
    assert.equal(map.groq, 'gsk_deuxieme_cle_valide');
  });

  test('normalizeProviderId / isUsableApiKey', () => {
    assert.equal(normalizeProviderId('google'), 'gemini');
    assert.equal(normalizeProviderId('', 'k_mistral'), 'mistral');
    assert.equal(isUsableApiKey('court', 'gemini'), false);
    assert.equal(isUsableApiKey('une clef avec espaces 123456'), false);
    assert.equal(isUsableApiKey('sk-une-cle-valide-123456789', 'openai'), true);
  });
});
