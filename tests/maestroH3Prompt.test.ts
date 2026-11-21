import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAESTRO_H3_PLACEHOLDERS as P,
  MAESTRO_H3_SETTINGS_NOTE,
  appearanceIsEmpty,
  buildMaestroH3PrefillUser,
  canRedescribeAppearance,
  composeMaestroH3Prompt,
  describeMaestroH3Appearance,
  emptyMaestroH3Prompt,
  enforceSceneContinuity,
  maestroH3BlockCount,
  maestroH3MaxDialogueWords,
  maestroH3NormalizedTotal,
  maestroH3ShotDuration,
  mergeRosterIntoSpec,
  parseMaestroH3Prefill,
  prefillMaestroH3FromStory,
  resolveRosterName,
  shouldAutoDescribeAppearance,
  type MaestroH3RosterCharacter,
} from '../src/lib/maestroH3Prompt';

const kwark: MaestroH3RosterCharacter = {
  id: 'c1',
  name: 'Kwark',
  locked: false,
  speciesType: 'anthropomorphic black duck',
  hairFace: 'orange rounded beak, violet crest',
  outfit: 'studded black leather jacket',
  expression: 'aggressive scowl',
  hasPicture: true,
};

function longDialogue(words: number): string {
  return Array.from({ length: words }, (_, i) => `mot${i + 1}`).join(' ');
}

describe('maestroH3Prompt durations', () => {
  it('uses 10 s blocks when the total is a multiple of 10', () => {
    assert.equal(maestroH3ShotDuration(60), 10);
    assert.equal(maestroH3BlockCount(60), 6);
    assert.equal(maestroH3NormalizedTotal(60), 60);
    assert.equal(maestroH3MaxDialogueWords(10), 30);
  });

  it('uses 5 s blocks otherwise and can adjust the total', () => {
    assert.equal(maestroH3ShotDuration(25), 5);
    assert.equal(maestroH3BlockCount(25), 5);
    assert.equal(maestroH3NormalizedTotal(23), 25);
    assert.equal(maestroH3MaxDialogueWords(5), 15);
    const r = emptyMaestroH3Prompt(23);
    assert.equal(r.totalSec, 25);
    assert.match(r.warnings[0] || '', /25 s/);
    assert.match(r.prompt, /\[00:20 - 00:25\]/);
  });
});

describe('maestroH3Prompt template', () => {
  it('keeps the English headings and placeholders when empty', () => {
    const r = emptyMaestroH3Prompt(60);
    assert.match(r.prompt, /^STYLE & GLOBAL RULES:/);
    assert.match(r.prompt, /CHARACTER & ASSETS:/);
    assert.match(r.prompt, /SCENE-BY-SCENE BREAKDOWN \(60 SECONDS TOTAL\):/);
    assert.match(r.prompt, /\[00:00 - 00:10\]/);
    assert.match(r.prompt, /\[00:50 - 01:00\]/);
    assert.match(r.prompt, /Fade to black/);
    assert.match(r.prompt, /Dialogue \(French, \[tone\]\):/);
    assert.ok(r.prompt.includes(P.name1));
    assert.ok(r.prompt.includes(P.action));
    assert.ok(r.prompt.includes(P.endState));
    assert.equal(r.settingsNote, MAESTRO_H3_SETTINGS_NOTE);
    assert.ok(r.settingsNote.includes('Director → Short Film'));
    assert.ok(r.settingsNote.includes('AI Faithful'));
    assert.ok(r.settingsNote.includes('Picture 1, 2, 3'));
  });

  it('fills names, Picture tags, place + appearance, and Début/Action/Fin continuity', () => {
    const rico: MaestroH3RosterCharacter = { ...kwark, id: 'c2', name: 'Rico', hasPicture: true, speciesType: 'brown hen', hairFace: 'yellow beak', outfit: 'red scarf', expression: 'calm' };
    const r = composeMaestroH3Prompt({
      genreArtStyle: 'stylized cartoon',
      tone: 'tense',
      mainLocation: 'wet alley',
      time: 'night',
      lightingColors: 'neon blue',
      weather: 'rain',
      props: [{ name: 'phone', description: 'cracked black phone', belongsTo: 'kwark' }],
      vehicles: [{ name: 'motorcycle', description: 'black cruiser', belongsTo: 'Kwark' }],
      scenes: [
        { intExt: 'EXT.', place: 'wet alley', timeOfDay: 'NIGHT', shotType: 'Medium shot', name: 'Kwark', physicalState: 'stands next to the crate', setDetails: 'neon puddles', action: 'places the phone on the crate', endState: 'standing beside the crate', dialogue: 'On y va.', dialogueTone: 'firm' },
        { intExt: 'EXT.', place: 'wet alley', timeOfDay: 'NIGHT', action: 'turns toward the bike', dialogue: 'Suis-moi.' },
        { intExt: 'EXT.', place: 'wet alley', timeOfDay: 'NIGHT', action: 'looks at the rain', dialogue: 'Pas maintenant.' },
        { intExt: 'EXT.', place: 'wet alley', timeOfDay: 'NIGHT', action: 'steps toward the exit', dialogue: 'Par ici.' },
        { intExt: 'EXT.', place: 'wet alley', timeOfDay: 'NIGHT', action: 'stops at the corner', dialogue: 'Attends.' },
        { intExt: 'EXT.', place: 'wet alley', timeOfDay: 'NIGHT', finalShot: 'Wide shot', finalAction: 'walks out of frame', endState: 'gone into the rain', dialogue: 'C’est fini.' },
      ],
    }, 60, [kwark, rico]);

    assert.match(r.prompt, /Kwark \(Picture 1\): anthropomorphic black duck/);
    assert.match(r.prompt, /Rico \(Picture 2\): brown hen/);
    assert.match(r.prompt, /Remains standing in every shot unless a transition is written/);
    assert.match(r.prompt, /phone: cracked black phone, belongs to Kwark/);
    assert.match(r.prompt, /motorcycle: black cruiser, belongs to Kwark/);
    assert.match(r.prompt, /\[00:00 - 00:10\] EXT\. wet alley - NIGHT/);
    assert.match(r.prompt, /Place: wet alley/);
    assert.match(r.prompt, /Appearance: Kwark \(Picture 1\): anthropomorphic black duck, orange rounded beak, violet crest, studded black leather jacket, aggressive scowl; Rico \(Picture 2\):/);
    assert.match(r.prompt, /Start: stands next to the crate\. Action: places the phone on the crate\. End: standing beside the crate/);
    assert.match(r.prompt, /Start: standing beside the crate\. Action: turns toward the bike/);
    assert.match(r.prompt, /Dialogue \(French, firm\): "On y va\."/);
    assert.match(r.prompt, /Fade to black/);
    assert.equal(r.warnings.length, 0);
  });

  it('never uses a name that the user did not type', () => {
    const r = composeMaestroH3Prompt({
      characters: [{ name: 'Invented', speciesType: 'wolf', hairFace: 'grey fur', outfit: 'coat', expression: 'smirk' }],
      props: [{ name: 'sword', description: 'short blade', belongsTo: 'Invented' }],
      scenes: [{ name: 'Invented', action: 'places the sword on the table', dialogue: 'Salut.', endState: 'standing' }],
    }, 10, [{ ...kwark, hasPicture: false, speciesType: '', hairFace: '', outfit: '', expression: '' }]);
    assert.match(r.prompt, /- Kwark:/);
    assert.doesNotMatch(r.prompt, /Invented/);
    assert.match(r.prompt, /belongs to \[NAME\]/);
    assert.match(r.prompt, /\. \[NAME\] /);
    assert.match(r.prompt, /\[species\/type\]/);
  });

  it('numbers pictures only for characters who have an image, in roster order', () => {
    const r = composeMaestroH3Prompt({}, 10, [
      { ...kwark, hasPicture: true },
      { id: 'c2', name: 'Rico', locked: false, speciesType: '', hairFace: '', outfit: '', expression: '', hasPicture: false },
      { id: 'c3', name: 'Mia', locked: false, speciesType: 'fox', hairFace: 'red fur', outfit: 'green coat', expression: 'soft smile', hasPicture: true },
    ]);
    assert.match(r.prompt, /Kwark \(Picture 1\):/);
    assert.match(r.prompt, /- Rico:/);
    assert.doesNotMatch(r.prompt, /Rico \(Picture/);
    assert.match(r.prompt, /Mia \(Picture 2\):/);
  });

  it('warns when a dialogue exceeds the word limit', () => {
    const r = composeMaestroH3Prompt({ scenes: [{ dialogue: longDialogue(31) }] }, 10);
    assert.equal(r.shotSec, 10);
    assert.ok(r.warnings.some((w) => /31 mots \(maximum 30 pour 10 s\)/.test(w)));
    const short = composeMaestroH3Prompt({ scenes: [{ dialogue: longDialogue(16) }] }, 15);
    assert.equal(short.shotSec, 5);
    assert.ok(short.warnings.some((w) => /16 mots \(maximum 15 pour 5 s\)/.test(w)));
  });

  it('warns about held objects and incomplete vehicle transitions', () => {
    const held = composeMaestroH3Prompt({ scenes: [{ action: 'walks while holding the phone' }] }, 10);
    assert.ok(held.warnings.some((w) => /objet décrit comme tenu/.test(w)));
    const bike = composeMaestroH3Prompt({ scenes: [{ action: 'rides the motorcycle down the street' }] }, 10);
    assert.ok(bike.warnings.some((w) => /trajet en véhicule incomplet/.test(w)));
    const ok = composeMaestroH3Prompt({ scenes: [{ action: 'mounts the motorcycle, is seated while it moves, then stops and steps off' }] }, 10);
    assert.ok(!ok.warnings.some((w) => /véhicule/.test(w)));
  });
});

describe('maestroH3Prompt roster rules', () => {
  it('keeps a locked or already filled appearance and ignores extra invented names', () => {
    const locked: MaestroH3RosterCharacter = { ...kwark, locked: true };
    const merged = mergeRosterIntoSpec({
      characters: [{ speciesType: 'a wolf', hairFace: 'new face', outfit: 'new coat', expression: 'grin' }, { name: 'Ghost' }],
      scenes: [{ name: 'ghost', action: 'waves' }],
      vehicles: [{ name: 'bike', description: 'red bike', belongsTo: 'Ghost' }],
    }, [locked]);
    assert.equal(merged.characters?.[0]?.name, 'Kwark');
    assert.equal(merged.characters?.[0]?.speciesType, 'anthropomorphic black duck');
    assert.equal(merged.characters?.[0]?.outfit, 'studded black leather jacket');
    assert.equal(merged.characters?.length, 1);
    assert.equal(merged.scenes?.[0]?.name, '');
    assert.equal(merged.vehicles?.[0]?.belongsTo, '');
    assert.equal(resolveRosterName('KWARK', ['Kwark']), 'Kwark');
    assert.equal(resolveRosterName('Ghost', ['Kwark']), '');
  });

  it('can fill empty unlocked appearance from the model, but not overwrite filled fields', () => {
    const empty: MaestroH3RosterCharacter = { id: 'c1', name: 'Kwark', locked: false, speciesType: '', hairFace: '', outfit: '', expression: '', hasPicture: true };
    const filled = mergeRosterIntoSpec({ characters: [{ speciesType: 'duck', hairFace: 'orange beak', outfit: 'jacket', expression: 'scowl' }] }, [empty]);
    assert.equal(filled.characters?.[0]?.speciesType, 'duck');
    const partial: MaestroH3RosterCharacter = { ...empty, outfit: 'user jacket' };
    const kept = mergeRosterIntoSpec({ characters: [{ speciesType: 'duck', outfit: 'model jacket' }] }, [partial]);
    assert.equal(kept.characters?.[0]?.speciesType, 'duck');
    assert.equal(kept.characters?.[0]?.outfit, 'user jacket');
  });

  it('auto-describes only when the card is empty, unlocked, and has a picture', () => {
    assert.equal(shouldAutoDescribeAppearance({ ...kwark, speciesType: '', hairFace: '', outfit: '', expression: '', locked: false, hasPicture: true }), true);
    assert.equal(shouldAutoDescribeAppearance({ ...kwark, locked: true, hasPicture: true, speciesType: '', hairFace: '', outfit: '', expression: '' }), false);
    assert.equal(shouldAutoDescribeAppearance({ ...kwark, hasPicture: true }), false);
    assert.equal(shouldAutoDescribeAppearance({ ...kwark, hasPicture: false, speciesType: '', hairFace: '', outfit: '', expression: '' }), false);
    assert.equal(canRedescribeAppearance({ locked: false, hasPicture: true }), true);
    assert.equal(canRedescribeAppearance({ locked: true, hasPicture: true }), false);
    assert.equal(canRedescribeAppearance({ locked: false, hasPicture: false }), false);
    assert.equal(appearanceIsEmpty({ speciesType: '', hairFace: '', outfit: '', expression: '' }), true);
  });

  it('copies the previous end state into the next start when it is missing', () => {
    const [first, second] = enforceSceneContinuity([
      { action: 'places the mug', endState: 'standing by the table' },
      { action: 'turns away' },
    ]);
    assert.equal(first.startState, undefined);
    assert.equal(second.startState, 'standing by the table');
  });
});

describe('maestroH3Prompt prefill and vision (mocked, no live IA)', () => {
  it('asks the model to reuse only the provided names', () => {
    const user = buildMaestroH3PrefillUser('Kwark pose le téléphone.', 60, [kwark]);
    assert.match(user, /FICHES PERSONNAGES/);
    assert.match(user, /Kwark \(Picture 1\)/);
    assert.match(user, /TEL QUELS/);
    assert.match(user, /Exactement 6 scènes de 10 s/);
  });

  it('parses a JSON plan, drops invented names, and records the model used', async () => {
    const raw = JSON.stringify({
      genreArtStyle: 'noir cartoon',
      tone: 'dry',
      mainLocation: 'garage',
      characters: [{ name: 'Fake', speciesType: 'should-not-overwrite' }],
      scenes: [
        { intExt: 'INT.', place: 'garage', name: 'Fake', action: 'puts the helmet on the seat', endState: 'standing by the bike', dialogue: 'On roule pas.' },
      ],
    });
    const parsed = parseMaestroH3Prefill(raw, 10, [kwark]);
    assert.match(parsed.prompt, /Kwark \(Picture 1\)/);
    assert.doesNotMatch(parsed.prompt, /Fake/);
    assert.match(parsed.prompt, /anthropomorphic black duck/);

    const result = await prefillMaestroH3FromStory({
      llm: async ({ model }) => {
        if (model === 'bad') throw new Error('quota');
        return raw;
      },
      models: ['bad', 'good'],
      story: 'Kwark pose le casque.',
      totalSec: 10,
      roster: [kwark],
    });
    assert.equal(result.model, 'good');
    assert.match(result.prompt, /Kwark \(Picture 1\)/);
  });

  it('describes appearance from a mocked vision reply and ignores a returned name', async () => {
    const looks = await describeMaestroH3Appearance({
      llm: async ({ images, model }) => {
        assert.deepEqual(images, ['data:image/jpeg;base64,AAA']);
        assert.equal(model, 'vision-free');
        return '```json\n{"name":"Invented","speciesType":"black duck","hairFace":"orange beak","outfit":"leather jacket","expression":"scowl"}\n```';
      },
      models: ['vision-free'],
      imageDataUrl: 'data:image/jpeg;base64,AAA',
      characterName: 'Kwark',
    });
    assert.equal(looks.speciesType, 'black duck');
    assert.equal(looks.hairFace, 'orange beak');
    assert.equal(looks.model, 'vision-free');
    assert.equal((looks as { name?: string }).name, undefined);
  });

  it('requires a story and an image before calling a model', async () => {
    await assert.rejects(() => prefillMaestroH3FromStory({ llm: async () => '', models: ['x'], story: '  ', totalSec: 60 }), /histoire/i);
    await assert.rejects(() => describeMaestroH3Appearance({ llm: async () => '', models: ['x'], imageDataUrl: '' }), /image/i);
  });
});

describe('h3 panel wiring', () => {
  it('keeps a reference-image slot, user names, Re-décrire, and Hailuo cases in the existing flow', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    const panel = readFileSync(join(root, 'src/components/videoStudio/H3StoryPrefillPanel.tsx'), 'utf8');
    const help = readFileSync(join(root, 'src/components/videoStudio/UnifiedVideoGenerator.tsx'), 'utf8');
    assert.match(panel, /accountCreation\(H3StoryPrefillPanelInner\)/);
    assert.match(panel, /Image de référence/);
    assert.match(panel, /Re-décrire/);
    assert.match(panel, /Nom \(saisi par toi, jamais inventé\)/);
    assert.match(panel, /describeMaestroH3Appearance/);
    assert.match(panel, /shouldAutoDescribeAppearance/);
    assert.match(panel, /readReferenceImage/);
    assert.match(panel, /n’est pas enregistrée sur le serveur/);
    assert.match(panel, /Remplir le prompt Maestro/);
    assert.match(panel, /Pour Hailuo/);
    assert.match(panel, /Pour Maestro/);
    assert.match(panel, /data-testid="h3-idea"/);
    assert.match(panel, /data-testid="h3-refill"/);
    assert.doesNotMatch(panel, /ACCOUNT_SCOPED_HINT/);
    assert.match(help, /Pour Maestro/);
    assert.match(help, /Pour Hailuo/);
    assert.match(help, /Découpe en fenêtres/);
  });
});
