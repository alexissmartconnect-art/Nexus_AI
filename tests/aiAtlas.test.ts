import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { parseAtlasCommand } from '../src/lib/aiAtlas';

function page(corruptFavorites = false) {
  const dom = new JSDOM(readFileSync(new URL('../public/ai-atlas.html', import.meta.url), 'utf8'), {
    url: 'https://nexus.example/ai-atlas.html', runScripts: 'dangerously',
    beforeParse(window) {
      window.HTMLElement.prototype.scrollIntoView = () => {};
      if (corruptFavorites) window.localStorage.setItem('ai-atlas-favorites', '{bad json');
    },
  });
  const api = (dom.window as any).nexusAtlas;
  assert.ok(api, 'page initialized with a working bridge');
  return { dom, api };
}

test('Atlas only intercepts explicit commands, preserving other chat requests', () => {
  for (const text of ['bonjour', 'crée une image', 'analyse ce document', 'parle moi de Atlas', '/image atlas']) assert.equal(parseAtlasCommand(text), null);
  assert.deepEqual(parseAtlasCommand('Ouvre AI Atlas'), { action: 'open' });
  assert.deepEqual(parseAtlasCommand('/atlas note : Ligne 1\n<script>alert(1)</script>'), { action: 'note', value: 'Ligne 1\n<script>alert(1)</script>' });
  assert.deepEqual(parseAtlasCommand('/atlas catégorie Image'), { action: 'category', value: 'Image' });
  assert.deepEqual(parseAtlasCommand('/atlas commande inconnue'), { action: 'help' });
});

test('Atlas searches and reads actual directory data; validates unknown actions', () => {
  const { dom, api } = page();
  try {
    assert.match(api.execute({ action: 'search', value: 'ChatGPT' }), /ChatGPT/);
    assert.match(api.execute({ action: 'info', value: 'ChatGPT' }), /chatgpt.com/);
    assert.throws(() => api.execute({ action: 'info', value: 'inexistant' }), /introuvable/);
    assert.throws(() => api.execute({ action: 'category', value: 'inexistant' }), /inconnue/);
    assert.throws(() => api.execute({ action: 'eval', value: 'alert(1)' }), /non autorisée/);
    assert.throws(() => api.execute({ action: 'note', value: 'x'.repeat(50001) }), /trop long/);
  } finally { dom.window.close(); }
});

test('Chat fills real fields, saves notes locally and maintains favorites', () => {
  const { dom, api } = page(true);
  try {
    api.execute({ action: 'noteTitle', value: 'Mon projet' });
    api.execute({ action: 'note', value: '<img src=x onerror=alert(1)>' });
    assert.equal(dom.window.localStorage.getItem('ai-atlas-note-body'), '<img src=x onerror=alert(1)>');
    assert.match(api.execute({ action: 'readNote' }), /Mon projet/);
    assert.equal(dom.window.document.querySelector('#noteArea img'), null);
    api.execute({ action: 'prompt', value: 'Un prompt personnalisé' });
    assert.equal(api.execute({ action: 'readPrompt' }), 'Un prompt personnalisé');
    api.execute({ action: 'favorite', value: 'ChatGPT' });
    api.execute({ action: 'favorite', value: 'ChatGPT' });
    assert.match(api.execute({ action: 'favorites' }), /ChatGPT/);
    assert.equal(JSON.parse(dom.window.localStorage.getItem('ai-atlas-favorites')!).length, 1);
    api.execute({ action: 'unfavorite', value: 'ChatGPT' });
    assert.equal(api.execute({ action: 'favorites' }), 'Aucun favori enregistré.');
  } finally { dom.window.close(); }
});

test('desktop hover reserves the launch footer and keeps long details scrollable', () => {
  const html = readFileSync(new URL('../public/ai-atlas.html', import.meta.url), 'utf8');
  // jsdom does not lay out media queries: guard the desktop CSS contract explicitly.
  assert.match(html, /inset: 0 0 68px !important;[^}]*visibility: hidden;[^}]*overflow-y: auto;/);
  assert.match(html, /\.tool-hover > \* \{ flex-shrink: 0; \}/);
  assert.match(html, /\.tool-card > \.card-actions \{ z-index: 9; flex-shrink: 0; \}/);
  assert.match(html, /\.tool-card:hover \.tool-hover, \.tool-card:focus-within \.tool-hover \{ opacity: 1; visibility: visible; transform: translateY\(0\); pointer-events: auto; \}/);
});

test('cards retain real launch links and mobile detail toggles do not remove actions', () => {
  const { dom } = page();
  try {
    const cards = [...dom.window.document.querySelectorAll('.tool-card')];
    assert.ok(cards.length > 0);
    for (const card of cards) {
      const link = card.querySelector<HTMLAnchorElement>('.card-actions .launch-btn')!;
      assert.match(link.href, /^https:\/\//);
      assert.equal(link.target, '_blank');
      assert.match(link.rel, /noopener/);
      const toggle = card.querySelector<HTMLButtonElement>('.detail-toggle')!;
      toggle.click();
      assert.equal(toggle.getAttribute('aria-expanded'), 'true');
      assert.ok(card.classList.contains('is-expanded'));
      assert.ok(card.contains(link));
      toggle.click();
      assert.equal(toggle.getAttribute('aria-expanded'), 'false');
      assert.ok(!card.classList.contains('is-expanded'));
    }
  } finally { dom.window.close(); }
});
