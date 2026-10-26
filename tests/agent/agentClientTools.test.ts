import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, decision, final, openRun, scriptedLlm, startAgentServer } from './harness';

/** Suite 9 — outils exécutés dans le navigateur : aller-retour client_action → client-result. */
describe('mini-agent : outils côté navigateur', () => {
  it('aller-retour complet : le serveur demande, le navigateur exécute et répond, la boucle continue', async () => {
    const { llm, calls } = scriptedLlm([
      decision('create_note', { title: 'Ma note', content: 'Contenu de la note' }),
      final('J’ai créé la note « Ma note ».'),
    ]);
    const srv = await startAgentServer({ llmFactory: () => llm });
    try {
      const run = await openRun(srv.base, 'A', { goal: 'crée une note' });
      const runId = (await run.waitFor('run_started')).runId;
      const action = await run.waitFor('client_action');
      assert.equal(action.tool, 'create_note');
      assert.deepEqual(action.args, { title: 'Ma note', content: 'Contenu de la note' });
      const res = await api(srv.base, 'A', `/api/agent/runs/${runId}/client-result`, { body: { actionId: action.actionId, ok: true, summary: 'Note enregistrée.' } });
      assert.equal(res.status, 200);
      await run.finished;
      const fin = run.events.find((e) => e.type === 'final') as any;
      assert.equal(fin.status, 'done');
      assert.match(calls[1].messages.at(-1)!.content, /Note enregistrée/);
      const sr = run.events.find((e) => e.type === 'step_result') as any;
      assert.equal(sr.ok, true);
    } finally { await srv.close(); }
  });

  it('un échec côté navigateur est remonté au modèle comme un échec', async () => {
    const { llm, calls } = scriptedLlm([decision('create_note', { title: 'T', content: 'C' }), final('La note n’a pas pu être créée.')]);
    const srv = await startAgentServer({ llmFactory: () => llm });
    try {
      const run = await openRun(srv.base, 'A', { goal: 'crée une note' });
      const runId = (await run.waitFor('run_started')).runId;
      const action = await run.waitFor('client_action');
      await api(srv.base, 'A', `/api/agent/runs/${runId}/client-result`, { body: { actionId: action.actionId, ok: false, error: 'stockage plein' } });
      await run.finished;
      assert.equal((run.events.find((e) => e.type === 'step_result') as any).ok, false);
      assert.match(calls[1].messages.at(-1)!.content, /stockage plein/);
    } finally { await srv.close(); }
  });

  it('validation et rejeu : corps invalide 400, second envoi 409, résultat étranger 404', async () => {
    const { llm } = scriptedLlm([decision('create_note', { title: 'T', content: 'C' }), final('ok')]);
    const srv = await startAgentServer({ llmFactory: () => llm });
    try {
      const run = await openRun(srv.base, 'A', { goal: 'crée une note' });
      const runId = (await run.waitFor('run_started')).runId;
      const action = await run.waitFor('client_action');
      assert.equal((await api(srv.base, 'A', `/api/agent/runs/${runId}/client-result`, { body: { actionId: action.actionId, ok: 'oui' } })).status, 400);
      assert.equal((await api(srv.base, 'B', `/api/agent/runs/${runId}/client-result`, { body: { actionId: action.actionId, ok: true } })).status, 404);
      assert.equal((await api(srv.base, 'A', `/api/agent/runs/${runId}/client-result`, { body: { actionId: action.actionId, ok: true, summary: 'x'.repeat(5000) } })).status, 200);
      assert.equal((await api(srv.base, 'A', `/api/agent/runs/${runId}/client-result`, { body: { actionId: action.actionId, ok: true } })).status, 409);
      await run.finished;
    } finally { await srv.close(); }
  });

  it('pas de réponse du navigateur : l’action expire et la boucle continue avec un échec', async () => {
    const { llm } = scriptedLlm([decision('create_note', { title: 'T', content: 'C' }), final('La note n’a pas été confirmée.')]);
    const srv = await startAgentServer({ llmFactory: () => llm, limits: { clientActionTtlMs: 40 } });
    try {
      const run = await openRun(srv.base, 'A', { goal: 'crée une note' });
      await run.finished;
      assert.equal((run.events.find((e) => e.type === 'step_result') as any).ok, false);
      assert.equal((run.events.at(-1) as any).type, 'final');
    } finally { await srv.close(); }
  });

  it('le flux SSE porte seq croissant, en-têtes no-store et événement final unique', async () => {
    const srv = await startAgentServer({ llmFactory: () => scriptedLlm([final('Bonjour !')]).llm });
    try {
      const run = await openRun(srv.base, 'A', { goal: 'dis bonjour' });
      await run.finished;
      assert.match(run.res.headers.get('cache-control') || '', /no-store/);
      assert.equal(run.res.headers.get('x-accel-buffering'), 'no');
      const seqs = run.events.map((e) => e.seq);
      assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b));
      assert.equal(new Set(seqs).size, seqs.length);
      assert.equal(run.events.filter((e) => e.type === 'final').length, 1);
    } finally { await srv.close(); }
  });
});
