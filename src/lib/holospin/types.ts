/** Types du studio HoloSpin 3D (hélices LED typiques et fonds d’écran pop-out). */
export type SupportKind = 'fan' | 'smartphone';
export type AspectRatio = '1:1' | '16:9' | '9:16' | '4:3';
export type PhoneAspect = '9:16' | '19.5:9' | '20:9';
export type EffectCategory = 'universal_pop' | 'screen_break' | 'interaction';
export type PresetCategory = 'automobile' | 'product' | 'scifi' | 'character' | 'logo' | 'luxury';
export type PopOutLevel = 'moderate' | 'strong' | 'extreme_burst';
export type WallpaperFit = 'cover_full' | 'popout_breach';
export type NotchType = 'Dynamic Island' | 'Pinhole Center' | 'Bezel' | 'Full Screen';

/** Profil type d’hélice : chiffres indicatifs, pas une fiche constructeur vérifiée. */
export interface HoloDeviceSpec {
  id: string;
  name: string;
  /** Libellé générique (jamais une marque présentée comme spéc officielle). */
  profileLabel: string;
  diameterCm: number;
  bladeCount: number;
  rpm: number;
  ledCount: number;
  pitchMm: number;
  brightnessLumens: number;
  targetResolution: string;
  aspectRatio: AspectRatio;
  framerate: number;
  fileFormat: string;
  formatNote: string;
  recommendedFov: string;
}

export interface SmartphoneSpec {
  id: string;
  name: string;
  category: 'apple' | 'samsung' | 'google' | 'universal';
  screenDiagonalInches: number;
  resolutionText: string;
  pixelWidth: number;
  pixelHeight: number;
  aspectRatio: PhoneAspect;
  /** Ratio demandé aux moteurs d’image / vidéo Nexus. */
  exportRatio: '9:16';
  screenType: string;
  depthEffectSupported: boolean;
  recommendedFov: string;
  notchType: NotchType;
}

export interface PopOutEffectSpec {
  id: string;
  category: EffectCategory;
  label: string;
  shortLabel: string;
  description: string;
  promptTemplate: (subject: string, hasRef: boolean) => string;
  depthFactor: number;
  motionNote: string;
}

export interface HoloPreset {
  id: string;
  name: string;
  category: PresetCategory;
  subject: string;
  geometry: string;
  effectId: string;
  motion: string;
  lightingId: string;
  engineId: string;
  cameraFov: string;
  popOutLevel: PopOutLevel;
  gesture: string;
  detailKeywords: string[];
}

export interface LightingPreset {
  id: string;
  label: string;
  text: string;
}

export interface CameraLens {
  id: string;
  label: string;
  text: string;
}

export interface RenderEngine {
  id: string;
  label: string;
  text: string;
}

export interface GestureChip {
  id: string;
  label: string;
  text: string;
}

export interface PromptFormalism {
  id: string;
  label: string;
  /** Identifiant pour `buildModelPrompt`, ou `standard` pour le prompt anglais brut. */
  modelFormatId: string | null;
}

export interface HoloPromptInput {
  subject: string;
  /** Modifications libres du sujet ou de la photo : vêtements, thème, posture, etc. */
  characterInstructions?: string;
  geometry: string;
  /** Version anglaise de la géométrie automatique ; absente en mode personnalisé. */
  geometryEnglish?: string;
  gesture: string;
  effectId: string;
  lightingId: string;
  lensId: string;
  engineId: string;
  support: SupportKind;
  deviceId: string;
  intensity: number;
  blackBackground: boolean;
  zeroShadow: boolean;
  hasReference: boolean;
  aspectRatio: AspectRatio | '9:16';
}

export interface HoloPromptBundle {
  displayFr: string;
  modelEn: string;
  formalisms: Record<string, string>;
}

export interface HoloLibraryEntry {
  id: string;
  type: 'image' | 'video';
  url: string;
  mimeType: 'image/png' | 'image/jpeg' | 'video/mp4';
  prompt: string;
  promptFr: string;
  subject: string;
  targetDevice: string;
  supportType: SupportKind;
  aspectRatio: string;
  createdAt: string;
  creditInfo?: string;
}

export interface ExportSpec {
  aspectRatio: AspectRatio | '9:16';
  width: number;
  height: number;
  mimeType: 'image/png' | 'video/mp4';
  filename: string;
  formatNote: string;
}
