/**
 * Garde-fou texte : /api/ai/run ne peut JAMAIS atteindre un palier payant par REPLI AUTOMATIQUE ou sur la clé SERVEUR sans estimation
 * ni confirmation explicite. Un modèle choisi explicitement avec la PROPRE clé de l'utilisateur passe (information de coût seulement). Le mini-agent (freeOnly / sans requirePaidConfirmation) garde ses plafonds propres.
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
    fetchImpl, timeoutMs: 5000, serverKeys: { openai: 'sk-srv-test-123456789' } as any, env: { AI_ZDR_MODE: 'strict' } as NodeJS.ProcessEnv, costGuard,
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
/** Palier payant sur la clé SERVEUR (aucune clé personnelle) : l'utilisateur ne paie pas lui-même → alerte + plafonds. */
const serverPaid = (extra: Record<string, unknown> = {}) => byok({ apiKeys: undefined, ...extra });
async function refusal(p: Promise<unknown>): Promise<AiOrchestratorError> {
  try { await p; } catch (e) { if (e instanceof AiOrchestratorError) return e; throw e; }
  throw new assert.AssertionError({ message: 'une erreur 402 était attendue' });
}

describe('palier payant du texte : jamais sans confirmation', () => {
  beforeEach(() => { CircuitBreaker.reset(); resetSharedAiState(); });

  it('clé SERVEUR payante sans jeton : 402, AUCUN appel fournisseur, montant fourni', async () => {
    const { deps, calls, costGuard } = setup();
    deps.env = { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'openai,openrouter' } as NodeJS.ProcessEnv; // clé serveur : la politique ZDR stricte l'écarterait avant le garde-fou
    await costGuard.setCaps('uid:alice', { perGenerationEur: 1, perDayEur: 5 });
    const err = await refusal(runOrchestrated(serverPaid(), deps));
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
    deps.env = { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'openai,openrouter' } as NodeJS.ProcessEnv; // clé serveur : la politique ZDR stricte l'écarterait avant le garde-fou
    const err = await refusal(runOrchestrated(serverPaid(), deps));
    assert.equal(err.status, 402);
    assert.equal(err.paid?.code, 'PAID_DISABLED');
    assert.equal(err.paid?.confirmToken, undefined);
    assert.equal(calls.length, 0);
  });

  it('jeton valide : la réponse payante passe UNE fois, le montant est compté, le jeton n’est pas rejouable', async () => {
    const { deps, calls, costGuard } = setup();
    deps.env = { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'openai,openrouter' } as NodeJS.ProcessEnv; // clé serveur : la politique ZDR stricte l'écarterait avant le garde-fou
    await costGuard.setCaps('uid:alice', { perGenerationEur: 1, perDayEur: 5 });
    const first = await refusal(runOrchestrated(serverPaid(), deps));
    const token = first.paid!.confirmToken!;
    const out = await runOrchestrated(serverPaid({ paidConfirmToken: token }), deps);
    assert.equal(out.text, 'Réponse payante');
    assert.equal(calls.length, 1);
    assert.ok((await costGuard.spentToday('uid:alice')) > 0);
    const replay = await refusal(runOrchestrated(serverPaid({ paidConfirmToken: token }), deps));
    assert.equal(replay.status, 402);
    assert.equal(calls.length, 1, 'le rejeu ne déclenche aucun nouvel appel');
  });

  it('jeton d’un autre utilisateur : refusé', async () => {
    const { deps, calls, costGuard } = setup();
    deps.env = { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'openai,openrouter' } as NodeJS.ProcessEnv; // clé serveur : la politique ZDR stricte l'écarterait avant le garde-fou
    await costGuard.setCaps('uid:alice', { perGenerationEur: 1, perDayEur: 5 });
    await costGuard.setCaps('uid:bob', { perGenerationEur: 1, perDayEur: 5 });
    const token = (await refusal(runOrchestrated(serverPaid(), deps))).paid!.confirmToken!;
    const err = await refusal(runOrchestrated(serverPaid({ subject: 'uid:bob', paidConfirmToken: token }), deps));
    assert.equal(err.status, 402);
    assert.equal(calls.length, 0);
  });

  it('échec du fournisseur après confirmation : la réservation est rendue (rien de compté)', async () => {
    const { deps, costGuard } = setup(() => json(500, { error: 'boom' }));
    deps.env = { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'openai,openrouter' } as NodeJS.ProcessEnv; // clé serveur : la politique ZDR stricte l'écarterait avant le garde-fou
    await costGuard.setCaps('uid:alice', { perGenerationEur: 1, perDayEur: 5 });
    const token = (await refusal(runOrchestrated(serverPaid(), deps))).paid!.confirmToken!;
    await runOrchestrated(serverPaid({ paidConfirmToken: token }), deps).catch(() => undefined);
    assert.equal(await costGuard.spentToday('uid:alice'), 0);
  });

  it('plafond par réponse dépassé : refus avec explication', async () => {
    const { deps, costGuard, calls } = setup();
    deps.env = { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'openai,openrouter' } as NodeJS.ProcessEnv; // clé serveur : la politique ZDR stricte l'écarterait avant le garde-fou
    await costGuard.setCaps('uid:alice', { perGenerationEur: 0.001, perDayEur: 5 });
    const err = await refusal(runOrchestrated(serverPaid(), deps));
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

describe('clé personnelle choisie explicitement : utilisée normalement (régression « mes API ne sont plus prises »)', () => {
  beforeEach(() => { CircuitBreaker.reset(); resetSharedAiState(); });

  it('modèle payant + clé perso + plafond 0 (défaut) : l’appel part, sans jeton, avec information de coût non bloquante', async () => {
    const { deps, calls } = setup();
    const out = await runOrchestrated(byok(), deps);
    assert.equal(out.text, 'Réponse payante');
    assert.equal(calls.length, 1);
    assert.match(String(out.costNotice), /propre clé openai/);
    assert.match(String(calls[0].url), /openai/);
  });

  it('OpenRouter + DeepSeek/Kimi payants avec clé OpenRouter perso : passent sans confirmation', async () => {
    for (const model of ['deepseek/deepseek-chat', 'moonshotai/kimi-k2.5']) {
      const { deps, calls } = setup((_u, b) => json(200, { model: b?.model, choices: [{ message: { content: 'ok-or' } }], usage: { prompt_tokens: 3, completion_tokens: 3, total_tokens: 6 } }));
      const out = await runOrchestrated({ messages: [{ role: 'user', content: 'Bonjour' }], subject: 'uid:alice', provider: 'openrouter', model, apiKeys: { openrouter: 'sk-or-perso-test-123456789' }, requirePaidConfirmation: true }, deps);
      assert.equal(out.text, 'ok-or');
      assert.equal(out.provider, 'openrouter');
      assert.equal(calls.length, 1, model);
    }
  });

  it('DeepSeek direct sans solde (402) + clé OpenRouter perso : bascule automatique sur DeepSeek via OpenRouter, NON bloquée', async () => {
    const { deps, calls } = setup((url, b) => (/api\.deepseek\.com/.test(url)
      ? json(402, { error: { message: 'Insufficient Balance' } })
      : json(200, { model: b?.model, choices: [{ message: { content: 'via-openrouter' } }], usage: { prompt_tokens: 3, completion_tokens: 3, total_tokens: 6 } })));
    const out = await runOrchestrated({ messages: [{ role: 'user', content: 'Bonjour' }], subject: 'uid:alice', provider: 'deepseek', model: 'deepseek-chat', apiKeys: { deepseek: 'sk-ds-perso-test-123456789', openrouter: 'sk-or-perso-test-123456789' }, requirePaidConfirmation: true }, deps);
    assert.equal(out.text, 'via-openrouter');
    assert.equal(out.provider, 'openrouter');
    assert.ok(calls.some((c) => /openrouter/.test(c.url)));
    assert.ok(out.fallbacks.some((f) => /via OpenRouter/.test(f.reason)));
  });

  it('mode automatique (aucun fournisseur choisi) qui n’a plus que le palier payant d’une clé perso : toujours alerté, aucun appel', async () => {
    const { deps, calls } = setup((url, body) => (/free|:free|gemini|groq/.test(`${url} ${body?.model || ''}`) ? json(429, { error: 'quota' }) : json(200, OK_OPENAI)));
    deps.env = { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'openai,openrouter' } as NodeJS.ProcessEnv;
    const err = await refusal(runOrchestrated({ messages: [{ role: 'user', content: 'Bonjour' }], subject: 'uid:alice', apiKeys: { groq: 'gsk-perso-test-123456789', openrouter: 'sk-or-perso-test-123456789' }, requirePaidConfirmation: true }, deps));
        assert.equal(err.code, 'PAID_CONFIRMATION_REQUIRED');
    assert.ok(!calls.some((c) => /gpt-4o-mini/.test(String(c.body?.model))), 'aucun appel au modèle payant sans confirmation');
  });

  it('modèle payant demandé sur un fournisseur SANS clé perso (clé serveur) : toujours gardé', async () => {
    const { deps, calls } = setup();
    deps.env = { AI_ZDR_MODE: 'strict', AI_PAID_PROVIDERS: 'openai,openrouter' } as NodeJS.ProcessEnv;
    const err = await refusal(runOrchestrated(serverPaid(), deps));
    assert.equal(err.status, 402);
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
