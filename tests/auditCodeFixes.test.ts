import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseRunBody } from '../server/ai/routes';
import { executeOrchestratedChat, findApiKey } from '../src/lib/orchestratorEngine';

const json = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });

describe('audit code : appels API', () => {
  it('enveloppe héritée : le jeton d’accord payant survit (sinon 402 sans fin après « oui »)', () => {
    const r: any = parseRunBody({
      endpoint: 'https://api.openai.com/v1/chat/completions',
      headers: { Authorization: 'Bearer test-key' },
      body: { model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'hi' }] },
      paidConfirmToken: 'tok-123',
    });
    assert.equal(r.provider, 'openai');
    assert.equal(r.paidConfirmToken, 'tok-123');
  });

  it('le libellé affiché est le fournisseur RÉELLEMENT servi par la cascade serveur', async () => {
    const orig = globalThis.fetch;
    globalThis.fetch = (async () => json(200, { text: 'réponse', provider: 'zai', model: 'glm-4.7-flash' })) as any;
    try {
      const r = await executeOrchestratedChat({
        messages: [{ id: '1', role: 'user', content: 'salut', time: '' } as any],
        selectedModel: 'gemini-3.5-flash',
        apiKeys: [{ id: 'k', provider: 'gemini', key: 'g-test' }] as any,
        suppressMcpTools: true,
      } as any);
      assert.equal(r.provider, 'zai');
      assert.equal(r.model, 'glm-4.7-flash');
    } finally {
      globalThis.fetch = orig;
    }
  });
});

describe('audit code : isolation des clés entre comptes du même navigateur', () => {
  it('un compte connecté ne reçoit jamais les clés partagées / invité / d’un autre compte', () => {
    const store = new Map<string, string>();
    const prev = (globalThis as any).localStorage;
    (globalThis as any).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() { return store.size; },
    };
    try {
      store.set('cockpit_api_keys', JSON.stringify([{ id: 'k_groq', provider: 'groq', key: 'gsk_alice_legacy_test' }]));
      store.set('cockpit_api_keys_unauth', JSON.stringify([{ id: 'k_groq', provider: 'groq', key: 'gsk_guest_test' }]));
      store.set('cockpit_api_keys_usr_alice', JSON.stringify([{ id: 'k_groq', provider: 'groq', key: 'gsk_alice_test' }]));
      store.set('cockpit_active_user_uid', 'bob');
      assert.equal(findApiKey([], 'groq'), undefined);
      store.set('cockpit_api_keys_usr_bob', JSON.stringify([{ id: 'k_groq', provider: 'groq', key: 'gsk_bob_test' }]));
      assert.equal(findApiKey([], 'groq'), 'gsk_bob_test');
    } finally {
      (globalThis as any).localStorage = prev;
    }
  });
});

it('webhook cockpit : aucune réponse générique inventée quand l\'IA échoue', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  assert.ok(!src.includes('je reviens vers vous très vite'), 'réponse générique du webhook réintroduite');
  assert.ok(!src.includes('je reviens vers vous dans les meilleurs délais'), 'réponse générique du test agent réintroduite');
  assert.match(src, /status: reply \? 'success' : 'error'/);
});
