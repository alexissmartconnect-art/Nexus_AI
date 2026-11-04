import test from 'node:test';
import assert from 'node:assert/strict';
import { H3_SECTIONS, parseH3Prefill, prefillH3FromStory, formatH3Sections } from '../src/lib/h3StoryPrefill';
import { visibleVideoTabs } from '../src/lib/featureFlags';

const story = 'Kwark, canard noir à crête violette, cuisine une omelette. Il crie « Je suis le roi des omelettes ! » puis la poêle prend feu.';
const good = JSON.stringify({
  subject_definitions: 'Kwark: black duck with a purple mohawk.',
  summary: 'Kwark cooks an omelette that catches fire.',
  retention_analysis: 'Keep Kwark identity and outfit.',
  shots: [{ scene: 'Kwark cracks eggs in a kitchen.', camera: 'The camera holds a static shot.' }, { scene: 'The pan catches fire.', camera: '' }],
  overall_soundscape: 'Sizzling pan, then a whoosh of flames.',
  non_diegetic_music: 'n/a',
  dialogue: [{ speaker: 'Kwark', line: 'Je suis le roi des omelettes !' }, { speaker: 'Kwark', line: 'Réplique inventée' }],
});

test('toutes les cases sont remplies depuis l’histoire, sans réplique inventée', () => {
  const r = parseH3Prefill(good, story);
  for (const s of H3_SECTIONS) assert.ok(r.sections[s.key], s.key);
  assert.match(r.sections.detailed_description, /^\[Shot 1\].*\n\[Shot 2\] The pan/);
  assert.equal(r.sections.non_diegetic_music, 'N/A');
  assert.equal(r.sections.dialogue, 'Kwark : « Je suis le roi des omelettes ! »');
  assert.ok(r.warnings.some((w) => /inventée/.test(w)));
});

test('le remplissage générique est refusé : la case reste vide', () => {
  const r = parseH3Prefill('```json\n{"summary":"TBD","subject_definitions":"Kwark"}\n```', story);
  assert.equal(r.sections.summary, '');
  assert.ok(r.warnings.some((w) => /Résumé/.test(w)));
});

test('cascade : modèle suivant si le premier échoue', async () => {
  const seen: string[] = [];
  const r = await prefillH3FromStory({ story, models: ['free-a', 'free-b'], llm: async ({ model }) => { seen.push(model); if (model === 'free-a') return 'pas de json'; return good; } });
  assert.deepEqual(seen, ['free-a', 'free-b']);
  assert.equal(r.model, 'free-b');
  assert.match(formatH3Sections(r.sections), /^subject_definitions:\n/);
});

test('histoire vide refusée ; libellés en français ; mode simple par défaut, LTX masqué', async () => {
  await assert.rejects(prefillH3FromStory({ story: ' ', models: ['x'], llm: async () => good }));
  assert.ok(H3_SECTIONS.every((s) => !s.label.includes('_') && s.help.length > 10));
  assert.deepEqual(visibleVideoTabs(), ['simple', 'h3']);
  assert.deepEqual(visibleVideoTabs({ ltxTikTok: true }), ['simple', 'h3', 'ltx']);
});
