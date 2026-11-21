import { buildModelPrompt, formatForCopy } from '../videoPromptFormats';
import {
  CAMERA_LENSES,
  EFFECT_CATEGORY_LABEL,
  HOLO_DEVICES,
  LIGHTING_PRESETS,
  POP_OUT_EFFECTS,
  PROMPT_FORMALISMS,
  RENDER_ENGINES,
  SMARTPHONE_DEVICES,
} from './constants';
import type { HoloPromptBundle, HoloPromptInput } from './types';

export function findFan(id: string) {
  return HOLO_DEVICES.find((d) => d.id === id) ?? HOLO_DEVICES[2];
}

export function findPhone(id: string) {
  return SMARTPHONE_DEVICES.find((d) => d.id === id) ?? SMARTPHONE_DEVICES[5];
}

export function findEffect(id: string) {
  return POP_OUT_EFFECTS.find((e) => e.id === id) ?? POP_OUT_EFFECTS[0];
}

export function findLens(id: string) {
  return CAMERA_LENSES.find((l) => l.id === id) ?? CAMERA_LENSES[0];
}

export function findLighting(id: string) {
  return LIGHTING_PRESETS.find((l) => l.id === id) ?? LIGHTING_PRESETS[0];
}

export function findEngine(id: string) {
  return RENDER_ENGINES.find((e) => e.id === id) ?? RENDER_ENGINES[0];
}

function clampIntensity(n: number): number {
  if (!Number.isFinite(n)) return 1.3;
  return Math.min(1.6, Math.max(1, n));
}

function deviceLine(input: HoloPromptInput): { fr: string; en: string; aspect: string } {
  if (input.support === 'fan') {
    const fan = findFan(input.deviceId);
    return {
      fr: `${fan.name} (profil type), ${fan.targetResolution}, ${fan.aspectRatio}, ${fan.framerate} fps`,
      en: `calibrated for a typical ${fan.diameterCm}cm holographic LED fan display (${fan.bladeCount} blades, ${fan.targetResolution}, ${fan.aspectRatio}, ${fan.framerate} fps). These figures are generic profile values, not a verified brand specification`,
      aspect: fan.aspectRatio,
    };
  }
  const phone = findPhone(input.deviceId);
  return {
    fr: `${phone.name}, ${phone.resolutionText}, export ${phone.exportRatio}`,
    en: `calibrated as a ${phone.exportRatio} cinematic lock-screen wallpaper for a ${phone.screenDiagonalInches}-inch ${phone.resolutionText} display with ${phone.notchType.toLowerCase()}`,
    aspect: phone.exportRatio,
  };
}

const DEFAULT_NEGATIVE =
  'background scenery, floor, ground plane, contact shadow, ambient fog, text, watermark, logo overlay, crowded background';

/** Construit le résumé FR (affichage) et le prompt EN (moteurs), plus les formalismes par moteur. */
export function buildHoloPrompt(input: HoloPromptInput): HoloPromptBundle {
  const subject = input.subject.trim() || 'the subject';
  const effect = findEffect(input.effectId);
  const lens = findLens(input.lensId);
  const lighting = findLighting(input.lightingId);
  const engine = findEngine(input.engineId);
  const intensity = clampIntensity(input.intensity);
  const device = deviceLine(input);
  const geometry = input.geometry.trim();
  const gesture = input.gesture.trim();

  const bgFr = [
    input.blackBackground ? 'fond noir #000000' : null,
    input.zeroShadow ? 'zéro ombre au sol' : null,
  ].filter(Boolean).join(', ') || 'fond libre';

  const displayFr = [
    `Sujet : ${subject}`,
    geometry ? `Pièces / géométrie : ${geometry}` : null,
    `Effet : ${effect.label} (${EFFECT_CATEGORY_LABEL[effect.category]})`,
    gesture ? `Geste / action : ${gesture}` : null,
    `Objectif : ${lens.label}`,
    `Éclairage : ${lighting.label}`,
    `Moteur 3D : ${engine.label}`,
    `Fond : ${bgFr}`,
    `Support : ${device.fr}`,
    `Intensité de jaillissement : ${intensity.toFixed(2).replace('.', ',')}×`,
    input.hasReference ? 'Photo de référence : oui, à respecter fidèlement' : 'Photo de référence : non',
  ].filter(Boolean).join('\n');

  const parts = [
    `3D holographic display ${input.support === 'fan' ? 'animation' : 'lock-screen wallpaper'}, featuring [${subject}]`,
    geometry ? `distinct geometry and parts: ${geometry}` : null,
    effect.promptTemplate(subject, input.hasReference),
    gesture ? `specific action or gesture: ${gesture}` : null,
    effect.motionNote,
    lens.text,
    lighting.text,
    engine.text,
    `pop-out intensity ${intensity.toFixed(2)}x`,
    input.blackBackground ? 'isolated on a pure pitch black background (#000000)' : null,
    input.zeroShadow ? 'zero background shadows, no floor contact shadow, no ground plane' : null,
    device.en,
  ].filter((p): p is string => !!p);

  const modelEn = parts.join(', ').replace(/\s+/g, ' ').trim();

  const formalisms: Record<string, string> = {};
  for (const form of PROMPT_FORMALISMS) {
    if (!form.modelFormatId) {
      formalisms[form.id] = modelEn;
      continue;
    }
    const result = buildModelPrompt(form.modelFormatId, {
      idea: modelEn,
      aspect: device.aspect,
      durationSec: 5,
      camera: effect.id === 'orbit_levitate' ? 'orbit' : 'push_in',
      motion: intensity >= 1.45 ? 'high' : intensity >= 1.25 ? 'medium' : 'low',
      lighting: lighting.text,
      style: engine.text,
      negative: DEFAULT_NEGATIVE,
      hasImage: input.hasReference,
      shotScale: 'medium close-up',
      audioBed: 'silent cinematic void, subtle glass contact if relevant, no music',
    });
    formalisms[form.id] = formatForCopy(result);
  }

  return { displayFr, modelEn, formalisms };
}

export function formalismText(bundle: HoloPromptBundle, formalismId: string): string {
  return bundle.formalisms[formalismId] ?? bundle.modelEn;
}
