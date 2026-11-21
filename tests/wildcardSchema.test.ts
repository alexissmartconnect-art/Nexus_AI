import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extractJsonObject, parseCandidates, parseProfileDraft } from '../src/lib/wildcard/schema';
import { NOT_FOUND } from '../src/lib/wildcard/types';

describe('Wild Card — schéma JSON', () => {
  it('extrait un objet JSON même entouré de markdown', () => {
    const raw = 'Voici le dossier :\n```json\n{"mode":"fictional","identity":{"fullName":"Lyra Voss"}}\n```\nfin';
    const obj = extractJsonObject(raw) as { identity: { fullName: string } };
    assert.equal(obj.identity.fullName, 'Lyra Voss');
  });

  it('refuse une réponse sans JSON', () => {
    assert.throws(() => extractJsonObject('pas de dossier ici'), /JSON/);
  });

  it('normalise un profil partiel avec les champs manquants explicites', () => {
    const profile = parseProfileDraft(
      { mode: 'historical', identity: { fullName: 'Ada Lovelace' }, statistics: [] },
      { mode: 'historical', query: 'Ada Lovelace', now: '2026-11-21T00:00:00.000Z' },
    );
    assert.equal(profile.identity.fullName.value, 'Ada Lovelace');
    assert.equal(profile.identity.nationality.value, NOT_FOUND);
    assert.equal(profile.background.biography.value, NOT_FOUND);
    assert.equal(profile.statistics.length, 8);
    assert.equal(profile.statistics[0].score, null);
    assert.equal(profile.mode, 'historical');
    assert.equal(profile.isFiction, false);
  });

  it('lit une liste de candidats ambigus', () => {
    const list = parseCandidates({
      status: 'ambiguous',
      candidates: [
        { id: 'c1', fullName: 'Jean Dupont', occupation: 'maire', lifespan: '1920-1990' },
        { fullName: 'Jean Dupont', disambiguation: 'le peintre' },
      ],
    });
    assert.equal(list.length, 2);
    assert.equal(list[0].fullName, 'Jean Dupont');
    assert.ok(list[1].id);
  });
});
