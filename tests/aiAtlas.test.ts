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
