import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { __resetLiveModelLabelsForTests, liveModelLabel, setLiveModelLabels, cleanLiveName } from '../src/lib/liveModelLabels';
import { applyLiveLabelsToModels, MASTER_MODELS_CATALOG } from '../src/lib/pricing';

describe('libellés depuis le catalogue live', () => {
  beforeEach(() => __resetLiveModelLabelsForTests());

  it('repli sur le libellé codé en dur sans catalogue', () => {
    assert.equal(liveModelLabel('openrouter/openai/gpt-5-nano', 'GPT-5 Nano'), 'GPT-5 Nano');
  });

  it('le nom publié remplace le libellé, préfixes de routage ignorés', () => {
    setLiveModelLabels([{ id: 'openrouter/openai/gpt-5-nano', name: 'OpenAI: GPT-5 Nano' }]);
    assert.equal(liveModelLabel('openai/gpt-5-nano', 'x'), 'GPT-5 Nano');
    assert.equal(liveModelLabel('openrouter/openai/gpt-5-nano', 'x'), 'GPT-5 Nano');
  });

  it("un nom égal à l'id n'écrase pas un vrai libellé", () => {
    setLiveModelLabels([{ id: 'groq/openai/gpt-oss-120b', name: 'Groq • openai/gpt-oss-120b' }]);
    assert.equal(liveModelLabel('groq/openai/gpt-oss-120b', 'GPT-OSS 120B'), 'GPT-OSS 120B');
  });

  it('nettoie les préfixes fournisseur', () => {
    assert.equal(cleanLiveName('Mistral • Codestral'), 'Codestral');
  });

  it('applique au catalogue maître', () => {
    const m = MASTER_MODELS_CATALOG.find((x) => x.id === 'openrouter/openai/gpt-5-nano');
    assert.ok(m);
    applyLiveLabelsToModels([{ id: 'openrouter/openai/gpt-5-nano', name: 'OpenAI: GPT-5 Nano (live)' }]);
    assert.equal(m.label, 'GPT-5 Nano (live)');
  });
});
