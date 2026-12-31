import { buildPdf } from './pdf';
import { buildPptx } from './pptx';
import type { Deck } from './types';

export function safeFileName(title: string, ext: string): string {
  const base = (title || 'presentation')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'presentation'}.${ext}`;
}

function save(bytes: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function downloadPptx(deck: Deck) {
  save(new Uint8Array(await buildPptx(deck)), safeFileName(deck.title, 'pptx'), 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
}
export function downloadPdf(deck: Deck) {
  save(new Uint8Array(buildPdf(deck)), safeFileName(deck.title, 'pdf'), 'application/pdf');
}
/** JSON sans les images intégrées (léger, réimportable pour régénérer). */
export function downloadJson(deck: Deck) {
  const slim = { ...deck, slides: deck.slides.map((s) => (s.image ? { ...s, image: { ...s.image, data: undefined } } : s)) };
  save(JSON.stringify(slim, null, 2), safeFileName(deck.title, 'json'), 'application/json');
}
