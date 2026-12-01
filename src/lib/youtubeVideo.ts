/**
 * YouTube : identifiant, URL de lecture et URL d'intégration.
 *
 * Deux usages, un seul module pur (client + serveur) :
 *  - le LECTEUR de l'application (« Lecteur Vidéo Synchronisé ») intègre la
 *    vidéo YouTube officielle via `youtube-nocookie.com/embed/<id>` ;
 *  - l'ANALYSE laisse Gemini regarder la vidéo elle-même : l'API Google
 *    accepte une URL YouTube publique comme source vidéo (image + son),
 *    sans téléchargement ni sous-titres. `youTubeWatchUrl()` produit la forme
 *    canonique attendue par Gemini.
 *
 * Aucune donnée n'est inventée : sans identifiant valide, tout renvoie ''.
 */

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * Identifiant vidéo (11 caractères) d'une URL YouTube ou d'un identifiant nu.
 * Gère watch?v=, youtu.be/, /shorts/, /embed/, /live/, /v/ et l'URL collée sans
 * schéma (« youtube.com/watch?v=… »).
 */
export function youTubeVideoId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (YOUTUBE_ID.test(trimmed)) return trimmed;

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const isYouTubeHost = host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com';
    const isShortHost = host === 'youtu.be';

    if (isShortHost) {
      const id = url.pathname.split('/').filter(Boolean)[0] || '';
      return YOUTUBE_ID.test(id) ? id : '';
    }
    if (isYouTubeHost) {
      const v = url.searchParams.get('v');
      if (v && YOUTUBE_ID.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if (['shorts', 'embed', 'v', 'live'].includes(parts[0]) && parts[1] && YOUTUBE_ID.test(parts[1])) {
        return parts[1];
      }
    }
  } catch {
    // URL incomplète : extraction par motif ci-dessous.
  }

  const fallback = trimmed.match(
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/|v\/))([A-Za-z0-9_-]{11})/i,
  );
  return fallback ? fallback[1] : '';
}

/** URL de lecture canonique (`https://www.youtube.com/watch?v=<id>`) — forme acceptée par Gemini. */
export function youTubeWatchUrl(raw: unknown): string {
  const id = youTubeVideoId(raw);
  return id ? `https://www.youtube.com/watch?v=${id}` : '';
}

/**
 * URL d'intégration sans cookie publicitaire pour le lecteur de l'application.
 * `startSec` > 0 permet de démarrer à l'horodatage synchronisé.
 */
export function youTubeEmbedUrl(raw: unknown, opts: { startSec?: number } = {}): string {
  const id = youTubeVideoId(raw);
  if (!id) return '';
  const start = Math.max(0, Math.floor(opts.startSec ?? 0));
  const base = `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`;
  return start > 0 ? `${base}&start=${start}` : base;
}

/** Vrai si le texte est une URL YouTube (ou un identifiant) exploitable. */
export function isYouTubeInput(raw: unknown): boolean {
  return youTubeVideoId(raw) !== '';
}
