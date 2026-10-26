import { SLIDE_H, SLIDE_W, type Deck, type DeckSlide, type LayoutId, type Para, type Primitive, type SlideRender } from './types';
import { getTheme, type DeckTheme } from './themes';
import { clip, fitList, fitSize, LINE_HEIGHT, listHeightIn, textHeightIn, wrapLines } from './text';
import { imageInfo, isPortableImage } from './image';
import { OPTIONAL_IMAGE_LAYOUTS, VISUAL_LAYOUTS } from './imagePrompts';

const MX = 0.8;
const CW = SLIDE_W - 2 * MX;
const TOP = 2.05;
const BOTTOM = 6.55;

export interface LayoutContext {
  deck: Pick<Deck, 'title' | 'author' | 'createdAt' | 'language'>;
  theme: DeckTheme;
  index: number;
  total: number;
  /** Numéro de section affiché sur les slides « section ». */
  sectionNo?: number;
}

/** Dimensions (px) à demander au générateur d'image pour remplir l'emplacement sans déformation. */
export function imageDims(layout: LayoutId): { width: number; height: number } | null {
  switch (layout) {
    case 'cover':
    case 'image_split':
    case 'section':
    case 'closing':
      return { width: 768, height: 1024 };
    case 'bullets':
      return { width: 1024, height: 1024 };
    default:
      return null;
  }
}
export const IMAGE_LAYOUTS: LayoutId[] = [...VISUAL_LAYOUTS, ...OPTIONAL_IMAGE_LAYOUTS];

function T(x: number, y: number, w: number, h: number, paras: Para[], valign: 'top' | 'middle' | 'bottom' = 'top'): Primitive {
  return { kind: 'text', x, y, w, h, paras, valign };
}
function hasImage(s: DeckSlide): boolean {
  return !!s.image && s.image.status === 'ok' && isPortableImage(s.image.data);
}
function imagePrim(s: DeckSlide, x: number, y: number, w: number, h: number): Primitive {
  const info = imageInfo(s.image!.data!);
  return { kind: 'image', x, y, w, h, data: s.image!.data!, alt: s.image!.alt || s.title, ratio: info ? info.width / info.height : w / h };
}

/** Image recadrée « cover » + légende discrète (service qui l'a produite), contenue dans l'image. */
function imageBlock(s: DeckSlide, x: number, y: number, w: number, h: number): Primitive[] {
  const out: Primitive[] = [imagePrim(s, x, y, w, h)];
  const provider = s.image?.provider;
  if (provider) {
    const label = clip(`Image IA · ${provider}`, 40);
    const cw = Math.min(w - 0.2, 0.28 + label.length * 0.066);
    out.push({ kind: 'rect', x: x + 0.1, y: y + h - 0.4, w: cw, h: 0.26, fill: '000000', alpha: 0.55, radius: 0.06 });
    out.push(T(x + 0.1, y + h - 0.4, cw, 0.26, [{ text: label, size: 8, color: 'FFFFFF', align: 'center', font: 'Calibri' }], 'middle'));
  }
  return out;
}

function card(th: DeckTheme, x: number, y: number, w: number, h: number, fill?: string): Primitive[] {
  return [{ kind: 'rect', x, y, w, h, fill: fill ?? th.surface, line: th.border, lineW: 0.75, radius: 0.12 }];
}

/** Bandeau commun : kicker, titre ajusté, pied de page, source. */
function chrome(s: DeckSlide, ctx: LayoutContext, prims: Primitive[], opt: { x?: number; w?: number } = {}) {
  const th = ctx.theme;
  const x = opt.x ?? MX;
  const w = opt.w ?? CW;
  const kicker = (s.kicker || '').toUpperCase();
  prims.push({ kind: 'rect', x, y: 0.62, w: 0.42, h: 0.06, fill: th.accent });
  if (kicker) prims.push(T(x + 0.58, 0.47, w - 0.6, 0.34, [{ text: clip(kicker, 48), size: 12, bold: true, color: th.accent, font: th.bodyFont }], 'middle'));
  const size = fitSize(s.title, w, 1.0, 34, 22, th.headingFont, true);
  prims.push(T(x, 0.88, w, 1.05, [{ text: s.title, size, bold: true, color: th.text, font: th.headingFont }], 'top'));
  footer(s, ctx, prims);
}

function footer(s: DeckSlide, ctx: LayoutContext, prims: Primitive[]) {
  const th = ctx.theme;
  prims.push({ kind: 'line', x1: MX, y1: 7.0, x2: SLIDE_W - MX, y2: 7.0, color: th.border, width: 0.75 });
  prims.push(T(MX, 7.05, 8, 0.3, [{ text: clip(ctx.deck.title, 70), size: 10, color: th.muted, font: th.bodyFont }], 'middle'));
  prims.push(T(SLIDE_W - MX - 2, 7.05, 2, 0.3, [{ text: `${ctx.index + 1} / ${ctx.total}`, size: 10, color: th.muted, font: th.bodyFont, align: 'right' }], 'middle'));
  if (s.source) {
    prims.push(T(MX, 6.66, CW, 0.3, [{ text: clip(`Source : ${s.source.replace(/^source\s*:\s*/i, '')}`, 150), size: 10, italic: true, color: th.muted, font: th.bodyFont }], 'middle'));
  }
}

function decor(th: DeckTheme, prims: Primitive[], variant: 'cover' | 'closing') {
  if (th.dark) {
    prims.push({ kind: 'ellipse', x: 7.8, y: -3.2, w: 9, h: 9, fill: th.accent, alpha: variant === 'cover' ? 0.16 : 0.12 });
    prims.push({ kind: 'ellipse', x: -3.2, y: 4.6, w: 6.5, h: 6.5, fill: th.accent2, alpha: 0.09 });
  } else {
    prims.push({ kind: 'rect', x: 0, y: 0, w: 0.28, h: SLIDE_H, fill: th.accent });
    prims.push({ kind: 'ellipse', x: 9.2, y: -2.6, w: 7, h: 7, fill: th.accent, alpha: 0.08 });
    prims.push({ kind: 'ellipse', x: -2.2, y: 5.0, w: 5, h: 5, fill: th.accent2, alpha: 0.07 });
  }
}

/** Liste de lignes avec marqueur (carré, rond numéroté). Renvoie la hauteur occupée. */
function rowList(items: string[], x: number, y: number, w: number, h: number, th: DeckTheme, prims: Primitive[], o: { max?: number; min?: number; gap?: number; numbered?: boolean; color?: string } = {}): number {
  if (items.length === 0) return 0;
  const gap = o.gap ?? 14;
  const indent = o.numbered ? 0.6 : 0.34;
  const size = fitList(items, w, h, o.max ?? 22, o.min ?? 13, th.bodyFont, gap, indent);
  let cy = y;
  items.forEach((t, i) => {
    const th_ = textHeightIn(t, w - indent, size, th.bodyFont);
    const lh = (size / 72) * LINE_HEIGHT;
    if (o.numbered) {
      prims.push({ kind: 'ellipse', x, y: cy + lh / 2 - 0.19, w: 0.38, h: 0.38, fill: th.accent });
      prims.push(T(x, cy + lh / 2 - 0.19, 0.38, 0.38, [{ text: String(i + 1), size: 13, bold: true, color: th.onAccent, align: 'center', font: th.bodyFont }], 'middle'));
    } else {
      prims.push({ kind: 'rect', x: x + 0.02, y: cy + lh / 2 - 0.06, w: 0.12, h: 0.12, fill: o.color ?? th.accent, radius: 0.02 });
    }
    prims.push(T(x + indent, cy, w - indent, th_ + 0.04, [{ text: t, size, color: th.text, font: th.bodyFont }], 'top'));
    cy += th_ + gap / 72;
  });
  return cy - y;
}

type Builder = (s: DeckSlide, ctx: LayoutContext, prims: Primitive[]) => string | void; // retourne un fond alternatif

const builders: Record<LayoutId, Builder> = {
  cover(s, ctx, prims) {
    const th = ctx.theme;
    decor(th, prims, 'cover');
    const img = hasImage(s);
    const tw = img ? 6.7 : 10.6;
    if (img) {
      prims.push(...imageBlock(s, SLIDE_W - 5.333, 0, 5.333, SLIDE_H));
      prims.push({ kind: 'rect', x: SLIDE_W - 5.333, y: 0, w: 0.09, h: SLIDE_H, fill: th.accent });
    }
    const x = th.dark ? 0.9 : 1.1;
    prims.push(T(x, 1.55, tw, 0.4, [{ text: clip((s.kicker || ctx.deck.author || '').toUpperCase(), 60), size: 14, bold: true, color: th.accent, font: th.bodyFont }], 'middle'));
    prims.push({ kind: 'rect', x, y: 2.1, w: 1.1, h: 0.08, fill: th.accent });
    const size = fitSize(s.title, tw, 2.5, 54, 30, th.headingFont, true);
    prims.push(T(x, 2.4, tw, 2.55, [{ text: s.title, size, bold: true, color: th.text, font: th.headingFont }], 'top'));
    if (s.subtitle) {
      const ss = fitSize(s.subtitle, tw, 1.1, 22, 14, th.bodyFont);
      prims.push(T(x, 5.1, tw, 1.15, [{ text: s.subtitle, size: ss, color: th.muted, font: th.bodyFont }], 'top'));
    }
    const date = new Date(ctx.deck.createdAt);
    const label = [ctx.deck.author, Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(ctx.deck.language.startsWith('en') ? 'en-GB' : 'fr-FR', { month: 'long', year: 'numeric' })].filter(Boolean).join('  ·  ');
    if (label) prims.push(T(x, 6.6, tw, 0.35, [{ text: label, size: 12, color: th.muted, font: th.bodyFont }], 'middle'));
  },

  agenda(s, ctx, prims) {
    const th = ctx.theme;
    chrome(s, ctx, prims);
    const items = (s.bullets || []).slice(0, 8);
    const two = items.length > 4;
    const colW = two ? (CW - 0.4) / 2 : CW;
    const perCol = two ? Math.ceil(items.length / 2) : items.length;
    const rowH = Math.min(0.95, (BOTTOM - TOP) / perCol);
    items.forEach((t, i) => {
      const col = two ? Math.floor(i / perCol) : 0;
      const row = two ? i % perCol : i;
      const x = MX + col * (colW + 0.4);
      const y = TOP + row * rowH;
      prims.push(...card(th, x, y, colW, rowH - 0.14));
      prims.push({ kind: 'ellipse', x: x + 0.22, y: y + (rowH - 0.14) / 2 - 0.22, w: 0.44, h: 0.44, fill: th.accent });
      prims.push(T(x + 0.22, y + (rowH - 0.14) / 2 - 0.22, 0.44, 0.44, [{ text: String(i + 1), size: 15, bold: true, color: th.onAccent, align: 'center', font: th.bodyFont }], 'middle'));
      const size = fitSize(t, colW - 1.1, rowH - 0.3, 20, 13, th.bodyFont);
      prims.push(T(x + 0.85, y + 0.05, colW - 1.1, rowH - 0.24, [{ text: t, size, color: th.text, font: th.bodyFont }], 'middle'));
    });
  },

  section(s, ctx, prims) {
    const th = ctx.theme;
    const img = hasImage(s);
    const tw = img ? 7.1 : 9.5;
    prims.push({ kind: 'ellipse', x: 8.4, y: -2.4, w: 8.5, h: 8.5, fill: 'FFFFFF', alpha: 0.1 });
    prims.push({ kind: 'ellipse', x: 10.2, y: 3.6, w: 5.6, h: 5.6, fill: '000000', alpha: 0.08 });
    if (img) {
      const iw = 4.6;
      prims.push(...imageBlock(s, SLIDE_W - iw, 0, iw, SLIDE_H));
      prims.push({ kind: 'rect', x: SLIDE_W - iw - 0.09, y: 0, w: 0.09, h: SLIDE_H, fill: th.onAccent });
    }
    const no = String(ctx.sectionNo ?? ctx.index).padStart(2, '0');
    prims.push(T(MX + 0.1, 1.5, 4, 1.6, [{ text: no, size: 96, bold: true, color: th.onAccent, font: th.headingFont }], 'top'));
    prims.push({ kind: 'rect', x: MX + 0.1, y: 3.35, w: 1.1, h: 0.08, fill: th.onAccent });
    const size = fitSize(s.title, tw, 1.7, 46, 28, th.headingFont, true);
    prims.push(T(MX + 0.1, 3.65, tw, 1.8, [{ text: s.title, size, bold: true, color: th.onAccent, font: th.headingFont }], 'top'));
    const sw = img ? 7.1 : 8.6;
    if (s.subtitle) prims.push(T(MX + 0.1, 5.5, sw, 0.9, [{ text: s.subtitle, size: fitSize(s.subtitle, sw, 0.9, 20, 14, th.bodyFont), color: th.onAccent, font: th.bodyFont }], 'top'));
    return th.accent;
  },

  bullets(s, ctx, prims) {
    const th = ctx.theme;
    const img = hasImage(s);
    chrome(s, ctx, prims, img ? { w: 7.0 } : {});
    const w = img ? 7.0 : CW;
    const items = s.bullets || [];
    if (img) {
      const ix = SLIDE_W - MX - 4.45;
      prims.push(...imageBlock(s, ix, TOP, 4.45, 4.45));
      prims.push({ kind: 'rect', x: ix, y: TOP + 4.45, w: 4.45, h: 0.08, fill: th.accent });
    }
    rowList(items, MX, TOP + 0.05, w, BOTTOM - TOP - (s.source ? 0.1 : 0), th, prims, { max: img ? 24 : 28, min: 14, gap: 20 });
  },

  image_split(s, ctx, prims) {
    const th = ctx.theme;
    if (!hasImage(s)) {
      // Pas d'image disponible : cartes numérotées (jamais d'image factice).
      chrome(s, ctx, prims);
      const items = (s.bullets || []).slice(0, 4);
      const n = Math.max(1, items.length);
      const cols = n <= 2 ? n : 2;
      const rowsN = Math.ceil(n / cols);
      const gap = 0.3;
      const cw = (CW - gap * (cols - 1)) / cols;
      const chh = (BOTTOM - TOP - gap * (rowsN - 1)) / rowsN;
      items.forEach((t, i) => {
        const x = MX + (i % cols) * (cw + gap);
        const y = TOP + Math.floor(i / cols) * (chh + gap);
        prims.push(...card(th, x, y, cw, chh));
        prims.push({ kind: 'rect', x, y, w: 0.09, h: chh, fill: th.accent });
        prims.push(T(x + 0.35, y + 0.2, 0.8, 0.5, [{ text: String(i + 1).padStart(2, '0'), size: 22, bold: true, color: th.accent, font: th.headingFont }], 'top'));
        const size = fitSize(t, cw - 0.7, chh - 0.9, 22, 13, th.bodyFont);
        prims.push(T(x + 0.35, y + 0.78, cw - 0.7, chh - 0.95, [{ text: t, size, color: th.text, font: th.bodyFont }], 'top'));
      });
      return;
    }
    prims.push(...imageBlock(s, 0, 0, 5.6, SLIDE_H));
    prims.push({ kind: 'rect', x: 5.6, y: 0, w: 0.09, h: SLIDE_H, fill: th.accent });
    const x = 6.35;
    const w = SLIDE_W - MX - x;
    chrome(s, ctx, prims, { x, w });
    rowList(s.bullets || [], x, TOP, w, BOTTOM - TOP - (s.source ? 0.1 : 0), th, prims, { max: 24, min: 14, gap: 18 });
  },

  two_column(s, ctx, prims) {
    const th = ctx.theme;
    chrome(s, ctx, prims);
    const cols = s.columns || [];
    const gap = 0.35;
    const cw = (CW - gap) / 2;
    const ch = BOTTOM - TOP - (s.source ? 0.1 : 0);
    cols.slice(0, 2).forEach((c, i) => {
      const x = MX + i * (cw + gap);
      prims.push(...card(th, x, TOP, cw, ch));
      prims.push({ kind: 'rect', x, y: TOP, w: cw, h: 0.09, fill: i === 0 ? th.accent : th.accent2, radius: 0.04 });
      const hs = fitSize(c.heading, cw - 0.6, 0.6, 22, 15, th.headingFont, true);
      prims.push(T(x + 0.3, TOP + 0.28, cw - 0.6, 0.62, [{ text: c.heading, size: hs, bold: true, color: i === 0 ? th.accent : th.accent2, font: th.headingFont }], 'middle'));
      rowList(c.points, x + 0.3, TOP + 1.1, cw - 0.6, ch - 1.3, th, prims, { max: 22, min: 13, gap: 14, color: i === 0 ? th.accent : th.accent2 });
    });
  },

  comparison(s, ctx, prims) {
    const th = ctx.theme;
    chrome(s, ctx, prims);
    const cols = s.columns || [];
    const gap = 0.35;
    const cw = (CW - gap) / 2;
    const verdictH = s.subtitle ? 0.85 : 0;
    const ch = BOTTOM - TOP - verdictH - (s.source ? 0.1 : 0) - (verdictH ? 0.2 : 0);
    cols.slice(0, 2).forEach((c, i) => {
      const x = MX + i * (cw + gap);
      const hl = i === 1;
      prims.push(...card(th, x, TOP, cw, ch, hl ? th.surface : th.surface));
      prims.push({ kind: 'rect', x, y: TOP, w: cw, h: 0.75, fill: hl ? th.accent : th.surface2, radius: 0.1 });
      prims.push({ kind: 'rect', x, y: TOP + 0.5, w: cw, h: 0.25, fill: hl ? th.accent : th.surface2 });
      const hs = fitSize(c.heading, cw - 0.6, 0.6, 22, 15, th.headingFont, true);
      prims.push(T(x + 0.3, TOP + 0.07, cw - 0.6, 0.62, [{ text: c.heading, size: hs, bold: true, color: hl ? th.onAccent : th.text, font: th.headingFont }], 'middle'));
      rowList(c.points, x + 0.3, TOP + 1.0, cw - 0.6, ch - 1.15, th, prims, { max: 22, min: 13, gap: 14, color: hl ? th.accent : th.muted });
    });
    if (s.subtitle) {
      const y = TOP + ch + 0.2;
      prims.push({ kind: 'rect', x: MX, y, w: CW, h: verdictH, fill: th.accent, alpha: 0.14, radius: 0.1 });
      prims.push({ kind: 'rect', x: MX, y, w: 0.09, h: verdictH, fill: th.accent });
      prims.push(T(MX + 0.35, y, CW - 0.6, verdictH, [{ text: s.subtitle, size: fitSize(s.subtitle, CW - 0.6, verdictH - 0.1, 20, 13, th.bodyFont, true), bold: true, color: th.text, font: th.bodyFont }], 'middle'));
    }
  },

  stats(s, ctx, prims) {
    const th = ctx.theme;
    chrome(s, ctx, prims);
    const stats = s.stats || [];
    const n = stats.length;
    const gap = 0.3;
    const cw = (CW - gap * (n - 1)) / n;
    const ch = 3.9;
    const y = TOP + 0.2;
    stats.forEach((st, i) => {
      const x = MX + i * (cw + gap);
      prims.push(...card(th, x, y, cw, ch));
      prims.push({ kind: 'rect', x, y, w: cw, h: 0.1, fill: th.chart[i % th.chart.length], radius: 0.04 });
      const vs = fitSize(st.value, cw - 0.5, 1.3, 64, 30, th.headingFont, true);
      prims.push(T(x + 0.25, y + 0.4, cw - 0.5, 1.35, [{ text: st.value, size: vs, bold: true, color: th.chart[i % th.chart.length], font: th.headingFont }], 'middle'));
      const ls = fitSize(st.label, cw - 0.5, 0.95, 20, 13, th.bodyFont, true);
      prims.push(T(x + 0.25, y + 1.9, cw - 0.5, 0.95, [{ text: st.label, size: ls, bold: true, color: th.text, font: th.bodyFont }], 'top'));
      if (st.detail) prims.push(T(x + 0.25, y + 2.75, cw - 0.5, 1.0, [{ text: st.detail, size: fitSize(st.detail, cw - 0.5, 1.0, 15, 11, th.bodyFont), color: th.muted, font: th.bodyFont }], 'top'));
    });
  },

  big_number(s, ctx, prims) {
    const th = ctx.theme;
    chrome(s, ctx, prims);
    const st = (s.stats || [])[0];
    if (!st) return;
    const lw = 6.6;
    const vs = fitSize(st.value, lw, 2.3, 130, 54, th.headingFont, true);
    prims.push(T(MX, TOP + 0.1, lw, 2.4, [{ text: st.value, size: vs, bold: true, color: th.accent, font: th.headingFont }], 'middle'));
    prims.push({ kind: 'rect', x: MX, y: TOP + 2.6, w: 1.0, h: 0.07, fill: th.accent2 });
    prims.push(T(MX, TOP + 2.8, lw, 1.5, [{ text: st.label, size: fitSize(st.label, lw, 1.5, 26, 15, th.bodyFont, true), bold: true, color: th.text, font: th.bodyFont }], 'top'));
    const px = MX + lw + 0.5;
    const pw = SLIDE_W - MX - px;
    const ph = BOTTOM - TOP - (s.source ? 0.1 : 0);
    prims.push(...card(th, px, TOP, pw, ph));
    const ctxLines = [...(st.detail ? [st.detail] : []), ...(s.bullets || [])].slice(0, 4);
    rowList(ctxLines, px + 0.35, TOP + 0.4, pw - 0.7, ph - 0.7, th, prims, { max: 20, min: 13, gap: 16, color: th.accent2 });
  },

  timeline(s, ctx, prims) {
    const th = ctx.theme;
    chrome(s, ctx, prims);
    const steps = s.steps || [];
    const n = steps.length;
    const sw = CW / n;
    const ly = TOP + 1.15;
    prims.push({ kind: 'line', x1: MX + sw / 2, y1: ly, x2: MX + CW - sw / 2, y2: ly, color: th.border, width: 3 });
    steps.forEach((st, i) => {
      const cx = MX + sw * i + sw / 2;
      const col = th.chart[i % th.chart.length];
      prims.push(T(cx - sw / 2 + 0.05, TOP + 0.15, sw - 0.1, 0.5, [{ text: clip(st.label, 22), size: 15, bold: true, color: col, align: 'center', font: th.bodyFont }], 'middle'));
      prims.push({ kind: 'ellipse', x: cx - 0.22, y: ly - 0.22, w: 0.44, h: 0.44, fill: col });
      prims.push({ kind: 'ellipse', x: cx - 0.09, y: ly - 0.09, w: 0.18, h: 0.18, fill: th.bg });
      const bx = cx - sw / 2 + 0.1;
      const bw = sw - 0.2;
      const ts = fitSize(st.title, bw, 1.0, 20, 13, th.headingFont, true);
      prims.push(T(bx, ly + 0.5, bw, 1.0, [{ text: st.title, size: ts, bold: true, color: th.text, align: 'center', font: th.headingFont }], 'top'));
      if (st.detail) prims.push(T(bx, ly + 1.55, bw, 1.9, [{ text: st.detail, size: fitSize(st.detail, bw, 1.9, 15, 11, th.bodyFont), color: th.muted, align: 'center', font: th.bodyFont }], 'top'));
    });
  },

  quote(s, ctx, prims) {
    const th = ctx.theme;
    prims.push({ kind: 'rect', x: 0, y: 0, w: 0.28, h: SLIDE_H, fill: th.accent });
    prims.push(T(MX + 0.2, 0.55, 2, 2.2, [{ text: '\u201C', size: 200, bold: true, color: th.accent, font: 'Georgia' }], 'top'));
    const q = s.quote;
    if (q) {
      const w = 10.6;
      const size = fitSize(q.text, w, 3.0, 38, 20, 'Georgia');
      prims.push(T(MX + 0.9, 2.15, w, 3.1, [{ text: q.text, size, italic: true, color: th.text, font: 'Georgia' }], 'middle'));
      const who = [q.author, q.role].filter(Boolean).join('  ·  ');
      if (who) {
        prims.push({ kind: 'rect', x: MX + 0.9, y: 5.55, w: 0.7, h: 0.06, fill: th.accent2 });
        prims.push(T(MX + 0.9, 5.7, w, 0.5, [{ text: who, size: 16, bold: true, color: th.muted, font: th.bodyFont }], 'top'));
      }
    }
    footer(s, ctx, prims);
    if (s.title) prims.push(T(MX + 0.9, 0.62, 8, 0.4, [{ text: clip(s.title.toUpperCase(), 50), size: 12, bold: true, color: th.muted, font: th.bodyFont }], 'middle'));
  },

  chart(s, ctx, prims) {
    const th = ctx.theme;
    chrome(s, ctx, prims);
    const c = s.chart;
    if (!c) return;
    const hasTake = !!c.takeaway;
    const cw = hasTake ? 7.9 : CW;
    const ch = BOTTOM - TOP - (s.source ? 0.1 : 0);
    prims.push(...card(th, MX, TOP, cw, ch));
    let top = TOP + 0.15;
    let hh = ch - 0.3;
    if (c.title) {
      prims.push(T(MX + 0.3, TOP + 0.12, cw - 0.6, 0.45, [{ text: clip(c.title, 70), size: 15, bold: true, color: th.text, font: th.bodyFont }], 'middle'));
      top += 0.5;
      hh -= 0.5;
    }
    prims.push({ kind: 'chart', x: MX + 0.25, y: top, w: cw - 0.5, h: hh, chart: c, colors: th.chart, textColor: th.muted, gridColor: th.border, bg: th.surface, font: th.bodyFont });
    if (hasTake) {
      const px = MX + cw + 0.35;
      const pw = SLIDE_W - MX - px;
      prims.push({ kind: 'rect', x: px, y: TOP, w: pw, h: ch, fill: th.accent, radius: 0.12 });
      prims.push(T(px + 0.3, TOP + 0.35, pw - 0.6, 0.4, [{ text: 'À RETENIR', size: 12, bold: true, color: th.onAccent, font: th.bodyFont }], 'middle'));
      prims.push(T(px + 0.3, TOP + 0.9, pw - 0.6, ch - 1.2, [{ text: c.takeaway!, size: fitSize(c.takeaway!, pw - 0.6, ch - 1.2, 26, 15, th.bodyFont, true), bold: true, color: th.onAccent, font: th.bodyFont }], 'top'));
    }
  },

  table(s, ctx, prims) {
    const th = ctx.theme;
    chrome(s, ctx, prims);
    const t = s.table;
    if (!t) return;
    const cols = t.headers.length;
    const lens = t.headers.map((h, ci) => Math.max(8, h.length, ...t.rows.map((r) => (r[ci] || '').length)));
    const totalLen = lens.reduce((a, b) => a + b, 0);
    const widths = lens.map((l) => Math.max(1.4, (l / totalLen) * CW));
    const scale = CW / widths.reduce((a, b) => a + b, 0);
    const ws = widths.map((w) => w * scale);
    const avail = BOTTOM - TOP - (s.source ? 0.1 : 0);
    let size = 16;
    const rowHeights = (sz: number) => {
      const hh = Math.max(...t.headers.map((h, ci) => textHeightIn(h, ws[ci] - 0.3, sz, th.bodyFont, true))) + 0.3;
      const rr = t.rows.map((r) => Math.max(...r.map((c, ci) => textHeightIn(c, ws[ci] - 0.3, sz, th.bodyFont))) + 0.26);
      return { hh, rr, total: hh + rr.reduce((a, b) => a + b, 0) };
    };
    while (size > 10 && rowHeights(size).total > avail) size--;
    const { hh, rr } = rowHeights(size);
    let y = TOP;
    let x = MX;
    prims.push({ kind: 'rect', x: MX, y, w: CW, h: hh, fill: th.accent, radius: 0.08 });
    t.headers.forEach((h, ci) => {
      prims.push(T(x + 0.15, y, ws[ci] - 0.3, hh, [{ text: h, size, bold: true, color: th.onAccent, font: th.bodyFont }], 'middle'));
      x += ws[ci];
    });
    y += hh;
    t.rows.forEach((r, ri) => {
      prims.push({ kind: 'rect', x: MX, y, w: CW, h: rr[ri], fill: ri % 2 === 0 ? th.surface : th.surface2 });
      x = MX;
      r.forEach((c, ci) => {
        prims.push(T(x + 0.15, y, ws[ci] - 0.3, rr[ri], [{ text: c, size, bold: ci === 0, color: th.text, font: th.bodyFont }], 'middle'));
        x += ws[ci];
      });
      y += rr[ri];
    });
    prims.push({ kind: 'line', x1: MX, y1: y, x2: MX + CW, y2: y, color: th.border, width: 1 });
  },

  closing(s, ctx, prims) {
    const th = ctx.theme;
    decor(th, prims, 'closing');
    const img = hasImage(s);
    const x = th.dark ? 0.9 : 1.1;
    const iw = 3.9;
    const right = img ? SLIDE_W - iw - 0.35 : SLIDE_W - x; // bord droit de la zone de texte
    const tw = right - x;
    if (img) {
      prims.push(...imageBlock(s, SLIDE_W - iw, 0, iw, SLIDE_H));
      prims.push({ kind: 'rect', x: SLIDE_W - iw - 0.09, y: 0, w: 0.09, h: SLIDE_H, fill: th.accent });
    }
    prims.push({ kind: 'rect', x, y: 1.0, w: 1.1, h: 0.08, fill: th.accent });
    const size = fitSize(s.title, Math.min(tw, 10.8), 1.6, 48, 28, th.headingFont, true);
    prims.push(T(x, 1.25, Math.min(tw, 10.8), 1.7, [{ text: s.title, size, bold: true, color: th.text, font: th.headingFont }], 'top'));
    if (s.subtitle) prims.push(T(x, 3.0, Math.min(tw, 10.8), 0.7, [{ text: s.subtitle, size: fitSize(s.subtitle, Math.min(tw, 10.8), 0.7, 22, 14, th.bodyFont, true), bold: true, color: th.accent, font: th.bodyFont }], 'top'));
    const items = (s.bullets || []).slice(0, 4);
    const n = items.length;
    if (n > 0) {
      const gap = img ? 0.2 : 0.3;
      const bw = (tw - gap * (n - 1)) / n;
      items.forEach((t, i) => {
        const bx = x + i * (bw + gap);
        prims.push(...card(th, bx, 3.95, bw, 2.35));
        prims.push(T(bx + 0.25, 4.1, 1, 0.55, [{ text: String(i + 1).padStart(2, '0'), size: 24, bold: true, color: th.accent, font: th.headingFont }], 'middle'));
        prims.push(T(bx + 0.25, 4.75, bw - 0.5, 1.45, [{ text: t, size: fitSize(t, bw - 0.5, 1.45, 18, 12, th.bodyFont), color: th.text, font: th.bodyFont }], 'top'));
      });
    }
    prims.push(T(MX, 6.85, img ? tw + (x - MX) : CW, 0.35, [{ text: clip(ctx.deck.title, 90), size: 11, color: th.muted, font: th.bodyFont }], 'middle'));
  },

  sources(s, ctx, prims) {
    const th = ctx.theme;
    chrome(s, ctx, prims);
    const items = (s.bullets || []).slice(0, 12);
    const two = items.length > 5;
    const half = two ? Math.ceil(items.length / 2) : items.length;
    const w = two ? (CW - 0.5) / 2 : CW;
    [items.slice(0, half), items.slice(half)].forEach((list, ci) => {
      if (list.length === 0) return;
      const x = MX + ci * (w + 0.5);
      rowList(list, x, TOP + 0.05, w, BOTTOM - TOP, th, prims, { max: 16, min: 11, gap: 10, numbered: true });
    });
  },
};

export function layoutSlide(slide: DeckSlide, ctx: LayoutContext): SlideRender {
  const prims: Primitive[] = [];
  const build = builders[slide.layout] ?? builders.bullets;
  const bg = build(slide, ctx, prims);
  const notes = [slide.notes, slide.source ? `Source : ${slide.source}` : ''].filter(Boolean).join('\n\n');
  return { background: bg || ctx.theme.bg, primitives: prims, notes };
}

export function layoutDeck(deck: Deck): SlideRender[] {
  const theme = getTheme(deck.theme);
  let section = 0;
  return deck.slides.map((s, i) => {
    if (s.layout === 'section') section++;
    return layoutSlide(s, { deck, theme, index: i, total: deck.slides.length, sectionNo: section });
  });
}

// Exposés pour les tests
export const __internals = { wrapLines, listHeightIn };
