import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { SYSTEM_TOOLS_CATALOG } from '../src/lib/toolsCatalog';
import { canNavigateToolResults, keyboardTarget, resolveGlobalToolShortcut, shouldIgnoreToolKey } from '../src/lib/toolKeyboard';

const dom = new JSDOM('<body><input id="search"><textarea></textarea><select><option>x</option></select><div contenteditable="true"><span id="editor">texte</span></div><div role="textbox"><span id="custom">texte</span></div><button>Favori</button></body>');
const win = dom.window;
after(() => win.close());
function key(key: string, init: KeyboardEventInit = {}, target: Element = win.document.body): KeyboardEvent {
  const event = new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event as unknown as KeyboardEvent;
}

for (const tool of SYSTEM_TOOLS_CATALOG) {
  test(`Alt+${tool.shortcut} résout ${tool.id}`, () => {
    assert.deepEqual(resolveGlobalToolShortcut(key(tool.shortcut.toLowerCase(), { altKey: true })), { kind: 'tool', toolId: tool.id });
  });
}

test('combinaisons globales exactes et disposition logique', () => {
  for (const [letter, kind] of [['o', 'hub'], ['t', 'theme']]) {
    assert.deepEqual(resolveGlobalToolShortcut(key(letter, { altKey: true })), { kind });
  }
  assert.equal(resolveGlobalToolShortcut(key('r', { altKey: true })), undefined, 'la roue radiale n’existe plus');
  assert.deepEqual(resolveGlobalToolShortcut(key('k', { ctrlKey: true })), { kind: 'palette' });
  assert.deepEqual(resolveGlobalToolShortcut(key('k', { metaKey: true })), { kind: 'palette' });
  assert.equal(resolveGlobalToolShortcut(key('Dead', { altKey: true, code: 'KeyW' })), undefined);
  assert.equal(resolveGlobalToolShortcut(key('k', { ctrlKey: true, metaKey: true })), undefined);
});

for (const init of [{ repeat: true }, { isComposing: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) {
  test(`Alt+W ignoré avec ${JSON.stringify(init)}`, () => {
    assert.equal(resolveGlobalToolShortcut(key('w', { altKey: true, ...init })), undefined);
  });
}

test('événement consommé, IME 229 et AltGraph ignorés', () => {
  const consumed = key('w', { altKey: true });
  consumed.preventDefault();
  assert.equal(resolveGlobalToolShortcut(consumed), undefined);
  const ime = key('w', { altKey: true });
  Object.defineProperty(ime, 'keyCode', { value: 229 });
  assert.equal(shouldIgnoreToolKey(ime), true);
  const altGraph = key('w', { altKey: true });
  altGraph.getModifierState = (name) => name === 'AltGraph';
  assert.equal(resolveGlobalToolShortcut(altGraph), undefined);
});

for (const selector of ['input', 'textarea', 'select', '#editor', '#custom']) {
  test(`la saisie dans ${selector} n’ouvre aucun outil`, () => {
    const target = win.document.querySelector(selector);
    assert.equal(resolveGlobalToolShortcut(key('w', { altKey: true }, target)), undefined);
    assert.equal(resolveGlobalToolShortcut(key('k', { ctrlKey: true }, target)), undefined);
  });
}

test('la navigation de résultats respecte boutons et champs externes', () => {
  const search = win.document.querySelector('input');
  assert.equal(canNavigateToolResults(key('Enter', {}, search), search), true);
  assert.equal(canNavigateToolResults(key('Enter', {}, win.document.querySelector('button')), search), false);
  assert.equal(canNavigateToolResults(key('Enter', {}, win.document.querySelector('textarea')), search), false);
  assert.equal(canNavigateToolResults(key('Enter', { isComposing: true }, search), search), false);
  assert.equal(canNavigateToolResults(key('Enter', { ctrlKey: true }, search), search), false);
});

test('la cible réelle du Shadow DOM prime sur l’hôte', () => {
  const host = win.document.createElement('div');
  win.document.body.append(host);
  const shadow = host.attachShadow({ mode: 'open' });
  const input = win.document.createElement('input');
  shadow.append(input);
  let result: unknown = 'non traité';
  host.addEventListener('keydown', (event: any) => {
    assert.equal(keyboardTarget(event), input);
    result = resolveGlobalToolShortcut(event);
  });
  input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'w', altKey: true, bubbles: true, composed: true }));
  assert.equal(result, undefined);
});
