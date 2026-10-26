/**
 * Images des présentations : quelles slides sont illustrées, prompt final cohérent avec le thème,
 * et analyse de la saisie utilisateur (un seul champ : sujet ou texte collé).
 */
import type { DeckSlide, LayoutId, ThemeId } from './types';
import { clip } from './text';

/** none = aucune image, cover = couverture seule, key = slides visuelles (couverture, chapitres, texte + image, conclusion), all = key + puces illustrées. */
export type ImageLevel = 'none' | 'cover' | 'key' | 'all';
export const IMAGE_LEVELS: { id: ImageLevel; label: string; hint: string }[] = [
  { id: 'cover', label: 'Couverture seule', hint: '1 image : le plus rapide' },
  { id: 'key', label: 'Slides clés', hint: 'couverture, chapitres, texte + image, conclusion' },
  { id: 'all', label: 'Toutes les slides illustrables', hint: 'jusqu\'à 10 images' },
];
export const DEFAULT_IMAGE_LEVEL: ImageLevel = 'key';

/** Layouts qui portent une image dans la mise en page (priorité d'affichage : cover d'abord). */
export const VISUAL_LAYOUTS: LayoutId[] = ['cover', 'image_split', 'closing', 'section'];
/** Layouts qui acceptent une image optionnelle (niveau « toutes »). */
export const OPTIONAL_IMAGE_LAYOUTS: LayoutId[] = ['bullets'];

export function layoutWantsImage(layout: LayoutId, level: ImageLevel): boolean {
  if (level === 'none') return false;
  if (level === 'cover') return layout === 'cover';
  if (level === 'key') return VISUAL_LAYOUTS.includes(layout);
  return VISUAL_LAYOUTS.includes(layout) || OPTIONAL_IMAGE_LAYOUTS.includes(layout);
}

/** Direction artistique par thème : même ambiance et même palette que les slides. */
export const THEME_ART: Record<ThemeId, string> = {
  obsidian: 'dark moody cinematic 3D render, deep midnight background, violet and cyan neon rim lighting, soft glow, premium tech aesthetic',
  emerald: 'dark elegant editorial photography, deep green and gold accents, soft luxurious light, refined finance aesthetic',
  cyber: 'dark futuristic digital art, electric blue and pink highlights, clean geometric depth, high-tech atmosphere',
  sunset: 'warm dramatic gradient lighting, coral red and amber tones on a dark background, bold creative campaign look',
  royal: 'deep navy and gold, classic premium editorial look, subtle golden light, serious and elegant',
  quartz: 'bright clean minimalist illustration, white and royal blue palette, crisp modern flat-3D shapes, airy composition',
  paper: 'warm paper-textured editorial illustration, terracotta and teal palette, hand-crafted feel, soft natural light',
  mint: 'fresh bright natural style, soft mint green and blue palette, light airy daylight, calm and clean',
};

const NO_TEXT = 'no text, no letters, no numbers, no logos, no watermark, no identifiable real person';

/** Retire ce qui ferait écrire du texte dans l'image ou citer une personne réelle ; borne la longueur. */
export function sanitizeImagePrompt(p: string | undefined): string {
  if (!p) return '';
  const cleaned = p
    .replace(/["“”«»]/g, '')
    .replace(/\b(with|including|showing|reading|saying|titled|labelled|labeled)\s+(the\s+)?(text|words?|title|caption|headline|slogan|logo)\b[^,.;]*/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;])/g, '$1')
    .trim();
  return clip(cleaned, 320);
}

/** Prompt de secours (jamais vide) tiré du titre / message clé quand le modèle n'a pas fourni de prompt d'image. */
export function fallbackImagePrompt(title: string, keyMessage?: string): string {
  const base = [title, keyMessage].filter(Boolean).join(' — ');
  return `Conceptual editorial illustration that visually expresses the idea: ${clip(base.replace(/["“”«»]/g, ''), 200)}. Strong single focal subject, generous negative space`;
}

/** Prompt envoyé au générateur : sujet + direction artistique du deck + thème + interdits (texte, logo). */
export function composeImagePrompt(subject: string, o: { theme: ThemeId; visualStyle?: string }): string {
  const sub = sanitizeImagePrompt(subject) || 'abstract editorial illustration';
  const style = sanitizeImagePrompt(o.visualStyle);
  return `${sub.replace(/[.\s]+$/, '')}. Art direction: ${style ? `${style}; ` : ''}${THEME_ART[o.theme] ?? THEME_ART.obsidian}. Cohesive series of presentation visuals, high quality, ${NO_TEXT}`;
}

/** Ordre de génération : couverture d'abord, puis le reste par importance visuelle. */
export function imagePriority(layout: LayoutId): number {
  const i = [...VISUAL_LAYOUTS, ...OPTIONAL_IMAGE_LAYOUTS].indexOf(layout);
  return i < 0 ? 99 : i;
}

export function slidesNeedingImages(slides: DeckSlide[], level: ImageLevel): number[] {
  return slides.map((s, i) => (layoutWantsImage(s.layout, level) ? i : -1)).filter((i) => i >= 0);
}

// ---------------------------------------------------------------------------
// Un seul champ : sujet court ou texte / document collé
// ---------------------------------------------------------------------------

const STOP: Record<string, string[]> = {
  fr: ['le', 'la', 'les', 'des', 'une', 'un', 'est', 'pour', 'dans', 'avec', 'sur', 'que', 'qui', 'nous', 'vous', 'et', 'du', 'au', 'aux', 'ce', 'ces', 'en', 'sont', 'pas', 'plus'],
  en: ['the', 'and', 'for', 'with', 'that', 'this', 'are', 'was', 'from', 'our', 'your', 'you', 'is', 'of', 'to', 'in', 'on', 'how', 'why', 'what'],
  es: ['el', 'los', 'las', 'una', 'para', 'con', 'que', 'por', 'del', 'y', 'es', 'en', 'se', 'como', 'más', 'nuestro', 'sobre'],
  de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'mit', 'für', 'ein', 'eine', 'auf', 'wir', 'sie', 'den', 'von', 'zu'],
  it: ['il', 'lo', 'gli', 'una', 'per', 'con', 'che', 'del', 'della', 'è', 'sono', 'nel', 'come', 'più', 'non', 'di'],
  pt: ['o', 'os', 'as', 'uma', 'para', 'com', 'que', 'por', 'do', 'da', 'é', 'em', 'não', 'mais', 'como', 'nós'],
};

/** Langue la plus probable du texte (français par défaut) : l'utilisateur n'a rien à régler. */
export function detectLanguage(text: string, fallback = 'fr'): string {
  const words = text.toLowerCase().match(/[a-zà-ÿ']+/g) ?? [];
  if (words.length < 2) return fallback;
  let best = fallback;
  let bestScore = 0;
  for (const [lang, list] of Object.entries(STOP)) {
    const set = new Set(list);
    const score = words.filter((w) => set.has(w)).length / words.length;
    if (score > bestScore) {
      best = lang;
      bestScore = score;
    }
  }
  return bestScore >= 0.05 ? best : fallback;
}

export interface SplitInput {
  topic: string;
  /** Texte long collé : base exclusive des chiffres et citations. */
  sourceText?: string;
}

/** Sujet court → topic seul. Texte long (document, notes, rapport) → topic = 1re ligne, texte complet = source. */
export function splitUserInput(raw: string): SplitInput {
  const text = raw.replace(/\r\n/g, '\n').trim();
  const long = text.length > 500 || text.split('\n').filter((l) => l.trim()).length > 6;
  if (!long) return { topic: text };
  const first = text.split('\n').map((l) => l.trim()).find(Boolean) ?? text;
  const topic = clip(first.replace(/^#+\s*/, ''), 140);
  return { topic: topic.length >= 8 ? `Présentation à partir du document : ${topic}` : 'Présentation à partir du document fourni', sourceText: text };
}

/** Nombre de slides par défaut : ~10, un peu plus pour un document long. */
export function defaultSlideCount(sourceText?: string): number {
  if (!sourceText) return 10;
  return sourceText.length > 6000 ? 12 : 10;
}
