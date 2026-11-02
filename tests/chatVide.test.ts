import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ensureConversation, upsertConversation } from '../src/lib/conversationFallback';

describe('chat vide : jamais de conversation undefined à l’envoi', () => {
  it('ensureConversation fournit une session vierge quand aucune n’est chargée', () => {
    const c = ensureConversation(undefined, 'p1', 1000);
    assert.deepEqual(c.messages, []);
    assert.equal(c.id, 'conv_1000');
  });
  it('upsertConversation ajoute une conversation absente (sinon le message était perdu)', () => {
    const c = ensureConversation(undefined);
    const withMsg = { ...c, messages: [{ id: 'm', role: 'user', content: 'salut', time: '' } as any] };
    assert.deepEqual(upsertConversation([], withMsg), [withMsg]);
    assert.deepEqual(upsertConversation([c], withMsg), [withMsg]);
  });
  it('OrchestratorView et App utilisent les garde-fous', () => {
    assert.match(readFileSync('src/components/OrchestratorView.tsx', 'utf8'), /ensureConversation\(/);
    assert.match(readFileSync('src/App.tsx', 'utf8'), /upsertConversation\(prev, updated\)/);
  });
});
