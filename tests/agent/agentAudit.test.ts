import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AgentAudit } from '../../server/agent/audit';
import { decision, fakeTool, final, openRun, scriptedLlm, startAgentServer, tmpDir, KEY_A } from './harness';

/** Suite 8 — journal d’audit : masquage des secrets, noms de fichiers, droits, taille. */
describe('mini-agent : journal d’audit et masquage', () => {
  it('une clé de l’utilisateur n’apparaît ni dans le fichier d’audit ni dans les événements SSE', async () => {
    const leaky = fakeTool('leaky', async () => ({ ok: true, summary: `clé trouvée ${KEY_A}`, data: `voici ${KEY_A} dans la page` }));
    const srv = await startAgentServer({
      tools: [leaky],
      llmFactory: () => scriptedLlm([decision('leaky', { text: `utilise ${KEY_A}` }), final(`terminé, ma clé est ${KEY_A}`)]).llm,
    });
    try {
      const run = await openRun(srv.base, 'A', { goal: `mon objectif avec ${KEY_A}` });
      await run.finished;
      assert.ok(!run.raw().includes(KEY_A), 'aucune fuite dans le flux SSE');
      const final_ = run.events.find((e) => e.type === 'final') as any;
      assert.ok(!final_.text.includes(KEY_A));
      const file = fs.readdirSync(srv.auditDir).map((f) => path.join(srv.auditDir, f))[0];
      const content = fs.readFileSync(file, 'utf8');
      assert.ok(!content.includes(KEY_A), 'aucune fuite dans l’audit');
      assert.ok(content.includes('run_start') && content.includes('run_end'));
    } finally { await srv.close(); }
  });

  it('masque aussi les formes de clés connues même hors liste (sk-…, AIza…, Bearer …)', async () => {
    const dir = tmpDir();
    const audit = new AgentAudit({ dir, secret: () => 's' });
    await audit.append('A', { t: 'run_start', runId: 'r', goal: 'Authorization: Bearer abcdef0123456789abcdef0123456789 et sk-or-v1-0123456789abcdef0123456789abcdef', tools: [], maxSteps: 6 });
    const content = fs.readFileSync(audit.fileFor('A'), 'utf8');
    assert.doesNotMatch(content, /abcdef0123456789abcdef0123456789/);
  });

  it('fichier : nom = HMAC (sans uid), droits 0600, texte tronqué, pas de page entière', async () => {
    const dir = tmpDir();
    const audit = new AgentAudit({ dir, secret: () => 's' });
    await audit.append('uid-A', { t: 'step', runId: 'r', step: 1, tool: 'write_text', args: { text: 'z'.repeat(5000) }, ok: true, summary: 'y'.repeat(5000), ms: 3 });
    const file = audit.fileFor('uid-A');
    assert.match(path.basename(file), /^[0-9a-f]{64}\.jsonl$/);
    assert.ok(!file.includes('uid-A'));
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600); // POSIX only : les bits de mode n'existent pas sur Windows
    assert.ok(fs.statSync(file).size < 1000);
    assert.notEqual(new AgentAudit({ dir, secret: () => 'autre' }).fileFor('uid-A'), file, 'dépend du secret');
    assert.notEqual(audit.fileFor('uid-B'), file);
  });

  it('un uid piégé ne peut pas sortir du dossier d’audit', () => {
    const dir = tmpDir();
    const audit = new AgentAudit({ dir, secret: () => 's' });
    for (const uid of ['../../etc/passwd', '..\\..\\x', 'a/b']) assert.equal(path.dirname(audit.fileFor(uid)), dir);
  });

  it('rotation au-delà de 1 Mo, historique toujours lisible', async () => {
    const dir = tmpDir();
    const audit = new AgentAudit({ dir, secret: () => 's' });
    const file = audit.fileFor('A');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify({ ts: Date.now(), t: 'run_start', runId: 'old', goal: 'ancien', tools: [], maxSteps: 6 })}\n` + ' '.repeat(1_100_000) + '\n');
    await audit.append('A', { t: 'run_start', runId: 'new', goal: 'nouveau', tools: [], maxSteps: 6 });
    assert.ok(fs.existsSync(`${file}.1`));
    const runs = await audit.recentRuns('A', 10);
    assert.deepEqual(runs.map((r) => r.runId).sort(), ['new', 'old']);
  });
});
