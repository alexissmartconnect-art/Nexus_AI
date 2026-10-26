import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StoryWindowsPanel } from '../src/components/videoStudio/StoryWindowsPanel';
import { VideoPromptGeneratorWidget } from '../src/components/videoStudio/VideoPromptGeneratorWidget';

describe('Panneau Histoire → fenêtres', () => {
  it('affiche le champ, le bouton « Générer les fenêtres » et les réglages (nombre, durée, langue)', () => {
    const html = renderToStaticMarkup(<StoryWindowsPanel />);
    assert.match(html, /Générer les fenêtres/);
    assert.match(html, /<textarea/);
    assert.match(html, /Durée cible/);
    assert.match(html, /Langue des dialogues/);
    assert.match(html, /disabled/); // bouton désactivé tant que le champ est vide
  });
  it('le panneau H3 propose l\'onglet « Histoire → fenêtres » à côté de la scène unique', () => {
    const html = renderToStaticMarkup(<VideoPromptGeneratorWidget defaultEngine="minimax_h3" />);
    assert.match(html, /Histoire → fenêtres/);
    assert.match(html, /Scène unique/);
    assert.doesNotMatch(html, /Générer les fenêtres/); // onglet « scène unique » actif par défaut
  });
});
