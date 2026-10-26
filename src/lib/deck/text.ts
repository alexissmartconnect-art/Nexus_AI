/**
 * Mesure et ajustement du texte (sans navigateur ni police réelle).
 * Largeur moyenne d'un caractère en « em » : volontairement prudente pour que le texte tienne
 * aussi bien en PowerPoint (Calibri/Georgia) qu'en PDF (Helvetica/Times) et à l'écran.
 */
const EM_SANS = 0.53;
const EM_SERIF = 0.575;
const BOLD_FACTOR = 1.06;
export const LINE_HEIGHT = 1.2;

export function isSerif(font: string): boolean {
  return /georgia|times|serif|garamond|cambria/i.test(font) && !/sans/i.test(font);
}

export function charWidthIn(sizePt: number, font: string, bold = false): number {
  return (sizePt / 72) * (isSerif(font) ? EM_SERIF : EM_SANS) * (bold ? BOLD_FACTOR : 1);
}

/** Découpe en lignes (retour à la ligne glouton par mots, mots trop longs coupés). */
export function wrapLines(text: string, widthIn: number, sizePt: number, font: string, bold = false): string[] {
  const maxChars = Math.max(1, Math.floor(widthIn / charWidthIn(sizePt, font, bold)));
  const out: string[] = [];
  for (const para of String(text).split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push('');
      continue;
    }
    let line = '';
    for (let w of words) {
      while (w.length > maxChars) {
        if (line) {
          out.push(line);
          line = '';
        }
        out.push(w.slice(0, maxChars));
        w = w.slice(maxChars);
      }
      if (!line) line = w;
      else if ((line + ' ' + w).length <= maxChars) line += ' ' + w;
      else {
        out.push(line);
        line = w;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export function textHeightIn(text: string, widthIn: number, sizePt: number, font: string, bold = false): number {
  return wrapLines(text, widthIn, sizePt, font, bold).length * (sizePt / 72) * LINE_HEIGHT;
}

/** Plus grande taille (≤ max, ≥ min) pour laquelle le texte tient dans la boîte. */
export function fitSize(text: string, widthIn: number, heightIn: number, maxPt: number, minPt: number, font: string, bold = false): number {
  for (let s = maxPt; s >= minPt; s -= 1) {
    if (textHeightIn(text, widthIn, s, font, bold) <= heightIn + 1e-6) return s;
  }
  return minPt;
}

/** Coupe proprement (mot entier) en ajoutant « … » pour tenir dans maxChars. */
export function clip(text: string, maxChars: number): string {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= maxChars) return t;
  const cut = t.slice(0, maxChars - 1);
  // Préfère s'arrêter à une fin de phrase complète plutôt que de couper en plein milieu.
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (end > maxChars * 0.45) return cut.slice(0, end + 1);
  const sp = cut.lastIndexOf(' ');
  const base = sp > maxChars * 0.5 ? cut.slice(0, sp) : cut;
  return base.replace(/[\s,;:.\-–—]+$/, '') + '…';
}

/** Taille de liste de puces : plus grande taille où toute la liste tient. */
export function fitList(items: string[], widthIn: number, heightIn: number, maxPt: number, minPt: number, font: string, gapPt: number, indentIn = 0.28): number {
  for (let s = maxPt; s >= minPt; s -= 1) {
    const h = items.reduce((acc, t) => acc + textHeightIn(t, widthIn - indentIn, s, font) + gapPt / 72, 0);
    if (h <= heightIn + 1e-6) return s;
  }
  return minPt;
}

export function listHeightIn(items: string[], widthIn: number, sizePt: number, font: string, gapPt: number, indentIn = 0.28): number {
  return items.reduce((acc, t) => acc + textHeightIn(t, widthIn - indentIn, sizePt, font) + gapPt / 72, 0);
}
