import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportLtxTikTok, generateLtxTikTok, LTX_TIKTOK_MODES, LTX_TIKTOK_RULES, parseLtxTikTokPlan } from '../src/lib/ltxTikTokPrompt';
import { DEFAULT_PROMPTS } from '../src/data/defaultData';

const prompt = 'A medium shot frames a small blue robot in its yellow cotton jacket. Warm light fills the kitchen. It lifts the same red cup in its right hand and looks surprised. The camera slowly pushes in. Soft cartoon clicks accompany the gesture.';
const plan = (n = 3) => ({ title: 'Le robot surpris', bible: 'Robot bleu, veste jaune, tasse rouge, voix cartoon aiguë française.', units: Array.from({ length: n }, () => ({ seconds: 15 / n, prompt })) });

test('TikTok rules merged into the unified video card (no duplicate card)', () => {
  assert.equal(DEFAULT_PROMPTS.filter(p => p.id === 'p_ltx_tiktok_15s').length, 0);
  assert.ok(DEFAULT_PROMPTS.find(p => p.id === 'p_video_unified')!.text.includes(LTX_TIKTOK_RULES));
  for (const text of ['15 secondes', 'UNIQUEMENT français', 'dessin animé', '24 mots', 'vêtements', 'chevauchements', 'pas de garantie', 'image réellement jointe']) assert.ok(LTX_TIKTOK_RULES.includes(text), text);
});

test('five exact WanGP modes export raw units with unambiguous separators', () => {
  assert.equal(Object.keys(LTX_TIKTOK_MODES).length, 5);
  const p = parseLtxTikTokPlan(JSON.stringify(plan()), 3);
  for (const mode of ['window-paragraphs', 'queue-paragraphs'] as const) {
    const text = exportLtxTikTok(p, mode);
    assert.equal(text.split('\n\n').length, 3);
    assert.equal(text.split('\n\n')[0], prompt);
  }
  for (const mode of ['window-lines', 'queue-lines'] as const) {
    const text = exportLtxTikTok(p, mode);
    assert.equal(text.split('\n').length, 3);
    assert.ok(!text.includes('\n\n'));
  }
  assert.equal(exportLtxTikTok(plan(1), 'single'), prompt);
  assert.throws(() => exportLtxTikTok(p, 'single'), /une unité/);
});

test('rejects invalid duration, count and delimiter contamination instead of simulating success', () => {
  assert.throws(() => parseLtxTikTokPlan('not json', 3));
  assert.throws(() => parseLtxTikTokPlan(JSON.stringify(plan()), 2), /nombre/);
  const p = plan(); p.units[0].seconds = 15;
  assert.throws(() => parseLtxTikTokPlan(JSON.stringify(p), 3), /15 secondes/);
  for (const bad of ['', 'title\n' + prompt, '#!PROMPT! ' + prompt, '[Shot 1] ' + prompt]) {
    const p = plan(); p.units[0].prompt = bad;
    assert.throws(() => parseLtxTikTokPlan(JSON.stringify(p), 3), /invalide/);
  }
});

test('sends actual reference to vision model and fixes one unit in single mode', async () => {
  const calls: any[] = [];
  const image = 'data:image/jpeg;base64,AAA=';
  const result = await generateLtxTikTok({ image, idea: '', kind: 'Monologue comique', mode: 'single', count: 3,
    llm: async r => { calls.push(r); return JSON.stringify(plan(1)); } });
  assert.equal(result.units.length, 1);
  assert.deepEqual(calls[0].images, [image]);
  assert.match(calls[0].user, /Surprise/);
  assert.match(calls[0].system, /EXACTEMENT 1 unités/);
  assert.match(calls[0].system, /somme des seconds = 15/);
});

test('missing image, unsuitable reference and provider failure are explicit errors', async () => {
  const base = { idea: '', kind: 'Histoire', mode: 'window-lines' as const, count: 3 };
  await assert.rejects(generateLtxTikTok({ ...base, image: '', llm: async () => { throw new Error('must not call'); } }), /image de référence/);
  await assert.rejects(generateLtxTikTok({ ...base, image: 'data:image/jpeg;base64,AAA=', llm: async () => '{"error":"Joignez une image du personnage, pas une interface."}' }), /personnage/);
  await assert.rejects(generateLtxTikTok({ ...base, image: 'data:image/jpeg;base64,AAA=', llm: async () => { throw new Error('Quota épuisé'); } }), /Quota épuisé/);
});
