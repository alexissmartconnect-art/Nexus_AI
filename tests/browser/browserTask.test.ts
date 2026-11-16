/** Mission autonome dans le navigateur : décisions, exécution, bornes et arrêts propres. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { actionSignature, executeTaskAction, parseTaskDecision, runBrowserTask, type BrowserTaskEvent } from '../../server/browser/task';
import type { AgentLlm, LlmRequest } from '../../server/agent/types';
import { makeFakeSession } from './fakeBrowser';

const scripted = (answers: string[]): { llm: AgentLlm; calls: LlmRequest[] } => {
  const calls: LlmRequest[] = [];
  const llm: AgentLlm = async (req) => {
    calls.push(req);
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)];
    return { text: answer, provider: 'mock', model: `m${calls.length}`, tier: 'free' };
  };
  return { llm, calls };
};

describe('mission navigateur : lecture des décisions', () => {
  it('extrait une action même entourée de texte ou d’un bloc de code', () => {
    const out = parseTaskDecision('Je vais chercher.\n```json\n{"thought":"chercher","action":{"type":"search","query":"prix iphone"}}\n```');
    assert.equal(out.ok, true);
    assert.deepEqual(out.ok && out.decision.action, { type: 'search', query: 'prix iphone' });
  });

  it('reconnaît une réponse finale', () => {
    const out = parseTaskDecision('{"final":"Le prix est de 999 € (source : exemple.fr)"}');
    assert.equal(out.ok && out.decision.final, 'Le prix est de 999 € (source : exemple.fr)');
  });

  it('refuse une réponse sans action ni conclusion', () => {
    assert.equal(parseTaskDecision('je ne sais pas').ok, false);
    assert.equal(parseTaskDecision('{"action":{}}').ok, false);
  });
});

describe('mission navigateur : exécution des actions', () => {
  it('open et search passent par le vrai moteur de navigation', async () => {
    const fake = makeFakeSession();
    await executeTaskAction(fake.session, { type: 'open', url: 'https://exemple.fr/page' });
    assert.ok(fake.calls.some((c) => c === 'navigate:https://exemple.fr/page'));

    await executeTaskAction(fake.session, { type: 'search', query: 'actualité IA' });
    const last = fake.calls[fake.calls.length - 1];
    assert.match(last, /^navigate:https:\/\/duckduckgo\.com\/\?/);
    assert.ok(last.includes(encodeURIComponent('actualité IA')));
  });

  it('refuse une adresse interne sans toucher au navigateur', async () => {
    const fake = makeFakeSession();
    await assert.rejects(() => executeTaskAction(fake.session, { type: 'open', url: 'http://127.0.0.1:3000/' }), /refus/i);
    assert.deepEqual(fake.calls, []);
  });

  it('l’extraction est disponible pendant une mission (liens, tableaux…)', async () => {
    const fake = makeFakeSession();
    const summary = await executeTaskAction(fake.session, { type: 'extract', kind: 'links' });
    assert.match(summary, /Extraction links/);
    assert.ok(summary.includes('exemple.fr/article'));
    assert.deepEqual(fake.calls, ['extract:links']);
    await assert.rejects(() => executeTaskAction(fake.session, { type: 'extract', kind: 'cookies' }), /kind/);
  });

  it('les actions de page sont transmises telles quelles au pilotage', async () => {
    const fake = makeFakeSession();
    await executeTaskAction(fake.session, { type: 'click', ref: 2 });
    assert.deepEqual(fake.calls, ['act:{"type":"click","ref":2}']);
  });

  it('remplit un formulaire pendant une mission sans le valider', async () => {
    const fake = makeFakeSession();
    const summary = await executeTaskAction(fake.session, { type: 'fill', values: { nom: 'Ada', email: 'ada@exemple.fr' } });
    assert.match(summary, /2 champ\(s\) rempli\(s\)/);
    assert.deepEqual(fake.calls, ['fill:nom,email'], 'remplir ne déclenche aucune action de clic');
    await assert.rejects(() => executeTaskAction(fake.session, { type: 'fill', values: {} }), /values/);
  });

  it('la signature d’action distingue deux remplissages de champs différents', () => {
    const a = actionSignature({ type: 'fill', values: { nom: 'Ada' } }, 'https://exemple.fr/');
    const b = actionSignature({ type: 'fill', values: { email: 'ada@exemple.fr' } }, 'https://exemple.fr/');
    assert.notEqual(a, b);
    assert.equal(a, actionSignature({ type: 'fill', values: { nom: 'Ada' } }, 'https://exemple.fr/'));
  });
});

describe('mission navigateur : boucle bornée', () => {
  it('recherche, observe puis conclut', async () => {
    const fake = makeFakeSession();
    const { llm, calls } = scripted([
      '{"thought":"chercher","action":{"type":"search","query":"prix iphone"}}',
      '{"thought":"lire","action":{"type":"scroll","dy":600}}',
      '{"final":"Le prix observé est 999 € sur exemple.fr"}',
    ]);
    const events: BrowserTaskEvent[] = [];
    const result = await runBrowserTask({
      goal: 'Trouve le prix de l’iPhone sur exemple.fr',
      session: fake.session,
      llm,
      signal: new AbortController().signal,
      emit: (e) => events.push(e),
      maxSteps: 6,
    });

    assert.equal(result.status, 'done');
    assert.match(result.summary, /999/);
    assert.equal(result.steps, 3);
    assert.equal(calls.length, 3);
    assert.ok(fake.calls.some((c) => c.startsWith('navigate:https://duckduckgo.com/?')));
    assert.ok(events.some((e) => e.type === 'started'));
    assert.equal(events.filter((e) => e.type === 'observation').length, 2);
    const finals = events.filter((e) => e.type === 'final');
    assert.equal(finals.length, 1);
  });

  it('s’arrête à la limite d’étapes sans prétendre avoir réussi', async () => {
    const fake = makeFakeSession();
    const { llm } = scripted(['{"thought":"encore","action":{"type":"scroll","dy":200}}']);
    const events: BrowserTaskEvent[] = [];
    const result = await runBrowserTask({
      goal: 'Faire défiler indéfiniment',
      session: fake.session,
      llm,
      signal: new AbortController().signal,
      emit: (e) => events.push(e),
      maxSteps: 2,
    });
    assert.equal(result.status, 'step_limit');
    assert.equal(result.steps, 2);
    assert.match(result.summary, /Limite de 2 étapes/);
  });

  it('une décision illisible est réessayée une fois puis signalée', async () => {
    const fake = makeFakeSession();
    const { llm, calls } = scripted(['pas de json ici', 'toujours pas']);
    const result = await runBrowserTask({
      goal: 'Mission quelconque',
      session: fake.session,
      llm,
      signal: new AbortController().signal,
      emit: () => undefined,
      maxSteps: 4,
    });
    assert.equal(result.status, 'invalid_decision');
    assert.equal(calls.length, 2, 'une seule tentative de réparation');
    assert.deepEqual(fake.calls, [], 'aucune action jouée sur la page');
  });

  it('une erreur d’action est renvoyée au modèle et n’interrompt pas la mission', async () => {
    const fake = makeFakeSession({ act: () => { throw new Error('élément introuvable'); } });
    const { llm } = scripted([
      '{"thought":"clic","action":{"type":"click","ref":9}}',
      '{"final":"Je n’ai pas pu cliquer : la page a changé."}',
    ]);
    const events: BrowserTaskEvent[] = [];
    const result = await runBrowserTask({
      goal: 'Clique sur le bouton',
      session: fake.session,
      llm,
      signal: new AbortController().signal,
      emit: (e) => events.push(e),
      maxSteps: 4,
    });
    assert.equal(result.status, 'done');
    assert.ok(events.some((e) => e.type === 'observation' && !e.ok));
  });

  it('détecte une boucle sans progrès et s’arrête (pas de mission infinie)', async () => {
    const fake = makeFakeSession();
    const { llm } = scripted(['{"thought":"encore","action":{"type":"scroll","dy":200}}']);
    const events: BrowserTaskEvent[] = [];
    const result = await runBrowserTask({
      goal: 'Faire défiler la même page',
      session: fake.session,
      llm,
      signal: new AbortController().signal,
      emit: (e) => events.push(e),
      maxSteps: 6,
    });
    assert.equal(result.status, 'repeat');
    assert.equal(result.steps, 3);
    assert.match(result.summary, /répétée/);
    assert.equal(events.filter((e) => e.type === 'final').length, 1);
  });

  it('la signature d’action distingue les progrès réels', () => {
    assert.equal(actionSignature({ type: 'click', ref: 2 }, 'https://a.fr/'), actionSignature({ type: 'click', ref: 2 }, 'https://a.fr/'));
    assert.notEqual(actionSignature({ type: 'click', ref: 2 }, 'https://a.fr/'), actionSignature({ type: 'click', ref: 3 }, 'https://a.fr/'));
    assert.notEqual(actionSignature({ type: 'scroll', dy: 200 }, 'https://a.fr/'), actionSignature({ type: 'scroll', dy: 200 }, 'https://a.fr/p2'));
    assert.equal(actionSignature(null, 'https://a.fr/'), 'none@https://a.fr/');
  });

  it('une annulation est honorée avant l’étape suivante', async () => {
    const fake = makeFakeSession();
    const ctrl = new AbortController();
    const { llm } = scripted([
      '{"thought":"a","action":{"type":"scroll","dy":100}}',
      '{"thought":"b","action":{"type":"scroll","dy":200}}',
      '{"thought":"c","action":{"type":"scroll","dy":300}}',
    ]);
    const result = await runBrowserTask({
      goal: 'Mission',
      session: fake.session,
      llm,
      signal: ctrl.signal,
      emit: () => undefined,
      maxSteps: 3,
      timeMs: 60_000,
    });
    assert.equal(result.status, 'step_limit');
    ctrl.abort();
    const second = await runBrowserTask({
      goal: 'Mission',
      session: fake.session,
      llm,
      signal: ctrl.signal,
      emit: () => undefined,
      maxSteps: 5,
    });
    assert.equal(second.status, 'cancelled');
  });
});
