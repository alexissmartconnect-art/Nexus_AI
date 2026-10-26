import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSseParser } from '../../src/lib/agent/sse';
import { AgentHttpError, cancelAgentRun, confirmAgentAction, sendClientResult, startAgentRun } from '../../src/lib/agent/client';
import { confirmationSpeech, parseSpokenConfirmation, toSpokenSummary } from '../../src/lib/agent/voice';
import { agentReducer, INITIAL_AGENT_STATE, type AgentAction } from '../../src/lib/agent/state';
import { runClientTool } from '../../src/lib/agent/clientTools';
import type { AgentStreamEvent } from '../../src/lib/agent/types';

const sse = (e: AgentStreamEvent) => `event: ${e.type}\ndata: ${JSON.stringify({ ...e, seq: 1, ts: 1 })}\n\n`;

function streamResponse(chunks: string[], status = 200): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
  return new Response(body, { status, headers: { 'Content-Type': 'text/event-stream' } });
}

/** Suite 10 — côté navigateur : flux SSE, oui/non vocal, état, outils client. */
describe('mini-agent : client (SSE, voix, état, outils navigateur)', () => {
  it('SSE : reconstitue les évènements coupés n’importe où, ignore les pings et les blocs invalides', () => {
    const p = createSseParser();
    const full = ': ping\n\n' + sse({ type: 'thinking', step: 1, message: 'Réflexion…' }) + 'data: {pas du json}\n\n' + sse({ type: 'final', status: 'done', text: 'Fini é\u00e8', steps: 1 });
    const out: any[] = [];
    for (let i = 0; i < full.length; i += 7) out.push(...p.push(full.slice(i, i + 7)));
    assert.deepEqual(out.map((e) => e.type), ['thinking', 'final']);
    assert.equal(out[1].text, 'Fini éè');
  });

  it('SSE : gère les fins de ligne CRLF et refuse un tampon démesuré', () => {
    const p = createSseParser();
    assert.equal(p.push('data: {"type":"thinking","step":1,"message":"a"}\r\n\r\n').length, 1);
    assert.throws(() => p.push('x'.repeat(2_100_000)), /trop volumineux/);
  });

  it('oui/non vocal : comprend le français courant, refuse l’ambigu', () => {
    for (const y of ['oui', 'Oui, vas-y !', 'Ouais', 'd’accord', 'ok', 'bien sûr', 'allez-y', 'C’est bon', 'Je confirme']) assert.equal(parseSpokenConfirmation(y), 'yes', y);
    for (const n of ['non', 'Non merci', 'annule', 'surtout pas', 'laisse tomber', 'stop', 'Pas question', 'ne le fais pas']) assert.equal(parseSpokenConfirmation(n), 'no', n);
    for (const u of ['', 'euh', 'peut-être', 'oui non', 'oui mais en fait je voudrais que tu changes complètement le titre de la note', 'quelle heure est-il']) assert.equal(parseSpokenConfirmation(u), 'unknown', u);
  });

  it('voix : phrase de confirmation et résumé court sans markdown ni liens', () => {
    assert.match(confirmationSpeech('Créer une image payante', 0.04), /0,04 euro\. Dites oui pour confirmer, ou non pour annuler\.$/);
    const long = '# Titre\n- **Point un** : voir https://exemple.fr/page très long. ' + 'Phrase de remplissage. '.repeat(40);
    const spoken = toSpokenSummary(long, 200);
    assert.ok(!/[*#]|https?:/.test(spoken), spoken);
    assert.match(spoken, /un lien/);
    assert.match(spoken, /affiché à l’écran\.$/);
    assert.ok(spoken.length < 260);
    assert.equal(toSpokenSummary('Il est 14 h.'), 'Il est 14 h.');
  });

  it('état : suit les étapes, la confirmation puis le résultat final', () => {
    const evs: AgentStreamEvent[] = [
      { type: 'run_started', runId: 'run_1', goal: 'x', maxSteps: 6, tools: ['get_time'] },
      { type: 'step_started', step: 1, tool: 'web_search', label: 'Recherche', spoken: 'Je cherche.', args: {}, clientSide: false },
      { type: 'step_result', step: 1, tool: 'web_search', ok: true, summary: '3 résultats', ms: 900 },
      { type: 'step_started', step: 2, tool: 'generate_image', label: 'Image', spoken: 'Je dessine.', args: {}, clientSide: false },
      { type: 'needs_confirmation', step: 2, confirmId: 'c_12345678', tool: 'generate_image', summary: 'Image payante ?', details: ['0,04 €'], costEur: 0.04, expiresAt: 1 },
    ];
    let s = agentReducer(INITIAL_AGENT_STATE, { kind: 'start', goal: 'x' });
    for (const event of evs) s = agentReducer(s, { kind: 'event', event });
    assert.equal(s.phase, 'running');
    assert.equal(s.runId, 'run_1');
    assert.deepEqual(s.steps.map((x) => x.status), ['ok', 'running']);
    assert.equal(s.pending?.confirmId, 'c_12345678');
    s = agentReducer(s, { kind: 'event', event: { type: 'confirmation_result', step: 2, confirmId: 'autre', outcome: 'denied' } });
    assert.ok(s.pending, 'une réponse pour une autre carte ne la ferme pas');
    s = agentReducer(s, { kind: 'event', event: { type: 'confirmation_result', step: 2, confirmId: 'c_12345678', outcome: 'denied' } });
    assert.equal(s.pending, null);
    s = agentReducer(s, { kind: 'event', event: { type: 'final', status: 'done', text: 'Terminé', steps: 2 } });
    assert.equal(s.phase, 'done');
    assert.equal(s.final?.text, 'Terminé');
    const cancelled = agentReducer({ ...INITIAL_AGENT_STATE, phase: 'running' }, { kind: 'cancelled' } as AgentAction);
    assert.equal(cancelled.final?.status, 'cancelled');
  });

  it('startAgentRun : lit un flux découpé et transmet les évènements dans l’ordre', async () => {
    const full = sse({ type: 'run_started', runId: 'run_9', goal: 'g', maxSteps: 6, tools: [] }) + sse({ type: 'final', status: 'done', text: 'ok', steps: 0 });
    let seenBody = '';
    const fetchImpl = (async (_u: string, init: RequestInit) => {
      seenBody = String(init.body);
      return streamResponse([full.slice(0, 30), full.slice(30, 110), full.slice(110)]);
    }) as unknown as typeof fetch;
    const got: string[] = [];
    await startAgentRun({ goal: 'dis bonjour' }, (e) => got.push(e.type), new AbortController().signal, fetchImpl);
    assert.deepEqual(got, ['run_started', 'final']);
    assert.deepEqual(JSON.parse(seenBody), { goal: 'dis bonjour' });
  });

  it('startAgentRun : erreurs HTTP typées (409 exécution en cours, 429 avec délai)', async () => {
    const mk = (status: number, body: object) => (async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })) as unknown as typeof fetch;
    await assert.rejects(startAgentRun({ goal: 'abc' }, () => {}, new AbortController().signal, mk(409, { ok: false, code: 'ACTIVE_RUN', error: 'Déjà en cours.' })), (e: any) => e instanceof AgentHttpError && e.status === 409 && e.code === 'ACTIVE_RUN');
    await assert.rejects(startAgentRun({ goal: 'abc' }, () => {}, new AbortController().signal, mk(429, { ok: false, code: 'HOURLY_CAP', error: 'Limite.', retryAfterSec: 600 })), (e: any) => e.retryAfterSec === 600);
  });

  it('confirm / résultat client / annulation : bons chemins et corps, identifiants encodés', async () => {
    const calls: Array<{ url: string; body: any }> = [];
    const f = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: init.body ? JSON.parse(String(init.body)) : null });
      return new Response('{"ok":true}', { status: 200 });
    }) as unknown as typeof fetch;
    await confirmAgentAction('run_a/b', 'conf_1', true, f);
    await sendClientResult('run_a', 'act_1', { ok: false, error: 'boom' }, f);
    await cancelAgentRun('run_a', f);
    assert.equal(calls[0].url, '/api/agent/runs/run_a%2Fb/confirm');
    assert.deepEqual(calls[0].body, { confirmId: 'conf_1', approve: true });
    assert.deepEqual(calls[1].body, { actionId: 'act_1', ok: false, error: 'boom' });
    assert.equal(calls[2].url, '/api/agent/runs/run_a/cancel');
  });

  it('outils navigateur : create_note sans navigation, revalidation des arguments, erreurs en résultat', async () => {
    const notes: Array<[string, string]> = [];
    const ac = new AbortController();
    const h = { createNote: (t: string, c: string) => void notes.push([t, c]) };
    const ok = await runClientTool('create_note', { title: '  Tour Eiffel  ', content: 'Haute de 330 m.' }, h, ac.signal);
    assert.equal(ok.ok, true);
    assert.deepEqual(notes, [['Tour Eiffel', 'Haute de 330 m.']]);
    assert.equal((await runClientTool('create_note', { title: '', content: 'x' }, h, ac.signal)).ok, false);
    assert.equal((await runClientTool('create_note', { title: 5, content: {} }, h, ac.signal)).ok, false);
    assert.equal((await runClientTool('create_note', { title: 'a', content: 'b' }, {}, ac.signal)).ok, false);
    assert.equal((await runClientTool('delete_everything', {}, h, ac.signal)).ok, false);
    const boom = await runClientTool('create_presentation', { topic: 'Sujet' }, { createPresentation: async () => { throw new Error('quota'); } }, ac.signal);
    assert.deepEqual([boom.ok, boom.error], [false, 'quota']);
    const deck = await runClientTool('create_presentation', { topic: 'Sujet', slides: 99 }, { createPresentation: async (i) => ({ kind: 'deck', title: 'T', deck: {}, slideCount: i.slides ?? 0 }) }, ac.signal);
    assert.equal(deck.ok, true);
    assert.equal(deck.deliverable?.slideCount, 15, 'le nombre de diapositives est borné à 15');
  });
});
