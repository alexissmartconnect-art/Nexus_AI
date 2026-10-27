/**
 * Garde-fou texte : /api/ai/run ne peut JAMAIS atteindre un palier payant (clé serveur OU clé personnelle) sans estimation
 * ni confirmation explicite. Le mini-agent (freeOnly / sans requirePaidConfirmation) garde ses plafonds propres.
 * AUCUN réseau : fetch est injecté.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { runOrchestrated, AiOrchestratorError } from '../server/ai/orchestrator';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CostGuard } from '../server/cost/costGuard';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { resetSharedAiState } from '../server/ai/freeTier';
import { parseRunBody } from '../server/ai/routes';
import { DEFAULT_PAID_CAPS } from '../server/agent/limits';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const OK_OPENAI = { model: 'gpt-4o-mini', choices: [{ message: { content: 'Réponse payante' } }], usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 } };

function setup(handler?: (url: string, body: any) => Response) {
  const calls: Array<{ url: string; body: any }> = [];
  const fetchImpl = (async (url: any, init: any) => {
    let body: any; try { body = init?.body ? JSON.parse(String(init.body)) : undefined; } catch { body = undefined; }
    calls.push({ url: String(url), body });
    return handler ? handler(String(url), body) : json(200, OK_OPENAI);
  }) as unknown as typeof fetch;
  const costGuard = new CostGuard({ store: new MemoryQuotaStore(), env: { NEXUS_TEST: '1' } as NodeJS.ProcessEnv, audit: () => undefined });
  const deps = {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
    fetchImpl, timeoutMs: 5000, serverKeys: {}, env: { AI_ZDR_MODE: 'strict' } as NodeJS.ProcessEnv, costGuard,
  };
  return { calls, deps, costGuard };
}
const byok = (extra: Record<string, unknown> = {}) => ({
  messages: [{ role: 'user' as const, content: 'Bonjour' }],
  subject: 'uid:alice',
  provider: 'openai' as const,
  model: 'gpt-4o-mini',
  apiKeys: { openai: 'sk-perso-test-123456789' },
  requirePaidConfirmation: true,
  ...extra,
});
async function refusal(p: Promise<unknown>): Promise<AiOrchestratorError> {
  try { await p; } catch (e) { if (e instanceof AiOrchestratorError) return e; throw e; }
  throw new assert.AssertionError({ message: 'une erreur 402 était attendue' });
}

describe('palier payant du texte : jamais sans confirmation', () => {
  beforeEach(() => { CircuitBreaker.reset(); resetSharedAiState(); });

  it('clé personnelle (BYOK) payante sans jeton : 402, AUCUN appel fournisseur, montant fourni', async () => {
    const { deps, calls, costGuard } = setup();
    await costGuard.setCaps('uid:alice', { perGenerationEur: 1, perDayEur: 5 });
    const err = await refusal(runOrchestrated(byok(), deps));
    assert.equal(err.status, 402);
    assert.equal(err.code, 'PAID_CONFIRMATION_REQUIRED');
    assert.match(err.message, /payante/);
    assert.match(err.message, /rien n.a été facturé/i);
    assert.ok(err.paid?.confirmToken);
    assert.ok(err.paid!.quote.estimate.eur > 0);
    assert.equal(calls.length, 0, 'aucun appel réseau avant confirmation');
  });

  it('plafond à 0 (défaut) : payant désactivé, pas de jeton, aucun appel', async () => {
    const { deps, calls } = setup();
    const err = await refusal(runOrchestrated(byok(), deps));
    assert.equal(err.status, 402);
    assert.equal(err.paid?.code, 'PAID_DISABLED');
    assert.equal(err.paid?.confirmToken, undefined);
    assert.equal(calls.length, 0);
  });

  it('jeton valide : la réponse payante passe UNE fois, le montant est compté, le jeton n’est pas rejouable', async () => {
    const { deps, calls, costGuard } = setup();
    await costGuard.setCaps('uid:alice', { perGenerationEur: 1, perDayEur: 5 });
    const first = await refusal(runOrchestrated(byok(), deps));
    const token = first.paid!.confirmToken!;
    const out = await runOrchestrated(byok({ paidConfirmToken: token }), deps);
    assert.equal(out.text, 'Réponse payante');
    assert.equal(calls.length, 1);
    assert.ok((await costGuard.spentToday('uid:alice')) > 0);
    const replay = await refusal(runOrchestrated(byok({ paidConfirmToken: token }), deps));
    assert.equal(replay.status, 402);
    assert.equal(calls.length, 1, 'le rejeu ne déclenche aucun nouvel appel');
  });

  it('jeton d’un autre utilisateur : refusé', async () => {
    const { deps, calls, costGuard } = setup();
    await costGuard.setCaps('uid:alice', { perGenerationEur: 1, perDayEur: 5 });
    await costGuard.setCaps('uid:bob', { perGenerationEur: 1, perDayEur: 5 });
    const token = (await refusal(runOrchestrated(byok(), deps))).paid!.confirmToken!;
    const err = await refusal(runOrchestrated(byok({ subject: 'uid:bob', paidConfirmToken: token }), deps));
    assert.equal(err.status, 402);
    assert.equal(calls.length, 0);
  });

  it('échec du fournisseur après confirmation : la réservation est rendue (rien de compté)', async () => {
    const { deps, costGuard } = setup(() => json(500, { error: 'boom' }));
    await costGuard.setCaps('uid:alice', { perGenerationEur: 1, perDayEur: 5 });
    const token = (await refusal(runOrchestrated(byok(), deps))).paid!.confirmToken!;
    await runOrchestrated(byok({ paidConfirmToken: token }), deps).catch(() => undefined);
    assert.equal(await costGuard.spentToday('uid:alice'), 0);
  });

  it('plafond par réponse dépassé : refus avec explication', async () => {
    const { deps, costGuard, calls } = setup();
    await costGuard.setCaps('uid:alice', { perGenerationEur: 0.001, perDayEur: 5 });
    const err = await refusal(runOrchestrated(byok(), deps));
    assert.equal(err.paid?.code, 'OVER_PER_GENERATION');
    assert.equal(calls.length, 0);
  });

  it('chaîne automatique (BALANCED) sans palier gratuit disponible : le dernier palier payant n’est pas atteint sans confirmation', async () => {
    const { deps, calls } = setup((url, body) => (/free|:free|gemini|groq|mistral|cloudflare/.test(`${url} ${body?.model || ''}`) ? json(429, { error: 'quota' }) : json(200, OK_OPENAI)));
    deps.serverKeys = { openrouter: 'k-or', openai: 'k-openai' } as any;
    let paidCalls = 0;
    const err = await refusal(runOrchestrated({ messages: [{ role: 'user', content: 'Bonjour' }], subject: 'uid:alice', requirePaidConfirmation: true }, deps));
    assert.equal(err.code, 'PAID_CONFIRMATION_REQUIRED');
    for (const c of calls) if (/gpt-4o-mini/.test(String(c.body?.model))) paidCalls += 1;
    assert.equal(paidCalls, 0, 'aucun appel au modèle payant sans confirmation');
  });

  it('mini-agent : sans requirePaidConfirmation le comportement et DEFAULT_PAID_CAPS restent inchangés', async () => {
    const { deps, calls } = setup();
    const out = await runOrchestrated({ ...byok(), requirePaidConfirmation: undefined }, deps);
    assert.equal(out.text, 'Réponse payante');
    assert.equal(calls.length, 1);
    assert.deepEqual(DEFAULT_PAID_CAPS, { perRunEur: 0.03, perDayEur: 0.25 });
  });

  it('freeOnly : aucun palier payant, même avec jeton', async () => {
    const { deps, calls } = setup();
    await assert.rejects(runOrchestrated(byok({ freeOnly: true, paidConfirmToken: 'x' }), deps));
    assert.equal(calls.length, 0);
  });
});

describe('route /api/ai/run : exige la confirmation par défaut', () => {
  it('parseRunBody active requirePaidConfirmation et lit paidConfirmToken (borné)', () => {
    const p = parseRunBody({ messages: [{ role: 'user', content: 'a' }], paidConfirmToken: `  ${'x'.repeat(500)}  ` });
    assert.equal(p.requirePaidConfirmation, true);
    assert.equal(p.paidConfirmToken?.length, 120);
    const q = parseRunBody({ messages: [{ role: 'user', content: 'a' }] });
    assert.equal(q.paidConfirmToken, undefined);
    assert.equal(q.requirePaidConfirmation, true);
  });
  it('le client ne peut pas désactiver la confirmation par le corps de la requête', () => {
    const p = parseRunBody({ messages: [{ role: 'user', content: 'a' }], requirePaidConfirmation: false, freeOnly: false });
    assert.equal(p.requirePaidConfirmation, true);
  });
});
