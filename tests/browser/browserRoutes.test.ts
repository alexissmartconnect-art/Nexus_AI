/** API du navigateur interne : authentification, isolation par compte, validation et flux SSE. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { registerBrowserRoutes, type BrowserContext } from '../../server/browser/routes';
import type { AgentLlm } from '../../server/agent/types';
import { CONFIRM_REF, FORM_SURVEY, makeFakeManager, makeFakeSession } from './fakeBrowser';

interface TestApp {
  base: string;
  close(): Promise<void>;
  calls: string[];
  manager: ReturnType<typeof makeFakeManager>;
}

async function startBrowserServer(opts: { llmFactory?: (i: { uid: string; apiKeys: Record<string, string> }) => AgentLlm; available?: boolean } = {}): Promise<TestApp> {
  const fake = makeFakeSession();
  const manager = makeFakeManager(fake.session, { available: opts.available });
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  registerBrowserRoutes(app, {} as never, {
    manager,
    env: {} as NodeJS.ProcessEnv,
    engine: 'duckduckgo',
    resolveContext: async (req): Promise<BrowserContext> => {
      const user = String(req.headers['x-test-user'] ?? '');
      if (user === 'A') return { uid: 'uid-A', apiKeys: {}, settings: {} };
      if (user === 'B') return { uid: 'uid-B', apiKeys: {}, settings: {} };
      return { uid: null, apiKeys: {}, settings: {} };
    },
    ...(opts.llmFactory ? { llmFactory: opts.llmFactory } : {}),
  });
  const server: Server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    base,
    manager,
    calls: fake.calls,
    close: () => new Promise<void>((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
  };
}

const call = (base: string, user: string | null, path: string, init: { method?: string; body?: unknown } = {}) =>
  fetch(base + path, {
    method: init.method ?? 'POST',
    headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': user } : {}) },
    ...(init.method === 'GET' ? {} : { body: JSON.stringify(init.body ?? {}) }),
  });

describe('navigateur interne : authentification et cycle de session', () => {
  it('la disponibilité du moteur est exposée sans lancer Chromium', async () => {
    const srv = await startBrowserServer();
    try {
      const res = await call(srv.base, null, '/api/browser/status', { method: 'GET' });
      assert.equal(res.status, 200);
      const body = await res.json() as Record<string, any>;
      assert.equal(body.ok, true);
      assert.equal(body.available, true);
      assert.equal(body.searchEngine, 'duckduckgo');
      assert.equal(body.maxSessionsPerUser, 1);
    } finally { await srv.close(); }
  });

  it('sans identité vérifiée, tout est refusé (401)', async () => {
    const srv = await startBrowserServer();
    try {
      assert.equal((await call(srv.base, null, '/api/browser/sessions')).status, 401);
      assert.equal((await call(srv.base, null, '/api/browser/sessions/br_fake_session/act', { body: { action: { type: 'scroll' } } })).status, 401);
      assert.equal((await call(srv.base, null, '/api/browser/sessions/br_fake_session', { method: 'GET' })).status, 401);
    } finally { await srv.close(); }
  });

  it('démarre la session du compte et renvoie son état', async () => {
    const srv = await startBrowserServer();
    try {
      const res = await call(srv.base, 'A', '/api/browser/sessions');
      assert.equal(res.status, 200);
      const body = await res.json() as Record<string, any>;
      assert.equal(body.sessionId, 'br_fake_session');
      assert.equal(body.snapshot.elements.length, 3);
      assert.equal(body.title, 'Exemple');
    } finally { await srv.close(); }
  });

  it('la session d’un autre compte est introuvable (aucun indice)', async () => {
    const srv = await startBrowserServer();
    try {
      const res = await call(srv.base, 'B', '/api/browser/sessions/br_fake_session', { method: 'GET' });
      assert.equal(res.status, 404);
      const act = await call(srv.base, 'B', '/api/browser/sessions/br_fake_session/act', { body: { action: { type: 'scroll', dy: 200 } } });
      assert.equal(act.status, 404);
      assert.deepEqual(srv.calls, []);
    } finally { await srv.close(); }
  });
});

describe('navigateur interne : navigation et actions', () => {
  it('un texte libre devient une vraie recherche dans Chromium', async () => {
    const srv = await startBrowserServer();
    try {
      const res = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/navigate', { body: { address: 'météo Lyon' } });
      assert.equal(res.status, 200);
      const body = await res.json() as Record<string, any>;
      assert.equal(body.kind, 'search');
      assert.match(srv.calls[0], /^navigate:https:\/\/duckduckgo\.com\/\?/);
    } finally { await srv.close(); }
  });

  it('une adresse interne est refusée avant toute action du navigateur', async () => {
    const srv = await startBrowserServer();
    try {
      for (const address of ['http://127.0.0.1:3000/', 'http://169.254.169.254/latest/meta-data', 'file:///etc/passwd']) {
        const res = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/navigate', { body: { address } });
        assert.ok(res.status === 403 || res.status === 400, address);
      }
      assert.deepEqual(srv.calls, []);
    } finally { await srv.close(); }
  });

  it('une action de page valide est exécutée ; une action inventée est rejetée', async () => {
    const srv = await startBrowserServer();
    try {
      const ok = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/act', { body: { action: { type: 'click', ref: 2 } } });
      assert.equal(ok.status, 200);
      assert.deepEqual(srv.calls, ['act:{"type":"click","ref":2}']);

      const bad = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/act', { body: { action: { type: 'exec', code: 'alert(1)' } } });
      assert.equal(bad.status, 400);
      const noRef = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/act', { body: { action: { type: 'click' } } });
      assert.equal(noRef.status, 400);
    } finally { await srv.close(); }
  });

  it('liste les sessions du compte et refuse une extraction inconnue', async () => {
    const srv = await startBrowserServer();
    try {
      const list = await call(srv.base, 'A', '/api/browser/sessions', { method: 'GET' });
      assert.equal(list.status, 200);
      const body = await list.json() as Record<string, any>;
      assert.equal(body.sessions.length, 1);
      assert.equal(body.sessions[0].sessionId, 'br_fake_session');

      const ok = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/extract', { body: { kind: 'links' } });
      assert.equal(ok.status, 200);
      const extracted = await ok.json() as Record<string, any>;
      assert.equal(extracted.extraction.kind, 'links');
      assert.equal(extracted.extraction.links[0].href, 'https://exemple.fr/article');

      const bad = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/extract', { body: { kind: 'cookies' } });
      assert.equal(bad.status, 400);
    } finally { await srv.close(); }
  });

  it('la fermeture libère la session', async () => {
    const srv = await startBrowserServer();
    try {
      const res = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session', { method: 'DELETE' });
      assert.equal(res.status, 200);
      assert.deepEqual(srv.manager.closed, ['br_fake_session']);
    } finally { await srv.close(); }
  });
});

describe('navigateur interne : missions autonomes', () => {
  it('exige un objectif clair', async () => {
    const srv = await startBrowserServer({ llmFactory: () => async () => ({ text: '{"final":"ok"}', provider: 'mock', model: 'm', tier: 'free' }) });
    try {
      const res = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/task', { body: { goal: 'x' } });
      assert.equal(res.status, 400);
    } finally { await srv.close(); }
  });

  it('sans clé disponible, refuse explicitement plutôt que de simuler', async () => {
    const srv = await startBrowserServer();
    try {
      const res = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/task', { body: { goal: 'Cherche le prix du café' } });
      assert.equal(res.status, 400);
      const body = await res.json() as Record<string, any>;
      assert.equal(body.code, 'NO_KEYS');
    } finally { await srv.close(); }
  });

  it('diffuse les étapes réelles puis la conclusion (SSE)', async () => {
    const answers = [
      '{"thought":"chercher","action":{"type":"search","query":"prix café"}}',
      '{"final":"Le café coûte environ 3 € (source : exemple.fr)"}',
    ];
    let n = 0;
    const srv = await startBrowserServer({
      llmFactory: () => async () => ({ text: answers[Math.min(n++, answers.length - 1)], provider: 'mock', model: 'm', tier: 'free' }),
    });
    try {
      const res = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/task', { body: { goal: 'Trouve le prix du café', maxSteps: 4 } });
      assert.equal(res.status, 200);
      assert.match(String(res.headers.get('content-type')), /text\/event-stream/);
      assert.equal(res.headers.get('x-accel-buffering'), 'no');
      const text = await res.text();
      assert.match(text, /event: started/);
      assert.match(text, /event: step/);
      assert.match(text, /event: observation/);
      assert.match(text, /event: final/);
      assert.match(text, /"status":"done"/);
      assert.ok(srv.calls.some((c) => c.startsWith('navigate:https://duckduckgo.com/?')));
    } finally { await srv.close(); }
  });
});

describe('navigateur interne : formulaires et confirmation d’envoi', () => {
  it('sans identité, les routes de formulaire sont aussi refusées (401)', async () => {
    const srv = await startBrowserServer();
    try {
      assert.equal((await call(srv.base, null, '/api/browser/sessions/br_fake_session/forms', { method: 'GET' })).status, 401);
      assert.equal((await call(srv.base, null, '/api/browser/sessions/br_fake_session/fill', { body: { values: { nom: 'Ada' } } })).status, 401);
      assert.equal((await call(srv.base, null, '/api/browser/sessions/br_fake_session/submit-confirmation', { method: 'GET' })).status, 401);
      assert.equal((await call(srv.base, null, '/api/browser/sessions/br_fake_session/submit-confirmation', { body: { decision: 'approve', id: 'pf_fake' } })).status, 401);
    } finally { await srv.close(); }
  });

  it('décrit les formulaires de la page sans exposer de valeur', async () => {
    const srv = await startBrowserServer();
    try {
      const res = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/forms', { method: 'GET' });
      assert.equal(res.status, 200);
      const body = await res.json() as Record<string, any>;
      assert.equal(body.ok, true);
      assert.equal(body.survey.forms.length, FORM_SURVEY.forms.length);
      assert.equal(body.survey.forms[0].fields[0].label, 'Nom complet');
      assert.equal(body.survey.forms[0].fields[2].sensitive, 'password');
      assert.deepEqual(body.draft, []);
      assert.equal(body.pending, null);
    } finally { await srv.close(); }
  });

  it('remplit les champs demandés et renvoie le plan', async () => {
    const srv = await startBrowserServer();
    try {
      const res = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/fill', { body: { values: { nom: 'Ada', email: 'ada@exemple.fr' } } });
      assert.equal(res.status, 200);
      const body = await res.json() as Record<string, any>;
      assert.equal(body.ok, true);
      assert.equal(body.applied, 2);
      assert.equal(body.plan.assignments.length, 2);
      assert.equal(body.plan.skipped[0].label, 'Mot de passe');
      assert.equal(body.draft.length, 2);
      assert.ok(srv.calls.some((c) => c.startsWith('fill:nom')));
    } finally { await srv.close(); }
  });

  it('refuse un remplissage vide (400) et les valeurs non structurées', async () => {
    const srv = await startBrowserServer();
    try {
      const empty = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/fill', { body: { values: {} } });
      assert.equal(empty.status, 400);
      assert.equal((await empty.json() as Record<string, any>).code, 'BAD_VALUES');
      const list = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/fill', { body: { values: ['Ada'] } });
      assert.equal(list.status, 400);
    } finally { await srv.close(); }
  });

  it('un clic sur un contrôle d’envoi demande une confirmation (409) sans rien envoyer', async () => {
    const srv = await startBrowserServer();
    try {
      const res = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/act', { body: { action: { type: 'click', ref: CONFIRM_REF } } });
      assert.equal(res.status, 409);
      const body = await res.json() as Record<string, any>;
      assert.equal(body.code, 'SUBMIT_CONFIRMATION_REQUIRED');
      assert.equal(body.pending.targetLabel, 'Envoyer');
      assert.equal(body.pending.risky, true);

      const pendingRes = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/submit-confirmation', { method: 'GET' });
      assert.equal((await pendingRes.json() as Record<string, any>).pending.id, 'pf_fake');
    } finally { await srv.close(); }
  });

  it('approbation puis exécution, annulation sans exécution', async () => {
    const srv = await startBrowserServer();
    try {
      await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/act', { body: { action: { type: 'click', ref: CONFIRM_REF } } });
      const cancel = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/submit-confirmation', { body: { decision: 'cancel' } });
      assert.equal(cancel.status, 200);
      const cancelBody = await cancel.json() as Record<string, any>;
      assert.equal(cancelBody.cancelled, true);
      assert.equal(cancelBody.pending, null);
      assert.ok(!srv.calls.some((c) => c.includes('"allowSubmit"')), 'aucune action rejouée après annulation');

      await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/act', { body: { action: { type: 'click', ref: CONFIRM_REF } } });
      const approve = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/submit-confirmation', { body: { decision: 'approve', id: 'pf_fake' } });
      assert.equal(approve.status, 200);
      const approveBody = await approve.json() as Record<string, any>;
      assert.equal(approveBody.confirmed, true);
      assert.match(approveBody.summary, /^Confirmé : /);
      assert.equal(approveBody.pending, null);
    } finally { await srv.close(); }
  });

  it('valide la décision et l’identifiant de confirmation', async () => {
    const srv = await startBrowserServer();
    try {
      const bad = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/submit-confirmation', { body: { decision: 'peut-être' } });
      assert.equal(bad.status, 400);
      assert.equal((await bad.json() as Record<string, any>).code, 'BAD_DECISION');
      const noId = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/submit-confirmation', { body: { decision: 'approve' } });
      assert.equal(noId.status, 400);
      await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/act', { body: { action: { type: 'click', ref: CONFIRM_REF } } });
      const wrong = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/submit-confirmation', { body: { decision: 'approve', id: 'pf_inconnu' } });
      assert.equal(wrong.status, 400);
      assert.equal((await wrong.json() as Record<string, any>).code, 'BAD_CONFIRMATION');
    } finally { await srv.close(); }
  });
});

describe('navigateur interne : journal d’envoi et brouillon', () => {
  it('efface le brouillon de formulaire sur demande (DELETE)', async () => {
    const srv = await startBrowserServer();
    try {
      await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/fill', { body: { values: { nom: 'Ada' } } });
      const res = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/draft', { method: 'DELETE' });
      assert.equal(res.status, 200);
      const body = await res.json() as Record<string, any>;
      assert.equal(body.cleared, true);
      assert.deepEqual(body.draft, []);
      assert.equal((await call(srv.base, null, '/api/browser/sessions/br_fake_session/draft', { method: 'DELETE' })).status, 401);
    } finally { await srv.close(); }
  });

  it('le journal d’envoi expose la décision prise, sans valeur de champ', async () => {
    const srv = await startBrowserServer();
    try {
      const started = await call(srv.base, 'A', '/api/browser/sessions');
      const initial = await started.json() as Record<string, any>;
      assert.deepEqual(initial.submits, []);

      await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/act', { body: { action: { type: 'click', ref: CONFIRM_REF } } });
      const cancelled = await call(srv.base, 'A', '/api/browser/sessions/br_fake_session/submit-confirmation', { body: { decision: 'cancel' } });
      assert.equal(cancelled.status, 200);
      const afterCancel = await (await call(srv.base, 'A', '/api/browser/sessions/br_fake_session', { method: 'GET' })).json() as Record<string, any>;
      assert.equal(afterCancel.submits.length, 1);
      assert.equal(afterCancel.submits[0].decision, 'annule');
      assert.equal(afterCancel.submits[0].label, 'Envoyer');
      assert.ok(!JSON.stringify(afterCancel.submits).includes('Ada'), 'aucune valeur saisie dans le journal');
    } finally { await srv.close(); }
  });
});
