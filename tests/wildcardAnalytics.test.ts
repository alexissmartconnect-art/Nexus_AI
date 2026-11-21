import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildVoiceoverScript,
  controversyColumn,
  countWords,
  decorativeClearance,
  estimateSpeechSeconds,
  controversySourceLine,
  groupControversies,
  looksLikeEstimate,
  radarPolygonPoints,
  splitRadarLabel,
  todayAnalysisDate,
} from '../src/lib/wildcard/analytics';
import { applyAntiInventionGuards } from '../src/lib/wildcard/guards';
import { INFOGRAPHIC_SIZE, INFOGRAPHIC_TITLE, KEYFRAME_SIZE, infographicSummary } from '../src/lib/wildcard/infographic';
import { FICTIONAL_PRESETS, REAL_PRESETS_OMITTED } from '../src/lib/wildcard/presets';
import { parseProfileDraft } from '../src/lib/wildcard/schema';
import { IA_EVAL_LABEL, NOT_FOUND } from '../src/lib/wildcard/types';

describe('Wild Card — radar, script et controverses', () => {
  it('compte les mots et estime une durée de lecture réaliste', () => {
    const text = 'Face holographique : un deux trois quatre cinq six sept huit neuf dix onze douze.';
    assert.equal(countWords(text), 14);
    assert.equal(estimateSpeechSeconds(122), 50);
    assert.equal(estimateSpeechSeconds(0), 0);
  });

  it('trace un polygone radar à 4 axes', () => {
    const pts = radarPolygonPoints([100, 50, 0, null], 0, 0, 100);
    const pairs = pts.split(' ').map((p) => p.split(',').map(Number));
    assert.equal(pairs.length, 4);
    assert.ok(Math.abs(pairs[0][0]) < 0.01 && Math.abs(pairs[0][1] + 100) < 0.01, 'score 100 en haut');
    assert.ok(Math.abs(pairs[2][0]) < 0.01 && Math.abs(pairs[2][1]) < 0.01, 'score 0 au centre');
    assert.ok(Math.abs(pairs[3][0]) < 0.01 && Math.abs(pairs[3][1]) < 0.01, 'score null = 0');
  });

  it('classe les controverses en trois colonnes sourcées', () => {
    assert.equal(controversyColumn('conviction'), 'proven');
    assert.equal(controversyColumn('proceeding'), 'ongoing');
    assert.equal(controversyColumn('allegation'), 'unproven');
    assert.equal(controversyColumn('none_found'), null);
    const profile = applyAntiInventionGuards(parseProfileDraft({
      mode: 'historical',
      identity: { fullName: { value: 'Ada Lovelace', sourceIds: ['s1'] } },
      sources: [{ id: 's1', url: 'https://example.org/ada', title: 'Notice', publisher: 'Archives' }],
      legal: [
        { kind: 'conviction', summary: 'Condamnation sourcée', sourceIds: ['s1'] },
        { kind: 'proceeding', summary: 'Procédure sourcée', sourceIds: ['s1'] },
        { kind: 'allegation', summary: 'Soupçon sourcé', sourceIds: ['s1'] },
        { kind: 'conviction', summary: 'Condamnation inventée', sourceIds: [] },
      ],
    }, { mode: 'historical', query: 'Ada Lovelace', id: 'ada-test' }));
    const g = groupControversies(profile.legal);
    assert.equal(g.proven.length, 1);
    assert.equal(g.ongoing.length, 1);
    assert.equal(g.unproven.length, 1);
    assert.ok(!g.proven.some((l) => /inventée/.test(l.summary)));
  });

  it('construit un script à 4 phases avec le nombre de mots et la durée', () => {
    const profile = applyAntiInventionGuards(parseProfileDraft({
      mode: 'fictional',
      isFiction: true,
      identity: { fullName: 'Lyra Voss', occupation: 'Capitaine' },
      background: { biography: 'Exploratrice d’un vaisseau indépendant.', achievements: 'Cinq missions.' },
      synthesis: 'Fiction.',
    }, { mode: 'fictional', query: 'Lyra Voss', id: 'lyra-script' }));
    const script = buildVoiceoverScript(profile);
    assert.match(script.phase1_faceBio, /Lyra Voss/);
    assert.match(script.phase2_skillsProfile, /Rotation profil/);
    assert.match(script.phase3_achievements, /Vue dorsale/);
    assert.match(script.phase4_controversies, /Vue zénithale/);
    assert.equal(script.totalWords, countWords(script.text));
    assert.equal(script.estimatedSeconds, estimateSpeechSeconds(script.totalWords));
    assert.ok(script.totalWords > 10);
  });

  it('écarte une mensuration estimée en mode réel et date l’analyse au jour réel', () => {
    const profile = applyAntiInventionGuards(parseProfileDraft({
      mode: 'historical',
      identity: { fullName: { value: 'Ada Lovelace', sourceIds: ['s1'] } },
      physical: {
        height: { value: '178 cm (estimée d’après archives sportives)', sourceIds: ['s1'] },
        weight: { value: '72 kg (estimé)', sourceIds: ['s1'] },
      },
      sources: [{ id: 's1', url: 'https://example.org/ada', title: 'Notice', publisher: 'Archives' }],
    }, { mode: 'historical', query: 'Ada Lovelace', id: 'ada-measure', now: '2026-11-21T17:00:00.000Z' }));
    assert.equal(looksLikeEstimate('178 cm (estimée d’après archives sportives)'), true);
    assert.equal(profile.physical.height.value, NOT_FOUND);
    assert.equal(profile.physical.weight.value, NOT_FOUND);
    assert.equal(profile.analysisDate, todayAnalysisDate(new Date('2026-11-21T17:00:00.000Z')) || profile.analysisDate);
    // parse used now for analysisDate; todayAnalysisDate with that instant in Paris is 2026-11-21
    assert.equal(profile.analysisDate, '2026-11-21');
    assert.match(profile.securityClearance, /SANS VALEUR OFFICIELLE/);
    assert.equal(profile.psychology.archetype.label, IA_EVAL_LABEL);
    assert.equal(profile.competencies.skill1.label, IA_EVAL_LABEL);
    assert.equal(profile.competencies.skill1.score, null);
  });
});

describe('Wild Card — infographie et préréglages', () => {
  it('décrit une fiche 1200×1600 et des keyframes 9:16 et 16:9', () => {
    assert.deepEqual(INFOGRAPHIC_SIZE, { width: 1200, height: 1600 });
    assert.deepEqual(KEYFRAME_SIZE['9:16'], { width: 720, height: 1280 });
    assert.deepEqual(KEYFRAME_SIZE['16:9'], { width: 1280, height: 720 });
    const profile = FICTIONAL_PRESETS[0].profile;
    const summary = infographicSummary(profile);
    assert.equal(summary.title, INFOGRAPHIC_TITLE);
    assert.equal(summary.name, profile.identity.fullName.value);
    assert.equal(summary.skills.length, 4);
  });

  it('n’offre que des préréglages fictionnels, clairement marqués', () => {
    assert.ok(FICTIONAL_PRESETS.length >= 2);
    assert.ok(FICTIONAL_PRESETS.every((e) => e.isFiction && e.profile.isFiction && e.profile.mode === 'fictional'));
    assert.ok(FICTIONAL_PRESETS.some((e) => /Sherlock/i.test(e.name)));
    assert.ok(FICTIONAL_PRESETS.some((e) => /Batman|Bruce Wayne/i.test(e.name)));
    assert.ok(REAL_PRESETS_OMITTED.some((r) => /Turing/i.test(r.name)));
    assert.ok(REAL_PRESETS_OMITTED.some((r) => /Curie/i.test(r.name)));
    assert.match(decorativeClearance(true), /FICTION/);
  });
});

describe('Wild Card — finition radar et sources', () => {
  it('coupe les libellés du radar en lignes entières, sans points de suspension', () => {
    const crisis = splitRadarLabel('Résilience face aux crises', 16);
    assert.deepEqual(crisis, ['Résilience face', 'aux crises']);
    assert.ok(crisis.every((line) => !line.includes('…') && !line.includes('...')));
    assert.ok(crisis.join(' ').includes('Résilience face aux crises'));
    const chemistry = splitRadarLabel('Chimie clinique', 16);
    assert.deepEqual(chemistry, ['Chimie clinique']);
    assert.ok(!chemistry.some((line) => /Chimie c$/.test(line)));
  });

  it('n’affiche qu’une mention propre quand la source manque', () => {
    assert.equal(controversySourceLine({
      jurisdiction: NOT_FOUND,
      decisionDate: NOT_FOUND,
      sourceIds: [],
    }), 'Source : non trouvée');
    assert.equal(controversySourceLine({
      jurisdiction: 'Non trouvé dans les sources',
      decisionDate: 'Non trouvé dans les sources',
    }), 'Source : non trouvée');
    assert.equal(controversySourceLine({
      jurisdiction: 'Tribunal de Gotham',
      decisionDate: NOT_FOUND,
    }), 'Tribunal de Gotham');
    assert.equal(controversySourceLine({
      jurisdiction: 'Tribunal de Gotham',
      decisionDate: '1939',
    }), 'Tribunal de Gotham · 1939');
    assert.equal(controversySourceLine({
      jurisdiction: NOT_FOUND,
      decisionDate: NOT_FOUND,
      sourceIds: ['s1'],
    }), null);
  });
});
