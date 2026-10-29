import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VIDEO_MODEL_LIMITS, clampShotCount, clampShotSeconds, getVideoModelLimits, videoModelLimitsLine } from '../src/lib/videoModelLimits';
import { generateCinematicPrompt, validateCinematicPrompt, validateCinematicStory, type CinematicLlm } from '../src/lib/cinematicVideoPrompt';

const shot = (n: number, sec: number, audio = true) =>
  `integrated_multimodal_description: [Shot ${n}] Plan large de ${sec} s, travelling lent sur une pêcheuse au port ; le plan se termine proprement.` +
  (audio ? `\noverall_soundscape: vagues, mouettes.\nnon_diegetic_music: violoncelle doux qui s'éteint.` : '');

describe('limites des modèles vidéo', () => {
  it('chaque modèle a source, date et bornes cohérentes', () => {
    const ids = new Set<string>();
    for (const m of VIDEO_MODEL_LIMITS) {
      assert.ok(!ids.has(m.id)); ids.add(m.id);
      assert.match(m.source, /^https:\/\//);
      assert.match(m.checkedAt, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(m.minShotSec > 0 && m.minShotSec < m.maxShotSec && m.maxShots >= 2);
      if (!m.audio) assert.equal(m.dialogue, false);
    }
    assert.equal(getVideoModelLimits('inconnu').id, 'ltx-2.3');
    assert.match(videoModelLimitsLine(getVideoModelLimits('veo-3.1')), /4–8 s\/plan/);
  });
  it('durée et nombre de plans bornés', () => {
    const veo = getVideoModelLimits('veo-3.1');
    assert.equal(clampShotSeconds(veo, 20), 8);
    assert.equal(clampShotSeconds(veo, 1), 4);
    assert.equal(clampShotCount(getVideoModelLimits('kling-4.0'), 10), 4);
    assert.equal(clampShotCount({ ...veo, maxShots: 20, maxStorySec: 20 }, 12), 5);
  });
  it('validateur : plan trop long refusé, histoire trop longue ou trop de plans refusée', () => {
    assert.ok(validateCinematicPrompt(shot(1, 8), 1, { maxShotSec: 8 }).ok);
    assert.match(validateCinematicPrompt(shot(1, 12), 1, { maxShotSec: 8 }).errors.join(), /trop long/);
    const story = [1, 2, 3].map((i) => shot(i, 8)).join('\n\n');
    assert.ok(validateCinematicStory(story, 2, { maxShotSec: 8, maxShots: 3 }).ok);
    assert.match(validateCinematicStory(story, 2, { maxShots: 2 }).errors.join(), /Trop de plans/);
    assert.match(validateCinematicStory(story, 2, { maxStorySec: 20 }).errors.join(), /trop longue/);
  });
  it('modèle muet : sections son/musique et dialogue retirés', async () => {
    assert.ok(validateCinematicPrompt(shot(1, 5, false), 1, { audio: false }).ok);
    assert.match(validateCinematicPrompt(shot(1, 5, true), 1, { audio: false }).errors.join(), /non autorisées/);
    let system = ''; let user = '';
    const llm: CinematicLlm = async (a) => { system = a.system; user = a.user; return shot(1, 6, false); };
    const r = await generateCinematicPrompt('pêcheuse', { llm, models: ['m'], dialogue: 'La mer reviendra', target: getVideoModelLimits('runway-gen-4.5') });
    assert.ok(r.check.ok);
    assert.doesNotMatch(system, /overall_soundscape|non_diegetic_music|<d>/);
    assert.match(system, /MUET/);
    assert.doesNotMatch(user, /La mer reviendra/);
  });
  it('limites injectées et nombre de plans borné dans la génération', async () => {
    let system = '';
    const llm: CinematicLlm = async (a) => { system = a.system; return [1, 2, 3, 4].map((i) => shot(i, 7)).join('\n\n'); };
    const r = await generateCinematicPrompt('idée', { llm, models: ['m'], mode: 'story', shots: 9, target: getVideoModelLimits('kling-4.0') });
    assert.match(system, /exactement 4/);
    assert.match(system, /entre 3 et 30 secondes/);
    assert.match(system, /overall_soundscape/);
    assert.ok(r.check.ok, r.check.errors.join());
  });
});
