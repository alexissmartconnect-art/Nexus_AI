import PptxGenJS from 'pptxgenjs';
import { SLIDE_H, SLIDE_W, type Deck, type Primitive } from './types';
import { layoutDeck } from './layouts';
import { imageInfo } from './image';

type Pptx = InstanceType<typeof PptxGenJS>;
type PptxSlide = ReturnType<Pptx['addSlide']>;

const alphaToTransparency = (a?: number) => (a === undefined ? 0 : Math.round((1 - a) * 100));

function drawText(slide: PptxSlide, p: Extract<Primitive, { kind: 'text' }>) {
  const runs = p.paras.map((para, i) => ({
    text: para.text,
    options: {
      breakLine: i < p.paras.length - 1,
      fontSize: para.size,
      bold: !!para.bold,
      italic: !!para.italic,
      color: para.color,
      fontFace: para.font || 'Calibri',
      align: para.align || 'left',
      paraSpaceAfter: para.after ?? 0,
    },
  }));
  slide.addText(runs as any, {
    x: p.x, y: p.y, w: p.w, h: p.h, margin: 0, valign: p.valign || 'top', fit: 'none', wrap: true,
  } as any);
}

function drawChart(pptx: Pptx, slide: PptxSlide, p: Extract<Primitive, { kind: 'chart' }>) {
  const c = p.chart;
  const T = pptx.ChartType;
  const data = c.series.map((s) => ({ name: s.name, labels: c.labels, values: s.values }));
  const base: Record<string, unknown> = {
    x: p.x, y: p.y, w: p.w, h: p.h,
    chartColors: p.colors,
    showTitle: false,
    catAxisLabelColor: p.textColor, valAxisLabelColor: p.textColor,
    catAxisLabelFontFace: p.font, valAxisLabelFontFace: p.font,
    catAxisLabelFontSize: 12, valAxisLabelFontSize: 11,
    valGridLine: { color: p.gridColor, size: 0.75 },
    catGridLine: { style: 'none' },
    showValue: true,
    dataLabelColor: p.textColor, dataLabelFontSize: 12, dataLabelFontFace: p.font, dataLabelFontBold: true,
    showLegend: c.series.length > 1,
    legendPos: 'b', legendColor: p.textColor, legendFontSize: 12, legendFontFace: p.font,
  };
  const unitFmt = c.unit === '%' ? '#,##0.#" %"' : c.unit ? `#,##0.#" ${c.unit.replace(/"/g, '')}"` : '#,##0.#';
  if (c.kind === 'pie' || c.kind === 'doughnut') {
    slide.addChart(c.kind === 'pie' ? T.pie : T.doughnut, [data[0]] as any, {
      ...base,
      chartColors: c.labels.map((_, i) => p.colors[i % p.colors.length]),
      showLegend: true, legendPos: 'r', showPercent: true, showValue: false,
      dataLabelColor: 'FFFFFF', dataLabelFontSize: 13,
      ...(c.kind === 'doughnut' ? { holeSize: 58 } : {}),
      dataBorder: { pt: 2, color: p.bg },
    } as any);
    return;
  }
  if (c.kind === 'line') {
    slide.addChart(T.line, data as any, { ...base, lineSize: 3, lineDataSymbolSize: 9, valAxisLabelFormatCode: '#,##0.#', dataLabelFormatCode: unitFmt, dataLabelPosition: 't' } as any);
    return;
  }
  slide.addChart(T.bar, data as any, {
    ...base,
    chartColors: c.series.length === 1 ? [p.colors[0]] : p.colors,
    barDir: c.kind === 'hbar' ? 'bar' : 'col',
    barGapWidthPct: 60,
    valAxisLabelFormatCode: '#,##0.#',
    dataLabelFormatCode: unitFmt,
    dataLabelPosition: 'outEnd',
    ...(c.kind === 'hbar' ? { catAxisOrientation: 'maxMin' } : {}),
  } as any);
}

function draw(pptx: Pptx, slide: PptxSlide, p: Primitive) {
  switch (p.kind) {
    case 'rect':
      slide.addShape(p.radius ? pptx.ShapeType.roundRect : pptx.ShapeType.rect, {
        x: p.x, y: p.y, w: p.w, h: p.h,
        fill: p.fill ? { color: p.fill, transparency: alphaToTransparency(p.alpha) } : { type: 'none' },
        line: p.line ? { color: p.line, width: p.lineW ?? 0.75 } : { type: 'none' },
        ...(p.radius ? { rectRadius: Math.min(p.radius, Math.min(p.w, p.h) / 2) } : {}),
      } as any);
      return;
    case 'ellipse':
      slide.addShape(pptx.ShapeType.ellipse, {
        x: p.x, y: p.y, w: p.w, h: p.h,
        fill: p.fill ? { color: p.fill, transparency: alphaToTransparency(p.alpha) } : { type: 'none' },
        line: p.line ? { color: p.line, width: p.lineW ?? 0.75 } : { type: 'none' },
      } as any);
      return;
    case 'line':
      slide.addShape(pptx.ShapeType.line, {
        x: Math.min(p.x1, p.x2), y: Math.min(p.y1, p.y2), w: Math.abs(p.x2 - p.x1), h: Math.abs(p.y2 - p.y1),
        flipV: (p.y2 < p.y1) !== (p.x2 < p.x1),
        line: { color: p.color, width: p.width ?? 1 },
      } as any);
      return;
    case 'text':
      drawText(slide, p);
      return;
    case 'image': {
      const ratio = p.ratio || p.w / p.h;
      const info = imageInfo(p.data);
      if (!info) return;
      const b64 = p.data.replace(/^data:/, '');
      slide.addImage({
        data: b64, x: p.x, y: p.y, w: p.w, h: p.w / ratio,
        altText: p.alt || '',
        sizing: { type: 'cover', w: p.w, h: p.h },
      } as any);
      return;
    }
    case 'chart':
      drawChart(pptx, slide, p);
      return;
    case 'poly':
      return; // les polygones ne servent qu'aux graphiques PDF / aperçu
  }
}

/** Construit un .pptx éditable (graphiques natifs, notes orateur, 16:9). */
export async function buildPptx(deck: Deck): Promise<Uint8Array> {
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: 'DECK_16_9', width: SLIDE_W, height: SLIDE_H });
  pptx.layout = 'DECK_16_9';
  pptx.title = deck.title;
  pptx.author = deck.author || 'Nexus III';
  pptx.subject = deck.subtitle || deck.title;
  pptx.company = 'Nexus III';
  const rendered = layoutDeck(deck);
  rendered.forEach((r) => {
    const slide = pptx.addSlide();
    slide.background = { color: r.background };
    r.primitives.forEach((p) => draw(pptx, slide, p));
    if (r.notes) slide.addNotes(r.notes);
  });
  const out = (await pptx.write({ outputType: 'uint8array' })) as Uint8Array;
  return out;
}
