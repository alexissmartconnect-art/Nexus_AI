import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addTextToNotes,
  appendTextToNote,
  chatShortcutFromKeyEvent,
  copyText,
  insertTextAt,
  newNoteFromText,
  noteTitleFromText,
  pasteFailureMessage,
  pickRecentNotes,
  readClipboardText,
} from '../src/lib/chatShortcuts';
import { resolveGlobalToolShortcut } from '../src/lib/toolKeyboard';
import type { NoteItem } from '../src/types';

const note = (id: string, content: string, updated: number, title = id): NoteItem => ({ id, title, content, updated });

test('copyText : API moderne', async () => {
  let got = '';
  const r = await copyText('salut', { writeText: async (t) => { got = t; } });
  assert.deepEqual(r, { ok: true, method: 'clipboard' });
  assert.equal(got, 'salut');
});

test('copyText : repli quand la permission est refusée', async () => {
  const r = await copyText('salut', {
    writeText: async () => { throw new DOMException('refusé', 'NotAllowedError'); },
    legacyCopy: () => true,
  });
  assert.deepEqual(r, { ok: true, method: 'legacy' });
});

test('copyText : échec propre quand tout échoue, sans exception', async () => {
  const r = await copyText('salut', { writeText: async () => { throw new Error('x'); }, legacyCopy: () => { throw new Error('y'); } });
  assert.deepEqual(r, { ok: false });
  assert.deepEqual(await copyText('', {}), { ok: false });
});

test('readClipboardText : texte, vide, refus, non supporté', async () => {
  assert.deepEqual(await readClipboardText({ readText: async () => 'abc' }), { ok: true, text: 'abc' });
  assert.deepEqual(await readClipboardText({ readText: async () => '  ' }), { ok: false, reason: 'empty' });
  assert.deepEqual(
    await readClipboardText({ readText: async () => { throw new DOMException('non', 'NotAllowedError'); } }),
    { ok: false, reason: 'denied' },
  );
  assert.deepEqual(await readClipboardText({ readText: async () => { throw new Error('boom'); } }), { ok: false, reason: 'error' });
  assert.deepEqual(await readClipboardText({}), { ok: false, reason: 'unsupported' });
  for (const reason of ['denied', 'unsupported', 'empty', 'error'] as const) {
    assert.match(pasteFailureMessage(reason), /\S/);
  }
});

test('insertTextAt : au curseur, sur sélection, bornes invalides', () => {
  assert.deepEqual(insertTextAt('Bonjour monde', 8, 8, 'beau '), { value: 'Bonjour beau monde', caret: 13 });
  assert.deepEqual(insertTextAt('Bonjour monde', 0, 7, 'Salut'), { value: 'Salut monde', caret: 5 });
  assert.deepEqual(insertTextAt('ab', 99, 120, 'X'), { value: 'abX', caret: 3 });
  assert.deepEqual(insertTextAt('', NaN, NaN, 'X'), { value: 'X', caret: 1 });
});

test('titre de note : première ligne utile, markdown retiré, tronquée', () => {
  assert.equal(noteTitleFromText('## **Plan** du projet\n\ntexte'), 'Plan du projet');
  assert.equal(noteTitleFromText('```\ncode\n```\nHello'), 'code');
  assert.equal(noteTitleFromText('a'.repeat(100)).length, 60);
  assert.match(noteTitleFromText('   \n---\n', new Date('2026-10-27T10:00:00Z')), /^Réponse IA du /);
});

test('ajout à une note existante : rien d\'écrasé, date mise à jour', () => {
  const n = appendTextToNote(note('a', 'Début', 1), 'Suite', 99);
  assert.equal(n.content, 'Début\n\n---\n\nSuite');
  assert.equal(n.updated, 99);
  assert.equal(appendTextToNote(note('b', '  ', 1), 'Suite', 5).content, 'Suite');
});

test('addTextToNotes : nouvelle note en tête', () => {
  const notes = [note('a', 'A', 1)];
  const out = addTextToNotes(notes, '# Idée\ncorps', {}, { now: 50, newId: 'n_50', profileId: 'p1' });
  assert.equal(out.created, true);
  assert.equal(out.noteId, 'n_50');
  assert.equal(out.title, 'Idée');
  assert.equal(out.notes.length, 2);
  assert.equal(out.notes[0].profileId, 'p1');
  assert.equal(notes.length, 1, 'le tableau d\'origine n\'est pas modifié');
});

test('addTextToNotes : ajout à une note choisie qui passe en tête ; introuvable → nouvelle note', () => {
  const notes = [note('a', 'A', 1), note('b', 'B', 2)];
  const out = addTextToNotes(notes, 'Ajout', { noteId: 'b' }, { now: 70, newId: 'x' });
  assert.equal(out.created, false);
  assert.equal(out.noteId, 'b');
  assert.deepEqual(out.notes.map((n) => n.id), ['b', 'a']);
  assert.equal(out.notes[0].content, 'B\n\n---\n\nAjout');
  assert.equal(out.notes[0].updated, 70);
  const lost = addTextToNotes(notes, 'Ajout', { noteId: 'zzz' }, { now: 71, newId: 'n_71' });
  assert.equal(lost.created, true);
  assert.equal(lost.notes.length, 3);
});

test('pickRecentNotes : les plus récentes d\'abord, limitées', () => {
  const notes = [note('a', '', 1), note('b', '', 9), note('c', '', 5), note('d', '', 7)];
  assert.deepEqual(pickRecentNotes(notes, 2).map((n) => n.id), ['b', 'd']);
});

test('newNoteFromText', () => {
  const n = newNoteFromText('Titre\nSuite', 'n1', 5);
  assert.equal(n.title, 'Titre');
  assert.equal(n.content, 'Titre\nSuite');
  assert.equal('profileId' in n, false);
});

test('raccourcis clavier du chat : Alt+Maj+C/N/V, sans entrer en conflit avec les outils', () => {
  const base = { altKey: true, shiftKey: true, ctrlKey: false, metaKey: false };
  assert.equal(chatShortcutFromKeyEvent({ ...base, code: 'KeyC', key: 'Ç' }), 'copy_last');
  assert.equal(chatShortcutFromKeyEvent({ ...base, code: 'KeyN', key: 'N' }), 'note_last');
  assert.equal(chatShortcutFromKeyEvent({ ...base, code: 'KeyV', key: 'v' }), 'paste');
  assert.equal(chatShortcutFromKeyEvent({ ...base, code: 'KeyX', key: 'x' }), undefined);
  assert.equal(chatShortcutFromKeyEvent({ ...base, shiftKey: false, code: 'KeyC', key: 'c' }), undefined);
  assert.equal(chatShortcutFromKeyEvent({ ...base, ctrlKey: true, code: 'KeyC', key: 'c' }), undefined);
  // Alt+Maj+lettre n'est pas un raccourci d'outil
  assert.equal(resolveGlobalToolShortcut({ ...base, key: 'c', target: null, preventDefault() {} } as never), undefined);
});
