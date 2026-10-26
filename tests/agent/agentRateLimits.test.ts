import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UserLimiter } from '../../server/agent/limits';
import { AgentAudit } from '../../server/agent/audit';
import { api, decision, fakeTool, final, openRun, scriptedLlm, startAgentServer, tmpDir } from './harness';

/** Suite 7 — plafonds par utilisateur : exécution active unique, par heure, par jour. */
describe('mini-agent : limites de débit', () => {
  it('une seule exécution active par utilisateur ; l’autre utilisateur n’est pas gêné', () => {
    const l = new UserLimiter();
    const a = l.tryStart('A');
    assert.equal(a.ok, true);
    assert.equal((l.tryStart('A') as any).code, 'ACTIVE_RUN');
    assert.equal(l.tryStart('B').ok, true);
    (a as any).release();
    assert.equal(l.tryStart('A').ok, true);
  });

  it('plafond horaire : refus avec Retry-After, puis fenêtre glissante', () => {
    let t = 1_000_000;
    const l = new UserLimiter({ runsPerHour: 2, toolCallsPerDay: 99 }, () => t);
    for (let i = 0; i < 2; i++) (l.tryStart('A') as any).release();
    const refused = l.tryStart('A') as any;
    assert.equal(refused.code, 'HOURLY_CAP');
    assert.ok(refused.retryAfterSec > 3500 && refused.retryAfterSec <= 3600);
    t += 3_600_001;
    assert.equal(l.tryStart('A').ok, true);
  });

  it('plafond quotidien d’appels d’outils', () => {
    let t = 0;
    const l = new UserLimiter({ runsPerHour: 99, toolCallsPerDay: 3 }, () => t);
    for (let i = 0; i < 3; i++) assert.equal(l.consumeToolCall('A').ok, true);
    assert.equal(l.consumeToolCall('A').ok, false);
    assert.equal(l.consumeToolCall('B').ok, true, 'compteur par utilisateur');
    t += 86_400_001;
    assert.equal(l.consumeToolCall('A').ok, true);
  });

  it('les compteurs sont réhydratés depuis l’audit (un redémarrage ne remet pas à zéro)', async () => {
    const dir = tmpDir();
    const audit = new AgentAudit({ dir, secret: () => 's' });
    for (let i = 0; i < 2; i++) await audit.append('A', { t: 'run_start', runId: `r${i}`, goal: 'x', tools: [], maxSteps: 6 });
    const l = new UserLimiter({ runsPerHour: 2, toolCallsPerDay: 99 });
    l.seed('A', await audit.usageOf('A'));
    assert.equal((l.tryStart('A') as any).code, 'HOURLY_CAP');
  });

  it('HTTP : 409 si une exécution est déjà active, 429 + Retry-After au plafond, 400 sans clé', async () => {
    const gate = fakeTool('wait', (ctx) => new Promise((res) => { (gate as any).release = () => res({ ok: true, summary: 'ok', data: 'ok' }); ctx.signal.addEventListener('abort', () => res({ ok: false, summary: 'x', data: 'x' })); }));
    const srv = await startAgentServer({ tools: [gate], limiter: new UserLimiter({ runsPerHour: 2, toolCallsPerDay: 99 }), llmFactory: () => scriptedLlm([decision('wait', { n: 1 }), final('fini')]).llm });
    try {
      const first = await openRun(srv.base, 'A', { goal: 'premier travail' });
      await first.waitFor('step_started');
      const second = await api(srv.base, 'A', '/api/agent/runs', { body: { goal: 'deuxième travail' } });
      assert.equal(second.status, 409);
      const other = await openRun(srv.base, 'B', { goal: 'travail de B' });
      assert.equal(other.status, 200);
      (gate as any).release();
      await first.finished;
      const third = await openRun(srv.base, 'A', { goal: 'troisième travail' });
      await third.waitFor('step_started');
      (gate as any).release();
      await third.finished;
      const capped = await api(srv.base, 'A', '/api/agent/runs', { body: { goal: 'quatrième travail' } });
      assert.equal(capped.status, 429);
      assert.ok(Number(capped.headers.get('retry-after')) > 0);
      const nokey = await api(srv.base, 'NOKEY', '/api/agent/runs', { body: { goal: 'sans aucune clé' } });
      assert.equal(nokey.status, 400);
      assert.equal(((await nokey.json()) as any).code, 'NO_KEYS');
      other.abort();
    } finally { await srv.close(); }
  });

  it('HTTP : 401 sans identité, 400 pour une demande vide ou trop longue', async () => {
    const srv = await startAgentServer({ llmFactory: () => scriptedLlm([final('x')]).llm });
    try {
      assert.equal((await api(srv.base, null, '/api/agent/runs', { body: { goal: 'bonjour' } })).status, 401);
      assert.equal((await api(srv.base, 'A', '/api/agent/runs', { body: { goal: '' } })).status, 400);
      assert.equal((await api(srv.base, 'A', '/api/agent/runs', { body: { goal: 'x'.repeat(2001) } })).status, 400);
      assert.equal((await api(srv.base, 'A', '/api/agent/runs', { body: { goal: 'bonjour', maxSteps: 50 } })).status, 400);
      assert.equal((await api(srv.base, null, '/api/agent/runs', { method: 'GET' })).status, 401);
    } finally { await srv.close(); }
  });
});
