/**
 * Analyse vidéo « ancrée » : aucune analyse sans contenu réel (média ou transcription).
 * Pur et testable — utilisé par /api/video/analyze-viral.
 */

export const VIDEO_CONTENT_UNAVAILABLE = 'VIDEO_CONTENT_UNAVAILABLE';
export const INSTAGRAM_BLOCKED_MESSAGE =
  'Instagram bloque le téléchargement de cette vidéo : importe le fichier MP4 directement';

/** Ramène les variantes d'URL à la forme canonique (Instagram /reels/ → /reel/, sans traqueurs). */
export function normalizeVideoUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return trimmed;
  }
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
  if (host === 'instagram.com' || host === 'instagr.am') {
    const m = u.pathname.match(/^\/(?:[^/]+\/)?(reels?|p|tv)\/([A-Za-z0-9_-]+)/);
    if (m) {
      const kind = m[1] === 'reels' ? 'reel' : m[1];
      return `https://www.instagram.com/${kind}/${m[2]}/`;
    }
    return `https://www.instagram.com${u.pathname}`;
  }
  // Autres plateformes : on retire seulement les traqueurs courants.
  for (const k of [...u.searchParams.keys()]) {
    if (/^(utm_|igsh|igshid|fbclid|si$|is_from_webapp|sender_device)/i.test(k)) u.searchParams.delete(k);
  }
  return u.toString();
}

export function isInstagramUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h === 'instagram.com' || h.endsWith('.instagram.com') || h === 'instagr.am';
  } catch {
    return false;
  }
}

export interface ContentAvailability {
  hasMedia: boolean;
  transcriptText?: string;
  videoUrl?: string;
}

/** null = contenu réel disponible ; sinon l'erreur à renvoyer (jamais d'analyse inventée). */
export function contentUnavailableError(input: ContentAvailability): { code: string; error: string; hint: string } | null {
  if (input.hasMedia || (input.transcriptText || '').trim().length >= 20) return null;
  const insta = input.videoUrl ? isInstagramUrl(input.videoUrl) : false;
  return {
    code: VIDEO_CONTENT_UNAVAILABLE,
    error: insta
      ? INSTAGRAM_BLOCKED_MESSAGE
      : 'Impossible de récupérer le contenu réel de cette vidéo (image, son ou transcription) : importe le fichier MP4 directement ou colle la transcription.',
    hint: 'Onglet « Importer un fichier » : l’analyse se fera sur les vraies images et le vrai son.',
  };
}

function fmt(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export interface GroundingFacts {
  durationSec?: number;
  transcriptText?: string;
  sceneTimestampsSec?: number[];
  source?: string;
}

/** Bloc de faits extraits + règles de citation, injecté dans le prompt. */
export function buildGroundingBlock(f: GroundingFacts): string {
  const lines: string[] = ['FAITS EXTRAITS DU CONTENU RÉEL (seule base autorisée) :'];
  if (f.source) lines.push(`- Source du contenu : ${f.source}`);
  if (f.durationSec && Number.isFinite(f.durationSec)) lines.push(`- Durée mesurée : ${f.durationSec.toFixed(1)} s (${fmt(f.durationSec)})`);
  if (f.sceneTimestampsSec && f.sceneTimestampsSec.length) {
    lines.push(`- Changements de plan détectés : ${f.sceneTimestampsSec.slice(0, 40).map(fmt).join(', ')}`);
  }
  const t = (f.transcriptText || '').trim();
  if (t) lines.push(`- Extraits de transcription :\n${t.slice(0, 1500)}${t.length > 1500 ? ' […]' : ''}`);
  lines.push(
    'RÈGLES D’ANCRAGE :',
    '- Chaque affirmation sur le contenu (accroche, plan, parole, rythme) doit citer un horodatage mm:ss réellement observé dans la vidéo, l’audio ou la transcription.',
    f.durationSec ? `- Aucun horodatage ne peut dépasser ${fmt(f.durationSec)}.` : '- N’invente pas de durée.',
    '- visualStyle, shotType, cameraMove et onScreenText ne décrivent QUE ce qui est observé ; laisse vide plutôt que d’inventer.',
    '- Si tu ne peux rien observer de concret, renvoie exactement {"error":"NO_GROUNDED_CONTENT"} au lieu d’un rapport.',
  );
  return lines.join('\n');
}

/** Le modèle a-t-il refusé, ou produit un rapport sans aucun horodatage ? */
export function isUngroundedReport(parsed: unknown): boolean {
  if (!parsed || typeof parsed !== 'object') return true;
  const o = parsed as Record<string, unknown>;
  if (o.error === 'NO_GROUNDED_CONTENT') return true;
  const tl = Array.isArray(o.timelineBreakdown) ? o.timelineBreakdown : [];
  return !tl.some((x) => x && typeof x === 'object' && /\d{1,2}:\d{2}/.test(String((x as Record<string, unknown>).timestamp || '')));
}
