import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ToonViralView } from '../src/components/videoStudio/ToonViralView';

test('ToonViral présente l’aperçu vertical et les étapes de création en français', () => {
  const html = renderToStaticMarkup(<ToonViralView />);
  assert.match(html, /Zone de prévisualisation TikTok/);
  assert.match(html, /Choisir une image de référence/);
  assert.match(html, /Style cartoon &amp; idée de pitch/);
  assert.match(html, /Idée d’histoire/);
  assert.match(html, /Idée de dialogue/);
  assert.match(html, /Écrire l’histoire 60 s/);
  assert.match(html, /aria-label="Création de l’histoire"/);
  assert.match(html, /type="file"/);
  assert.match(html, /aria-pressed="true"/);
});
