import test from 'node:test';
import assert from 'node:assert/strict';
import { H3_SECTIONS, composeH3Sections, formatH3Sections, h3Timestamp, parseH3Prefill, prefillH3FromStory } from '../src/lib/h3StoryPrefill';
import { visibleVideoTabs } from '../src/lib/featureFlags';

const story = `Kwark, canard noir à crête violette en blouson clouté, est seul dans une cuisine de nuit éclairée par une lampe orange. Il casse des œufs dans une poêle et crie « Je suis le roi des omelettes ! ». La poêle prend feu. Rico, le raton laveur, entre et répond « T'es surtout le roi des pompiers. »`;

const spec = {
  task: 'reference generation',
  subjects: [{ name: 'Kwark', picture: true }, { name: 'Rico', picture: false, appearance: 'a scheming raccoon in a leather jacket with a gold chain' }],
  summary: 'Place Kwark in a night kitchen where his omelette catches fire during one five-second shot',
  new_elements: 'location, lighting, action, and frying-pan prop',
  intro: 'The target video is a five-second cinematic comedy single take in a small kitchen at night',
  shots: [
    { start: 0, action: 'Kwark cracks eggs into a pan under a warm orange lamp, framed in a steady medium close-up', dialogue: [{ speaker: 'Kwark', line: 'Je suis le roi des omelettes !', delivery: 'shouting proudly' }, { speaker: 'Kwark', line: 'Ligne inventée par le modèle' }], after: 'The pan bursts into flames and Kwark freezes' },
    { start: 3, action: 'Rico walks in from the doorway', dialogue: [{ speaker: 'Rico', line: "« T'es surtout le roi des pompiers. »" }] },
  ],
  overall_soundscape: 'Sizzling butter, a sudden whoosh of flames, and a faint fridge hum',
  non_diegetic_music: 'A short pizzicato sting that stops on the flames',
};

test('format exact H3 : balises, plans horodatés, dialogues en ligne (S1)/(S2) en français', () => {
  const { sections: s, warnings } = composeH3Sections(spec, story, 'French');
  assert.equal(s.subject_definitions, '<Subject 1> is the person in <Picture 1>, preserving their exact identity, facial features, skin tone, hairstyle, body proportions, clothing, footwear, and distinctive accessories. <Subject 2> is a scheming raccoon in a leather jacket with a gold chain.');
  assert.equal(s.summary, '[reference generation] Place <Subject 1> in a night kitchen where his omelette catches fire during one five-second shot.');
  assert.equal(s.retention_analysis, '<Subject 1> (appears in [Shot 1]): fully_preserved - their identity, face, hair, proportions, clothing, footwear, and visible accessories remain recognizable and unchanged; only the location, lighting, action, and frying-pan prop are new.');
  assert.equal(s.detailed_description,
    'The target video is a five-second cinematic comedy single take in a small kitchen at night. [Shot 1] <Subject 1> cracks eggs into a pan under a warm orange lamp, framed in a steady medium close-up, shouting proudly (S1) <d>[French] Je suis le roi des omelettes !</d> The pan bursts into flames and <Subject 1> freezes. ' +
    "[Shot 2] At 00:03.000, <Subject 2> walks in from the doorway, saying clearly (S2) <d>[French] T'es surtout le roi des pompiers.</d>");
  assert.equal(s.overall_soundscape, 'Sizzling butter, a sudden whoosh of flames, and a faint fridge hum, with the synchronized spoken line.');
  assert.equal(s.non_diegetic_music, 'A short pizzicato sting that stops on the flames.');
  assert.ok(warnings.some((w) => /inventée/.test(w)));
  assert.ok(!('dialogue' in s));
  assert.ok(!/Kwark|Rico/.test(Object.values(s).join(' ')));
});

test('prompt complet : « section: » + retour à la ligne + contenu, dans l’ordre', () => {
  const text = formatH3Sections(composeH3Sections(spec, story).sections);
  assert.deepEqual(text.split('\n\n').map((b) => b.split('\n')[0]), H3_SECTIONS.map((x) => `${x.key}:`));
  assert.match(text, /^subject_definitions:\n<Subject 1> is the person in <Picture 1>,/);
  assert.match(text, /\n\nnon_diegetic_music:\nA short pizzicato/);
});

test('langue des dialogues : français par défaut, sélecteur respecté', () => {
  assert.match(composeH3Sections(spec, story).sections.detailed_description, /<d>\[French\] Je suis/);
  assert.match(composeH3Sections(spec, story, 'English').sections.detailed_description, /<d>\[English\] Je suis/);
  assert.equal(h3Timestamp(3), '00:03.000');
  assert.equal(h3Timestamp(65.5), '01:05.500');
});

test('JSON du modèle (avec bloc de code) + cascade gratuite', async () => {
  const seen: string[] = [];
  const r = await prefillH3FromStory({ story, models: ['free-a', 'free-b'], llm: async ({ model, user }) => { seen.push(model); assert.match(user, /Langue des répliques : French/); return model === 'free-a' ? 'pas de json' : '```json\n' + JSON.stringify(spec) + '\n```'; } });
  assert.deepEqual(seen, ['free-a', 'free-b']);
  assert.match(r.sections.detailed_description, /\(S1\) <d>\[French\]/);
  assert.throws(() => parseH3Prefill('{"summary":"x"}', story));
  await assert.rejects(prefillH3FromStory({ story: ' ', models: ['x'], llm: async () => '' }));
});

test('aucune réplique dans l’histoire → pas de balise <d>, pas de « spoken line » ajoutée', () => {
  const s = composeH3Sections({ ...spec, shots: [{ action: 'Kwark stares at the pan' , dialogue: [{ speaker: 'Kwark', line: 'Bonjour à tous' }] }] }, story).sections;
  assert.ok(!s.detailed_description.includes('<d>'));
  assert.ok(!/spoken line/.test(s.overall_soundscape));
  assert.deepEqual(visibleVideoTabs(), ['simple', 'sketch', 'h3']);
});
