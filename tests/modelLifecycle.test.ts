/**
 * Cycle de vie des modèles (vérifié sur les pages officielles Anthropic/Google le 25/10/2026).
 * Aucun modèle arrêté ne doit être envoyé à l'API. Aucun réseau.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANTHROPIC_DEFAULT_MODEL,
  anthropicRejectsSamplingParams,
  isRetiredAnthropicModel,
  resolveAnthropicModel,
} from '../src/lib/anthropicModels';
import { RETIRED_GEMINI_MODELS, VERIFIED_MODELS, getGeminiModelCascade, normalizeGeminiModel } from '../server/config/models';
import * as anthropic from '../server/ai/adapters/anthropic';
import { assessRequest } from '../server/ai/policy';

describe('Anthropic : modèles', () => {
  it('le défaut n’est pas un modèle arrêté', () => {
    assert.equal(isRetiredAnthropicModel(ANTHROPIC_DEFAULT_MODEL), false);
    assert.equal(resolveAnthropicModel(undefined), ANTHROPIC_DEFAULT_MODEL);
    assert.equal(resolveAnthropicModel(''), ANTHROPIC_DEFAULT_MODEL);
  });

  it('les anciens identifiants (3.x, 3.7, 4.0) sont redirigés vers un modèle vivant', () => {
    for (const m of ['claude-3-7-sonnet-20250219', 'claude-3-5-haiku-20241022', 'claude-3-5-sonnet-20241022', 'claude-3-opus-20240229', 'claude-sonnet-4-20250514', 'claude-opus-4-1-20250805', 'claude-2.1', 'claude-instant-1.2']) {
      assert.equal(isRetiredAnthropicModel(m), true, m);
      assert.equal(isRetiredAnthropicModel(resolveAnthropicModel(m)), false, `${m} -> ${resolveAnthropicModel(m)}`);
    }
  });

  it('un identifiant courant est transmis tel quel (jamais réécrit par une sous-chaîne « haiku »)', () => {
    assert.equal(resolveAnthropicModel('claude-haiku-4-5'), 'claude-haiku-4-5');
    assert.equal(resolveAnthropicModel('anthropic/claude-sonnet-4-6'), 'claude-sonnet-4-6');
  });

  it('l’adaptateur envoie le modèle résolu et omet temperature pour les modèles qui la refusent (400 sinon)', async () => {
    const bodies: any[] = [];
    const f = (async (_u: any, init: any) => {
      bodies.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ model: bodies.at(-1).model, content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;
    const ctx = { decision: assessRequest({ text: 'x', env: {} as NodeJS.ProcessEnv, allProviders: ['anthropic'] }), apiKey: 'k', fetchImpl: f, timeoutMs: 1000 };
    const base = { provider: 'anthropic' as const, messages: [{ role: 'user' as const, content: 'hi' }], temperature: 0.7 };

    await anthropic.run({ ...base, model: 'claude-3-7-sonnet-20250219' }, ctx);
    assert.equal(bodies[0].model, ANTHROPIC_DEFAULT_MODEL);
    assert.equal(anthropicRejectsSamplingParams(bodies[0].model), true);
    assert.equal('temperature' in bodies[0], false);

    await anthropic.run({ ...base, model: 'claude-haiku-4-5' }, ctx);
    assert.equal(bodies[1].temperature, 0.7);
  });
});

describe('Gemini : modèles arrêtés', () => {
  it('aucun modèle arrêté dans la cascade vérifiée ni dans les valeurs par défaut', () => {
    const all = Object.values(VERIFIED_MODELS.gemini).flatMap((v) => (Array.isArray(v) ? v : [v])).map(String);
    for (const m of all) assert.equal(RETIRED_GEMINI_MODELS[m], undefined, `${m} est arrêté`);
    assert.ok(!all.some((m) => m.startsWith('gemini-2.0')), 'plus de gemini-2.0-*');
  });

  it('un modèle arrêté demandé est redirigé, et la cascade ne le contient pas', () => {
    assert.equal(normalizeGeminiModel('gemini-2.0-flash'), VERIFIED_MODELS.gemini.flash);
    assert.equal(normalizeGeminiModel('gemini-2.0-flash-lite'), 'gemini-3.1-flash-lite');
    for (const req of ['gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-3-pro-preview']) {
      const c = getGeminiModelCascade(req);
      assert.ok(c.length >= 2);
      assert.ok(!c.some((m) => RETIRED_GEMINI_MODELS[m]), `${req} -> ${c.join(',')}`);
    }
  });
});
