import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TOOLS, buildRegistry, selectEnabled } from '../../server/agent/tools';
import { api, decision, fakeTool, final, makeRunnerDeps, openRun, run, scriptedLlm, startAgentServer } from './harness';

/** Suite 2 — liste blanche d’outils. */
describe('mini-agent : liste blanche d’outils', () => {
  it('le registre par défaut ne contient QUE les outils prévus (aucun outil de mail ; GitHub via connecteur)', () => {
    assert.deepEqual(Object.keys(buildRegistry(DEFAULT_TOOLS)).sort(), ['address_lookup_fr', 'company_lookup_fr', 'create_note', 'create_presentation', 'exchange_rate', 'free_photos', 'generate_image', 'get_time', 'github_comment', 'github_create_issue', 'github_list_branches', 'github_list_issues', 'github_list_prs', 'github_list_repos', 'github_open_pr', 'github_read_file', 'github_search_code', 'public_holidays', 'read_url', 'weather', 'web_search', 'wikipedia_summary', 'write_text']);
  });

  it('selectEnabled ignore les noms inconnus et les doublons ; vide => tous', () => {
    const reg = buildRegistry();
    assert.deepEqual(selectEnabled(reg, ['get_time', 'send_mail', 'get_time', 42]), ['get_time']);
    assert.deepEqual(selectEnabled(reg, ['rm -rf']), []);
    assert.equal(selectEnabled(reg, undefined).length, 23);
  });

  it('un outil existant mais non activé est refusé comme inconnu', async () => {
    const a = fakeTool('a');
    const b = fakeTool('b');
    const { llm } = scriptedLlm([decision('b', { n: 1 }), decision('a', { n: 1 }), final('ok')]);
    const { result } = await run(makeRunnerDeps({ llm, tools: [a, b] }), 'x', ['a']);
    assert.equal(b.calls.length, 0);
    assert.equal(a.calls.length, 1);
    assert.equal(result.status, 'done');
  });

  it('trois décisions invalides de suite => invalid_decision, aucun outil exécuté', async () => {
    const a = fakeTool('a');
    const { llm } = scriptedLlm([decision('mail_send', { to: 'x' })]);
    const { result } = await run(makeRunnerDeps({ llm, tools: [a] }), 'x', ['a']);
    assert.equal(result.status, 'invalid_decision');
    assert.equal(a.calls.length, 0);
  });

  it('HTTP : une demande sans aucun outil valide est rejetée (400)', async () => {
    const srv = await startAgentServer({ llmFactory: () => scriptedLlm([final('x')]).llm });
    try {
      const r = await api(srv.base, 'A', '/api/agent/runs', { body: { goal: 'envoie un mail', tools: ['send_mail'] } });
      assert.equal(r.status, 400);
      const ok = await openRun(srv.base, 'A', { goal: 'dis bonjour', tools: ['send_mail', 'get_time'] });
      assert.equal(ok.status, 200);
      const ev = await ok.waitFor('run_started');
      assert.deepEqual(ev.tools, ['get_time']);
      await ok.finished;
    } finally { await srv.close(); }
  });
});
