/**
 * Le disjoncteur ne doit jamais punir tous les utilisateurs d'un fournisseur à cause
 * d'une clé refusée (401) ou d'un modèle/clé en panne. Aucun réseau : fetch est injecté.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { runOrchestrated } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { resetSharedAiState } from '../server/ai/freeTier';
import { breakerKey } from '../server/ai/breakerKey';
import type { ProviderId } from '../server/ai/types';

const OK_OR = { model: 'openrouter/auto', choices: [{ message: { content: 'Bonjour de OpenRouter' } }], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function deps(fetchImpl: typeof fetch, key: string) {
  return {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
    fetchImpl,
    timeoutMs: 5000,
    serverKeys: { openrouter: key } as Partial<Record<ProviderId, string>>,
    env: { AI_ZDR_MODE: 'strict' } as NodeJS.ProcessEnv,
  };
}
const input = (extra: Record<string, unknown> = {}) => ({
  messages: [{ role: 'user' as const, content: 'bonjour' }],
  subject: 'ip:test',
  provider: 'openrouter' as const,
  ...extra,
});

// Réponse selon la clé API reçue dans l'en-tête Authorization.
const byKey = ((url: any, init: any) => {
  const auth = String(init?.headers?.Authorization ?? init?.headers?.authorization ?? '');
  if (auth.includes('cle-invalide')) return Promise.resolve(json(401, { error: { message: 'Invalid API key' } }));
  if (auth.includes('cle-en-panne')) return Promise.resolve(json(503, { error: { message: 'upstream down' } }));
  return Promise.resolve(json(200, OK_OR));
}) as unknown as typeof fetch;

describe('portée du disjoncteur serveur', () => {
  beforeEach(() => (CircuitBreaker.reset(), resetSharedAiState()));

  it('des 401 répétés d’une clé invalide n’ouvrent jamais le disjoncteur : une autre clé passe', async () => {
    for (let i = 0; i < 12; i++) {
      await assert.rejects(runOrchestrated(input(), deps(byKey, 'cle-invalide')));
    }
    const out = await runOrchestrated(input(), deps(byKey, 'cle-valide'));
    assert.equal(out.provider, 'openrouter');
    assert.match(out.text, /Bonjour/);
  });

  it('même la clé invalide reste appelée (le vrai 401 est renvoyé, pas un faux « indisponible »)', async () => {
    for (let i = 0; i < 12; i++) {
      await assert.rejects(runOrchestrated(input(), deps(byKey, 'cle-invalide')));
    }
    const k = breakerKey('openrouter', 'cle-invalide', 'openrouter/auto');
    assert.notEqual(CircuitBreaker.getHealth(k), 'TEMPORARILY_UNAVAILABLE');
  });

  it('une clé réellement en panne (503) n’affecte pas les autres clés du même fournisseur', async () => {
    for (let i = 0; i < 12; i++) {
      await assert.rejects(runOrchestrated(input(), deps(byKey, 'cle-en-panne')));
    }
    const out = await runOrchestrated(input(), deps(byKey, 'cle-valide'));
    assert.equal(out.provider, 'openrouter');
  });

  it('la clé API n’apparaît jamais en clair dans la clé du disjoncteur', () => {
    const k = breakerKey('openrouter', 'sk-secret-123456', 'm');
    assert.ok(!k.includes('sk-secret'));
    assert.match(k, /^openrouter:[0-9a-f]{12}:m$/);
    assert.notEqual(breakerKey('openrouter', 'a', 'm'), breakerKey('openrouter', 'b', 'm'));
  });

  it('CircuitBreaker.recordFailure ignore 400/401/402/403/404/422 mais compte 500/503', () => {
    for (const st of [400, 401, 402, 403, 404, 422]) {
      CircuitBreaker.reset(); resetSharedAiState();
      for (let i = 0; i < 20; i++) CircuitBreaker.recordFailure('x', st, 'refus');
      assert.notEqual(CircuitBreaker.getHealth('x'), 'TEMPORARILY_UNAVAILABLE', `status ${st}`);
    }
    CircuitBreaker.reset(); resetSharedAiState();
    for (let i = 0; i < 20; i++) CircuitBreaker.recordFailure('y', 503, 'down');
    assert.equal(CircuitBreaker.getHealth('y'), 'TEMPORARILY_UNAVAILABLE');
  });
});
