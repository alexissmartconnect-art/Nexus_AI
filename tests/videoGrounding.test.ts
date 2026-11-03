// Analyse vidéo ancrée : jamais de rapport sans contenu réel (cas Instagram /reels/Deg5HGUsub_).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizeVideoUrl, contentUnavailableError, buildGroundingBlock, isUngroundedReport,
  INSTAGRAM_BLOCKED_MESSAGE, VIDEO_CONTENT_UNAVAILABLE,
} from '../server/media/videoGrounding';

const IG = 'https://www.instagram.com/reels/Deg5HGUsub_/';

test('normalisation des URL Instagram', () => {
  assert.equal(normalizeVideoUrl(IG), 'https://www.instagram.com/reel/Deg5HGUsub_/');
  assert.equal(normalizeVideoUrl('instagram.com/reel/Deg5HGUsub_?igsh=abc'), 'https://www.instagram.com/reel/Deg5HGUsub_/');
  assert.equal(normalizeVideoUrl('https://m.instagram.com/light_sekkuchi/reel/Deg5HGUsub_/'), 'https://www.instagram.com/reel/Deg5HGUsub_/');
  assert.equal(normalizeVideoUrl('https://www.youtube.com/watch?v=abc&si=x&utm_source=y'), 'https://www.youtube.com/watch?v=abc');
  assert.equal(normalizeVideoUrl(''), '');
});

test('sans média ni transcription : refus avec le message Instagram exact', () => {
  const err = contentUnavailableError({ hasMedia: false, transcriptText: '', videoUrl: normalizeVideoUrl(IG) });
  assert.ok(err);
  assert.equal(err!.code, VIDEO_CONTENT_UNAVAILABLE);
  assert.equal(err!.error, INSTAGRAM_BLOCKED_MESSAGE);
  assert.equal(contentUnavailableError({ hasMedia: true, videoUrl: IG }), null);
  assert.equal(contentUnavailableError({ hasMedia: false, transcriptText: 'Bonjour à tous, aujourd’hui on parle de…' }), null);
});

test('prompt ancré : durée, transcription, horodatages obligatoires', () => {
  const b = buildGroundingBlock({ durationSec: 42.05, transcriptText: '00:01 Salut', sceneTimestampsSec: [0, 3.2] });
  assert.match(b, /42\.0 s \(00:42\)/);
  assert.match(b, /00:03/);
  assert.match(b, /NO_GROUNDED_CONTENT/);
  assert.match(b, /ne peut dépasser 00:42/);
});

test('rapport refusé ou sans horodatage ⇒ rejeté', () => {
  assert.equal(isUngroundedReport({ error: 'NO_GROUNDED_CONTENT' }), true);
  assert.equal(isUngroundedReport({ timelineBreakdown: [{ timestamp: 'début' }] }), true);
  assert.equal(isUngroundedReport({ timelineBreakdown: [{ timestamp: '00:00 - 00:03' }] }), false);
});

test('serveur : yt-dlp télécharge vraiment (--no-simulate) et refuse sans contenu', () => {
  const s = readFileSync('server.ts', 'utf8');
  assert.ok(s.includes("'--no-simulate'"), '--print sans --no-simulate ne télécharge rien');
  assert.ok(s.includes('contentUnavailableError({ hasMedia: hasDirectMedia'));
  assert.ok(s.includes('isUngroundedReport(parsedJson)'));
  assert.ok(s.includes('normalizeVideoUrl(rawVideoUrl)'));
});
