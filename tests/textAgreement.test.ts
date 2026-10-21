import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { estimateLexicalAgreement } from '../src/lib/textAgreement';

describe('estimateLexicalAgreement — indicateur lexical, pas une confiance factuelle', () => {
  it('retourne null sans au moins deux réponses', () => {
    assert.equal(estimateLexicalAgreement([]), null);
    assert.equal(estimateLexicalAgreement(['Une réponse']), null);
  });

  it('retourne 100 pour deux réponses ayant le même vocabulaire utile', () => {
    assert.equal(
      estimateLexicalAgreement([
        'Le cache Redis réduit la latence de cette application.',
        'Cette application réduit la latence avec Redis et son cache.',
      ]),
      100
    );
  });

  it('mesure le chevauchement lexical sans le confondre avec une probabilité', () => {
    const score = estimateLexicalAgreement([
      'Le cache Redis réduit la latence de cette application.',
      'La base PostgreSQL conserve les transactions financières.',
    ]);
    assert.equal(score, 0);
  });

  it('ne pénalise pas les accents et la casse', () => {
    assert.equal(
      estimateLexicalAgreement([
        'Les données dépendent de la sécurité du chiffrement local.',
        'CHIFFREMENT local, sécurité des données dépendent.'
      ]),
      100
    );
  });
});
