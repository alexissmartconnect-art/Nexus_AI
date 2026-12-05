import { executeOrchestratedChat, generateMediaImage } from '../orchestratorEngine';
import type { ApiKeyRecord, Attachment } from '../../types';
import type { DeckImageFn, DeckLlm } from './generate';
import { isPortableImage } from './image';

/** Chaîne de modèles : le modèle choisi, puis le routeur automatique (qui lui-même bascule gratuit d'abord). */
export function modelChain(selected: string): string[] {
  const first = selected && selected.trim() ? selected.trim() : 'agnes/agnes-2.5-flash';
  return Array.from(new Set([first, 'agnes/agnes-3.0-flash', 'auto']));
}

/**
 * LLM texte : passe par la cascade serveur (quotas gratuits d'abord, clés du Coffre de l'utilisateur).
 * `webSearch` active la recherche web côté serveur (utile pour documenter un morceau
 * connu avant de rédiger un prompt Suno — mode Analyse).
 */
export function makeClientLlm(apiKeys: ApiKeyRecord[], opts: { webSearch?: boolean } = {}): DeckLlm {
  return async ({ model, system, user, signal, images }) => {
    const res = await executeOrchestratedChat({
      systemInstruction: system,
      messages: [{ id: `deck-${Date.now()}`, role: 'user', content: user, timestamp: new Date().toISOString() }],
      selectedModel: model,
      apiKeys,
      signal,
      suppressMcpTools: true,
      webSearch: opts.webSearch === true,
      attachments: images?.length ? images.map((dataUrl, i) => imageAttachment(dataUrl, i)) : undefined,
    });
    if (!res?.text?.trim()) throw new Error('Réponse vide du modèle.');
    return res.text;
  };
}

/** Image de référence (data URL) → pièce jointe vision de la cascade. */
export function imageAttachment(dataUrl: string, i = 0): Attachment {
  const type = /^data:([^;,]+)/.exec(dataUrl)?.[1] || 'image/jpeg';
  return { name: `reference-${i + 1}.${type.split('/')[1] || 'jpg'}`, type, size: Math.round((dataUrl.length * 3) / 4), dataUrl, mediaKind: 'image' };
}

function ratioFor(width: number, height: number): string {
  const r = width / height;
  if (r > 1.6) return '16:9';
  if (r > 1.2) return '4:3';
  if (r > 0.9) return '1:1';
  return '3:4';
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('Lecture de l\'image impossible.'));
    fr.readAsDataURL(blob);
  });
}

/** Convertit n'importe quelle image (WebP, AVIF…) en JPEG pour garantir un PPTX/PDF lisible partout. */
async function toJpegDataUrl(src: string, maxSide = 1280): Promise<string> {
  const blob = await (await fetch(src)).blob();
  const raw = await blobToDataUrl(blob);
  if (isPortableImage(raw)) return raw;
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible.');
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.9);
}

/** Images : /api/media/generate-image (Agnes gratuit → FLUX → Gemini → … ; payant seulement si activé et plafonné). */
export function makeClientImageFn(): DeckImageFn {
  return async ({ prompt, width, height, signal }) => {
    const res = await generateMediaImage({ prompt, engine: 'auto', aspectRatio: ratioFor(width, height), style: 'realistic' }, signal);
    const meta = res as unknown as { tier?: string; label?: string; freeTier?: boolean };
    const data = await toJpegDataUrl(res.proxyUrl || res.imageUrl);
    return { data, provider: meta.label || res.engine, free: meta.tier ? meta.tier === 'free' : !!meta.freeTier };
  };
}
