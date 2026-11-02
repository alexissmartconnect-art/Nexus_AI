/**
 * Routage des pièces jointes côté client : quels modèles lisent réellement une image.
 * Miroir de server/ai/chatMedia.ts (supportsVision) — liste blanche stricte : un modèle
 * inconnu est traité comme texte seul pour ne jamais « perdre » une image en silence.
 */
import type { Attachment } from '../types';

export function attachmentsNeedVision(attachments: Attachment[] = []): boolean {
  return attachments.some(
    (a) => a.mediaKind === 'image' || (a.frames?.length ?? 0) > 0 || Boolean(a.dataUrl?.startsWith('data:image/')) || Boolean(a.type?.startsWith('image/'))
  );
}

export function clientModelSeesImages(provider: string, model: string): boolean {
  const p = String(provider || '').toLowerCase();
  const m = String(model || '').toLowerCase().replace(/^(openrouter|groq|gemini|google|mistral|openai)\//, '');
  switch (p) {
    case 'gemini':
    case 'google':
      return /gemini|gemma-[34]/.test(m) && !/tts|transcribe|embedding/.test(m);
    case 'openrouter':
      return m === 'free' || m === 'openrouter/free'
        || /gemini|gemma-3|gemma-4|llama-4|qwen.*vl|qwen2\.5-vl|vision|pixtral|mistral-small-3|mistral-medium|gpt-4o|gpt-4\.1|gpt-5|claude|grok-4|kimi-vl|nemotron.*vl|internvl|molmo/.test(m);
    case 'groq':
      return /llama-4/.test(m);
    case 'mistral':
      return /pixtral|mistral-small|mistral-medium/.test(m);
    case 'openai':
      return /gpt-4o|gpt-4\.1|gpt-5|o3|o4/.test(m);
    case 'anthropic':
      return true;
    default:
      return false;
  }
}

/** Garde les candidats capables de lire les images (ordre conservé) ; liste inchangée sans image. */
export function filterCandidatesForAttachments<T extends { provider: string; model: string }>(candidates: T[], attachments: Attachment[] = []): T[] {
  if (!attachmentsNeedVision(attachments)) return candidates;
  return candidates.filter((c) => clientModelSeesImages(c.provider, c.model));
}
