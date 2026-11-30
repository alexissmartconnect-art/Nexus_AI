/** Aperçu de lien : le site s'annonce « Nexus » avec son adresse officielle et une image 1200×630 absolue. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const SITE = 'https://rosybrown-bee-361798.hostingersite.com/';
const meta = (attr: string, key: string) => new RegExp(`<meta ${attr}="${key.replace(/[.:]/g, '\\$&')}" content="([^"]*)"`).exec(html)?.[1];

describe('aperçu de lien (index.html)', () => {
  it('titre Nexus, plus de reste « OrbFlux »', () => {
    assert.match(html, /<title>Nexus<\/title>/);
    assert.doesNotMatch(html, /OrbFlux/);
  });
  it('adresse officielle, nom du site et image absolues', () => {
    assert.match(html, new RegExp(`<link rel="canonical" href="${SITE}" />`));
    assert.equal(meta('property', 'og:url'), SITE);
    assert.equal(meta('property', 'og:site_name'), 'Nexus');
    assert.equal(meta('property', 'og:image'), `${SITE}og-image.png`);
    assert.equal(meta('name', 'twitter:image'), `${SITE}og-image.png`);
  });
  it('l’image existe et fait 1200×630', () => {
    const png = readFileSync(new URL('../public/og-image.png', import.meta.url));
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
  });
});
