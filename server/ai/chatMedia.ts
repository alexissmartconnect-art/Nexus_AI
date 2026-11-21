/**
 * Pièces jointes binaires (images, PDF) des requêtes chat : extraction depuis le corps
 * client (parts image_url / file / inlineData, champ `attachments`) et capacités des modèles.
 */
import type { ChatMessage, MediaPart, ProviderId } from './types';

export const MAX_MEDIA_PER_REQUEST = 8;
/** ~15 Mo de base64 au total (≈ 11 Mo binaires) : sous la limite express (50 Mo) et les plafonds fournisseurs. */
export const MAX_MEDIA_BASE64_CHARS = 15_000_000;

const DATA_URL = /^data:([\w.+-]+\/[\w.+-]+)(?:;[^,]*)?;base64,(.+)$/s;
const ALLOWED_MIME = /^(image\/(png|jpe?g|webp|gif|heic|heif)|application\/pdf)$/i;

export function parseDataUrl(url: unknown, name?: string): MediaPart | null {
  if (typeof url !== 'string') return null;
  const m = DATA_URL.exec(url.trim());
  if (!m) return null;
  const mimeType = m[1].toLowerCase().replace('image/jpg', 'image/jpeg');
  if (!ALLOWED_MIME.test(mimeType)) return null;
  return { mimeType, data: m[2].replace(/\s+/g, ''), ...(name ? { name: String(name).slice(0, 120) } : {}) };
}

/** Parts média d'un contenu au format OpenAI/Gemini (tableau de blocs). */
export function mediaFromContent(content: unknown): MediaPart[] {
  if (!Array.isArray(content)) return [];
  const out: MediaPart[] = [];
  for (const b of content as any[]) {
    const part =
      parseDataUrl(b?.image_url?.url ?? (typeof b?.image_url === 'string' ? b.image_url : undefined)) ||
      parseDataUrl(b?.file?.file_data, b?.file?.filename) ||
      (b?.inlineData?.data && b?.inlineData?.mimeType ? parseDataUrl(`data:${b.inlineData.mimeType};base64,${b.inlineData.data}`) : null);
    if (part) out.push(part);
  }
  return out;
}

/** Pièces jointes du champ `attachments` (format client : { name, type, dataUrl, frames }). */
export function mediaFromAttachments(attachments: unknown): MediaPart[] {
  if (!Array.isArray(attachments)) return [];
  const out: MediaPart[] = [];
  for (const a of attachments as any[]) {
    const direct = parseDataUrl(a?.dataUrl, a?.name);
    if (direct) out.push(direct);
    if (Array.isArray(a?.frames)) for (const f of a.frames) { const p = parseDataUrl(f); if (p) out.push(p); }
  }
  return out;
}

/** Attache `extra` au dernier message utilisateur sans doublons, puis applique les plafonds (nombre, taille). */
export function attachMedia(messages: ChatMessage[], extra: MediaPart[]): ChatMessage[] {
  const all = messages.map((m) => ({ ...m, ...(m.media ? { media: [...m.media] } : {}) }));
  if (extra.length) {
    const lastUser = [...all].reverse().find((m) => m.role === 'user');
    if (lastUser) {
      const seen = new Set(all.flatMap((m) => m.media ?? []).map((x) => x.data.slice(0, 64) + x.data.length));
      const fresh = extra.filter((x) => !seen.has(x.data.slice(0, 64) + x.data.length));
      if (fresh.length) lastUser.media = [...(lastUser.media ?? []), ...fresh];
    }
  }
  // Plafonds : on garde les pièces les plus récentes (fin de conversation).
  let count = 0;
  let chars = 0;
  for (let i = all.length - 1; i >= 0; i -= 1) {
    const media = all[i].media;
    if (!media) continue;
    const kept: MediaPart[] = [];
    for (const x of media) {
      if (count >= MAX_MEDIA_PER_REQUEST || chars + x.data.length > MAX_MEDIA_BASE64_CHARS) continue;
      count += 1;
      chars += x.data.length;
      kept.push(x);
    }
    if (kept.length) all[i].media = kept;
    else delete all[i].media;
  }
  return all;
}

export function requestHasMedia(messages: ChatMessage[]): { images: boolean; pdf: boolean; pdfNeedsNative: boolean } {
  const media = messages.flatMap((m) => m.media ?? []);
  const pdfs = media.filter((x) => x.mimeType === 'application/pdf');
  return {
    images: media.some((x) => x.mimeType.startsWith('image/')),
    pdf: pdfs.length > 0,
    // PDF sans texte extractible (scan, image) : seul un modèle qui lit le PDF nativement peut y répondre.
    pdfNeedsNative: pdfs.some((x) => !x.textExtracted),
  };
}

export const MAX_PDF_TEXT_CHARS = 60_000;

/** Texte d'un PDF (base64) via pdfjs-dist, côté serveur. '' si illisible ou sans couche texte. */
export async function extractPdfText(base64: string, maxChars = MAX_PDF_TEXT_CHARS): Promise<string> {
  try {
    const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const data = new Uint8Array(Buffer.from(base64, 'base64'));
    const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: false, disableFontFace: true }).promise;
    let out = '';
    for (let i = 1; i <= Math.min(doc.numPages, 50) && out.length < maxChars; i += 1) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      out += tc.items.map((it: any) => (typeof it.str === 'string' ? it.str : '')).join(' ').replace(/\s+/g, ' ').trim() + '\n';
    }
    await doc.destroy?.();
    return out.trim().slice(0, maxChars);
  } catch {
    return '';
  }
}

/**
 * Recopie le texte des PDF joints dans le message utilisateur : un modèle texte (Groq, Mistral…) peut alors
 * les lire en repli. Les PDF sans couche texte restent réservés aux modèles à lecture PDF native.
 */
export async function withPdfText(messages: ChatMessage[], extract: (b64: string) => Promise<string> = extractPdfText): Promise<ChatMessage[]> {
  if (!messages.some((m) => m.media?.some((x) => x.mimeType === 'application/pdf' && !x.textExtracted))) return messages;
  return Promise.all(
    messages.map(async (m) => {
      if (!m.media?.some((x) => x.mimeType === 'application/pdf' && !x.textExtracted)) return m;
      let content = m.content;
      const media = await Promise.all(
        m.media.map(async (x) => {
          if (x.mimeType !== 'application/pdf' || x.textExtracted) return x;
          const text = await extract(x.data);
          if (text.replace(/\s/g, '').length < 20) return x;
          content += `\n\n[Contenu du PDF joint${x.name ? ` « ${x.name} »` : ''}]\n${text}`;
          return { ...x, textExtracted: true };
        })
      );
      return { ...m, content, media };
    })
  );
}

/**
 * Le modèle lit-il les images ? Liste blanche volontairement stricte : un modèle non reconnu
 * est considéré texte seul (jamais d'image envoyée à un modèle qui l'ignorerait en silence).
 */
export function supportsVision(provider: ProviderId, model: string): boolean {
  const m = String(model || '').toLowerCase();
  switch (provider) {
    case 'gemini':
      return /gemini|gemma-[34]/.test(m) && !/tts|transcribe|embedding/.test(m);
    case 'openrouter':
      return m === 'openrouter/free' // le routeur gratuit filtre lui-même sur les modèles vision quand une image est présente
        || /gemini|gemma-3|llama-4|qwen.*vl|qwen2\.5-vl|vision|pixtral|mistral-small-3|mistral-medium|gpt-4o|gpt-4\.1|gpt-5|claude|grok-4|kimi-vl|nemotron.*vl|internvl|molmo/.test(m);
    case 'groq':
      return /llama-4/.test(m);
    case 'mistral':
      return /pixtral|mistral-small|mistral-medium/.test(m);
    case 'openai':
      return /gpt-4o|gpt-4\.1|gpt-5|o3|o4/.test(m);
    case 'anthropic':
      return true;
    case 'zai':
      return /4\.6v|4-6v|vl|vision/i.test(m);
    default:
      return false;
  }
}

/** PDF lu nativement (pas seulement le texte extrait côté navigateur). */
export function supportsNativePdf(provider: ProviderId, model: string): boolean {
  if (provider === 'gemini') return supportsVision(provider, model);
  return provider === 'openrouter'; // OpenRouter : plugin file-parser (moteur pdf-text gratuit)
}
