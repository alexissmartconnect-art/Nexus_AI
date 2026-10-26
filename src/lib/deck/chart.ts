import type { Primitive } from './types';
import { clip } from './text';

type ChartPrim = Extract<Primitive, { kind: 'chart' }>;

export function formatValue(v: number, unit?: string): string {
  const abs = Math.abs(v);
  let s: string;
  if (abs >= 1000 || Number.isInteger(v)) s = Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  else s = (Math.round(v * 10) / 10).toString().replace('.', ',');
  return unit ? `${s}${unit === '%' ? ' %' : ' ' + unit}` : s;
}

/** Valeur maximale « ronde » pour l'axe et pas de graduation. */
export function niceScale(max: number, ticks = 4): { max: number; step: number } {
  if (!(max > 0)) return { max: 1, step: 1 / ticks };
  const raw = max / ticks;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  return { max: step * Math.ceil(max / step - 1e-9), step };
}

function arc(cx: number, cy: number, r: number, a0: number, a1: number): [number, number][] {
  const pts: [number, number][] = [[cx, cy]];
  const n = Math.max(2, Math.ceil(((a1 - a0) / (2 * Math.PI)) * 72));
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

/** Dessine un graphique avec des primitives simples (PDF et aperçu ; le PPTX utilise un graphique natif). */
export function chartShapes(p: ChartPrim): Primitive[] {
  const out: Primitive[] = [];
  const { chart: c, colors, textColor, gridColor, font } = p;
  const label = (x: number, y: number, w: number, h: number, text: string, size: number, align: 'left' | 'center' | 'right' = 'center', color = textColor, bold = false): Primitive => ({
    kind: 'text', x, y, w, h, valign: 'middle', paras: [{ text, size, color, align, font, bold }],
  });

  if (c.kind === 'pie' || c.kind === 'doughnut') {
    const vals = c.series[0].values;
    const total = vals.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const legendW = Math.min(4.2, p.w * 0.45);
    const d = Math.min(p.h, p.w - legendW - 0.3) * 0.96;
    const cx = p.x + d / 2 + 0.1;
    const cy = p.y + p.h / 2;
    let a = -Math.PI / 2;
    vals.forEach((v, i) => {
      const da = (Math.max(0, v) / total) * Math.PI * 2;
      if (da > 0) out.push({ kind: 'poly', points: arc(cx, cy, d / 2, a, a + da), fill: colors[i % colors.length] });
      a += da;
    });
    if (c.kind === 'doughnut') out.push({ kind: 'ellipse', x: cx - d * 0.3, y: cy - d * 0.3, w: d * 0.6, h: d * 0.6, fill: p.bg });
    const lx = p.x + d + 0.5;
    const rowH = Math.min(0.55, p.h / vals.length);
    const y0 = p.y + (p.h - rowH * vals.length) / 2;
    vals.forEach((v, i) => {
      const y = y0 + i * rowH;
      out.push({ kind: 'rect', x: lx, y: y + rowH / 2 - 0.09, w: 0.18, h: 0.18, fill: colors[i % colors.length], radius: 0.03 });
      out.push(label(lx + 0.3, y, p.x + p.w - lx - 0.3, rowH, `${clip(c.labels[i], 28)}  ${Math.round((Math.max(0, v) / total) * 100)} %`, 13, 'left', textColor));
    });
    return out;
  }

  const multi = c.series.length > 1;
  const legendH = multi ? 0.4 : 0;
  const area = { x: p.x, y: p.y + 0.1, w: p.w, h: p.h - legendH - 0.1 };
  if (multi) {
    let lx = p.x;
    c.series.forEach((s, i) => {
      out.push({ kind: 'rect', x: lx, y: p.y + p.h - 0.28, w: 0.16, h: 0.16, fill: colors[i % colors.length], radius: 0.03 });
      const w = Math.min(2.6, 0.3 + s.name.length * 0.1);
      out.push(label(lx + 0.24, p.y + p.h - 0.4, w, 0.4, clip(s.name, 22), 12, 'left'));
      lx += w + 0.5;
    });
  }
  const all = c.series.flatMap((s) => s.values);
  const max = Math.max(...all, 0);
  const min = Math.min(...all, 0);
  const { max: top, step } = niceScale(max);
  const bottom = min < 0 ? -niceScale(-min).max : 0;
  const span = top - bottom || 1;
  const n = c.labels.length;

  if (c.kind === 'hbar') {
    const lw = Math.min(3.0, Math.max(1.2, Math.max(...c.labels.map((l) => l.length)) * 0.095));
    const vw = 1.1;
    const px = area.x + lw + 0.15;
    const pw = area.w - lw - 0.15 - vw;
    const bandH = area.h / n;
    const barH = Math.min(0.55, (bandH * 0.72) / c.series.length);
    out.push({ kind: 'line', x1: px, y1: area.y, x2: px, y2: area.y + area.h, color: gridColor, width: 1 });
    c.labels.forEach((l, i) => {
      const by = area.y + i * bandH;
      out.push(label(area.x, by, lw, bandH, clip(l, 30), 13, 'right'));
      c.series.forEach((s, si) => {
        const v = s.values[i];
        const bw = Math.max(0.02, (Math.max(0, v) / top) * pw);
        const y = by + (bandH - barH * c.series.length) / 2 + si * barH;
        out.push({ kind: 'rect', x: px, y, w: bw, h: barH * 0.86, fill: colors[si % colors.length], radius: 0.04 });
        out.push(label(px + bw + 0.08, y, vw, barH * 0.86, formatValue(v, c.unit), 12, 'left', textColor, true));
      });
    });
    return out;
  }

  const axisW = 0.95;
  const labH = 0.5;
  const px = area.x + axisW;
  const pw = area.w - axisW - 0.1;
  const py = area.y + 0.3;
  const ph = area.h - labH - 0.3;
  for (let v = bottom; v <= top + 1e-9; v += step) {
    const y = py + ph - ((v - bottom) / span) * ph;
    out.push({ kind: 'line', x1: px, y1: y, x2: px + pw, y2: y, color: gridColor, width: v === 0 ? 1.5 : 0.75 });
    out.push(label(area.x, y - 0.15, axisW - 0.1, 0.3, formatValue(v), 11, 'right'));
  }
  const band = pw / n;
  c.labels.forEach((l, i) => out.push(label(px + i * band, py + ph + 0.06, band, labH - 0.06, clip(l, band > 1.6 ? 22 : 12), band > 1.6 ? 12 : 11)));
  const yOf = (v: number) => py + ph - ((v - bottom) / span) * ph;

  if (c.kind === 'bar') {
    const groupW = band * 0.68;
    const bw = groupW / c.series.length;
    c.series.forEach((s, si) =>
      s.values.forEach((v, i) => {
        const x = px + i * band + (band - groupW) / 2 + si * bw;
        const y0 = yOf(0);
        const y1 = yOf(v);
        out.push({ kind: 'rect', x: x + 0.02, y: Math.min(y0, y1), w: bw - 0.04, h: Math.max(0.02, Math.abs(y0 - y1)), fill: colors[si % colors.length], radius: 0.04 });
        if (c.series.length === 1 || n <= 6) out.push(label(x - 0.2, Math.min(y0, y1) - 0.3, bw + 0.4, 0.28, formatValue(v, c.unit), 12, 'center', textColor, true));
      }),
    );
  } else {
    c.series.forEach((s, si) => {
      const col = colors[si % colors.length];
      const pts = s.values.map((v, i) => [px + i * band + band / 2, yOf(v)] as [number, number]);
      for (let i = 0; i < pts.length - 1; i++) out.push({ kind: 'line', x1: pts[i][0], y1: pts[i][1], x2: pts[i + 1][0], y2: pts[i + 1][1], color: col, width: 3.5 });
      pts.forEach(([x, y], i) => {
        out.push({ kind: 'ellipse', x: x - 0.09, y: y - 0.09, w: 0.18, h: 0.18, fill: col });
        if (c.series.length === 1 || n <= 6) out.push(label(x - 0.6, y - 0.4, 1.2, 0.28, formatValue(s.values[i], c.unit), 12, 'center', textColor, true));
      });
    });
  }
  return out;
}
