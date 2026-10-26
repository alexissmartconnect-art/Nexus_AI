/**
 * Moteur de présentations : types partagés.
 *
 * Une présentation (`Deck`) est un contenu pur (aucune position). Le moteur de mise en page
 * (`layouts.ts`) la transforme en primitives positionnées (`Primitive`), que les trois rendus
 * (PPTX natif, PDF vectoriel, aperçu écran) dessinent à l'identique.
 */

export const SLIDE_W = 13.333; // pouces (16:9, identique à PowerPoint « Grand écran »)
export const SLIDE_H = 7.5;

export const LAYOUT_IDS = [
  'cover',
  'agenda',
  'section',
  'bullets',
  'image_split',
  'two_column',
  'stats',
  'big_number',
  'timeline',
  'comparison',
  'quote',
  'chart',
  'table',
  'closing',
  'sources',
] as const;
export type LayoutId = (typeof LAYOUT_IDS)[number];

export const THEME_IDS = ['obsidian', 'emerald', 'cyber', 'sunset', 'royal', 'quartz', 'paper', 'mint'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export interface DeckStat {
  value: string;
  label: string;
  detail?: string;
}
export interface DeckStep {
  label: string; // date, phase, numéro
  title: string;
  detail?: string;
}
export interface DeckColumn {
  heading: string;
  points: string[];
}
export type ChartKind = 'bar' | 'hbar' | 'line' | 'pie' | 'doughnut';
export interface DeckChart {
  kind: ChartKind;
  title?: string;
  unit?: string;
  labels: string[];
  series: { name: string; values: number[] }[];
  takeaway?: string;
}
export interface DeckTable {
  headers: string[];
  rows: string[][];
}
export type ImageStatus = 'none' | 'pending' | 'ok' | 'skipped' | 'failed';
export interface DeckImage {
  /** Description pour le générateur d'image (en anglais de préférence, sans texte à afficher). */
  prompt: string;
  alt?: string;
  /** Image réelle (data URL). Jamais d'image factice : absente tant qu'elle n'est pas générée. */
  data?: string;
  status: ImageStatus;
  /** Service qui a réellement produit l'image (ex. « Agnes 2.0 Flash »). */
  provider?: string;
  free?: boolean;
  reason?: string;
}

export interface DeckSlide {
  layout: LayoutId;
  title: string;
  subtitle?: string;
  /** Petite étiquette au-dessus du titre (ex. « Contexte »). */
  kicker?: string;
  bullets?: string[];
  columns?: DeckColumn[];
  stats?: DeckStat[];
  steps?: DeckStep[];
  quote?: { text: string; author?: string; role?: string };
  chart?: DeckChart;
  table?: DeckTable;
  image?: DeckImage;
  notes: string;
  /** Origine des chiffres ou « Estimation à vérifier » : obligatoire dès qu'une slide porte des données. */
  source?: string;
  /** Vrai si la slide a dû être reconstruite de façon simplifiée après un échec du modèle. */
  degraded?: boolean;
}

export interface Deck {
  title: string;
  subtitle?: string;
  author?: string;
  language: string;
  theme: ThemeId;
  /** Direction artistique commune des images (réutilisée pour régénérer une image avec le même style). */
  visualStyle?: string;
  slides: DeckSlide[];
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Primitives de rendu (unité : pouce ; tailles de police en points)
// ---------------------------------------------------------------------------

export interface Para {
  text: string;
  size: number;
  color: string; // hex sans #
  bold?: boolean;
  italic?: boolean;
  font?: string;
  bullet?: boolean;
  align?: 'left' | 'center' | 'right';
  /** Espace après le paragraphe, en points. */
  after?: number;
}

export type Primitive =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; fill?: string; line?: string; lineW?: number; radius?: number; alpha?: number }
  | { kind: 'ellipse'; x: number; y: number; w: number; h: number; fill?: string; line?: string; lineW?: number; alpha?: number }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; width?: number; alpha?: number }
  | { kind: 'poly'; points: [number, number][]; fill: string; alpha?: number }
  | { kind: 'text'; x: number; y: number; w: number; h: number; paras: Para[]; valign?: 'top' | 'middle' | 'bottom' }
  | { kind: 'image'; x: number; y: number; w: number; h: number; data: string; alt?: string; /** largeur/hauteur naturelles de l'image (recadrage « cover ») */ ratio?: number }
  | { kind: 'chart'; x: number; y: number; w: number; h: number; chart: DeckChart; colors: string[]; textColor: string; gridColor: string; bg: string; font: string };

export interface SlideRender {
  background: string;
  primitives: Primitive[];
  notes: string;
}
