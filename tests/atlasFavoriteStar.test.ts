import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/ai-atlas.html', import.meta.url), 'utf8');

describe('AI Atlas : étoile favori', () => {
  it("garde l'en-tête de carte (étoile) au-dessus du panneau de survol", () => {
    assert.match(html, /\.tool-card > \.card-top \{ z-index: 10; \}/);
  });
  it('fait démarrer le panneau de survol desktop sous l\'en-tête', () => {
    assert.match(html, /\.tool-card \.tool-hover \{ inset: 76px 0 68px !important;/);
  });
});
