import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classifyComplexity, refineComplexity } from '../../server/agent/complexity';
import { citesSources, needsFreshness, sourcesFooter } from '../../server/agent/freshness';
import { UserLimiter, paidCapsFromEnv, DEFAULT_PAID_CAPS } from '../../server/agent/limits';
import { FREE_RANKING, PAID_RANKING, estimateRoleEur, planStrategy, preferenceTable } from '../../server/agent/strategy';
import { PendingStore, type ConfirmDecision } from '../../server/agent/confirmations';
import { OPENROUTER_KIMI } from '../../src/lib/modelDefaults';
import { decision, fakeTool, final, makeRunnerDeps, openRun, run, startAgentServer, tmpDir } from './harness';
import type { AgentLlm, LlmRequest } from '../../server/agent/types';

const NOW = Date.UTC(2026, 9, 27, 10, 0, 0);
const FREE2 = ['gemini', 'groq'];
const BIG = "Fais une présentation de 8 diapositives sur l'énergie solaire en Europe avec les prix actuels, compare 3 fournisseurs, cherche des sources et génère des images puis écris un rapport de synthèse";

describe('classifieur de complexité (déterministe)', () => {
  const table: Array<[string, 1 | 2 | 3]> = [
    ['Quelle heure est-il ?', 1],
    ['Génère une image d’un chat astronaute', 1],
    ['Écris un petit poème sur la mer', 1],
    ['Cherche les dernières actualités sur l’IA et résume-les en 5 points', 1],
    ['Compare React et Vue puis rédige une note', 2],
    [BIG, 3],
  ];
  for (const [goal, level] of table) it(`niveau ${level} : ${goal.slice(0, 45)}`, () => assert.equal(classifyComplexity(goal).level, level));

  it('est déterministe et ne lève jamais', () => {
    assert.deepEqual(classifyComplexity(BIG), classifyComplexity(BIG));
    assert.equal(classifyComplexity(undefined as unknown as string).level, 1);
  });

  it('l’affinage ne bouge que d’un niveau, seulement si ambigu, et retombe sur la base si la réponse est invalide ou échoue', async () => {
    const base = classifyComplexity('Compare React et Vue puis rédige une note');
    assert.equal(base.ambiguous, true);
    assert.equal((await refineComplexity(base, 'x', async () => '{"level":3}')).level, 3);
    assert.equal((await refineComplexity(base, 'x', async () => '{"level":1}')).level, 1);
    assert.equal((await refineComplexity(base, 'x', async () => '{"level":9}')).level, base.level);
    assert.equal((await refineComplexity(base, 'x', async () => 'bla')).level, base.level);
    assert.equal((await refineComplexity(base, 'x', async () => { throw new Error('panne'); })).level, base.level);
    const far = { ...classifyComplexity('Quelle heure est-il ?'), ambiguous: true };
    assert.equal((await refineComplexity(far, 'x', async () => '{"level":3}')).level, 2, 'au plus +1');
    const sure = classifyComplexity(BIG);
    let called = false;
    await refineComplexity(sure, BIG, async () => { called = true; return '{"level":1}'; });
    assert.equal(called, false, 'pas d’appel quand le score est net');
  });
});

describe('plan de stratégie : rôles, classement qualité/prix, dégradation', () => {
  it('niveau 1 = mode simple gratuit via la cascade, jamais de modèle payant', () => {
    const p = planStrategy({ level: 1, available: FREE2, paidKeys: { deepseek: true, openrouter: true }, paidAllowed: true });
    assert.equal(p.mode, 'simple');
    assert.equal(p.paid, false);
    assert.equal(p.roles.executor?.id, 'cascade');
    assert.equal(p.label, 'Mode simple gratuit');
  });

  it('niveau 2 gratuit : duo de modèles DIFFÉRENTS (exécutant + relecteur)', () => {
    const p = planStrategy({ level: 2, available: FREE2 });
    assert.equal(p.mode, 'duo');
    assert.notEqual(p.roles.executor?.id, p.roles.reviewer?.id);
    assert.equal(p.paid, false);
    assert.equal(p.label, 'Duo de modèles');
  });

  it('niveau 3 gratuit avec 3 fournisseurs : trio ; avec 2 : repli en duo ; avec 1 : repli en simple', () => {
    const t = planStrategy({ level: 3, available: ['gemini', 'groq', 'qwen'] });
    assert.equal(t.mode, 'trio');
    assert.equal(new Set(Object.values(t.roles).map((r) => r!.id)).size, 3);
    const d = planStrategy({ level: 3, available: FREE2 });
    assert.equal(d.mode, 'duo');
    assert.equal(d.degradedFrom, 'trio');
    const s = planStrategy({ level: 3, available: ['gemini'] });
    assert.equal(s.mode, 'simple');
    assert.equal(s.degradedFrom, 'trio');
    assert.equal(planStrategy({ level: 2, available: [] }).mode, 'simple');
  });

  it('DeepSeek est choisi pour planifier/vérifier quand il est plus efficace… mais seulement si le payant est autorisé', () => {
    const keys = { deepseek: true };
    const p = planStrategy({ level: 3, available: FREE2, paidKeys: keys, paidAllowed: true });
    assert.equal(p.mode, 'trio');
    assert.match(p.roles.reviewer!.id, /^deepseek-pro/);
    assert.match(p.roles.planner!.id, /^deepseek-flash/);
    assert.equal(p.roles.executor!.paid, false, 'l’exécutant (boucle) reste gratuit');
    assert.equal(p.paid, true);
    const off = planStrategy({ level: 3, available: ['gemini', 'groq', 'qwen'], paidKeys: keys, paidAllowed: false });
    assert.equal(off.paid, false);
    const noKey = planStrategy({ level: 3, available: ['gemini', 'groq', 'qwen'], paidAllowed: true });
    assert.equal(noKey.paid, false, 'sans clé payante de l’utilisateur : rien de payant');
  });

  it('niveau 2 : DeepSeek flash relit (bon marché) ; DeepSeek pro est réservé au niveau 3', () => {
    const p = planStrategy({ level: 2, available: FREE2, paidKeys: { openrouter: true }, paidAllowed: true });
    assert.match(p.roles.reviewer!.id, /^deepseek-flash/);
    assert.equal(p.roles.reviewer!.provider, 'openrouter');
    assert.equal(p.roles.reviewer!.model, 'deepseek/deepseek-v4.1-flash');
  });

  it('clé DeepSeek directe préférée à OpenRouter ; sans DeepSeek mais avec OpenRouter : modèle OpenRouter', () => {
    const both = planStrategy({ level: 2, available: FREE2, paidKeys: { deepseek: true, openrouter: true }, paidAllowed: true });
    assert.equal(both.roles.reviewer!.provider, 'deepseek');
    const orOnly = planStrategy({ level: 3, available: FREE2, paidKeys: { openrouter: true }, paidAllowed: true });
    assert.equal(orOnly.roles.reviewer!.provider, 'openrouter');
    assert.equal(orOnly.roles.reviewer!.model, 'deepseek/deepseek-v4-pro');
  });

  it('un modèle en échec est exclu et le plan se recompose (trio → duo)', () => {
    const p = planStrategy({ level: 3, available: FREE2, paidKeys: { deepseek: true }, paidAllowed: true });
    const q = planStrategy({ level: 3, available: FREE2, paidKeys: { deepseek: true }, paidAllowed: true, exclude: [p.roles.planner!.id] });
    assert.ok(q.roles.reviewer);
    assert.notEqual(q.roles.planner?.id, p.roles.planner!.id);
  });

  it('table de préférences : triée par score décroissant, DeepSeek avant Kimi avant les gratuits en planification/vérification', () => {
    const t = preferenceTable({ available: ['gemini', 'groq', 'qwen', 'mistral', 'openrouter', 'agnes'], paidKeys: { deepseek: true, openrouter: true } });
    const score = (id: string, role: 'planner' | 'reviewer') => {
      const bare = id.replace(/:direct$/, '');
      return PAID_RANKING.find((p) => p.id === bare)?.scores[role] ?? FREE_RANKING.find((f) => f.id === bare)!.scores[role];
    };
    for (const lvl of [2, 3] as const) for (const role of ['planner', 'reviewer'] as const) {
      const ids = t[lvl][role];
      for (let i = 1; i < ids.length; i++) assert.ok(score(ids[i - 1], role) >= score(ids[i], role), `${lvl}/${role}: ${ids.join(' > ')}`);
    }
    assert.match(t[3].reviewer[0], /^deepseek-pro/);
    assert.ok(t[2].reviewer.every((id) => !id.startsWith('deepseek-pro')), 'pro réservé au niveau 3');
    assert.ok(t[3].executor.every((id) => !PAID_RANKING.some((p) => id.startsWith(p.id))), 'exécutant : gratuit uniquement');
  });

  it('estimation de coût pessimiste, très inférieure au plafond par défaut', () => {
    const p = planStrategy({ level: 3, available: FREE2, paidKeys: { deepseek: true }, paidAllowed: true });
    const e = estimateRoleEur(p.roles.reviewer!, 12_000, 400);
    assert.ok(e > 0 && e < DEFAULT_PAID_CAPS.perRunEur / 4, String(e));
    assert.equal(estimateRoleEur(p.roles.executor!, 12_000, 400), 0);
  });
});

describe('Kimi par défaut : le moins cher en coût réel (instantané du catalogue OpenRouter)', () => {
  // $/M tokens (entrée, sortie), relevés dans /api/v1/models d'OpenRouter.
  const kimi: Record<string, [number, number]> = {
    'moonshotai/kimi-k2.5': [0.5, 2.5], 'moonshotai/kimi-k2': [0.57, 2.3], 'moonshotai/kimi-k2-0905': [0.6, 2.5],
    'moonshotai/kimi-k2-thinking': [0.6, 2.5], 'moonshotai/kimi-k2.6': [0.546, 3.5], 'moonshotai/kimi-k2.7-code': [0.56, 3.1],
    'moonshotai/kimi-k3': [0.179, 11.5], 'moonshotai/kimi-k3.1-pro': [2, 10],
  };
  const cost = ([i, o]: [number, number], ratio: number) => (i * ratio + o) / (ratio + 1);
  it('kimi-k2.5 est le moins cher pour un usage d’agent (4:1 à 20:1 tokens entrée:sortie)', () => {
    for (const ratio of [4, 8, 12, 20]) {
      const best = Object.entries(kimi).sort((a, b) => cost(a[1], ratio) - cost(b[1], ratio))[0][0];
      assert.equal(best, 'moonshotai/kimi-k2.5', `ratio ${ratio}:1`);
    }
    assert.equal(OPENROUTER_KIMI, 'moonshotai/kimi-k2.5');
  });
});

describe('plafonds payants', () => {
  it('valeurs par défaut prudentes, réglables par l’environnement, 0 désactive', () => {
    assert.deepEqual(paidCapsFromEnv({} as NodeJS.ProcessEnv), DEFAULT_PAID_CAPS);
    assert.deepEqual(paidCapsFromEnv({ AGENT_PAID_EUR_PER_RUN: '0.1', AGENT_PAID_EUR_PER_DAY: '1' } as unknown as NodeJS.ProcessEnv), { perRunEur: 0.1, perDayEur: 1 });
    assert.equal(paidCapsFromEnv({ AGENT_PAID_EUR_PER_RUN: '0' } as unknown as NodeJS.ProcessEnv).perRunEur, 0);
  });
  it('le limiteur cumule la dépense du jour par utilisateur', () => {
    const l = new UserLimiter();
    l.recordPaid('a', 0.01); l.recordPaid('a', 0.02);
    assert.ok(Math.abs(l.paidSpentToday('a') - 0.03) < 1e-9);
    assert.equal(l.paidSpentToday('b'), 0);
  });
});

/** Modèle scripté qui reconnaît le rôle d'après le prompt système et mémorise l'épinglage demandé. */
function roleLlm(over: Partial<Record<'executor' | 'planner' | 'reviewer', (req: LlmRequest, n: number) => string>> = {}, paidCost?: number) {
  const calls: Array<{ role: string; req: LlmRequest }> = [];
  const counts: Record<string, number> = {};
  const llm: AgentLlm = async (req) => {
    const role = /PLANIFICATEUR/.test(req.system) ? 'planner' : /RELECTEUR/.test(req.system) ? 'reviewer' : 'executor';
    counts[role] = (counts[role] ?? 0) + 1;
    calls.push({ role, req });
    const f = over[role as 'executor'];
    const text = f ? f(req, counts[role]) : role === 'planner' ? '- chercher\n- répondre' : role === 'reviewer' ? '{"ok":true}' : final('Réponse.');
    const paid = Boolean(req.pin?.paid);
    return { text, provider: req.pin?.provider ?? 'mock', model: req.pin?.model ?? 'm', tier: paid ? 'paid' : 'free', costEur: paid ? (paidCost ?? 0.001) : 0 };
  };
  return { llm, calls };
}

const searchTool = (withSource = true) =>
  fakeTool('web_search', async (ctx) => {
    if (withSource) ctx.memory.sources!.push({ url: 'https://www.lemonde.fr/economie/article/2026/10/26/x.html', title: 'Le Monde', date: '2026-10-26', kind: 'search', site: 'lemonde.fr' });
    return { ok: withSource, summary: withSource ? '1 résultat' : 'aucun résultat', data: withSource ? 'Le Monde — 2026-10-26 : le cours a bougé' : 'rien' };
  });

describe('exécution : stratégie dans le runner', () => {
  it('sans configuration de stratégie : mode simple gratuit, aucun appel supplémentaire, événement + audit sans uid en clair', async () => {
    const { llm, calls } = roleLlm();
    const deps = makeRunnerDeps({ llm, now: () => NOW, auditDir: tmpDir() });
    const { events, result } = await run(deps, 'Quelle heure est-il ?', ['get_time']);
    assert.equal(result.status, 'done');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].req.pin, undefined);
    const ev = events.find((e) => e.type === 'strategy') as any;
    assert.equal(ev.label, 'Mode simple gratuit');
    assert.equal(ev.paid, false);
  });

  it('duo : exécutant ÉPINGLÉ sur un fournisseur gratuit, relecteur différent, aucun coût', async () => {
    const { llm, calls } = roleLlm();
    const deps = { ...makeRunnerDeps({ llm, now: () => NOW }), strategy: { available: FREE2, forceLevel: 2 as const } };
    const { events, result } = await run(deps, 'Compare React et Vue puis rédige une note', ['get_time']);
    assert.equal(result.status, 'done');
    const exec = calls.find((c) => c.role === 'executor')!;
    const rev = calls.find((c) => c.role === 'reviewer')!;
    assert.ok(exec.req.pin && !exec.req.pin.paid);
    assert.ok(rev.req.pin && !rev.req.pin.paid);
    assert.notEqual(exec.req.pin!.provider, rev.req.pin!.provider);
    assert.equal((events.find((e) => e.type === 'strategy') as any).label, 'Duo de modèles');
    assert.ok(calls.every((c) => !c.req.pin?.paid));
  });

  it('le relecteur peut refuser : l’agent corrige une fois puis termine', async () => {
    const { llm, calls } = roleLlm({
      executor: (_r, n) => final(n === 1 ? 'Brouillon' : 'Version corrigée'),
      reviewer: () => '{"ok":false,"problems":["chiffre non sourcé"]}',
    });
    const deps = { ...makeRunnerDeps({ llm, now: () => NOW }), strategy: { available: FREE2, forceLevel: 2 as const } };
    const { result } = await run(deps, 'Compare React et Vue puis rédige une note', ['get_time']);
    assert.equal(result.final, 'Version corrigée');
    assert.equal(calls.filter((c) => c.role === 'reviewer').length, 1, 'une seule relecture en duo');
    assert.match(calls.filter((c) => c.role === 'executor')[1].req.messages.at(-1)!.content, /chiffre non sourcé/);
  });

  it('dégradation : un relecteur en panne ⇒ la run continue en mode simple, avec événement de repli', async () => {
    const { llm } = roleLlm({ reviewer: () => { throw new Error('panne'); } });
    const llm2: AgentLlm = async (req) => { if (/RELECTEUR/.test(req.system)) throw new Error('panne'); return llm(req); };
    const deps = { ...makeRunnerDeps({ llm: llm2, now: () => NOW }), strategy: { available: FREE2, forceLevel: 2 as const } };
    const { result, events } = await run(deps, 'Compare React et Vue puis rédige une note', ['get_time']);
    assert.equal(result.status, 'done');
    assert.equal(result.final, 'Réponse.');
    const strategies = events.filter((e) => e.type === 'strategy') as any[];
    assert.equal(strategies.at(-1).mode, 'simple');
    assert.equal(strategies.at(-1).degradedFrom, 'duo');
  });

  it('trio : planificateur appelé avant la boucle, plan transmis à l’exécutant', async () => {
    const { llm, calls } = roleLlm({ planner: () => '- chercher le prix\n- comparer' });
    const deps = { ...makeRunnerDeps({ llm, now: () => NOW }), strategy: { available: ['gemini', 'groq', 'qwen'], forceLevel: 3 as const } };
    const { events } = await run(deps, BIG, ['get_time']);
    assert.equal((events.find((e) => e.type === 'strategy') as any).label, 'Trio de modèles');
    assert.equal(calls[0].role, 'planner');
    assert.match(calls.find((c) => c.role === 'executor')!.req.system, /chercher le prix/);
    assert.equal(new Set(calls.map((c) => c.req.pin?.provider)).size, 3);
  });
});

describe('exécution : payant sous plafonds et confirmation', () => {
  const caps = { perRunEur: 0.03, perDayEur: 0.25 };
  const mk = (llm: AgentLlm, extra: Record<string, unknown> = {}, over: Parameters<typeof makeRunnerDeps>[0] = {}) => {
    const confirmations = new PendingStore<ConfirmDecision>(60_000);
    const deps = { ...makeRunnerDeps({ llm, now: () => NOW, confirmations, ...over }), strategy: { available: FREE2, paidKeys: { deepseek: true }, caps, forceLevel: 3 as const, ...extra } };
    return { deps, confirmations };
  };
  const answer = (confirmations: PendingStore<ConfirmDecision>, approve: boolean) => (e: any) => {
    if (e.type === 'needs_confirmation') setTimeout(() => confirmations.resolve('uid-A', 'run_test_000001', e.confirmId, { approve }), 0);
  };

  it('payant proposé ⇒ confirmation avec plafond ; accepté : DeepSeek planifie et relit, dépense ≤ plafond et tracée', async () => {
    const { llm, calls } = roleLlm();
    const { deps, confirmations } = mk(llm);
    let card: any;
    const { result, events } = await run(deps, BIG, ['get_time'], { onEvent: (e) => { if (e.type === 'needs_confirmation') card = e; answer(confirmations, true)(e); } });
    assert.equal(result.status, 'done');
    assert.equal(card.tool, 'modele_payant');
    assert.ok(card.costEur <= caps.perRunEur);
    const paidCalls = calls.filter((c) => c.req.pin?.paid);
    assert.deepEqual(paidCalls.map((c) => c.role).sort(), ['planner', 'reviewer']);
    assert.ok(paidCalls.every((c) => c.req.pin!.provider === 'deepseek'));
    assert.ok(calls.filter((c) => c.role === 'executor').every((c) => !c.req.pin?.paid), 'exécutant jamais payant');
    assert.ok(deps.limiter.paidSpentToday('uid-A') > 0 && deps.limiter.paidSpentToday('uid-A') <= caps.perRunEur);
    assert.equal((events.find((e) => e.type === 'strategy') as any).paid, true);
  });

  it('confirmation refusée ⇒ aucun appel payant, repli sur des modèles gratuits', async () => {
    const { llm, calls } = roleLlm();
    const { deps, confirmations } = mk(llm);
    const { result } = await run(deps, BIG, ['get_time'], { onEvent: answer(confirmations, false) });
    assert.equal(result.status, 'done');
    assert.ok(calls.every((c) => !c.req.pin?.paid));
    assert.equal(deps.limiter.paidSpentToday('uid-A'), 0);
  });

  it('plafond du jour déjà atteint ⇒ pas de carte, pas de payant', async () => {
    const { llm, calls } = roleLlm();
    const { deps } = mk(llm);
    deps.limiter.recordPaid('uid-A', 0.25);
    let asked = false;
    await run(deps, BIG, ['get_time'], { onEvent: (e) => { if (e.type === 'needs_confirmation') asked = true; } });
    assert.equal(asked, false);
    assert.ok(calls.every((c) => !c.req.pin?.paid));
  });

  it('plafonds à 0 (ou pas de clé payante) ⇒ gratuit uniquement, sans carte', async () => {
    for (const extra of [{ caps: { perRunEur: 0, perDayEur: 0 } }, { paidKeys: {} }]) {
      const { llm, calls } = roleLlm();
      const { deps } = mk(llm, extra);
      let asked = false;
      await run(deps, BIG, ['get_time'], { onEvent: (e) => { if (e.type === 'needs_confirmation') asked = true; } });
      assert.equal(asked, false);
      assert.ok(calls.every((c) => !c.req.pin?.paid));
    }
  });

  it('un appel dont le coût réel dépasse le plafond du run n’est pas relancé : repli, dépense bornée', async () => {
    const { llm, calls } = roleLlm({}, 0.05); // coût réel facturé 0,05 € > plafond par run 0,03 €
    const { deps, confirmations } = mk(llm);
    const { result } = await run(deps, BIG, ['get_time'], { onEvent: answer(confirmations, true) });
    assert.equal(result.status, 'done');
    assert.equal(calls.filter((c) => c.req.pin?.paid).length, 1, 'après dépassement, plus aucun appel payant');
  });

  it('le garde-fou gratuit reste actif pour tout rôle non autorisé : un modèle payant inattendu est refusé', async () => {
    const sneaky: AgentLlm = async () => ({ text: final('x'), provider: 'deepseek', model: 'deepseek-flash', tier: 'paid' });
    const { result } = await run(makeRunnerDeps({ llm: sneaky, now: () => NOW }), 'Quelle heure est-il ?', ['get_time']);
    assert.notEqual(result.final, 'x');
  });

  it('audit : entrée stratégie avec uid haché (jamais en clair) et dépenses payantes', async () => {
    const { llm } = roleLlm();
    const auditDir = tmpDir();
    const { deps, confirmations } = mk(llm, {}, { auditDir });
    await run(deps, BIG, ['get_time'], { uid: 'uid-A', onEvent: answer(confirmations, true) });
    const text = fs.readdirSync(auditDir).map((f) => fs.readFileSync(path.join(auditDir, f), 'utf8')).join('\n');
    assert.match(text, /"t":"strategy"/);
    assert.match(text, /"t":"paid_spend"/);
    assert.match(text, /"uidHash":"[0-9a-f]{12}"/);
    assert.ok(!/"uidHash":"uid-A"/.test(text));
    const strategyLine = text.split('\n').find((l) => l.includes('"t":"strategy"'))!;
    assert.ok(!strategyLine.includes('uid-A'));
  });
});

describe('fraîcheur : date injectée, recherche obligatoire, jamais d’invention sans source', () => {
  it('la date du jour (Paris) est injectée dans le prompt, avec les règles de fraîcheur quand la recherche est active', async () => {
    const { llm, calls } = roleLlm();
    await run(makeRunnerDeps({ llm, now: () => NOW, tools: [searchTool()] }), 'Quelle heure est-il ?', ['web_search']);
    assert.match(calls[0].req.system, /27 octobre 2026/);
    assert.match(calls[0].req.system, /FRAÎCHEUR/);
  });

  it('détecte les questions évolutives (FR/EN) et pas les questions intemporelles', () => {
    const d = new Date(NOW);
    for (const g of ['Quel est le prix du bitcoin aujourd’hui ?', 'Dernières actualités sur l’IA', 'Quelle est la météo à Lyon demain', 'latest version of React', 'Qui est le président de la France ?', 'résultats du match de ce soir', 'Quels sont les meilleurs modèles IA en 2026 ?']) assert.equal(needsFreshness(g, d), true, g);
    for (const g of ['Explique la récursivité', 'Quelle est la capitale de la France ?', 'Écris un poème sur la mer']) assert.equal(needsFreshness(g, d), false, g);
  });

  it('question évolutive sans source : la réponse de mémoire est refusée, l’agent est relancé vers web_search', async () => {
    const tool = searchTool();
    const { llm, calls } = roleLlm({ executor: (_r, n) => (n === 1 ? final('Le bitcoin vaut 50 000 €.') : n === 2 ? decision('web_search', { text: 'prix bitcoin' }) : final('Selon lemonde.fr (26 octobre 2026), le cours a bougé.')) });
    const { result } = await run(makeRunnerDeps({ llm, now: () => NOW, tools: [tool] }), 'Quel est le prix du bitcoin aujourd’hui ?', ['web_search']);
    assert.equal(tool.calls.length, 1);
    assert.match(calls[1].req.messages.at(-1)!.content, /web_search/);
    assert.match(result.final, /lemonde\.fr/);
    assert.ok(!/50 000/.test(result.final));
  });

  it('recherche sans résultat exploitable : aveu explicite, aucune valeur inventée', async () => {
    const { llm } = roleLlm({ executor: () => final('Le bitcoin vaut 50 000 €.') });
    const { result } = await run(makeRunnerDeps({ llm, now: () => NOW, tools: [searchTool(false)] }), 'Quel est le prix du bitcoin aujourd’hui ?', ['web_search']);
    assert.equal(result.status, 'done');
    assert.match(result.final, /pas réussi à consulter de source récente/);
    assert.ok(!/50 000/.test(result.final));
  });

  it('réponse sourcée mais sans citation : pied de page « Sources consultées » avec la date de la réponse', async () => {
    const { llm } = roleLlm({ executor: (_r, n) => (n === 1 ? decision('web_search', { text: 'x' }) : final('Le cours a bougé.')) });
    const { result } = await run(makeRunnerDeps({ llm, now: () => NOW, tools: [searchTool()] }), 'Quel est le prix du bitcoin aujourd’hui ?', ['web_search']);
    assert.match(result.final, /Sources consultées/);
    assert.match(result.final, /lemonde\.fr/);
    assert.match(result.final, /27 octobre 2026/);
  });

  it('recherche désactivée : la réponse est marquée « non vérifiée », jamais présentée comme à jour', async () => {
    const { llm } = roleLlm({ executor: () => final('Il fait 20 °C.') });
    const { result } = await run(makeRunnerDeps({ llm, now: () => NOW }), 'Quelle est la météo à Lyon demain ?', ['get_time']);
    assert.match(result.final, /non vérifiée/);
  });

  it('question intemporelle : aucune recherche imposée, pas de pied de page', async () => {
    const { llm } = roleLlm({ executor: () => final('Une fonction qui s’appelle elle-même.') });
    const { result } = await run(makeRunnerDeps({ llm, now: () => NOW, tools: [searchTool()] }), 'Explique la récursivité', ['web_search']);
    assert.equal(result.final, 'Une fonction qui s’appelle elle-même.');
  });

  it('le relecteur reçoit les sources et la date pour vérifier les affirmations datées', async () => {
    const { llm, calls } = roleLlm({ executor: (_r, n) => (n === 1 ? decision('web_search', { text: 'x' }) : final('Selon lemonde.fr (26 octobre 2026) : le cours a bougé.')) });
    const deps = { ...makeRunnerDeps({ llm, now: () => NOW, tools: [searchTool()] }), strategy: { available: FREE2, forceLevel: 2 as const } };
    await run(deps, 'Quel est le prix du bitcoin aujourd’hui ?', ['web_search']);
    const rev = calls.find((c) => c.role === 'reviewer')!;
    assert.match(rev.req.system, /27 octobre 2026/);
    assert.match(rev.req.messages[0].content, /lemonde\.fr/);
    assert.match(rev.req.messages[0].content, /2026-10-26/);
  });

  it('aides : citesSources exige source ET date ; sourcesFooter liste les pages d’abord', () => {
    const s = [{ url: 'https://www.lemonde.fr/a', kind: 'search' as const, date: '2026-10-26' }, { url: 'https://example.org/p', kind: 'page' as const }];
    assert.equal(citesSources('Selon lemonde.fr le 26 octobre 2026', s), true);
    assert.equal(citesSources('Selon lemonde.fr', s), false);
    assert.equal(citesSources('Le 26 octobre 2026', s), false);
    assert.ok(sourcesFooter(s, 'mardi 27 octobre 2026').indexOf('example.org') < sourcesFooter(s, 'mardi 27 octobre 2026').indexOf('lemonde.fr'));
  });
});

describe('routes : la stratégie suit les clés de l’utilisateur connecté', () => {
  it('goal complexe + 2 clés gratuites ⇒ duo ; 1 seule clé ⇒ mode simple ; jamais de payant sans clé payante', async () => {
    const llmCalls: Array<{ uid: string; pins: Array<string | undefined> }> = [];
    const srv = await startAgentServer({
      strategy: true,
      users: { TWO: { uid: 'u2', keys: { gemini: 'AIzaSyA-test-key-for-user-two-0123456789', groq: 'gsk_test_key_for_user_two_0123456789' } }, ONE: { uid: 'u1', keys: { gemini: 'AIzaSyA-test-key-for-user-one-0123456789' } } },
      llmFactory: ({ uid }) => {
        const rec = { uid, pins: [] as Array<string | undefined> };
        llmCalls.push(rec);
        return async (req) => {
          rec.pins.push(req.pin?.provider);
          const text = /RELECTEUR/.test(req.system) ? '{"ok":true}' : final('Fait.');
          return { text, provider: 'mock', model: 'm', tier: 'free' };
        };
      },
    });
    try {
      const two = await openRun(srv.base, 'TWO', { goal: BIG, enabled: ['get_time'] });
      await two.finished;
      const s2 = two.events.find((e) => e.type === 'strategy') as any;
      assert.ok(['duo', 'trio'].includes(s2.mode), s2.mode);
      assert.equal(s2.paid, false);
      const one = await openRun(srv.base, 'ONE', { goal: BIG, enabled: ['get_time'] });
      await one.finished;
      const s1 = one.events.find((e) => e.type === 'strategy') as any;
      assert.equal(s1.mode, 'simple');
      assert.equal(s1.degradedFrom, 'trio');
    } finally { await srv.close(); }
  });
});
