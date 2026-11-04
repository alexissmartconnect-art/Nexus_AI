// Lisibilité de la réponse dans le chat Orbe (image 1) : carte plus large et plus haute, texte
// sélectionnable, barre d'actions visible, et blocs de code qui passent à la ligne (pas de troncature
// horizontale). Assertions de source : ces réglages CSS sont le correctif lui-même.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const orb = readFileSync(new URL('../src/components/NexusOrbHomeView.tsx', import.meta.url), 'utf8');
const md = readFileSync(new URL('../src/components/MarkdownRenderer.tsx', import.meta.url), 'utf8');

describe('Orbe chat : lisibilité de la réponse', () => {
  it('carte de réponse élargie (max-w-2xl) et plus haute (max-h-[55vh])', () => {
    assert.match(orb, /max-w-2xl p-5 rounded-3xl border border-white\/15 bg-black\/60/);
    assert.match(orb, /max-h-\[55vh\] overflow-y-auto/);
    // L'ancienne carte étroite et basse ne doit plus être utilisée pour la réponse.
    assert.ok(!/max-w-lg p-5 rounded-3xl border border-white\/10 bg-black\/40/.test(orb));
    assert.ok(!/max-h-48 overflow-y-auto pr-2 custom-scrollbar text-sm text-zinc-300/.test(orb));
  });
  it('texte de la réponse sélectionnable (select-text malgré la racine select-none)', () => {
    assert.match(orb, /relative group select-text/);
  });
  it("barre d'actions toujours lisible (plus de opacity-40 qui la cachait)", () => {
    assert.ok(!/opacity-40 group-hover:opacity-100/.test(orb));
    assert.match(orb, /opacity-90 group-hover:opacity-100/);
  });
  it('blocs de code : les longues lignes passent à la ligne (whitespace-pre-wrap)', () => {
    assert.match(md, /whitespace-pre-wrap break-words/);
  });
});
