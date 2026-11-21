import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyAntiInventionGuards, MEDICAL_DIAGNOSIS_RE } from '../src/lib/wildcard/guards';
import { parseProfileDraft } from '../src/lib/wildcard/schema';
import { LEGAL_NONE_FOUND_NOTE, NOT_FOUND, type WildCardProfile } from '../src/lib/wildcard/types';

function draft(raw: Record<string, unknown>, mode: 'real' | 'historical' | 'fictional' = 'real'): WildCardProfile {
  return parseProfileDraft(raw, { mode, query: 'Test Personne', now: '2026-11-21T10:00:00.000Z' });
}

describe('Wild Card — garde anti-invention', () => {
  it('retire un fait réel non sourcé et affiche « Non trouvé dans les sources »', () => {
    const guarded = applyAntiInventionGuards(draft({
      mode: 'real',
      identity: { fullName: 'Test Personne', occupation: { value: 'Espion spatial', sourceIds: [] } },
    }));
    assert.equal(guarded.identity.occupation.value, NOT_FOUND);
    assert.ok(guarded.missingFields.some((f) => f.includes('occupation')));
  });

  it('conserve un fait réel quand la source existe', () => {
    const guarded = applyAntiInventionGuards(draft({
      mode: 'real',
      identity: { fullName: { value: 'Ada Lovelace', sourceIds: ['s1'] }, occupation: { value: 'Mathématicienne', sourceIds: ['s1'] } },
      sources: [{ id: 's1', url: 'https://example.org/ada', title: 'Notice', publisher: 'Archives' }],
    }));
    assert.equal(guarded.identity.occupation.value, 'Mathématicienne');
    assert.deepEqual(guarded.identity.occupation.sourceIds, ['s1']);
  });

  it('supprime une condamnation sans source et pose none_found', () => {
    const guarded = applyAntiInventionGuards(draft({
      mode: 'real',
      identity: { fullName: 'Test Personne' },
      legal: [{ kind: 'conviction', summary: 'Condamné à 10 ans', sourceIds: [] }],
    }));
    assert.equal(guarded.legal.length, 1);
    assert.equal(guarded.legal[0].kind, 'none_found');
    assert.match(guarded.legal[0].summary, /absence/);
    assert.ok(guarded.legalDisclaimer.length > 20);
  });

  it('laisse un historique fictionnel, clairement marqué', () => {
    const guarded = applyAntiInventionGuards(draft({
      mode: 'fictional',
      isFiction: true,
      identity: { fullName: 'Lyra Voss' },
      legal: [{ kind: 'conviction', summary: 'Procès galactique inventé', sourceIds: [] }],
    }, 'fictional'));
    assert.equal(guarded.isFiction, true);
    assert.equal(guarded.legal[0].kind, 'conviction');
    assert.match(guarded.legal[0].summary, /\[Fiction\]/);
    assert.match(guarded.legalDisclaimer, /fiction/i);
  });

  it('écarte un diagnostic médical ou psychologique non sourcé', () => {
    assert.ok(MEDICAL_DIAGNOSIS_RE.test('profil bipolaire sévère'));
    const guarded = applyAntiInventionGuards(draft({
      mode: 'historical',
      personality: { dominantTraits: ['détermination'], weaknesses: ['profil bipolaire sévère'] },
    }, 'historical'));
    assert.ok(!guarded.personality.weaknesses.some((w) => /bipolaire/i.test(w)));
    assert.ok(guarded.personality.caveats.some((c) => /psychologique|médicale/i.test(c)));
  });

  it('rappelle que l’absence de preuve n’est pas une preuve d’absence', () => {
    const guarded = applyAntiInventionGuards(draft({ mode: 'real', identity: { fullName: 'Test' }, legal: [] }));
    assert.equal(guarded.legal[0].kind, 'none_found');
    assert.equal(guarded.legal[0].summary, LEGAL_NONE_FOUND_NOTE);
  });
});
