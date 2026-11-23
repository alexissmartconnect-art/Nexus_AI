import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatLatencyMs } from '../src/lib/formatLatency';
import { createAttemptSignal, withMcpToolsPromptOnce } from '../src/lib/orchestratorEngine';
import { dedupeSystemTemplate, parseRunBody } from '../server/ai/routes';
import { runOrchestrated, AiOrchestratorError } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { resetSharedAiState } from '../server/ai/freeTier';
import type { ProviderId } from '../server/ai/types';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

describe('Affichage de la latence du chat (fin du « 112296ms » brut)', () => {
  it('humanise millisecondes, secondes et minutes', () => {
    assert.equal(formatLatencyMs(850), '850 ms');
    assert.equal(formatLatencyMs(1000), '1 s');
    assert.equal(formatLatencyMs(12345), '12,3 s');
    assert.equal(formatLatencyMs(112296), '1 min 52 s');
    assert.equal(formatLatencyMs(120000), '2 min');
    assert.equal(formatLatencyMs(undefined), '');
    assert.equal(formatLatencyMs(-5), '');
  });

  it('la barre de métadonnées du chat utilise le formatage humain', () => {
    const src = read('src/components/OrchestratorView.tsx');
    assert.ok(src.includes('formatLatencyMs(msg.latency)'), 'formatLatencyMs non utilisé dans la meta bar');
    assert.ok(!src.includes('{msg.latency}ms'), 'affichage brut en ms encore présent');
  });
});

describe('Doublon de template système (prompt injecté 2×)', () => {
  it('callOpenRouter n’envoie plus le template en double (message system + champ)', () => {
    const src = read('src/lib/orchestratorEngine.ts');
    assert.ok(
      !/messages: standardMessages,\s*\n\s*systemInstruction,/.test(src),
      'payload OpenRouter contient encore messages + systemInstruction en double'
    );
  });

  it('le prompt MCP n’est ajouté qu’une seule fois (idempotent)', () => {
    const base = 'Tu es Nexus.\n\n## Connecteurs MCP actifs\nTu peux appeler des outils externes…';
    assert.equal(withMcpToolsPromptOnce(base), base);
    const src = read('src/lib/orchestratorEngine.ts');
    const uses = src.match(/withMcpToolsPromptOnce\(/g) || [];
    assert.ok(uses.length >= 3, `withMcpToolsPromptOnce attendu (définition + stream + execute), vu ${uses.length}`);
  });

  it('le serveur déduplique défensivement le template en double', () => {
    const template = 'Tu es Nexus, assistant IA.';
    const deduped = dedupeSystemTemplate(
      [
        { role: 'system', content: template },
        { role: 'system', content: template },
        { role: 'user', content: 'Bonjour' },
      ],
      template
    );
    assert.deepEqual(deduped, [{ role: 'user', content: 'Bonjour' }]);

    const parsed = parseRunBody({
      messages: [
        { role: 'system', content: template },
        { role: 'user', content: 'Bonjour' },
      ],
      systemInstruction: template,
      provider: 'openrouter',
      model: 'deepseek/deepseek-chat',
    });
    assert.equal(parsed.systemInstruction, template);
    assert.deepEqual(parsed.messages, [{ role: 'user', content: 'Bonjour' }]);
  });

  it('un message système distinct du champ est conservé', () => {
    const deduped = dedupeSystemTemplate(
      [
        { role: 'system', content: 'Contexte additionnel distinct' },
        { role: 'user', content: 'Salut' },
      ],
      'Tu es Nexus.'
    );
    assert.equal(deduped.length, 2);
  });
});

describe('Budgets temps du chat (fin des attentes sans réponse)', () => {
  it('createAttemptSignal coupe après le délai et signale le timeout', async () => {
    const attempt = createAttemptSignal(undefined, 30, 'trop lent');
    const err: any = await new Promise((resolve) => {
      attempt.signal.addEventListener('abort', () => resolve(attempt.signal.reason));
    });
    assert.equal(attempt.timedOut(), true);
    assert.match(String(err?.message || err), /trop lent/);
    attempt.cleanup();
  });

  it('createAttemptSignal propage l’annulation utilisateur sans la confondre avec un timeout', async () => {
    const external = new AbortController();
    const attempt = createAttemptSignal(external.signal, 60000, 'trop lent');
    external.abort(new Error('stop utilisateur'));
    assert.equal(attempt.signal.aborted, true);
    assert.equal(attempt.timedOut(), false);
    attempt.cleanup();
  });

  it('le moteur client applique budget global + délai par tentative', () => {
    const src = read('src/lib/orchestratorEngine.ts');
    assert.ok(src.includes('CHAT_GLOBAL_DEADLINE_MS'), 'budget global absent');
    assert.ok(src.includes('createAttemptSignal('), 'signal par tentative absent');
    assert.ok(src.includes('STREAM_FIRST_BYTE_TIMEOUT_MS'), 'chien de garde streaming absent');
  });

  describe('deadline globale de l’orchestrateur serveur', () => {
    beforeEach(() => {
      CircuitBreaker.reset(); resetSharedAiState();
    });

    it('un fournisseur qui ne répond jamais n’empile pas les tentatives au-delà du plafond dur, mais chaque candidat est essayé', async () => {
      let calls = 0;
      const hangingFetch = ((_url: any, init: any) => {
        calls += 1;
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        });
      }) as unknown as typeof fetch;

      const deps = {
        quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
        fetchImpl: hangingFetch,
        timeoutMs: 5000,
        serverKeys: { gemini: 'k-gem', openrouter: 'k-or', groq: 'k-groq' },
        env: { AI_ZDR_MODE: 'strict', AI_ORCHESTRATOR_DEADLINE_MS: '300', AI_ORCHESTRATOR_GRACE_MS: '2000' } as NodeJS.ProcessEnv,
      };

      const t0 = Date.now();
      await assert.rejects(
        () =>
          runOrchestrated(
            { messages: [{ role: 'user', content: 'Bonjour, réponds par un mot.' }], subject: 'ip:test-deadline' },
            deps as never
          ),
        (err: unknown) => err instanceof AiOrchestratorError
      );
      const elapsed = Date.now() - t0;
      // Jamais « aucun modèle disponible » prématuré : tous les candidats éligibles (clé + politique)
      // sont tentés — ici les 2 OpenRouter (free + repli), contre 1 seul avant la correction.
      assert.ok(calls >= 2, `tous les candidats éligibles doivent être tentés avant l’échec, vu ${calls}`);
      assert.ok(elapsed < 5000, `la cascade doit rester bornée dans le temps (vu ${elapsed} ms)`);
    });
  });
});
