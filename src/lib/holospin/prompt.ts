import { buildModelPrompt, formatForCopy } from '../videoPromptFormats';
import { effectProfile } from './effectProfiles';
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
      en: `source content for a typical ${fan.diameterCm}cm LED display (${fan.aspectRatio}); hardware details are target metadata, not objects to depict`,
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

/** Contraintes de composition appliquées aussi après optimisation IA et aux formalismes. */
export function supportConstraints(input: HoloPromptInput): string {
  if (input.support === 'smartphone') {
    return 'PHONE WALLPAPER OUTPUT: vertical 9:16 image or video filling the canvas, compose for a lock screen with clear space for the clock and interface; do not draw a phone mockup, hands holding a device, interface text or a border unless explicitly requested as the subject';
  }
  const fan = findFan(input.deviceId);
  const zone = fan.aspectRatio === '1:1'
    ? 'square 1:1 canvas, centered circular active display area; keep the entire subject and all visible fragments inside a circular safe zone with a clear margin, pure black corners and everything outside the circle'
    : `${fan.aspectRatio} rectangular canvas for a multi-fan wall or vertical display; center the complete subject with a clear margin inside the display area`;
  return `LED DISPLAY SOURCE CONTENT: ${zone}; pure black background #000000, isolated luminous subject with strong clear silhouette, no floor, shadow, scenery or haze; create depth only by perspective and lighting within the usable display area, never place content outside the physical display; do not render the display hardware, blades, hub, LEDs, bezel or frame unless part of the requested subject; no watermark or overlay text; not a photo of the display`;
}

export function enforceSupportConstraints(input: HoloPromptInput, prompt: string): string {
  return `${prompt.trim()}, ${supportConstraints(input)}`;
}

/** Construit le résumé FR (affichage) et le prompt EN (moteurs), plus les formalismes par moteur. */
export function buildHoloPrompt(input: HoloPromptInput, optimizedPrompt?: string): HoloPromptBundle {
  const subject = input.subject.trim() || 'the subject';
  const effect = findEffect(input.effectId);
  const lens = findLens(input.lensId);
  const lighting = findLighting(input.lightingId);
  const engine = findEngine(input.engineId);
  const intensity = clampIntensity(input.intensity);
  const device = deviceLine(input);
  const geometry = input.geometry.trim();
  const geometryEn = (input.geometryEnglish ?? input.geometry).trim();
  const gesture = input.gesture.trim();
  const modifications = input.characterInstructions?.trim() || '';
  const referenceInstruction = input.hasReference
    ? modifications
      ? 'use the attached reference as the starting subject, preserve recognizable identity and features except where the requested changes explicitly require a modification; apply all requested changes to clothing, theme, pose or appearance'
      : 'faithfully match the provided reference photograph in appearance, colors and silhouette'
    : '';
  const modificationInstruction = modifications ? `USER-REQUESTED SUBJECT CHANGES (take precedence over preserving the original appearance): ${modifications}` : '';

  const bgFr = [
    input.support === 'fan' || input.blackBackground ? 'fond noir #000000' : null,
    input.support === 'fan' || input.zeroShadow ? 'zéro ombre au sol' : null,
  ].filter(Boolean).join(', ') || 'fond libre';

  const displayFr = [
    `Sujet : ${subject}`,
    modifications ? `Modifications du personnage / sujet : ${modifications}` : null,
    geometry ? `Pièces / géométrie : ${geometry}` : null,
    `Effet : ${input.support === 'fan' ? effectProfile(effect.id).fanLabel : effect.label} (${EFFECT_CATEGORY_LABEL[effect.category]})`,
    gesture ? `Geste / action : ${gesture}` : null,
    `Objectif : ${lens.label}`,
    `Éclairage : ${lighting.label}`,
    `Moteur 3D : ${engine.label}`,
    `Fond : ${bgFr}`,
    `Support : ${device.fr}`,
    `Intensité de jaillissement : ${intensity.toFixed(2).replace('.', ',')}×`,
    input.hasReference ? (modifications ? 'Photo de référence : oui, conserver le sujet sauf modifications demandées' : 'Photo de référence : oui, à respecter fidèlement') : 'Photo de référence : non',
  ].filter(Boolean).join('\n');

  const parts = [
    input.support === 'fan' ? `isolated three-dimensional-looking subject [${subject}] for LED display content` : `three-dimensional-looking lock-screen wallpaper featuring [${subject}]`,
    geometryEn ? `geometry and details: ${geometryEn}` : null,
    input.support === 'fan' ? effectProfile(effect.id).fanAction : effect.promptTemplate(subject, input.hasReference && !modifications),
    referenceInstruction || null,
    modificationInstruction || null,
    gesture ? `specific action or gesture: ${gesture}` : null,
    input.support === 'smartphone' ? effect.motionNote : null,
    lens.text,
    lighting.text,
    engine.text,
    `pop-out intensity ${intensity.toFixed(2)}x`,
    input.support === 'fan' || input.blackBackground ? 'isolated on a pure pitch black background (#000000)' : null,
    input.support === 'fan' || input.zeroShadow ? 'zero background shadows, no floor contact shadow, no ground plane' : null,
    device.en,
  ].filter((p): p is string => !!p);

  // L'optimiseur peut omettre l'effet, la géométrie ou la référence : les réappliquer.
  const optimizedParts = [optimizedPrompt?.trim(), geometryEn ? `geometry and details: ${geometryEn}` : null,
    input.support === 'fan' ? effectProfile(effect.id).fanAction : effect.promptTemplate(subject, input.hasReference && !modifications),
    referenceInstruction || null,
    modificationInstruction || null,
    gesture ? `specific action or gesture: ${gesture}` : null].filter(Boolean).join(', ');
  const modelEn = enforceSupportConstraints(input, (optimizedPrompt?.trim() ? optimizedParts : parts.join(', ')).replace(/\s+/g, ' ').trim());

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
    formalisms[form.id] = `${formatForCopy(result)}${modificationInstruction ? `\n\n${modificationInstruction}` : ''}\n\n${supportConstraints(input)}`;
  }

  return { displayFr, modelEn, formalisms };
}

export function formalismText(bundle: HoloPromptBundle, formalismId: string): string {
  return bundle.formalisms[formalismId] ?? bundle.modelEn;
}
