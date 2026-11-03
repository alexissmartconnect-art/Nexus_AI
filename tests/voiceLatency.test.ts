import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  pickVoiceModel, isFastVoiceModel, buildVoiceSystemPrompt, trimVoiceHistory, readVoiceModelPreference,
  VOICE_FAST_GEMINI_MODEL, VOICE_FAST_GROQ_MODEL, VOICE_FAST_OPENROUTER_MODEL, VOICE_BREVITY_INSTRUCTION,
  VOICE_MAX_OUTPUT_TOKENS, VOICE_FIRST_BYTE_TIMEOUT_MS, VOICE_SILENCE_MS,
} from '../src/lib/voiceLatency';

const keys = (g: boolean, q: boolean, o: boolean) => ({ hasGoogleKey: g, hasGroqKey: q, hasOpenRouterKey: o });

describe('voice model selection', () => {
  test('heavy / reasoning models are not "fast"', () => {
    for (const m of ['gemini-3.1-pro', 'claude-opus-4', 'o3-mini-high-thinking', 'deepseek-r1', 'groq/openai/gpt-oss-120b', 'gpt-5']) {
      assert.equal(isFastVoiceModel(m), false, m);
    }
  });

  test('flash / lite / mini / free models are "fast"', () => {
    for (const m of ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gpt-4o-mini', 'groq/openai/gpt-oss-20b', 'openrouter/free', 'claude-haiku-4']) {
      assert.equal(isFastVoiceModel(m), true, m);
    }
    assert.equal(isFastVoiceModel(''), false);
  });

  test('explicit voice-compatible preference wins', () => {
    assert.equal(pickVoiceModel({ selectedModel: 'gemini-3.1-pro', voiceModelPreference: 'my/model-flash', ...keys(true, true, true) }), 'my/model-flash');
  });

  test('already-fast selected model is kept', () => {
    assert.equal(pickVoiceModel({ selectedModel: 'gemini-3.5-flash', ...keys(true, false, true) }), 'gemini-3.5-flash');
  });

  test('Groq key wins for voice (fastest measured), even over an already-fast or Mistral model', () => {
    assert.equal(pickVoiceModel({ selectedModel: 'gemini-3.5-flash', ...keys(true, true, true) }), VOICE_FAST_GROQ_MODEL);
    assert.equal(pickVoiceModel({ selectedModel: 'mistral/mistral-small-latest', ...keys(false, true, false) }), VOICE_FAST_GROQ_MODEL);
    assert.equal(pickVoiceModel({ selectedModel: 'mistral/mistral-small-latest', voiceModelPreference: 'mistral/mistral-small-latest', ...keys(false, true, false) }), VOICE_FAST_GROQ_MODEL);
  });

  test('Mistral free tier is never kept for voice when a faster key exists', () => {
    assert.equal(pickVoiceModel({ selectedModel: 'mistral/ministral-8b-latest', ...keys(true, false, false) }), VOICE_FAST_GEMINI_MODEL);
  });

  test('heavy model is replaced by the fastest free model that has a key (Groq > Gemini > OpenRouter)', () => {
    assert.equal(pickVoiceModel({ selectedModel: 'gemini-3.1-pro', ...keys(true, true, true) }), VOICE_FAST_GROQ_MODEL);
    assert.equal(pickVoiceModel({ selectedModel: 'gemini-3.1-pro', ...keys(true, false, true) }), VOICE_FAST_GEMINI_MODEL);
    assert.equal(pickVoiceModel({ selectedModel: 'gemini-3.1-pro', ...keys(false, true, true) }), VOICE_FAST_GROQ_MODEL);
    assert.equal(pickVoiceModel({ selectedModel: 'gemini-3.1-pro', ...keys(false, false, true) }), VOICE_FAST_OPENROUTER_MODEL);
  });

  test('no client keys (server-side keys): keep selected model, or fall back to free router', () => {
    assert.equal(pickVoiceModel({ selectedModel: 'gemini-3.1-pro', ...keys(false, false, false) }), 'gemini-3.1-pro');
    assert.equal(pickVoiceModel({ selectedModel: '', ...keys(false, false, false) }), VOICE_FAST_OPENROUTER_MODEL);
  });

  test('blank preference is ignored', () => {
    assert.equal(pickVoiceModel({ selectedModel: 'gemini-3.5-flash', voiceModelPreference: '  ', ...keys(true, false, false) }), 'gemini-3.5-flash');
  });

  test('readVoiceModelPreference is safe without localStorage', () => {
    assert.equal(readVoiceModelPreference(), null);
  });
});

describe('voice prompt / budgets', () => {
  test('brevity instruction appended once (idempotent)', () => {
    const once = buildVoiceSystemPrompt('Tu es NEXUS.');
    assert.ok(once.startsWith('Tu es NEXUS.'));
    assert.ok(once.includes(VOICE_BREVITY_INSTRUCTION));
    assert.equal(buildVoiceSystemPrompt(once), once);
    assert.equal(buildVoiceSystemPrompt(undefined), VOICE_BREVITY_INSTRUCTION);
  });

  test('history is trimmed to the most recent messages', () => {
    const msgs = Array.from({ length: 25 }, (_, i) => i);
    const t = trimVoiceHistory(msgs);
    assert.equal(t.length, 10);
    assert.equal(t[9], 24);
    assert.deepEqual(trimVoiceHistory([1, 2]), [1, 2]);
  });

  test('budgets are tight but sane', () => {
    assert.ok(VOICE_MAX_OUTPUT_TOKENS >= 200 && VOICE_MAX_OUTPUT_TOKENS <= 600);
    assert.ok(VOICE_FIRST_BYTE_TIMEOUT_MS <= 15_000);
    assert.ok(VOICE_SILENCE_MS >= 500 && VOICE_SILENCE_MS <= 900, 'recorder clamps below 500 ms');
  });
});

describe('wiring (source-level guards)', () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

  test('Groq gpt-oss gets reasoning_effort=low only when an output cap is set', () => {
    const src = read('server/ai/adapters/openaiCompat.ts');
    assert.match(src, /provider === 'groq' && req\.maxOutputTokens !== undefined && \/gpt-oss\/i\.test\(req\.model\)\) body\.reasoning_effort = 'low'/);
  });

  test('both orb screens use the fast voice model, brevity prompt, token cap and dispose the synth', () => {
    for (const f of ['src/components/NexusVoiceOrbScreen.tsx', 'src/components/NexusOrbHomeView.tsx']) {
      const src = read(f);
      assert.match(src, /pickVoiceModel\(/, f);
      assert.match(src, /buildVoiceSystemPrompt\(/, f);
      assert.match(src, /maxOutputTokens: VOICE_MAX_OUTPUT_TOKENS/, f);
      assert.match(src, /synth\.dispose\(\)/, f);
    }
  });

  test('Live client labels mic audio with the true rate and never sends raw 44.1/48 kHz as 16 kHz', () => {
    const src = read('src/lib/liveApiClient.ts');
    assert.match(src, /micOutputRate\(/);
    assert.match(src, /downsampleTo16k\(/);
  });

  test('server relays every Live audio part, not only parts[0]', () => {
    const src = read('server.ts');
    assert.doesNotMatch(src, /modelTurn\?\.parts\?\.\[0\]/);
  });
});

import { isVoiceCompatibleModel, isVoiceCompatibleModelId, listVoiceModels } from '../src/lib/voiceLatency';
import { MASTER_MODELS_CATALOG } from '../src/lib/pricing';

describe('modèles compatibles voix (ORB)', () => {
  test('garde Groq gpt-oss 20b/120b et Flash-Lite, exclut Mistral, gros modèles et image', () => {
    assert.ok(isVoiceCompatibleModelId('groq/openai/gpt-oss-20b'));
    assert.ok(isVoiceCompatibleModelId('groq/openai/gpt-oss-120b'));
    assert.ok(isVoiceCompatibleModelId('gemini-3.5-flash-lite'));
    assert.ok(!isVoiceCompatibleModelId('mistral/ministral-8b-latest'));
    assert.ok(!isVoiceCompatibleModelId('gemini-3.1-pro-preview'));
    assert.ok(!isVoiceCompatibleModelId('gemini-2.5-flash-image'));
  });
  test('liste du catalogue : gratuits en tête, aucun Mistral ni payant', () => {
    const list = listVoiceModels(MASTER_MODELS_CATALOG);
    const ids = list.map((m) => m.id);
    assert.ok(ids.includes('groq/openai/gpt-oss-20b') && ids.includes('groq/openai/gpt-oss-120b') && ids.includes('gemini-3.5-flash-lite'));
    assert.ok(!ids.some((id) => id.startsWith('mistral/')));
    assert.ok(!list.some((m) => m.cost === 'paid'));
    assert.equal(list[0].cost, 'free');
    assert.ok(!isVoiceCompatibleModel({ id: 'x/sonnet', provider: 'openrouter', caps: ['text', 'fast'], cost: 'paid' }));
  });
  test('préférence incompatible → meilleur modèle compatible', () => {
    assert.equal(pickVoiceModel({ selectedModel: 'gemini-3.1-pro-preview', voiceModelPreference: 'mistral/mistral-large-latest', hasGoogleKey: true, hasGroqKey: false, hasOpenRouterKey: false }), VOICE_FAST_GEMINI_MODEL);
    assert.equal(pickVoiceModel({ selectedModel: 'x', voiceModelPreference: 'groq/openai/gpt-oss-120b', hasGoogleKey: true, hasGroqKey: true, hasOpenRouterKey: false }), 'groq/openai/gpt-oss-120b');
  });
});
