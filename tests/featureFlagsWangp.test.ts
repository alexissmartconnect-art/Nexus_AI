import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE_FLAGS, visiblePromptCategories, resolvePromptCategory } from '../src/lib/featureFlags';

const cats = [{ id: 'all' }, { id: 'video' }, { id: 'wangp' }];
test('Wan2GP masqué par défaut dans le catalogue', () => {
  assert.equal(FEATURE_FLAGS.wangpDatabase, false);
  assert.deepEqual(visiblePromptCategories(cats).map((c) => c.id), ['all', 'video']);
});
test('lien ou état enregistré « wangp » renvoie vers Tous', () => {
  assert.equal(resolvePromptCategory('wangp'), 'all');
  assert.equal(resolvePromptCategory('video'), 'video');
  assert.equal(resolvePromptCategory(undefined), 'all');
});
test('réversible : le flag réaffiche l’outil', () => {
  assert.deepEqual(visiblePromptCategories(cats, { wangpDatabase: true }).map((c) => c.id), ['all', 'video', 'wangp']);
  assert.equal(resolvePromptCategory('wangp', { wangpDatabase: true }), 'wangp');
});
