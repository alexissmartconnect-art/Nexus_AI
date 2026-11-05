import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hasTextKey, mergeAgentTextKeys } from '../../server/agent/llm';
import { api, final, openRun, scriptedLlm, startAgentServer } from './harness';
import { pickFreeTextKeys } from '../../src/hooks/useAgentRun';

describe('mini-agent : clés BYOK (coffre + requête)', () => {
  it('merge : coffre seul, requête seule, requête complète le coffre ; ignore le bruit', () => {
    assert.equal(hasTextKey(mergeAgentTextKeys({}, undefined)), false);
    assert.equal(hasTextKey(mergeAgentTextKeys({ gemini: '  ' }, null)), false);
    const vault = mergeAgentTextKeys({ gemini: 'AIzaSyVaultKey012345678901234' }, undefined);
    assert.equal(vault.gemini?.startsWith('AIzaSyVault'), true);
    const body = mergeAgentTextKeys({}, { groq: 'gsk_client_key_abcdefghijklmnop', openai: 'sk-paid-should-ignore', evil: 'nope' });
    assert.equal(body.groq?.startsWith('gsk_'), true);
    assert.equal(body.openai, undefined);
    assert.equal((body as any).evil, undefined);
    const both = mergeAgentTextKeys({ gemini: 'AIzaSyVaultKey012345678901234' }, { openrouter: 'sk-or-v1-clientkeyabcdefghijklmnop' });
    assert.ok(both.gemini && both.openrouter);
  });

  it('pickFreeTextKeys : ne garde que les fournisseurs texte gratuits utilisables', () => {
    const keys = pickFreeTextKeys([
      { provider: 'gemini', key: 'AIzaSyClientGeminiKey123456' },
      { provider: 'anthropic', key: 'sk-ant-paid-should-not-go' },
      { provider: 'openai', key: '' },
      { id: 'k_groq', provider: 'groq', key: 'gsk_free_client_key_1234567890' },
    ]);
    assert.deepEqual(Object.keys(keys || {}).sort(), ['gemini', 'groq']);
    assert.equal(pickFreeTextKeys([{ provider: 'gemini', key: '' }]), undefined);
  });

  it('HTTP : sans coffre, les clés BYOK du body suffisent ; sans aucune clé → NO_KEYS', async () => {
    const srv = await startAgentServer({
      users: { A: { uid: 'uid-A', keys: {} }, B: { uid: 'uid-B', keys: { gemini: 'AIzaSyB-only-on-B-0123456789012' } } },
      llmFactory: () => scriptedLlm([final('ok BYOK')]).llm,
    });
    try {
      const no = await api(srv.base, 'A', '/api/agent/runs', { body: { goal: 'bonjour agent' } });
      assert.equal(no.status, 400);
      assert.equal(((await no.json()) as any).code, 'NO_KEYS');

      const ok = await openRun(srv.base, 'A', {
        goal: 'bonjour avec ma clé',
        apiKeys: { gemini: 'AIzaSyClientOnlyKeyForUserA0123' },
      } as any);
      assert.equal(ok.status, 200);
      await ok.waitFor('final');

      // Isolation : la clé de B n’est pas dans le coffre de A ; A sans body reste NO_KEYS
      const still = await api(srv.base, 'A', '/api/agent/runs', { body: { goal: 'encore sans clé' } });
      assert.equal(still.status, 400);
      assert.equal(((await still.json()) as any).code, 'NO_KEYS');

      const b = await openRun(srv.base, 'B', { goal: 'B utilise son coffre' });
      assert.equal(b.status, 200);
      await b.waitFor('final');
    } finally {
      await srv.close();
    }
  });
});
