import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HOLO_PRESETS, POP_OUT_EFFECTS, PROMPT_FORMALISMS } from '../src/lib/holospin/constants';
import { buildHoloPrompt, formalismText } from '../src/lib/holospin/prompt';
import { automaticGeometry, EFFECT_PROFILES } from '../src/lib/holospin/effectProfiles';
import type { HoloPromptInput } from '../src/lib/holospin/types';

const base = (): HoloPromptInput => ({
  subject: 'compact crossover SUV',
  geometry: 'floating bonnet, grille and alloy wheels',
  gesture: 'Tape trois fois à la vitre',
  effectId: 'knocking_screen',
  lightingId: 'bright_studio_rim',
  lensId: '24mm',
  engineId: 'unreal',
  support: 'fan',
  deviceId: 'fan_65cm',
  intensity: 1.45,
  blackBackground: true,
  zeroShadow: true,
  hasReference: false,
  aspectRatio: '1:1',
});

describe('HoloSpin — génération de prompt', () => {
  it('écrit un résumé français et un prompt anglais calé sur le support', () => {
    const bundle = buildHoloPrompt(base());
    assert.match(bundle.displayFr, /Sujet : compact crossover SUV/);
    assert.match(bundle.displayFr, /Toc-toc sur plan invisible/);
    assert.match(bundle.displayFr, /Hélice 65 cm/);
    assert.match(bundle.displayFr, /1,45×/);
    assert.match(bundle.displayFr, /fond noir #000000/);
    assert.match(bundle.displayFr, /zéro ombre au sol/);
    assert.match(bundle.modelEn, /compact crossover SUV/);
    assert.match(bundle.modelEn, /#000000/);
    assert.match(bundle.modelEn, /no floor contact shadow/);
    assert.match(bundle.modelEn, /24mm/);
    assert.match(bundle.modelEn, /65cm/);
    assert.doesNotMatch(bundle.modelEn, /Peugeot|Porsche|Nike/i);
    assert.doesNotMatch(bundle.displayFr, /Peugeot|Porsche|Nike/i);
  });

  it('signale une photo de référence dans les deux langues', () => {
    const bundle = buildHoloPrompt({ ...base(), hasReference: true });
    assert.match(bundle.displayFr, /Photo de référence : oui/);
    assert.match(bundle.modelEn, /reference photograph/i);
  });

  it('applique les modifications de la photo avant et après optimisation sur les deux supports', () => {
    const changes = 'robe de mère Noël rouge, thème de Noël, bras ouverts';
    for (const support of ['fan', 'smartphone'] as const) {
      for (const optimized of [undefined, 'Optimized subject']) {
        const bundle = buildHoloPrompt({ ...base(), support, hasReference: true, characterInstructions: changes }, optimized);
        assert.ok(bundle.displayFr.includes(changes));
        assert.ok(bundle.modelEn.includes(changes));
        assert.match(bundle.modelEn, /preserve recognizable identity/);
        assert.doesNotMatch(bundle.modelEn, /faithfully match the provided reference photograph in appearance, colors and silhouette/);
        for (const form of PROMPT_FORMALISMS) assert.ok(formalismText(bundle, form.id).includes(changes), form.id);
      }
    }
    const plain = buildHoloPrompt({ ...base(), hasReference: true });
    assert.match(plain.modelEn, /faithfully match/);
  });

  it('expose un formalisme par moteur cible', () => {
    const bundle = buildHoloPrompt(base());
    for (const form of PROMPT_FORMALISMS) {
      const text = formalismText(bundle, form.id);
      assert.ok(text.length > 40, `formalisme vide : ${form.id}`);
      assert.match(text, /SUV|holographic|#000000/i);
    }
    assert.equal(formalismText(bundle, 'standard'), bundle.modelEn);
    assert.ok(bundle.formalisms['minimax-h3']);
    assert.ok(bundle.formalisms['ltx-2.5']);
    assert.ok(bundle.formalisms['wan-3.0']);
  });

  it('connaît les 8 effets et des préréglages sans marque', () => {
    assert.equal(POP_OUT_EFFECTS.length, 8);
    assert.ok(HOLO_PRESETS.length >= 8);
    const blob = JSON.stringify(HOLO_PRESETS);
    assert.doesNotMatch(blob, /Peugeot|Porsche|Nike/i);
  });

  it('Minimax H3 suit le formalisme Wan2GP (timecodes, Soundscape) ; LTX I2V ne redécrit pas le plan', () => {
    const t2v = buildHoloPrompt(base());
    const h3 = formalismText(t2v, 'minimax-h3');
    assert.match(h3, /Core Idea:/);
    assert.match(h3, /\[0s-\d+s\]/);
    assert.match(h3, /Overall Soundscape:/);
    assert.match(h3, /Non-Diegetic Music:/);
    const i2v = buildHoloPrompt({ ...base(), hasReference: true });
    const ltx = formalismText(i2v, 'ltx-2.5').split(/\n\nParamètres/)[0];
    assert.doesNotMatch(ltx, /\n/);
    assert.match(ltx, /as the subject comes to life/i);
    assert.doesNotMatch(ltx, /A medium close-up shot/);
  });
});


describe('HoloSpin — profils par support et effet', () => {
  it('définit une géométrie et une action LED pour chacun des effets', () => {
    assert.deepEqual(Object.keys(EFFECT_PROFILES).sort(), POP_OUT_EFFECTS.map((effect) => effect.id).sort());
    for (const effect of POP_OUT_EFFECTS) {
      const geometry = automaticGeometry(effect.id, 'fan');
      const fan = buildHoloPrompt({ ...base(), effectId: effect.id, gesture: '', geometry: geometry.fr, geometryEnglish: geometry.en });
      const phone = buildHoloPrompt({ ...base(), effectId: effect.id, support: 'smartphone', deviceId: 'phone_universal_9_16', gesture: '', geometry: automaticGeometry(effect.id, 'smartphone').fr });
      assert.match(fan.modelEn, /LED DISPLAY SOURCE CONTENT/);
      assert.match(fan.modelEn, /circular safe zone/);
      assert.match(fan.modelEn, /#000000/);
      assert.ok(fan.modelEn.includes(EFFECT_PROFILES[effect.id].fanAction));
      assert.match(phone.modelEn, /PHONE WALLPAPER OUTPUT/);
      assert.doesNotMatch(phone.modelEn, /LED DISPLAY SOURCE CONTENT/);
      assert.notEqual(geometry.fr, automaticGeometry(effect.id, 'smartphone').fr);
    }
    assert.match(automaticGeometry('extreme_burst', 'fan').fr, /Composants/);
    assert.match(automaticGeometry('orbit_levitate', 'fan').fr, /Sujet complet/);
  });
  it('garde les proportions mur et totem, noir obligatoire et consignes après optimisation dans tous les formalismes', () => {
    for (const [deviceId, ratio] of [['holo_wall_16_9', '16:9'], ['totem_9_16', '9:16']] as const) {
      const b = buildHoloPrompt({ ...base(), deviceId, aspectRatio: ratio, blackBackground: false, zeroShadow: false, gesture: '' }, 'Optimized subject');
      assert.match(b.displayFr, /fond noir #000000/);
      for (const form of PROMPT_FORMALISMS) {
        const text = formalismText(b, form.id);
        assert.match(text, /Optimized subject/);
        assert.ok(text.includes(`${ratio} rectangular canvas`));
        assert.doesNotMatch(text, /circular safe zone/);
      }
    }
  });
});
