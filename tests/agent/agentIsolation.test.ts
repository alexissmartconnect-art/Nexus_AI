import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { api, decision, fakeTool, final, openRun, scriptedLlm, startAgentServer, KEY_A, KEY_B } from './harness';

/** Suite 5 — isolation entre deux utilisateurs. */
describe('mini-agent : isolation entre utilisateurs', () => {
  it('B ne peut ni confirmer, ni annuler, ni répondre à l’exécution de A (404 identique à « inexistant »)', async () => {
    const gated = fakeTool('gated', undefined, { confirm: 'always' });
    const srv = await startAgentServer({ tools: [gated], llmFactory: () => scriptedLlm([decision('gated', { n: 1 }), final('ok')]).llm });
    try {
      const run = await openRun(srv.base, 'A', { goal: 'travail confidentiel de A' });
      const card = await run.waitFor('needs_confirmation');
      const runId = (await run.waitFor('run_started')).runId;

      const evilConfirm = await api(srv.base, 'B', `/api/agent/runs/${runId}/confirm`, { body: { confirmId: card.confirmId, approve: true } });
      assert.equal(evilConfirm.status, 404);
      const unknown = await api(srv.base, 'B', `/api/agent/runs/run_inexistant_123/confirm`, { body: { confirmId: card.confirmId, approve: true } });
      assert.equal(unknown.status, 404, 'même réponse que pour une exécution inexistante');
      assert.equal((await api(srv.base, 'B', `/api/agent/runs/${runId}/cancel`)).status, 404);
      assert.equal((await api(srv.base, 'B', `/api/agent/runs/${runId}/client-result`, { body: { actionId: card.confirmId, ok: true } })).status, 404);
      assert.equal(gated.calls.length, 0, 'l’outil n’a pas été déclenché par B');

      // A peut répondre : boucle complète. Le rejeu est refusé.
      assert.equal((await api(srv.base, 'A', `/api/agent/runs/${runId}/confirm`, { body: { confirmId: card.confirmId, approve: true } })).status, 200);
      await run.finished;
      assert.equal(gated.calls.length, 1);
      assert.equal((await api(srv.base, 'A', `/api/agent/runs/${runId}/confirm`, { body: { confirmId: card.confirmId, approve: true } })).status, 404, 'exécution terminée');
    } finally { await srv.close(); }
  });

  it('l’historique et l’audit ne montrent que les exécutions de l’utilisateur vérifié', async () => {
    const srv = await startAgentServer({ llmFactory: () => scriptedLlm([final('fini')]).llm });
    try {
      await (await openRun(srv.base, 'A', { goal: 'objectif secret alpha' })).finished;
      await (await openRun(srv.base, 'B', { goal: 'objectif secret bravo' })).finished;
      const a = (await (await api(srv.base, 'A', '/api/agent/runs', { method: 'GET' })).json()) as any;
      const b = (await (await api(srv.base, 'B', '/api/agent/runs', { method: 'GET' })).json()) as any;
      assert.deepEqual(a.runs.map((r: any) => r.goal), ['objectif secret alpha']);
      assert.deepEqual(b.runs.map((r: any) => r.goal), ['objectif secret bravo']);
      const files = fs.readdirSync(srv.auditDir).filter((f) => f.endsWith('.jsonl'));
      assert.equal(files.length, 2, 'un fichier par utilisateur');
      for (const f of files) {
        assert.match(f, /^[0-9a-f]{64}\.jsonl$/);
        assert.ok(!f.includes('uid-A') && !f.includes('uid-B'));
        const content = fs.readFileSync(path.join(srv.auditDir, f), 'utf8');
        assert.ok(!(content.includes('alpha') && content.includes('bravo')), 'aucun mélange');
      }
    } finally { await srv.close(); }
  });

  it('les clés d’un utilisateur ne servent jamais à l’autre (llm construit avec les clés du demandeur)', async () => {
    const seen: Array<{ uid: string; keys: string[] }> = [];
    const srv = await startAgentServer({
      llmFactory: (c) => { seen.push({ uid: c.uid, keys: Object.values(c.apiKeys) }); return scriptedLlm([final('ok')]).llm; },
    });
    try {
      await (await openRun(srv.base, 'A', { goal: 'bonjour A' })).finished;
      await (await openRun(srv.base, 'B', { goal: 'bonjour B' })).finished;
      assert.deepEqual(seen, [{ uid: 'uid-A', keys: [KEY_A] }, { uid: 'uid-B', keys: [KEY_B] }]);
    } finally { await srv.close(); }
  });

  it('les deux utilisateurs peuvent travailler en parallèle', async () => {
    const gate = fakeTool('wait', (ctx) => new Promise((res) => { (gate as any).releases = [...((gate as any).releases ?? []), () => res({ ok: true, summary: 'ok', data: 'ok' })]; ctx.signal.addEventListener('abort', () => res({ ok: false, summary: 'x', data: 'x' })); }));
    const srv = await startAgentServer({ tools: [gate], llmFactory: () => scriptedLlm([decision('wait', { n: 1 }), final('ok')]).llm });
    try {
      const a = await openRun(srv.base, 'A', { goal: 'travail A' });
      const b = await openRun(srv.base, 'B', { goal: 'travail B' });
      await a.waitFor('step_started');
      await b.waitFor('step_started');
      for (const r of (gate as any).releases) r();
      await Promise.all([a.finished, b.finished]);
      assert.equal(a.events.at(-1)?.type, 'final');
      assert.equal(b.events.at(-1)?.type, 'final');
    } finally { await srv.close(); }
  });

  it('la déconnexion du client annule l’exécution et libère la place', async () => {
    const hang = fakeTool('hang', (ctx) => new Promise((_r, rej) => ctx.signal.addEventListener('abort', () => rej(new Error('stop')))));
    const srv = await startAgentServer({ tools: [hang], llmFactory: () => scriptedLlm([decision('hang', { n: 1 }), final('x')]).llm });
    try {
      const a = await openRun(srv.base, 'A', { goal: 'travail bloqué' });
      await a.waitFor('step_started');
      a.abort();
      for (let i = 0; i < 50 && srv.runtime.limiter.hasActiveRun('uid-A'); i++) await new Promise((r) => setTimeout(r, 20));
      assert.equal(srv.runtime.limiter.hasActiveRun('uid-A'), false);
      assert.equal(srv.runtime.activeRuns.size, 0);
    } finally { await srv.close(); }
  });
});
