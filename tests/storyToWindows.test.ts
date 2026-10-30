import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  FALLBACK_NOTICE,
  KWARK_APPEARANCE,
  RECURRING_CHARACTERS,
  analyzeLoad,
  composeStoryWindows,
  fallbackStoryPlan,
  formatDelivery,
  generateStoryWindows,
  looksEnglish,
  parseStoryPlan,
  splitExistingPrompts,
  splitStoryWindow,
  splitWindowInResult,
  type StoryWindowsOptions,
} from '../src/lib/storyToWindows';
import { buildStorySystemInstruction, STORY_METHOD_RULES } from '../src/lib/storyToWindowsPrompt';
import { FL2VA_GOLDEN_PROMPT, validateFl2vaPrompt } from '../src/lib/promptStructures';
import { MEDIA_VIDEO_CARDS } from '../src/data/mediaPromptCards';
import type { Fl2vaLlm } from '../src/lib/fl2vaGenerate';

const STORY = `Kwark veut une île. Il reçoit sa lettre « ÎLE DE KWARK » sur son yacht et dit « Enfin ! Une île rien qu'à moi ! » puis une mouette lui fait une fiente sur la tête. À terre, Rico le raton lui vend un terrain pourri : « Cinq cents balles et c'est à toi, patron ! » Kwark s'effondre dans la boue et hurle « JE VAIS TOUS VOUS BUTER, BORDEL ! ».`;

const W1 = {
  title: 'La lettre', gag: 'Kwark reçoit sa lettre puis la mouette lui chie dessus', transition: 'first', transitionNote: '',
  setting: 'The deck of a luxurious yacht sailing across a turquoise tropical ocean under a bright midday sun, palm islands in the distance.',
  continuity: '', characters: ['Kwark'],
  scene: 'A medium shot frames Kwark standing proudly on the yacht deck. His black leather HOTROCK jacket moves in the sea breeze. He holds an official letter with the readable French title "ÎLE DE KWARK".',
  beats: [
    { dialogue: "Enfin ! Une île rien qu'à moi !", speaker: 'Kwark' },
    { action: 'A seagull flies overhead and a cartoonish blob of droppings lands on the top of his head. He freezes, his arrogant grin vanishing.' },
  ],
  ending: 'The camera slowly pushes in to a close-up of his stunned face with droppings dripping down his crest.',
  durationSec: 12, onScreenText: ['ÎLE DE KWARK'],
  soundscape: 'Gentle ocean waves, a light tropical wind, distant gull cries and a wet cartoon splat.', music: 'A short grandiose fanfare that stops dead at the splat.',
};
const W2 = {
  title: 'Le terrain pourri', gag: 'Rico lui vend un terrain pourri', transition: 'new_location', transitionNote: '',
  setting: 'A muddy beach on a tropical island with a crooked wooden pier, grey clouds and dead palm trees.',
  continuity: 'Kwark still has dried droppings on his purple crest and holds the crumpled letter in his hand. His black leather HOTROCK jacket is unchanged.',
  characters: ['Kwark', 'Rico'],
  scene: 'A wide shot shows Kwark on the muddy beach facing Rico, who stands in the foreground beside a wobbly sign. Rico wears his leather jacket, gold chain and sunglasses.',
  beats: [
    { dialogue: "Cinq cents balles et c'est à toi, patron !", speaker: 'Rico' },
    { action: 'Kwark stares at the swamp, one eye twitching, while Rico grins.' },
  ],
  ending: 'The camera holds a static medium shot on Kwark gritting his beak.',
  durationSec: 12, onScreenText: [],
  soundscape: 'Mud squelching, distant thunder and a creaking wooden pier.', music: 'A sly, bouncy bass line that drops out before the last line.',
};
const W3 = {
  title: 'La chute', gag: 'Kwark tombe dans la boue et explose', transition: 'same', transitionNote: '',
  setting: 'The same muddy beach on the tropical island with the crooked wooden pier, grey clouds and dead palm trees.',
  continuity: 'Kwark still has droppings on his purple crest, his black leather HOTROCK jacket is stained with mud, and Rico still stands beside the wobbly sign.',
  characters: ['Kwark', 'Rico'],
  scene: 'A medium shot frames Kwark sinking up to his waist in the mud while Rico steps back, hands raised.',
  beats: [
    { action: 'Kwark slips and falls face first into the mud, then rises slowly, covered in brown slime.' },
    { dialogue: 'JE VAIS TOUS VOUS BUTER, BORDEL !', speaker: 'Kwark' },
  ],
  ending: 'The camera pushes in fast to a close-up of his furious face and open orange beak.',
  durationSec: 12, onScreenText: [],
  soundscape: 'A loud mud splash followed by squelching, then a raspy explosive scream.', music: 'N/A',
};
const PLAN = { title: "L'île de Kwark", characters: [], windows: [W1, W2, W3] };

const mk = (responses: Array<string | Error>, models = ['m1', 'm2']) => {
  const calls: Array<{ model: string; user: string }> = [];
  let i = 0;
  const llm: Fl2vaLlm = async ({ model, user }) => {
    calls.push({ model, user });
    const r = responses[Math.min(i++, responses.length - 1)];
    if (r instanceof Error) throw r;
    return r;
  };
  return { llm, calls, models };
};
const base = (m: ReturnType<typeof mk>, extra: Partial<StoryWindowsOptions> = {}): StoryWindowsOptions => ({ llm: m.llm, models: m.models, ...extra });
const J = (x: unknown) => JSON.stringify(x);

describe('Histoire → fenêtres : plan JSON', () => {
  it('accepte un plan valide, impose first sur la fenêtre 1 et écarte les descriptions de Kwark/secondaires', () => {
    const { plan } = parseStoryPlan({ ...PLAN, characters: [{ name: 'Kwark', appearance: 'x' }, { name: 'rico' }] });
    assert.equal(plan!.windows.length, 3);
    assert.equal(plan!.windows[0].transition, 'first');
    assert.equal(plan!.characters.length, 0);
  });
  it('accepte des alias (transition, beats {line,speaker}) et rejette un plan incomplet avec un message lisible', () => {
    const w = { ...W2, transition: 'new place', beats: [{ line: 'Salut !', speaker: 'Rico' }, 'Rico waves at the camera.'] };
    const p = parseStoryPlan({ ...PLAN, windows: [W1, w] }).plan!;
    assert.equal(p.windows[1].transition, 'new_location');
    assert.deepEqual(p.windows[1].beats[0], { dialogue: 'Salut !', speaker: 'Rico' });
    assert.throws(() => parseStoryPlan({ title: 'x', windows: [{ ...W1, setting: 'court' }] }), /setting/);
    assert.throws(() => parseStoryPlan([]), /objet JSON/);
  });
  it('une question ciblée est reconnue', () => {
    assert.deepEqual(parseStoryPlan({ question: 'Où se passe l\'épisode ?' }), { question: 'Où se passe l\'épisode ?' });
  });
});

describe('Histoire → fenêtres : composition déterministe', () => {
  const plan = parseStoryPlan(PLAN).plan!;
  const c = composeStoryWindows(plan, { llm: async () => '', models: [] });
  it('une fenêtre = un bloc FL2VA complet et valide ; jamais deux fenêtres dans un bloc', () => {
    assert.deepEqual(c.errors, []);
    assert.equal(c.windows.length, 3);
    for (const w of c.windows) {
      assert.equal(validateFl2vaPrompt(w.text).ok, true, w.text);
      assert.equal((w.text.match(/#!PROMPT!/g) || []).length, 1);
      assert.equal((w.text.match(/^\[Shot 1\]$/gm) || []).length, 1);
      assert.doesNotMatch(w.text, /\[Shot 2\]/);
      assert.match(w.text, /^#!PROMPT!: subject_definitions: <Kwark> is the person or character in <Picture 1>, preserving their identity and recognizable appearance\./);
      assert.match(w.text, /For the target video, at 0\.00 seconds into the target video, <Picture 1> \(from \[Shot 1\]\) is fully referenced\./);
      assert.match(w.text, /\noverall_soundscape\n\n/);
      assert.match(w.text, /\nnon_diegetic_music\n\n/);
      assert.ok(w.heading.startsWith(`FENÊTRE ${w.index} — `));
    }
  });
  it('Kwark : identité fixe (bec arrondi, crête violette, HOTROCK) dans CHAQUE bloc, voix grave française', () => {
    for (const w of c.windows) {
      assert.ok(w.text.includes(KWARK_APPEARANCE));
      assert.match(w.text, /ROUNDED bright orange beak \(never long or pointed\)/);
    }
    for (const w of [c.windows[0], c.windows[2]]) {
      assert.match(w.text, /Kwark speaks directly in French with a deep, slightly raspy, aggressive, sarcastic and expressive French male voice\. His beak movements must precisely match every French syllable\./);
    }
  });
  it('autonomie : lieu, tenues et conséquences rappelés ; transitions explicites ; aucune référence « comme avant »', () => {
    const [a, b, d] = c.windows.map((w) => w.text);
    assert.match(a, /yacht/);
    assert.doesNotMatch(a, /Continue in the same|Change of location/);
    assert.match(b, /Change of location: the story now moves to a new place, described here in full from the start\. A muddy beach/);
    assert.match(b, /dried droppings on his purple crest/);
    assert.match(d, /Continue in the same location, immediately after the previous incident: The same muddy beach/);
    assert.match(d, /stained with mud/);
    for (const t of [a, b, d]) assert.doesNotMatch(t, /same as (above|before|previous)|as before/i);
  });
  it('secondaire : définition fixe de Rico, voix distincte, locuteur nommé avant sa réplique, <d>[French] exact', () => {
    const b = c.windows[1].text;
    assert.match(b, /<Rico> is a character of the target video/);
    assert.ok(b.includes(RECURRING_CHARACTERS[0].appearance));
    assert.match(b, /Rico speaks directly in French with a smooth, nasal, scheming male voice with a street-wise drawl\. His mouth movements/);
    assert.match(b, /\n<d>\[French\] Cinq cents balles et c'est à toi, patron !<\/d>\n/);
    assert.doesNotMatch(b, /Kwark speaks directly/); // il ne parle pas dans cette fenêtre
  });
  it('dialogues conservés mot pour mot ; texte à l\'écran exact + règle de lettrage ; musique N/A et voix protégées', () => {
    assert.match(c.windows[0].text, /<d>\[French\] Enfin ! Une île rien qu'à moi !<\/d>/);
    assert.match(c.windows[0].text, /"ÎLE DE KWARK"[^\n]*\n?/);
    assert.match(c.windows[0].text, /Keep the lettering simple, correctly spelled and stable\./);
    assert.match(c.windows[2].text, /non_diegetic_music\n\nN\/A$/);
    assert.match(c.windows[0].text, /prominent, intelligible and synchronized/);
    assert.match(c.windows[0].text, /The music stays below the voices and never covers a line of dialogue\./);
  });
  it('livraison : « FENÊTRE N — Titre » puis un bloc complet par fenêtre', () => {
    const out = formatDelivery(c.windows);
    assert.equal((out.match(/^FENÊTRE \d+ — /gm) || []).length, 3);
    assert.equal((out.match(/#!PROMPT!/g) || []).length, 3);
    assert.match(out, /^FENÊTRE 1 — La lettre\n\n#!PROMPT!/);
  });
  it('image de départ : option activée → phrase de raccord dans la fenêtre « same » et astuce dans Maestro', () => {
    const c2 = composeStoryWindows(plan, { llm: async () => '', models: [], useEndFrame: true });
    assert.match(c2.windows[2].text, /opening frame matches the final frame of the previous window exactly/);
    assert.match(c2.windows[2].tips.join(' '), /DERNIÈRE image de la fenêtre 2/);
    assert.doesNotMatch(c.windows[2].text, /opening frame matches/);
  });
});

describe('Histoire → fenêtres : nettoyage des sorties de modèle', () => {
  it('texte entre apostrophes converti en guillemets doubles sans doublon ; fin et musique N/A nettoyées ; style dédupliqué', () => {
    const w1 = { ...W1, scene: W1.scene.replace('"ÎLE DE KWARK"', "'ÎLE DE KWARK'"), ending: `${W1.ending} One continuous scene, no additional dialogue.`, music: 'N/A - natural sounds only' };
    const plan = parseStoryPlan({ ...PLAN, style: 'French adult animated comedy, vibrant tropical colors', windows: [w1, W2, W3] }).plan!;
    const t = composeStoryWindows(plan, { llm: async () => '', models: [] }).windows[0].text;
    assert.equal((t.match(/ÎLE DE KWARK/g) || []).length, 1); // une seule mention du texte
    assert.match(t, /"ÎLE DE KWARK"\./);
    assert.doesNotMatch(t, /The on-screen text reads/);
    assert.equal((t.match(/One continuous scene/g) || []).length, 1);
    assert.match(t, /non_diegetic_music\n\nN\/A$/);
    assert.equal((t.match(/French adult animated comedy/g) || []).length, 1);
    assert.match(t, /vibrant tropical colors/);
  });
});

describe('Histoire → fenêtres : contrôles automatiques (narratif, visuel, audio, format)', () => {
  const mut = (f: (w: typeof W2) => Record<string, unknown>, idx = 1) => {
    const ws = [W1, W2, W3].map((w, i) => (i === idx ? { ...w, ...f(w as typeof W2) } : w));
    return composeStoryWindows(parseStoryPlan({ ...PLAN, windows: ws }).plan!, { llm: async () => '', models: [] });
  };
  it('référence à une autre fenêtre, continuité vide, bec modifié, caméra absente, locuteur absent, réplique trop longue, anglais, voix identiques', () => {
    assert.match(mut(() => ({ scene: `${W2.scene} Same as above.` })).errors.join(' '), /autonome/);
    assert.match(mut(() => ({ transition: 'same', continuity: '' })).errors.join(' '), /continuity/);
    assert.match(mut(() => ({ scene: 'Kwark has a long pointed orange beak and stands on the muddy beach facing Rico in the grey light of the storm.' })).errors.join(' '), /ARRONDI/);
    assert.match(mut(() => ({ scene: 'Kwark stands on the muddy beach facing Rico in the grey light of the storm, sweating.', ending: 'Everything freezes for a long beat on his face.' })).errors.join(' '), /caméra absent/);
    assert.match(mut(() => ({ characters: ['Kwark'] })).errors.join(' '), /locuteur « Rico »/);
    assert.match(mut(() => ({ beats: [{ dialogue: Array.from({ length: 30 }, () => 'mot').join(' '), speaker: 'Rico' }] })).errors.join(' '), /trop longue \(30 mots/);
    assert.match(mut(() => ({ beats: [{ dialogue: 'You are not going to believe this at all', speaker: 'Rico' }] })).errors.join(' '), /réplique en anglais/);
    const same = parseStoryPlan({ ...PLAN, characters: [{ name: 'Zorg', appearance: 'A tall purple alien with three eyes and a silver jumpsuit with glowing seams.', voice: 'smooth, nasal, scheming male voice with a street-wise drawl', gender: 'male', speaks: 'mouth' }], windows: [W1, { ...W2, characters: ['Kwark', 'Rico', 'Zorg'], beats: [{ dialogue: 'Salut patron.', speaker: 'Rico' }, { dialogue: 'Bonjour terrien.', speaker: 'Zorg' }] }, W3] }).plan!;
    assert.match(composeStoryWindows(same, { llm: async () => '', models: [] }).errors.join(' '), /même voix/);
  });
  it('un nombre de fenêtres imposé est exact ; même gag répété refusé', () => {
    const plan = parseStoryPlan(PLAN).plan!;
    assert.match(composeStoryWindows(plan, { llm: async () => '', models: [], windows: 4 }).errors.join(' '), /EXACTEMENT 4 fenêtres \(reçu 3\)/);
    assert.match(mut(() => ({ gag: W1.gag }), 1).errors.join(' '), /même gag/);
  });
  it('personnage inconnu sans définition → erreur ; avec définition → bloc valide', () => {
    const r = mut(() => ({ characters: ['Kwark', 'Zorg'], beats: [{ dialogue: 'Bonjour terrien.', speaker: 'Zorg' }] }));
    assert.match(r.errors.join(' '), /« Zorg » sans définition/);
  });
  it('fenêtre trop chargée : alerte avec proposition de division, puis division en deux blocs valides et autonomes', () => {
    const long = Array.from({ length: 22 }, (_, i) => `mot${i}`).join(' ');
    const heavy = { ...W2, beats: [
      { dialogue: `${long} !`, speaker: 'Rico' }, { action: 'Kwark clenches his fists and his crest bristles.' },
      { dialogue: `${long} ?`, speaker: 'Rico' }, { action: 'Rico lifts his sunglasses and winks at the camera.' },
    ] };
    const plan = parseStoryPlan({ ...PLAN, windows: [W1, heavy, W3] }).plan!;
    const c = composeStoryWindows(plan, { llm: async () => '', models: [] });
    assert.equal(c.alerts.length, 1);
    assert.equal(c.alerts[0].window, 2);
    assert.match(c.alerts[0].message, /trop chargée pour 12 s/);
    assert.match(c.alerts[0].suggestion, /Diviser/);
    const res = { kind: 'windows' as const, windows: c.windows, alerts: c.alerts, plan, degraded: false, warnings: [], log: [] };
    const split = splitWindowInResult(res, 2, { llm: async () => '', models: [] });
    assert.equal(split.windows.length, 4);
    assert.equal(split.alerts.length, 0);
    assert.deepEqual(split.windows.map((w) => w.heading.replace(/^FENÊTRE \d+ — /, '')), ['La lettre', 'Le terrain pourri (1/2)', 'Le terrain pourri (2/2)', 'La chute']);
    for (const w of split.windows) assert.equal(validateFl2vaPrompt(w.text).ok, true, w.text);
    assert.match(split.windows[2].text, /Continue in the same location, immediately after the previous incident/);
    assert.ok(analyzeLoad({ beats: plan.windows[1].beats, characters: ['Kwark', 'Rico'], durationSec: 12 }).overloaded);
    assert.throws(() => splitStoryWindow({ ...plan, windows: [{ ...W1, beats: [{ action: 'Only one beat in this window.' }] } as never] }, 0), /trop courte/);
  });
  it('détection d\'anglais : français et mélanges raisonnables acceptés', () => {
    assert.equal(looksEnglish('You are not going to believe this'), true);
    assert.equal(looksEnglish("Je vais tous vous buter, bordel !"), false);
    assert.equal(looksEnglish('OK'), false);
  });
});

describe('Histoire → fenêtres : génération (retries, repli, question, prompts existants)', () => {
  it('premier modèle valide : un seul appel, 3 fenêtres, aucun repli, répliques de l\'utilisateur conservées', async () => {
    const m = mk([J(PLAN)]);
    const r = await generateStoryWindows(STORY, base(m, { windows: 3 }));
    assert.equal(r.kind, 'windows');
    assert.equal(r.degraded, false);
    assert.equal(r.windows.length, 3);
    assert.equal(m.calls.length, 1);
    assert.equal(r.model, 'm1');
    assert.match(m.calls[0].user, /exactement 3/);
    assert.match(r.windows[0].text, /ÎLE DE KWARK/);
    assert.ok(r.warnings.some((w) => /aucune durée n'est garantie/.test(w)));
  });
  it('JSON invalide → nouvelle tentative AVEC le message d\'erreur → plan valide', async () => {
    const bad = { ...PLAN, windows: [{ ...W1, setting: 'court' }, W2, W3] };
    const m = mk([J(bad), '```json\n' + J(PLAN) + '\n```']);
    const r = await generateStoryWindows(STORY, base(m));
    assert.equal(r.degraded, false);
    assert.equal(m.calls.length, 2);
    assert.match(m.calls[1].user, /TA RÉPONSE PRÉCÉDENTE ÉTAIT INVALIDE.*setting/s);
    assert.ok(r.log.some((l) => /plan valide après correction/.test(l)));
  });
  it('modèle en panne (429) → modèle suivant', async () => {
    const m = mk([new Error('429 quota'), J(PLAN)]);
    const r = await generateStoryWindows(STORY, base(m));
    assert.equal(r.model, 'm2');
    assert.ok(r.log[0].startsWith('m1 : appel impossible'));
  });
  it('réplique de l\'utilisateur reformulée → refus puis correction (jamais de réplique modifiée)', async () => {
    const altered = { ...PLAN, windows: [{ ...W1, beats: [{ dialogue: 'Enfin, une île pour moi !', speaker: 'Kwark' }, W1.beats[1]] }, W2, W3] };
    const m = mk([J(altered), J(PLAN)]);
    const r = await generateStoryWindows(STORY, base(m));
    assert.match(m.calls[1].user, /mot pour mot/);
    assert.match(r.windows[0].text, /Enfin ! Une île rien qu'à moi !/);
  });
  it('tous les modèles échouent → repli procédural marqué dégradé, blocs valides, répliques entre guillemets conservées', async () => {
    const m = mk(['pas du json']);
    const r = await generateStoryWindows(STORY, base(m, { attemptsPerModel: 1 }));
    assert.equal(r.degraded, true);
    assert.ok(r.warnings.includes(FALLBACK_NOTICE));
    assert.ok(r.windows.length >= 2);
    for (const w of r.windows) {
      assert.equal(validateFl2vaPrompt(w.text).ok, true, `${w.text}\n${w.check.errors.join('|')}`);
      assert.equal(w.source, 'fallback');
    }
    const all = r.windows.map((w) => w.text).join('\n');
    assert.match(all, /<d>\[French\] Enfin ! Une île rien qu'à moi !<\/d>/);
    assert.match(all, /<d>\[French\] JE VAIS TOUS VOUS BUTER, BORDEL !<\/d>/);
  });
  it('repli : le nombre de fenêtres demandé est respecté', () => {
    const plan = fallbackStoryPlan(STORY, { windows: 5 });
    assert.equal(plan.windows.length, 5);
    assert.equal(composeStoryWindows(plan, { llm: async () => '', models: [] }, 'fallback').windows.length, 5);
  });
  it('information essentielle manquante : UNE question ciblée (idée très courte), refusée sur un texte détaillé', async () => {
    const q = JSON.stringify({ question: 'Dans quel lieu se passe cet épisode ?' });
    const r = await generateStoryWindows('Un épisode de Kwark', base(mk([q])));
    assert.equal(r.kind, 'question');
    assert.equal(r.question, 'Dans quel lieu se passe cet épisode ?');
    assert.equal(r.windows.length, 0);
    const m = mk([q, J(PLAN)]);
    const r2 = await generateStoryWindows(STORY, base(m));
    assert.equal(r2.kind, 'windows');
    assert.match(m.calls[1].user, /ne pose pas de question/);
  });
  it('idée seule → le prompt demande de développer l\'histoire ; histoire complète → de la découper', async () => {
    const m1 = mk([J(PLAN)]);
    await generateStoryWindows('Kwark veut une île', base(m1));
    assert.match(m1.calls[0].user, /idée seule/);
    const m2 = mk([J(PLAN)]);
    await generateStoryWindows(STORY, base(m2));
    assert.match(m2.calls[0].user, /histoire ou script complet/);
    assert.match(m2.calls[0].user, /À CONSERVER MOT POUR MOT[\s\S]*ÎLE DE KWARK/);
  });
  it('prompts déjà validés : format conservé sans appel de modèle, titres repris', async () => {
    const input = `FENÊTRE 1 — Ouverture\n\n${FL2VA_GOLDEN_PROMPT}\n\n\nFENÊTRE 2 — Suite\n\n${FL2VA_GOLDEN_PROMPT}`;
    assert.equal(splitExistingPrompts(input).length, 2);
    const m = mk(['inutile']);
    const r = await generateStoryWindows(input, base(m));
    assert.equal(m.calls.length, 0);
    assert.equal(r.windows.length, 2);
    assert.equal(r.windows[0].text, FL2VA_GOLDEN_PROMPT);
    assert.equal(r.windows[1].heading, 'FENÊTRE 2 — Suite');
    assert.equal(r.windows[0].source, 'existing');
  });
  it('texte vide → erreur lisible ; durée bornée à 15 s', async () => {
    await assert.rejects(() => generateStoryWindows('  ', base(mk(['x']))), /histoire/);
    const m = mk([J(PLAN)]);
    await generateStoryWindows(STORY, base(m, { durationSec: 40 }));
    assert.match(m.calls[0].user, /15 s par fenêtre/);
  });
});

describe('Histoire → fenêtres : consignes et carte de la bibliothèque', () => {
  it('le prompt système porte la méthode, le schéma et exige les règles de continuité', () => {
    const s = buildStorySystemInstruction({ windows: 10, durationSec: 12 });
    assert.match(s, /EXACTEMENT 10 fenêtres/);
    assert.match(s, /AUTONOME/);
    assert.match(s, /"transition": "first \| same \| new_location \| time_skip"/);
    assert.match(s, /Kwark/);
    assert.ok(s.includes(STORY_METHOD_RULES));
  });
  it('la carte p9_minimax_h3 intègre le mode Histoire → fenêtres', () => {
    const h3 = MEDIA_VIDEO_CARDS.find((c) => c.id === 'p_video_unified')!;
    assert.match(h3.text, /MODE HISTOIRE → FENÊTRES VIDÉO/);
    assert.match(h3.text, /FENÊTRE N — \[Titre court\]/);
    assert.match(h3.text, /\[HISTOIRE\]/);
    assert.match(h3.text, /Video-01.*ancien/);
  });
});
