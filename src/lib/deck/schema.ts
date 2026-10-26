import { z } from 'zod';
import { LAYOUT_IDS, type DeckChart, type DeckSlide, type LayoutId } from './types';
import { clip } from './text';

// ---------------------------------------------------------------------------
// Étape 1 : plan (outline) validé par un schéma
// ---------------------------------------------------------------------------

const layoutEnum = z.enum(LAYOUT_IDS);

export const OutlineItemSchema = z.object({
  title: z.string().min(2).max(160),
  layout: layoutEnum,
  keyMessage: z.string().min(2).max(400),
  /** Image souhaitée (description visuelle, sans texte à écrire dans l'image). */
  imagePrompt: z.string().max(400).optional(),
});
export type OutlineItem = z.infer<typeof OutlineItemSchema>;

export const OutlineSchema = z.object({
  title: z.string().min(2).max(200),
  subtitle: z.string().max(300).optional(),
  /** Direction artistique commune à toutes les images du deck (1 phrase, en anglais). */
  visualStyle: z.string().max(300).optional(),
  slides: z.array(OutlineItemSchema).min(3).max(25),
});
export type Outline = z.infer<typeof OutlineSchema>;

function str(v: unknown, max = 400): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
  return clip(s.replace(/\*\*|__|`/g, ''), max);
}

/** Alias fréquents renvoyés par les modèles pour les identifiants de mise en page. */
const LAYOUT_ALIASES: Record<string, LayoutId> = {
  title: 'cover', titre: 'cover', couverture: 'cover', intro: 'cover',
  toc: 'agenda', sommaire: 'agenda', plan: 'agenda',
  divider: 'section', chapitre: 'section', transition: 'section',
  content: 'bullets', title_content: 'bullets', points: 'bullets', list: 'bullets', liste: 'bullets',
  image: 'image_split', image_text: 'image_split', visual: 'image_split', full_image: 'image_split',
  two_columns: 'two_column', columns: 'two_column', deux_colonnes: 'two_column', three_columns: 'two_column',
  kpi: 'stats', kpi_dashboard: 'stats', metrics: 'stats', chiffres: 'stats', features_3: 'stats',
  bignumber: 'big_number', stat: 'big_number', chiffre_cle: 'big_number',
  roadmap: 'timeline', process: 'timeline', steps: 'timeline', chronologie: 'timeline',
  compare: 'comparison', versus: 'comparison', comparatif: 'comparison', problem_solution: 'comparison',
  citation: 'quote', data_viz: 'chart', graph: 'chart', graphique: 'chart', tableau: 'table',
  conclusion: 'closing', cta: 'closing', next_steps: 'closing', end: 'closing', merci: 'closing',
  reference: 'sources', references: 'sources',
};

export function coerceLayout(v: unknown): LayoutId | null {
  if (typeof v !== 'string') return null;
  const k = v.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if ((LAYOUT_IDS as readonly string[]).includes(k)) return k as LayoutId;
  return LAYOUT_ALIASES[k] ?? null;
}

/**
 * Valide le plan renvoyé par le modèle. Les alias de layouts sont normalisés ;
 * une structure inexploitable lève une erreur (le générateur relance avec ce message).
 */
export function parseOutline(raw: unknown): { outline: Outline; fixes: string[] } {
  const fixes: string[] = [];
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const list = (Array.isArray(obj.slides) ? obj.slides : Array.isArray(obj.outline) ? obj.outline : Array.isArray(raw) ? (raw as unknown[]) : []) as Record<string, unknown>[];
  const slides = list
    .map((s) => {
      const layout = coerceLayout(s?.layout) ?? 'bullets';
      if (coerceLayout(s?.layout) === null) fixes.push(`layout inconnu « ${String(s?.layout)} » remplacé par bullets`);
      return {
        title: str(s?.title, 120),
        layout,
        keyMessage: str(s?.keyMessage ?? s?.message ?? s?.goal ?? s?.title, 300),
        imagePrompt: s?.imagePrompt ? str(s.imagePrompt, 300) : undefined,
      };
    })
    .filter((s) => s.title.length >= 2);
  const parsed = OutlineSchema.safeParse({
    title: str(obj.title, 160) || str(slides[0]?.title, 160),
    subtitle: obj.subtitle ? str(obj.subtitle, 240) : undefined,
    visualStyle: obj.visualStyle || obj.artDirection ? str(obj.visualStyle ?? obj.artDirection, 280) : undefined,
    slides,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`Plan invalide (${issue.path.join('.') || 'racine'} : ${issue.message}). Il faut au moins 3 diapositives avec title, layout et keyMessage.`);
  }
  return { outline: parsed.data, fixes };
}

/**
 * Règles de narration appliquées au plan : couverture en premier, clôture en dernier,
 * pas deux mises en page identiques d'affilée, au plus une image par 2 slides.
 */
export function enforceNarrative(outline: Outline, targetCount: number): Outline {
  let items = outline.slides.filter((s) => s.layout !== 'sources').slice(0, targetCount);
  if (items.length === 0) return outline;
  items = items.map((s, i) => ({ ...s }));
  if (items[0].layout !== 'cover') items[0] = { ...items[0], layout: 'cover' };
  const last = items.length - 1;
  if (items[last].layout !== 'closing') items[last] = { ...items[last], layout: 'closing' };
  // Une seule couverture / clôture.
  for (let i = 1; i < last; i++) {
    if (items[i].layout === 'cover') items[i] = { ...items[i], layout: 'section' };
    if (items[i].layout === 'closing') items[i] = { ...items[i], layout: 'bullets' };
  }
  const rotation: LayoutId[] = ['two_column', 'stats', 'timeline', 'image_split', 'comparison', 'bullets'];
  let r = 0;
  for (let i = 1; i < last; i++) {
    if (items[i].layout === items[i - 1].layout) {
      const alt = rotation[r++ % rotation.length];
      items[i] = { ...items[i], layout: alt === items[i - 1].layout ? 'bullets' : alt };
    }
  }
  return { ...outline, slides: items };
}

// ---------------------------------------------------------------------------
// Étape 2 : contenu d'une diapositive, normalisé selon sa mise en page
// ---------------------------------------------------------------------------

export interface NormalizeResult {
  slide?: DeckSlide;
  /** Problèmes bloquants : renvoyés au modèle pour réparation. */
  errors: string[];
  /** Ajustements automatiques (troncatures, etc.) : informatifs. */
  fixes: string[];
}

function arr<T = unknown>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}
function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const n = Number(v.replace(/\s/g, '').replace(',', '.').replace(/[^0-9.\-]/g, ''));
    return v.trim() !== '' && Number.isFinite(n) ? n : null;
  }
  return null;
}
function strings(v: unknown, max: number, itemMax: number): string[] {
  return arr(v)
    .map((x) => (typeof x === 'object' && x !== null ? str((x as any).text ?? (x as any).title ?? (x as any).point, itemMax) : str(x, itemMax)))
    .filter(Boolean)
    .slice(0, max);
}

export const NO_SOURCE_LABEL = 'Estimation à vérifier (aucune source fournie)';

const NEEDS_SOURCE: LayoutId[] = ['stats', 'big_number', 'chart', 'table'];

function normalizeChart(raw: any, errors: string[], fixes: string[]): DeckChart | undefined {
  if (!raw || typeof raw !== 'object') {
    errors.push('chart manquant : fournir { kind, labels[], series:[{name, values[]}] } avec de vrais chiffres, ou changer de layout');
    return undefined;
  }
  const kindRaw = String(raw.kind ?? raw.type ?? 'bar').toLowerCase();
  const kind = (['bar', 'hbar', 'line', 'pie', 'doughnut'] as const).find((k) => k === kindRaw) ?? (kindRaw === 'donut' ? 'doughnut' : kindRaw === 'column' ? 'bar' : 'bar');
  let labels = arr(raw.labels).map((l) => str(l, 40));
  let series = arr<any>(raw.series).map((s) => ({ name: str(s?.name, 40) || 'Série', values: arr(s?.values).map(num) }));
  // Format alternatif { data: [{label, value}] }
  if ((labels.length === 0 || series.length === 0) && Array.isArray(raw.data)) {
    labels = raw.data.map((d: any) => str(d?.label, 40));
    series = [{ name: str(raw.title, 40) || 'Valeur', values: raw.data.map((d: any) => num(d?.value)) }];
  }
  if (labels.length < 2 || series.length === 0) {
    errors.push('chart : au moins 2 libellés et une série de valeurs numériques');
    return undefined;
  }
  const n = labels.length;
  const clean = series
    .map((s) => ({ name: s.name, values: s.values.slice(0, n) }))
    .filter((s) => s.values.length === n && s.values.every((v) => v !== null))
    .map((s) => ({ name: s.name, values: s.values as number[] }));
  if (clean.length === 0) {
    errors.push('chart : chaque série doit avoir autant de valeurs numériques que de libellés');
    return undefined;
  }
  if ((kind === 'pie' || kind === 'doughnut') && (clean[0].values.some((v) => v < 0) || clean[0].values.every((v) => v === 0))) {
    errors.push('chart circulaire : valeurs positives requises');
    return undefined;
  }
  if (labels.length > 8) {
    labels = labels.slice(0, 8);
    clean.forEach((s) => (s.values = s.values.slice(0, 8)));
    fixes.push('graphique limité à 8 catégories');
  }
  return {
    kind,
    title: raw.title ? str(raw.title, 80) : undefined,
    unit: raw.unit ? str(raw.unit, 12) : undefined,
    labels,
    series: kind === 'pie' || kind === 'doughnut' ? [clean[0]] : clean.slice(0, 3),
    takeaway: raw.takeaway ? str(raw.takeaway, 160) : undefined,
  };
}

/** Normalise le JSON d'une diapositive selon sa mise en page ; ne complète jamais avec des données inventées. */
export function normalizeSlide(raw: unknown, expectedLayout: LayoutId): NormalizeResult {
  const errors: string[] = [];
  const fixes: string[] = [];
  const o = (raw && typeof raw === 'object' ? raw : null) as Record<string, any> | null;
  if (!o) return { errors: ['la diapositive doit être un objet JSON'], fixes };

  const layout = coerceLayout(o.layout) ?? expectedLayout;
  const title = str(o.title, 90);
  if (!title) errors.push('title manquant');
  const slide: DeckSlide = {
    layout,
    title,
    subtitle: o.subtitle ? str(o.subtitle, 200) : undefined,
    kicker: o.kicker ? str(o.kicker, 40) : undefined,
    notes: str(o.notes ?? o.speakerNotes, 900),
    source: o.source ? str(o.source, 200) : undefined,
  };

  switch (layout) {
    case 'cover':
    case 'section':
    case 'agenda':
    case 'sources':
      slide.bullets = strings(o.bullets, 10, 120);
      break;
    case 'bullets':
    case 'image_split': {
      slide.bullets = strings(o.bullets, layout === 'image_split' ? 4 : 6, 130);
      if (slide.bullets.length < 2) errors.push('bullets : au moins 2 puces courtes (≤ 130 caractères)');
      break;
    }
    case 'closing':
      slide.bullets = strings(o.bullets, 5, 120);
      if (slide.bullets.length < 1) errors.push('bullets : au moins 1 prochaine étape');
      break;
    case 'two_column':
    case 'comparison': {
      const cols = arr<any>(o.columns)
        .map((c) => ({ heading: str(c?.heading ?? c?.title, 50), points: strings(c?.points ?? c?.bullets, 5, 110) }))
        .filter((c) => c.heading && c.points.length > 0)
        .slice(0, 2);
      if (cols.length < 2) errors.push('columns : exactement 2 colonnes { heading, points[2-5] }');
      else slide.columns = cols;
      break;
    }
    case 'stats': {
      const stats = arr<any>(o.stats)
        .map((s) => ({ value: str(s?.value, 14), label: str(s?.label, 50), detail: s?.detail ? str(s.detail, 80) : undefined }))
        .filter((s) => s.value && s.label)
        .slice(0, 4);
      if (stats.length < 2) errors.push('stats : 2 à 4 { value, label, detail } avec de vrais chiffres');
      else slide.stats = stats;
      break;
    }
    case 'big_number': {
      const s0 = arr<any>(o.stats)[0] ?? o.stat ?? o.bigNumber;
      const v = str(s0?.value, 14);
      const l = str(s0?.label, 90);
      if (!v || !l) errors.push('stats[0] : { value, label } requis pour big_number');
      else slide.stats = [{ value: v, label: l, detail: s0?.detail ? str(s0.detail, 160) : undefined }];
      slide.bullets = strings(o.bullets, 3, 120);
      break;
    }
    case 'timeline': {
      const steps = arr<any>(o.steps)
        .map((s, i) => ({ label: str(s?.label ?? s?.date ?? s?.phase, 24) || String(i + 1), title: str(s?.title, 48), detail: s?.detail ? str(s.detail, 100) : undefined }))
        .filter((s) => s.title)
        .slice(0, 6);
      if (steps.length < 3) errors.push('steps : 3 à 6 étapes { label, title, detail }');
      else slide.steps = steps;
      break;
    }
    case 'quote': {
      const q = o.quote && typeof o.quote === 'object' ? o.quote : { text: o.quote };
      const text = str(q.text, 260);
      if (!text) errors.push('quote.text manquant');
      else slide.quote = { text, author: q.author ? str(q.author, 60) : undefined, role: q.role ? str(q.role, 80) : undefined };
      break;
    }
    case 'chart':
      slide.chart = normalizeChart(o.chart, errors, fixes);
      break;
    case 'table': {
      const t = o.table;
      const headers = arr(t?.headers).map((h) => str(h, 30)).filter(Boolean).slice(0, 5);
      const rows = arr<any>(t?.rows)
        .map((r) => arr(r).map((c) => str(c, 60)).slice(0, headers.length))
        .filter((r) => r.length === headers.length)
        .slice(0, 7);
      if (headers.length < 2 || rows.length < 2) errors.push('table : headers (2-5) et au moins 2 lignes de même largeur');
      else slide.table = { headers, rows };
      break;
    }
  }

  if (typeof o.imagePrompt === 'string' && o.imagePrompt.trim()) {
    slide.image = { prompt: str(o.imagePrompt, 400), status: 'pending' };
  } else if (o.image && typeof o.image === 'object' && o.image.prompt) {
    slide.image = { prompt: str(o.image.prompt, 300), alt: o.image.alt ? str(o.image.alt, 120) : undefined, status: 'pending' };
  }
  if (!slide.notes) fixes.push('notes vides');

  if (NEEDS_SOURCE.includes(layout) && !slide.source) {
    slide.source = NO_SOURCE_LABEL;
    fixes.push('source absente : mention « Estimation à vérifier » ajoutée');
  }

  return errors.length ? { errors, fixes } : { slide, errors, fixes };
}

/** Diapositive simplifiée construite uniquement à partir du message clé du plan (aucune donnée inventée). */
export function degradedSlide(item: OutlineItem, reason: string): DeckSlide {
  return {
    layout: item.layout === 'cover' || item.layout === 'closing' || item.layout === 'section' ? item.layout : 'bullets',
    title: clip(item.title, 90),
    bullets: item.layout === 'cover' || item.layout === 'section' ? undefined : [clip(item.keyMessage, 130)],
    subtitle: item.layout === 'cover' || item.layout === 'section' ? clip(item.keyMessage, 200) : undefined,
    notes: `Version simplifiée : le modèle n'a pas pu détailler cette diapositive (${clip(reason, 120)}). Message clé : ${item.keyMessage}`,
    degraded: true,
  };
}
