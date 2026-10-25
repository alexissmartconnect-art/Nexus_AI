import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOTES_MODEL_OPTIONS, describeNotesAiError } from '../src/lib/notesAi';

describe('Notes IA : erreurs visibles et modèles vivants', () => {
  it('aucun slug mort dans les options', () => {
    const all = NOTES_MODEL_OPTIONS.map((o) => o.value).join(' ');
    assert.ok(!/mistral-large-2411|claude-3\.7|llama-3\.3|deepseek-r1|gemini-3\.8-flash(?!-)|gemini-3\.7|gemini-2/.test(all));
    assert.equal(NOTES_MODEL_OPTIONS[0].value, 'auto');
    assert.ok(NOTES_MODEL_OPTIONS.some((o) => o.value === 'gemini-3.5-flash-lite'));
  });
  it('messages explicites par cause', () => {
    assert.match(describeNotesAiError(new Error('402 credits depleted')), /crédit épuisé/);
    assert.match(describeNotesAiError(new Error('429 quota')), /quota gratuit/);
    assert.match(describeNotesAiError(new Error('Clé API Gemini manquante')), /clé API/);
    assert.match(describeNotesAiError(new Error('timeout')), /délai/);
    assert.ok(describeNotesAiError(undefined).length > 10);
  });
  it('NotesView affiche l\'erreur au lieu de la ravaler dans console.error', () => {
    const src = readFileSync('src/components/NotesView.tsx', 'utf8');
    assert.match(src, /setAiError\(describeNotesAiError\(err\)\)/);
    assert.match(src, /data-testid="notes-ai-error"/);
    assert.ok(!/mistral-large/.test(src));
  });
});
