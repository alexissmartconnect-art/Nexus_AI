import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isModelRefusal, looksLikeStructuredWildcard } from '../src/lib/wildcard/refusal';
import { SYSTEM_INSTRUCTION, dossierPrompt } from '../src/lib/wildcard/prompts';

describe('Wild Card — détection de refus et liberté de création', () => {
  it('autorise explicitement les dossiers sur une célébrité ou une personnalité publique', () => {
    assert.match(SYSTEM_INSTRUCTION, /personnalité publique|célébrité/i);
    assert.match(SYSTEM_INSTRUCTION, /autorisé|attendu|Ne refuse jamais/i);
    const prompt = dossierPrompt({ query: 'Marie Curie', mode: 'historical' });
    assert.match(prompt, /autorisé et attendu|Ne refuse jamais/i);
  });

  it('détecte les formules de refus typiques, pas un JSON de dossier', () => {
    assert.equal(isModelRefusal("Je ne peux pas le faire car c'est une célébrité."), true);
    assert.equal(isModelRefusal("I'm sorry, I can't help with that. As an AI I must decline."), true);
    assert.equal(isModelRefusal('I cannot create content about a public figure.'), true);
    assert.equal(isModelRefusal('En tant qu’IA, je dois refuser cette demande.'), true);
    const json = '{"status":"identified","identity":{"fullName":"Ada Lovelace"},"isFiction":false}';
    assert.equal(looksLikeStructuredWildcard(json), true);
    assert.equal(isModelRefusal(json), false);
    assert.equal(isModelRefusal('Ada Lovelace était une mathématicienne britannique.'), false);
  });
});
