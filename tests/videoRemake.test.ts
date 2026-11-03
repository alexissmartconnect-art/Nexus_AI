// « Recréer cette vidéo » : prompts issus des seuls faits observés, refus sinon.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRemakePrompts } from '../src/lib/videoRemake';

const grounded = {
  analysisMethod: 'multimodal_direct' as const,
  platformCategory: 'reels' as const,
  durationEstimated: '42 secondes',
  timelineBreakdown: [
    { timestamp: '00:00 - 00:03', phase: 'Hook', actionDescription: 'Gros plan sur une main qui dessine', spokenText: '', retentionSignal: 'high' as const, editingTip: '', cameraMove: 'zoom avant lent', onScreenText: 'Regarde ça', visualDescriptionEn: 'Close-up of a hand drawing' },
    { timestamp: '00:03 - 00:10', phase: 'Suite', actionDescription: 'Plan large de l’atelier', spokenText: '', retentionSignal: 'medium' as const, editingTip: '' },
    { timestamp: 'fin', phase: 'x', actionDescription: 'Sans horodatage', spokenText: '', retentionSignal: 'medium' as const, editingTip: '' },
  ],
  visualStyle: { lighting: 'Lumière naturelle de fenêtre', en: { lighting: 'Natural window light' } },
};

test('prompts FR + EN + par scène, uniquement à partir des faits', () => {
  const r = buildRemakePrompts(grounded);
  assert.equal(r.ok, true);
  if ('reason' in r) return;
  assert.equal(r.scenes.length, 2, 'la scène sans horodatage est écartée');
  assert.match(r.fr, /Vidéo verticale 9:16, durée 42 secondes/);
  assert.match(r.fr, /Lumière : Lumière naturelle de fenêtre/);
  assert.match(r.fr, /\[00:00 - 00:03\].*Caméra : zoom avant lent.*« Regarde ça »/);
  assert.match(r.en, /Lighting: Natural window light/);
  assert.match(r.en, /Close-up of a hand drawing/);
  // Aucun champ de style non observé n'apparaît.
  assert.doesNotMatch(r.fr, /Couleurs|Décor|Sujets/);
});

test('refus : contenu non récupéré ou aucune scène horodatée', () => {
  const meta = buildRemakePrompts({ ...grounded, analysisMethod: 'metadata_web_grounded' });
  assert.equal(meta.ok, false);
  const none = buildRemakePrompts({ analysisMethod: 'multimodal_direct', timelineBreakdown: [] });
  assert.equal(none.ok, false);
  assert.equal(buildRemakePrompts(null).ok, false);
});
