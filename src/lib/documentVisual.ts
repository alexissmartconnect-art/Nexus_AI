/**
 * Visuel d'un document pour la vidéo (image → vidéo Gemini Omni) : image jointe telle quelle, ou rendu de la
 * 1re page d'un PDF en JPEG (navigateur, sans réseau). Texte du document résumé en contexte court pour le prompt.
 */
import type { Attachment } from '../types';

const MAX_SIDE = 1280;

export async function renderPdfFirstPage(dataUrl: string): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const m = /^data:application\/pdf;base64,(.+)$/s.exec(dataUrl);
  if (!m) return null;
  const pdfjs: any = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  }
  const bin = atob(m[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const doc = await pdfjs.getDocument({ data: bytes }).promise;
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(2, MAX_SIDE / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL('image/jpeg', 0.88);
}

/** Pièce jointe → image de référence (data URL) + contexte texte court ; null si rien d'exploitable. */
export async function documentVisualFor(attachments: Attachment[]): Promise<{ image?: string; fromPdf: boolean; context?: string } | null> {
  const img = attachments.find((a) => typeof a.dataUrl === 'string' && /^data:image\/(png|jpe?g|webp);/i.test(a.dataUrl));
  if (img?.dataUrl) return { image: img.dataUrl, fromPdf: false };
  const pdf = attachments.find((a) => a.mediaKind === 'pdf' || /^data:application\/pdf/.test(String(a.dataUrl || '')));
  if (!pdf) {
    const doc = attachments.find((a) => typeof a.text === 'string' && a.text.trim());
    return doc ? { fromPdf: false, context: doc.text!.replace(/\s+/g, ' ').slice(0, 600) } : null;
  }
  const image = pdf.dataUrl ? await renderPdfFirstPage(pdf.dataUrl).catch(() => null) : null;
  const context = typeof pdf.text === 'string' && pdf.text.trim() ? pdf.text.replace(/\s+/g, ' ').slice(0, 600) : undefined;
  return { ...(image ? { image } : {}), fromPdf: true, ...(context ? { context } : {}) };
}
