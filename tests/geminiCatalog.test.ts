import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mapGeminiApiModel } from '../server/config/geminiCatalog';
import { normalizeLiveModelSpec } from '../src/lib/pricing';

describe('catalogue des modèles Gemini compatibles', () => {
  it('publie les modèles Google compatibles avec generateContent ou Interactions API', () => {
    const model = mapGeminiApiModel({
      name: 'models/gemini-4.2-flash-preview',
      displayName: 'Gemini 4.2 Flash Preview',
      description: 'Modèle texte de test',
      inputTokenLimit: 250_000,
      outputTokenLimit: 16_384,
      supportedGenerationMethods: ['countTokens', 'generateContent'],
    });

    assert.ok(model);
    assert.equal(model.id, 'gemini-4.2-flash-preview');
    assert.equal(model.label, 'Gemini 4.2 Flash Preview');
    assert.equal(model.provider, 'gemini');
    assert.deepEqual(model.caps, ['text']);
    assert.equal(model.contextWindowNum, 250_000);
    assert.equal(model.maxOutputTokens, 16_384);
    assert.equal(model.costStatus, 'unknown');
  });

  it('ignore les modèles sans méthode generateContent et les familles non prises en charge', () => {
    assert.equal(mapGeminiApiModel({
      name: 'models/gemini-embedding-001',
      supportedGenerationMethods: ['embedContent', 'countTokens'],
    }), null);
    assert.equal(mapGeminiApiModel({
      name: 'models/imagen-4.0-generate-001',
      supportedGenerationMethods: ['generateContent'],
    }), null);
    assert.equal(mapGeminiApiModel({
      name: 'models/gemini-3.1-flash-image',
      supportedActions: ['createInteraction'],
    }), null);
    assert.equal(mapGeminiApiModel({
      name: 'models/gemma-4-31b-it',
      supportedGenerationMethods: ['generateContent'],
    })?.provider, 'gemini');
    assert.equal(mapGeminiApiModel({
      name: 'models/gemini-3.8-flash',
      supportedActions: ['createInteraction'],
    })?.id, 'gemini-3.8-flash');
  });

  it('normalise les résultats live en modèle sélectionnable par le catalogue', () => {
    const model = normalizeLiveModelSpec({
      id: 'gemini-4.2-flash-preview',
      name: 'Gemini 4.2 Flash Preview',
      provider: 'gemini',
      capabilities: ['text'],
      maxTokens: 250_000,
      description: 'Modèle dynamique',
    });

    assert.ok(model);
    assert.equal(model.label, 'Gemini 4.2 Flash Preview');
    assert.deepEqual(model.caps, ['text']);
    assert.equal(model.contextWindowNum, 250_000);
    assert.equal(model.costStatus, 'unknown');
  });
});
