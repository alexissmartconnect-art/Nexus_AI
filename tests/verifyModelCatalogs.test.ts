/** Le script d'audit des catalogues voit les modèles codés en dur de chaque fournisseur (sans réseau, sans clé). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hardcodedModels } from '../scripts/verify-model-catalogs';

describe('scripts/verify-model-catalogs', () => {
  it('liste les modèles codés en dur par fournisseur, sans doublon ni slug mal formé', () => {
    const h = hardcodedModels();
    for (const p of ['gemini', 'anthropic', 'openai', 'deepseek', 'mistral', 'groq', 'qwen', 'agnes', 'openrouter'] as const) {
      assert.ok(h[p].length > 0, p);
      assert.equal(new Set(h[p]).size, h[p].length, `doublons ${p}`);
    }
    assert.ok(h.groq.includes('openai/gpt-oss-120b'));
    assert.ok(h.openrouter.every((m) => m.includes('/')));
    assert.ok(!JSON.stringify(h).match(/sk-|AIza/), 'aucune clé');
  });
});
