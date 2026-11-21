import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildAiRunClientFields, sessionIdFromMessages } from '../src/lib/orchestratorEngine';
import type { Message } from '../src/types';

describe('session IFM côté client', () => {
  it('sessionId opaque et stable, jamais un e-mail', () => {
    const messages = [
      { id: 'u1', role: 'user', content: 'bonjour' },
      { id: 'a1', role: 'assistant', content: 'salut' },
    ] as Message[];
    const a = sessionIdFromMessages(messages);
    const b = sessionIdFromMessages(messages);
    assert.ok(a && a.startsWith('s_'));
    assert.equal(a, b);
    assert.doesNotMatch(a, /@/);
    assert.equal(
      sessionIdFromMessages([{ id: 'alex@example.com', role: 'user', content: 'x' } as Message]),
      undefined,
    );
  });

  it('rejoue reasoning_content (y compris une chaîne vide) sur les messages assistant', () => {
    const { messages, sessionId } = buildAiRunClientFields([
      { id: 'u1', role: 'user', content: 'suite' },
      { id: 'a1', role: 'assistant', content: 'ok', reasoning_content: '' },
    ] as Message[]);
    assert.ok(sessionId);
    const assistant = messages.find((m) => m.role === 'assistant');
    assert.equal(assistant?.reasoning_content, '');
    const user = messages.find((m) => m.role === 'user');
    assert.equal(user?.reasoning_content, undefined);
  });
});
