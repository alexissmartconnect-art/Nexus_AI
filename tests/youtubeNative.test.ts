/**
 * Lecteur YouTube + analyse par Gemini.
 * AUCUN RÉSEAU : uniquement des fonctions pures et la lecture du code serveur.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { youTubeEmbedUrl, youTubeVideoId, youTubeWatchUrl, isYouTubeInput } from '../src/lib/youtubeVideo';
import { geminiYouTubePart } from '../server/media/youtubeNative';

describe('youTubeVideoId', () => {
  it('accepte toutes les formes d’URL publiques', () => {
    const cases: Array<[string, string]> = [
      ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42', 'dQw4w9WgXcQ'],
      ['https://youtu.be/dQw4w9WgXcQ?si=xyz', 'dQw4w9WgXcQ'],
      ['https://www.youtube.com/shorts/abcdefghijk', 'abcdefghijk'],
      ['https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
      ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
      ['https://www.youtube.com/live/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
      ['youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
      ['dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ];
    for (const [input, expected] of cases) assert.equal(youTubeVideoId(input), expected, input);
  });

  it('refuse tout ce qui n’est pas une vidéo YouTube (aucun identifiant inventé)', () => {
    for (const bad of ['', '   ', 'https://example.com/watch?v=dQw4w9WgXcQ', 'https://www.tiktok.com/@a/video/123', 'abc', null, undefined, 42]) {
      assert.equal(youTubeVideoId(bad as unknown), '', String(bad));
      assert.equal(isYouTubeInput(bad as unknown), false, String(bad));
    }
  });
});

describe('URL de lecture et d’intégration', () => {
  it('URL canonique watch?v= (forme acceptée par Gemini)', () => {
    assert.equal(youTubeWatchUrl('https://youtu.be/dQw4w9WgXcQ?si=x'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal(youTubeWatchUrl('pas une vidéo'), '');
  });

  it('lecteur sans cookie publicitaire, démarrable à un horodatage', () => {
    assert.equal(
      youTubeEmbedUrl('https://www.youtube.com/shorts/abcdefghijk'),
      'https://www.youtube-nocookie.com/embed/abcdefghijk?rel=0&modestbranding=1&playsinline=1',
    );
    assert.match(youTubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ', { startSec: 12.7 }), /&start=12$/);
    assert.equal(youTubeEmbedUrl(''), '');
  });
});

describe('part Gemini : la vidéo YouTube est la source', () => {
  it('fileData.fileUri pointe la vidéo, jamais un autre hôte', () => {
    const part = geminiYouTubePart('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123');
    assert.deepEqual(part, { fileData: { fileUri: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } });
    assert.equal(geminiYouTubePart('https://vimeo.com/12345'), null);
  });

  it('le serveur passe bien la vidéo à Gemini (et ne télécharge pas pour rien)', () => {
    const s = readFileSync('server.ts', 'utf8');
    assert.ok(s.includes('geminiYouTubePart(videoUrl)'), 'la part YouTube doit être construite côté serveur');
    assert.ok(s.includes('parts.push(youTubeNativePart)'), 'la part doit être envoyée à Gemini');
    assert.ok(s.includes('geminiWatchesYouTube'), 'la disponibilité du contenu doit tenir compte de la vidéo lue');
    assert.ok(s.includes('!activeVideoBase64 && !youTubeNativePart'), 'pas de yt-dlp quand Gemini lit déjà la vidéo');
    assert.ok(s.includes('YOUTUBE_VIDEO_UNREADABLE'), 'erreur actionnable si Gemini ne peut pas lire la vidéo');
  });

  it('le lecteur YouTube est intégré dans l’analyseur vidéo', () => {
    const ui = readFileSync('src/components/VideoViralAnalyzerView.tsx', 'utf8');
    assert.match(ui, /youtube-nocookie|youTubeEmbedUrl/);
    assert.match(ui, /<iframe/);
    assert.match(ui, /youTubePlayerId/);
  });
});
