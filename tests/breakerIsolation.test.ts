/**
 * Disjoncteur côté orchestrateur : seules les pannes systémiques (5xx, délai, vide) l'ouvrent,
 * et il est propre à (fournisseur, empreinte de clé, modèle) — jamais partagé entre utilisateurs.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { runOrchestrated } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CooldownStore, resetSharedAiState } from '../server/ai/freeTier';
import { breakerKey } from '../server/ai/breakerKey';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import type { ProviderId } from '../server/ai/types';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const oai = (text: string) => ({ model: 'm', choices: [{ message: { content: text } }], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } });
const isGemini = (u: string) => u.includes('generativelanguage');
const noSleep = async () => {};
const MODEL = 'gemini-3.5-flash';

function run(geminiStatus: number, key: string, fresh = true) {
  const impl = (async (url: any) => (isGemini(String(url)) ? json(geminiStatus, { error: { message: 'boom' } }) : json(200, oai('ok groq')))) as unknown as typeof fetch;
  return runOrchestrated(
    { messages: [{ role: 'user' as const, content: 'bonjour' }], subject: `ip:${key}`, model: MODEL, provider: 'gemini' as ProviderId } as any,
    {
      quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
      fetchImpl: impl,
      timeoutMs: 3000,
      maxAttempts: 1,
      sleep: noSleep,
      cooldowns: fresh ? new CooldownStore() : undefined,
      serverKeys: { gemini: key, groq: 'k-groq' } as any,
      env: { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'gemini,groq,openrouter' } as NodeJS.ProcessEnv,
    } as any,
  ).catch(() => null);
}

describe('disjoncteur orchestrateur', () => {
  beforeEach(() => { CircuitBreaker.reset(); resetSharedAiState(); });

  it('des 500 répétés ouvrent le disjoncteur de CETTE clé et ce modèle uniquement', async () => {
    for (let i = 0; i < 5; i += 1) await run(500, 'k-victime');
    assert.equal(CircuitBreaker.getHealth(breakerKey('gemini', 'k-victime', MODEL)), 'TEMPORARILY_UNAVAILABLE');
    assert.notEqual(CircuitBreaker.getHealth(breakerKey('gemini', 'k-autre-utilisateur', MODEL)), 'TEMPORARILY_UNAVAILABLE', 'autre clé = autre disjoncteur');
    assert.notEqual(CircuitBreaker.getHealth(breakerKey('groq', 'k-groq', 'openai/gpt-oss-120b')), 'TEMPORARILY_UNAVAILABLE');
  });

  for (const status of [429, 402, 404, 401]) {
    it(`HTTP ${status} répété n'ouvre jamais le disjoncteur (pause ciblée à la place)`, async () => {
      for (let i = 0; i < 6; i += 1) await run(status, `k-${status}`);
      assert.notEqual(CircuitBreaker.getHealth(breakerKey('gemini', `k-${status}`, MODEL)), 'TEMPORARILY_UNAVAILABLE');
    });
  }

  it('la clé API n\'apparaît jamais dans la clé du disjoncteur', () => {
    assert.ok(!breakerKey('gemini', 'AIzaSySECRET123', MODEL).includes('SECRET'));
  });
});
