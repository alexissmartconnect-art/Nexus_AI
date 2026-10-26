import { jsPDF } from 'jspdf';
import { SLIDE_H, SLIDE_W, type Deck, type Para, type Primitive } from './types';
import { layoutDeck } from './layouts';
import { chartShapes } from './chart';
import { imageInfo } from './image';
import { isSerif, LINE_HEIGHT } from './text';

/** Texte compatible polices standard PDF (WinAnsi) : remplace ou retire les caractères non pris en charge. */
export function winAnsi(text: string): string {
  return String(text)
    .replace(/[\u00A0\u202F\u2009\u2007]/g, ' ')
    .replace(/[\u2192\u21D2\u27F6]/g, '->')
    .replace(/[\u2190]/g, '<-')
    .replace(/[\u2713\u2714\u2705]/g, '+')
    .replace(/[\u2717\u2718\u274C]/g, 'x')
    .replace(/[\u2212]/g, '-')
    .replace(/[\u2264]/g, '<=').replace(/[\u2265]/g, '>=')
    .replace(/\u2026/g, '...')
    .replace(/[^\x09\x0A\x20-\x7E\u00A1-\u00FF\u2018\u2019\u201C\u201D\u2013\u2014\u2022\u20AC\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u2020\u2021\u2122]/g, '');
}

function setAlpha(doc: jsPDF, a?: number) {
  doc.setGState(new (doc as any).GState({ opacity: a ?? 1, 'stroke-opacity': a ?? 1 }));
}

function drawPara(doc: jsPDF, p: Extract<Primitive, { kind: 'text' }>) {
  const lines: { text: string; para: Para }[] = [];
  let total = 0;
  p.paras.forEach((para) => {
    const serif = isSerif(para.font || '');
    doc.setFont(serif ? 'times' : 'helvetica', para.bold && para.italic ? 'bolditalic' : para.bold ? 'bold' : para.italic ? 'italic' : 'normal');
    doc.setFontSize(para.size);
    const wrapped = doc.splitTextToSize(winAnsi(para.text), p.w) as string[];
    wrapped.forEach((t) => lines.push({ text: t, para }));
    total += wrapped.length * (para.size / 72) * LINE_HEIGHT + (para.after ?? 0) / 72;
  });
  let y = p.valign === 'middle' ? p.y + (p.h - total) / 2 : p.valign === 'bottom' ? p.y + p.h - total : p.y;
  lines.forEach(({ text, para }) => {
    const serif = isSerif(para.font || '');
    doc.setFont(serif ? 'times' : 'helvetica', para.bold && para.italic ? 'bolditalic' : para.bold ? 'bold' : para.italic ? 'italic' : 'normal');
    doc.setFontSize(para.size);
    doc.setTextColor(`#${para.color}`);
    const lh = (para.size / 72) * LINE_HEIGHT;
    const align = para.align || 'left';
    const x = align === 'center' ? p.x + p.w / 2 : align === 'right' ? p.x + p.w : p.x;
    doc.text(text, x, y + lh * 0.8, { align });
    y += lh;
  });
}

function draw(doc: jsPDF, p: Primitive) {
  switch (p.kind) {
    case 'rect': {
      if (p.alpha !== undefined) setAlpha(doc, p.alpha);
      const style = p.fill && p.line ? 'FD' : p.fill ? 'F' : 'S';
      if (p.fill) doc.setFillColor(`#${p.fill}`);
      if (p.line) {
        doc.setDrawColor(`#${p.line}`);
        doc.setLineWidth((p.lineW ?? 0.75) / 72);
      }
      if (p.radius) doc.roundedRect(p.x, p.y, p.w, p.h, Math.min(p.radius, p.h / 2, p.w / 2), Math.min(p.radius, p.h / 2, p.w / 2), style);
      else doc.rect(p.x, p.y, p.w, p.h, style);
      if (p.alpha !== undefined) setAlpha(doc, 1);
      return;
    }
    case 'ellipse': {
      if (p.alpha !== undefined) setAlpha(doc, p.alpha);
      if (p.fill) doc.setFillColor(`#${p.fill}`);
      if (p.line) {
        doc.setDrawColor(`#${p.line}`);
        doc.setLineWidth((p.lineW ?? 0.75) / 72);
      }
      doc.ellipse(p.x + p.w / 2, p.y + p.h / 2, p.w / 2, p.h / 2, p.fill && p.line ? 'FD' : p.fill ? 'F' : 'S');
      if (p.alpha !== undefined) setAlpha(doc, 1);
      return;
    }
    case 'line':
      if (p.alpha !== undefined) setAlpha(doc, p.alpha);
      doc.setDrawColor(`#${p.color}`);
      doc.setLineWidth((p.width ?? 1) / 72);
      doc.setLineCap('round');
      doc.line(p.x1, p.y1, p.x2, p.y2);
      if (p.alpha !== undefined) setAlpha(doc, 1);
      return;
    case 'poly': {
      const [first, ...rest] = p.points;
      if (!first) return;
      doc.setFillColor(`#${p.fill}`);
      doc.setDrawColor(`#${p.fill}`);
      doc.setLineWidth(0.01);
      let px = first[0];
      let py = first[1];
      const segs = rest.map(([x, y]) => {
        const s: [number, number] = [x - px, y - py];
        px = x;
        py = y;
        return s;
      });
      doc.lines(segs, first[0], first[1], [1, 1], 'FD', true);
      return;
    }
    case 'text':
      drawPara(doc, p);
      return;
    case 'image': {
      const info = imageInfo(p.data);
      if (!info) return;
      const ratio = p.ratio || info.width / info.height;
      // « cover » : l'image remplit la boîte, l'excédent est coupé par un clip.
      let dw = p.w;
      let dh = p.w / ratio;
      if (dh < p.h) {
        dh = p.h;
        dw = p.h * ratio;
      }
      const dx = p.x + (p.w - dw) / 2;
      const dy = p.y + (p.h - dh) / 2;
      doc.saveGraphicsState();
      doc.rect(p.x, p.y, p.w, p.h, null as any);
      (doc as any).clip();
      (doc as any).discardPath?.();
      doc.addImage(p.data, info.format === 'jpeg' ? 'JPEG' : 'PNG', dx, dy, dw, dh, undefined, 'FAST');
      doc.restoreGraphicsState();
      return;
    }
    case 'chart':
      chartShapes(p).forEach((s) => draw(doc, s));
      return;
  }
}

/** Construit un PDF vectoriel (textes sélectionnables) 16:9, une page par diapositive. */
export function buildPdf(deck: Deck): Uint8Array {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'in', format: [SLIDE_W, SLIDE_H], compress: true });
  doc.setProperties({ title: winAnsi(deck.title), author: winAnsi(deck.author || 'Nexus III'), subject: winAnsi(deck.subtitle || deck.title) });
  const rendered = layoutDeck(deck);
  rendered.forEach((r, i) => {
    if (i > 0) doc.addPage([SLIDE_W, SLIDE_H], 'landscape');
    doc.setFillColor(`#${r.background}`);
    doc.rect(0, 0, SLIDE_W, SLIDE_H, 'F');
    r.primitives.forEach((p) => draw(doc, p));
  });
  return new Uint8Array(doc.output('arraybuffer'));
}
