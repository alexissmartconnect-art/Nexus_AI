/**
 * Formulaires du navigateur interne : plan de remplissage (pur), scripts de page exécutés dans un
 * DOM jsdom, et garde de confirmation d'envoi côté session (faux point de pilotage CDP local).
 * Aucun Chromium, aucun réseau externe.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  MAX_FIELD_VALUE,
  MAX_PENDING_MS,
  FormDraft,
  describePlan,
  isSensitiveField,
  matchFieldValue,
  normalizeKey,
  planFill,
  previewValue,
  type FormFieldDescriptor,
  type FormSurvey,
} from '../../server/browser/forms';
import {
  SNAPSHOT_EXPRESSION,
  SURVEY_FORMS_EXPRESSION,
  checkedStateExpression,
  enterSubmitExpression,
  fieldContextExpression,
  radioChoiceExpression,
  setCheckedExpression,
  setTextValueExpression,
  submitTargetExpression,
} from '../../server/browser/pageScript';
import { BrowserSession, SubmitConfirmationRequired, isTransientBrowserError } from '../../server/browser/session';

const field = (over: Partial<FormFieldDescriptor> = {}): FormFieldDescriptor => ({
  ref: 1,
  label: 'Champ',
  kind: 'text',
  type: 'text',
  required: false,
  filled: false,
  ...over,
});

const surveyOf = (fields: FormFieldDescriptor[], extra: Partial<FormSurvey['forms'][number]> = {}): FormSurvey => ({
  url: 'https://exemple.fr/contact',
  title: 'Contact',
  capturedAt: '2026-01-01T00:00:00.000Z',
  forms: [{ index: 0, method: 'POST', fields, submit: [], hasFileInput: false, ...extra }],
});

describe('formulaires : décision de remplissage (logique pure)', () => {
  it('normalise les libellés et associe les valeurs par nom, libellé ou inclusion', () => {
    assert.equal(normalizeKey('Nom  Complet-É'), 'nom complet e');
    const nom = field({ name: 'nom_complet', label: 'Nom complet' });
    assert.deepEqual(matchFieldValue(nom, { nom_complet: 'Ada' }), { key: 'nom_complet', value: 'Ada' });
    assert.deepEqual(matchFieldValue(nom, { 'Nom complet': 'Ada' }), { key: 'Nom complet', value: 'Ada' });
    assert.deepEqual(matchFieldValue(nom, { nom: 'Ada' }), { key: 'nom', value: 'Ada' });
    assert.equal(matchFieldValue(nom, { ville: 'Lyon' }), null);
  });

  it('ne remplit jamais un champ protégé (mot de passe, paiement, fichier)', () => {
    assert.equal(isSensitiveField(field({ kind: 'password', type: 'password' })), true);
    assert.equal(isSensitiveField(field({ autocomplete: 'cc-number' })), true);
    assert.equal(isSensitiveField(field({ name: 'cvv' })), true);
    assert.equal(isSensitiveField(field({ name: 'email', type: 'email' })), false);

    const plan = planFill(surveyOf([
      field({ ref: 1, name: 'email', label: 'Courriel', type: 'email', kind: 'email' }),
      field({ ref: 2, name: 'password', label: 'Mot de passe', kind: 'password', type: 'password' }),
      field({ ref: 3, name: 'piece', label: 'Pièce jointe', kind: 'file', type: 'file' }),
    ]), { email: 'ada@exemple.fr', password: 'secret', piece: 'fichier.pdf' });
    assert.deepEqual(plan.assignments.map((a) => a.field.ref), [1]);
    assert.equal(plan.assignments[0].action, 'type');
    assert.deepEqual(plan.skipped.map((s) => s.label).sort(), ['Mot de passe', 'Pièce jointe']);
    assert.deepEqual(plan.unmatchedKeys.sort(), ['password', 'piece']);
  });

  it('choisit une option réelle d’une liste et refuse une option absente', () => {
    const pays = field({ ref: 4, name: 'pays', label: 'Pays', kind: 'select', type: 'select', options: ['France', 'Belgique'] });
    const ok = planFill(surveyOf([pays]), { pays: 'belgique' });
    assert.equal(ok.assignments.length, 1);
    assert.equal(ok.assignments[0].action, 'select');
    assert.equal(ok.assignments[0].applied, 'Belgique');
    const ko = planFill(surveyOf([pays]), { pays: 'Portugal' });
    assert.equal(ko.assignments.length, 0);
    assert.match(ko.skipped[0].reason, /absente de la liste/);
  });

  it('gère cases à cocher et boutons radio sans cochant à l’aveugle', () => {
    const plan = planFill(surveyOf([
      field({ ref: 5, name: 'newsletter', label: 'Bulletin', kind: 'checkbox', type: 'checkbox' }),
      field({ ref: 6, name: 'profil', label: 'Professionnel', kind: 'radio', type: 'radio' }),
    ]), { newsletter: 'oui', profil: 'Professionnel' });
    assert.equal(plan.assignments.find((a) => a.field.ref === 5)?.applied, 'true');
    assert.equal(plan.assignments.find((a) => a.field.ref === 6)?.action, 'radio');
    assert.equal(plan.assignments.find((a) => a.field.ref === 6)?.applied, 'Professionnel');
  });

  it('tronque les valeurs et ne dépasse jamais la limite de champ', () => {
    const long = 'x'.repeat(MAX_FIELD_VALUE * 2);
    const plan = planFill(surveyOf([field({ name: 'message', label: 'Message', kind: 'textarea' })]), { message: long });
    assert.equal(plan.assignments[0].applied.length, MAX_FIELD_VALUE);
    assert.match(describePlan(plan), /1 champ\(s\) rempli\(s\)/);
    assert.equal(previewValue('a'.repeat(200)).endsWith('…'), true);
  });

  it('le brouillon conserve les valeurs entre les étapes et se vide sur demande', () => {
    const draft = new FormDraft({ now: () => 42 });
    draft.set('nom_complet', 'Nom complet', 'Ada');
    draft.set('email', 'Courriel', 'ada@exemple.fr');
    assert.equal(draft.size, 2);
    assert.equal(draft.values()['nom complet'], 'Ada', 'les clés sont normalisées');
    assert.equal(draft.list()[0].at, 42);
    assert.match(describePlan(planFill(surveyOf([field({ name: 'nom_complet', label: 'Nom complet' })]), draft.values())), /1 champ/);
    draft.set('email', 'Courriel', '');
    assert.equal(draft.size, 1, 'une valeur vide retire l’entrée');
    draft.clear();
    assert.equal(draft.size, 0);
  });
});

/* -------------------------------------------------------------------------- */

const FORM_PAGE = `<!doctype html><html><head><title>Contact</title></head><body>
  <form name="contact" action="/envoyer" method="post">
    <label>Nom complet <input name="nom" value="secret123" /></label>
    <label>Courriel <input type="email" name="email" required /></label>
    <label>Pays <select name="pays"><option>France</option><option>Belgique</option></select></label>
    <label>Bulletin <input type="checkbox" name="newsletter" /></label>
    <label>Particulier <input type="radio" name="profil" value="part" /></label>
    <label>Professionnel <input type="radio" name="profil" value="pro" /></label>
    <label>Mot de passe <input type="password" name="password" /></label>
    <label>Pièce jointe <input type="file" name="piece" /></label>
    <textarea name="message"></textarea>
    <button type="submit">Envoyer</button>
    <button type="button" id="step">Suivant</button>
  </form>
</body></html>`;

function makeDom(html = FORM_PAGE): JSDOM {
  const dom = new JSDOM(html, { url: 'https://exemple.fr/contact', runScripts: 'outside-only' });
  dom.window.Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
    return { left: 10, top: 20, width: 100, height: 30, right: 110, bottom: 50, x: 10, y: 20, toJSON: () => ({}) } as DOMRect;
  };
  dom.window.Element.prototype.scrollIntoView = function scrollIntoView() { /* no-op jsdom */ };
  return dom;
}

const runExpr = (dom: JSDOM, expression: string): unknown => (dom.window as unknown as { eval: (code: string) => unknown }).eval(expression);
const surveyDom = (dom: JSDOM) => JSON.parse(String(runExpr(dom, SURVEY_FORMS_EXPRESSION))) as FormSurvey & { forms: Array<Record<string, any>> };
const refOf = (dom: JSDOM, selector: string): number => Number(dom.window.document.querySelector(selector)?.getAttribute('data-nexus-ref'));

describe('formulaires : observation réelle dans un DOM', () => {
  it('décrit les champs, options et contrôles d’envoi sans jamais lire les valeurs', () => {
    const dom = makeDom();
    const raw = String(runExpr(dom, SURVEY_FORMS_EXPRESSION));
    const survey = JSON.parse(raw) as FormSurvey & { forms: Array<Record<string, any>> };
    assert.equal(survey.forms.length, 1);
    const form = survey.forms[0];
    assert.equal(form.name, 'contact');
    assert.equal(form.action, '/envoyer');
    assert.equal(form.method, 'POST');
    assert.equal(form.hasFileInput, true);
    const byName = (name: string) => (form.fields as FormFieldDescriptor[]).find((f) => f.name === name) as FormFieldDescriptor;
    assert.equal(byName('nom').filled, true);
    assert.equal(byName('nom').valueLength, 9);
    assert.equal(byName('email').kind, 'email');
    assert.equal(byName('email').required, true);
    assert.deepEqual(byName('pays').options, ['France', 'Belgique']);
    assert.equal(byName('password').sensitive, 'password');
    assert.equal(byName('piece').sensitive, 'file');
    assert.equal(byName('message').kind, 'textarea');
    assert.ok(!raw.includes('secret123'), 'la valeur d’un champ ne doit jamais être renvoyée');
    const labels = (form.submit as Array<{ label: string; risky: boolean; step: boolean }>);
    assert.equal(labels.find((s) => s.label === 'Envoyer')?.risky, true);
    assert.deepEqual(labels.map((s) => s.label), ['Envoyer'], 'seul un contrôle d’envoi natif est listé');
  });

  it('remplit un champ avec les événements attendus par la page', () => {
    const dom = makeDom();
    surveyDom(dom);
    const input = dom.window.document.querySelector('input[name="nom"]') as HTMLInputElement;
    const ref = refOf(dom, 'input[name="nom"]');
    let events = 0;
    input.addEventListener('input', () => { events += 1; });
    input.addEventListener('change', () => { events += 1; });
    assert.equal(runExpr(dom, setTextValueExpression(ref, 'Ada Lovelace')), 'ok');
    assert.equal(input.value, 'Ada Lovelace');
    assert.equal(events, 2, 'input et change sont déclenchés');
    assert.equal(runExpr(dom, setCheckedExpression(999, true)), 'missing');
  });

  it('coche une case et sélectionne le bon bouton radio par libellé', () => {
    const dom = makeDom();
    surveyDom(dom);
    const box = dom.window.document.querySelector('input[name="newsletter"]') as HTMLInputElement;
    const boxRef = refOf(dom, 'input[name="newsletter"]');
    assert.equal(runExpr(dom, checkedStateExpression(boxRef)), 'false');
    box.checked = true;
    assert.equal(runExpr(dom, checkedStateExpression(boxRef)), 'true');
    const point = JSON.parse(String(runExpr(dom, setCheckedExpression(boxRef, false)))) as { x: number; y: number };
    assert.equal(point.x, 60);
    const chosen = JSON.parse(String(runExpr(dom, radioChoiceExpression(refOf(dom, 'input[value="part"]'), 'Professionnel')))) as { x: number; y: number };
    assert.equal(chosen.x, 60, 'le bouton radio se clique à son centre');
    assert.equal(runExpr(dom, radioChoiceExpression(refOf(dom, 'input[value="part"]'), 'Inconnu')), 'not-found');
  });

  it('reconnaît un contrôle d’envoi et un champ protégé', () => {
    const dom = makeDom();
    runExpr(dom, SNAPSHOT_EXPRESSION);
    const submit = JSON.parse(String(runExpr(dom, submitTargetExpression(refOf(dom, 'button[type="submit"]')))));
    assert.equal(submit.submit, true);
    assert.equal(submit.risky, true);
    assert.equal(submit.formIndex, 0);
    assert.equal(submit.formAction, '/envoyer');
    const step = JSON.parse(String(runExpr(dom, submitTargetExpression(refOf(dom, '#step')))));
    assert.equal(step.submit, false, 'un bouton « type=button » n’envoie pas');
    assert.equal(step.step, true);
    const password = JSON.parse(String(runExpr(dom, fieldContextExpression(refOf(dom, 'input[name="password"]')))));
    assert.equal(password.sensitive, 'password');
    const email = JSON.parse(String(runExpr(dom, fieldContextExpression(refOf(dom, 'input[name="email"]')))));
    assert.equal(email.sensitive, '');
    const enter = JSON.parse(String(runExpr(dom, enterSubmitExpression(0))));
    assert.equal(enter.submit, false, 'aucun champ actif : Entrée hors formulaire n’est pas un envoi');
  });
});

/* -------------------------------------------------------------------------- */

interface FakeCdp {
  wsEndpoint: string;
  commands: Array<{ method: string; params: Record<string, unknown> }>;
  close(): Promise<void>;
}

const SUBMIT_TARGET = JSON.stringify({ submit: true, label: 'Envoyer', formIndex: 0, formAction: '/envoyer', risky: true, step: false });
const STEP_TARGET = JSON.stringify({ submit: true, label: 'Suivant', formIndex: 0, formAction: '/envoyer', risky: false, step: true });
const SNAPSHOT_JSON = JSON.stringify({
  url: 'https://exemple.fr/contact',
  title: 'Contact',
  text: 'Formulaire de contact',
  elements: [{ ref: 2, tag: 'button', role: 'button', name: 'Envoyer' }],
  scroll: { y: 0, maxY: 200 },
  viewport: { width: 1280, height: 900 },
  capturedAt: '2026-01-01T00:00:00.000Z',
});
const SURVEY_JSON = JSON.stringify({
  url: 'https://exemple.fr/contact',
  title: 'Contact',
  capturedAt: '2026-01-01T00:00:00.000Z',
  forms: [{
    index: 0,
    method: 'POST',
    action: '/envoyer',
    hasFileInput: false,
    fields: [
      { ref: 1, name: 'nom', label: 'Nom complet', kind: 'text', type: 'text', required: false, filled: false },
      { ref: 2, name: 'email', label: 'Courriel', kind: 'email', type: 'email', required: true, filled: false },
      { ref: 3, name: 'password', label: 'Mot de passe', kind: 'password', type: 'password', required: false, filled: false, sensitive: 'password' },
    ],
    submit: [{ ref: 4, label: 'Envoyer', risky: true, step: false }],
  }],
});

async function startFakeCdp(
  evaluate: (expression: string) => string,
  opts: { failOnce?: { method: string; message: string } } = {},
): Promise<FakeCdp> {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise<void>((resolve) => wss.once('listening', () => resolve()));
  const commands: Array<{ method: string; params: Record<string, unknown> }> = [];
  let injected = false;
  const sockets = new Set<WebSocket>();
  wss.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('message', (raw) => {
      const message = JSON.parse(String(raw)) as { id?: number; method?: string; params?: Record<string, unknown>; sessionId?: string };
      if (typeof message.id !== 'number' || !message.method) return;
      const { id, method, sessionId } = message;
      const params = message.params || {};
      commands.push({ method, params });
      const reply = (result: unknown) => socket.send(JSON.stringify({ id, result, ...(sessionId ? { sessionId } : {}) }));
      if (opts.failOnce && !injected && method === opts.failOnce.method) {
        injected = true;
        socket.send(JSON.stringify({ id, error: { code: -32000, message: opts.failOnce.message }, ...(sessionId ? { sessionId } : {}) }));
        return;
      }
      switch (method) {
        case 'Target.getTargets':
          reply({ targetInfos: [{ targetId: 'T1', type: 'page', url: 'https://exemple.fr/contact', title: 'Contact' }] });
          return;
        case 'Target.attachToTarget':
          reply({ sessionId: 'S-T1' });
          return;
        case 'Runtime.evaluate':
          reply({ result: { type: 'string', value: evaluate(String(params.expression || '')) } });
          return;
        case 'Page.captureScreenshot':
          reply({ data: 'RkFLRQ==' });
          return;
        default:
          reply({});
      }
    });
  });
  const port = (wss.address() as { port: number }).port;
  return {
    wsEndpoint: `ws://127.0.0.1:${port}/devtools/browser/test`,
    commands,
    close: () => new Promise<void>((resolve) => { for (const socket of sockets) socket.terminate(); wss.close(() => resolve()); }),
  };
}

function cdpEvaluator(overrides: Record<string, string> = {}) {
  return (expression: string): string => {
    for (const [marker, value] of Object.entries(overrides)) if (expression.includes(marker)) return value;
    if (expression.includes('pageSnapshotFn')) return SNAPSHOT_JSON;
    if (expression.includes('document.readyState')) return JSON.stringify({ r: 'complete', u: 'https://exemple.fr/contact' });
    if (expression.includes('surveyFormsFn')) return SURVEY_JSON;
    if (expression.includes('submitElementInfo')) return SUBMIT_TARGET;
    if (expression.includes('viaEnter')) return SUBMIT_TARGET;
    if (expression.includes('found: true')) return JSON.stringify({ found: true, sensitive: '', label: 'Champ', type: 'text', tag: 'input' });
    if (expression.includes('descriptor.set.call')) return 'ok';
    if (expression.includes('elementCenterFn')) return JSON.stringify({ x: 120, y: 80 });
    return 'ok';
  };
}

async function openSession(
  evaluate: (expression: string) => string,
  now?: () => number,
  failOnce?: { method: string; message: string },
) {
  const cdp = await startFakeCdp(evaluate, failOnce ? { failOnce } : {});
  const session = await BrowserSession.open({
    id: 'br_forms_session',
    uid: 'uid-A',
    wsEndpoint: cdp.wsEndpoint,
    engine: 'local-chromium',
    lookup: async () => ['93.184.216.34'],
    ...(now ? { now } : {}),
  });
  return { cdp, session };
}

describe('formulaires : garde de confirmation avant envoi', () => {
  it('un clic sur un contrôle d’envoi exige une confirmation et n’envoie rien', async () => {
    const { cdp, session } = await openSession(cdpEvaluator());
    try {
      await assert.rejects(
        () => session.act({ type: 'click', ref: 4 }),
        (err: unknown) => err instanceof SubmitConfirmationRequired
          && /Confirmation requise/.test((err as Error).message)
          && (err as SubmitConfirmationRequired).pending.targetLabel === 'Envoyer',
      );
      const pending = session.pendingSubmit();
      assert.ok(pending);
      assert.equal(pending?.risky, true);
      assert.match(pending?.warning || '', /engageante/);
      assert.equal(pending?.expiresAt! - pending?.createdAt!, MAX_PENDING_MS);
      assert.ok(!cdp.commands.some((c) => c.method === 'Input.dispatchMouseEvent'), 'aucun clic réel avant confirmation');
    } finally { await session.close(); await cdp.close(); }
  });

  it('Entrée et saisie avec validation sont interceptées de la même façon', async () => {
    const { cdp, session } = await openSession(cdpEvaluator());
    try {
      await assert.rejects(() => session.act({ type: 'press', key: 'Enter' }), SubmitConfirmationRequired);
      await assert.rejects(() => session.act({ type: 'type', ref: 1, text: 'Ada', submit: true }), SubmitConfirmationRequired);
      const outcome = await session.act({ type: 'press', key: 'Enter' }, { allowSubmit: true });
      assert.match(outcome.summary, /Touche Enter/);
    } finally { await session.close(); await cdp.close(); }
  });

  it('l’approbation rejoue l’action une seule fois', async () => {
    const { cdp, session } = await openSession(cdpEvaluator());
    try {
      await assert.rejects(() => session.act({ type: 'click', ref: 4 }), SubmitConfirmationRequired);
      const pending = session.pendingSubmit();
      assert.ok(pending);
      const outcome = await session.confirmSubmit(pending!.id);
      assert.match(outcome.summary, /^Confirmé : /);
      assert.equal(session.pendingSubmit(), null);
      const journal = session.recentSubmits();
      assert.equal(journal.length, 1);
      assert.equal(journal[0].decision, 'confirme');
      assert.equal(journal[0].ok, true);
      assert.equal(journal[0].label, 'Envoyer');
      assert.equal(journal[0].formAction, '/envoyer');
      assert.ok(!JSON.stringify(journal).includes('Ada'), 'le journal ne contient aucune valeur de champ');
      assert.ok(cdp.commands.some((c) => c.method === 'Input.dispatchMouseEvent'));
      await assert.rejects(() => session.confirmSubmit(pending!.id), /Aucune action en attente|inconnue/);
    } finally { await session.close(); await cdp.close(); }
  });

  it('une confirmation expirée ou annulée ne déclenche rien', async () => {
    let clock = 1_000;
    const { cdp, session } = await openSession(cdpEvaluator(), () => clock);
    try {
      await assert.rejects(() => session.act({ type: 'click', ref: 4 }), SubmitConfirmationRequired);
      const first = session.pendingSubmit();
      assert.ok(first);
      assert.equal(session.cancelSubmit(first!.id), true);
      assert.equal(session.pendingSubmit(), null);
      assert.equal(session.recentSubmits().at(-1)?.decision, 'annule');

      await assert.rejects(() => session.act({ type: 'click', ref: 4 }), SubmitConfirmationRequired);
      const second = session.pendingSubmit();
      clock += MAX_PENDING_MS + 1;
      assert.equal(session.pendingSubmit(), null, 'une confirmation échue disparaît');
      assert.equal(session.recentSubmits().at(-1)?.decision, 'expire');
      await assert.rejects(() => session.confirmSubmit(second!.id), /expirée|Aucune action/);
    } finally { await session.close(); await cdp.close(); }
  });

  it('le remplissage assisté ne soumet jamais et conserve un brouillon', async () => {
    const { cdp, session } = await openSession(cdpEvaluator());
    try {
      const outcome = await session.fillForm({ nom: 'Ada', email: 'ada@exemple.fr', password: 'secret' });
      assert.equal(outcome.applied, 2);
      assert.deepEqual(outcome.failures, []);
      assert.equal(outcome.survey.forms.length, 1);
      assert.ok(outcome.plan.skipped.some((s) => /protégé/.test(s.reason)));
      assert.equal(session.draftEntries().length, 2);
      assert.ok(!cdp.commands.some((c) => c.method === 'Input.dispatchMouseEvent'), 'remplir n’envoie rien');

      const dry = await session.fillForm({ nom: 'Ada' }, { dryRun: true });
      assert.equal(dry.applied, 0);
      assert.ok(dry.summary.length > 0);

      session.clearDraft();
      assert.equal(session.draftEntries().length, 0);
    } finally { await session.close(); await cdp.close(); }
  });

  it('une étape intermédiaire reste soumise à confirmation, avec son avertissement', async () => {
    const { cdp, session } = await openSession(cdpEvaluator({ submitElementInfo: STEP_TARGET }));
    try {
      await assert.rejects(
        () => session.act({ type: 'click', ref: 9 }),
        (err: unknown) => err instanceof SubmitConfirmationRequired
          && (err as SubmitConfirmationRequired).pending.warning!.includes('Étape intermédiaire'),
      );
      assert.equal(session.pendingSubmit()?.risky, false);
    } finally { await session.close(); await cdp.close(); }
  });
});

describe('navigateur : résilience aux navigations pendant une action', () => {
  it('classe uniquement les vraies erreurs transitoires', () => {
    assert.equal(isTransientBrowserError(new Error('Execution context was destroyed.')), true);
    assert.equal(isTransientBrowserError(new Error('La page a renvoyé une erreur : Cannot find context with specified id')), true);
    assert.equal(isTransientBrowserError(new Error('Inspected target navigated or closed')), true);
    assert.equal(isTransientBrowserError(new Error('Trop d’actions en une minute')), false);
    assert.equal(isTransientBrowserError(new Error('net::ERR_FAILED')), false);
    assert.equal(isTransientBrowserError('texte quelconque'), false);
  });

  it('rejoue une seule fois quand la page navigue en pleine action', async () => {
    const { cdp, session } = await openSession(cdpEvaluator(), undefined, {
      method: 'Input.dispatchMouseEvent',
      message: 'Execution context was destroyed.',
    });
    try {
      const outcome = await session.act({ type: 'click', ref: 2 }, { allowSubmit: true });
      assert.match(outcome.summary, /Clic sur l’élément 2/);
      const mouseEvents = cdp.commands.filter((c) => c.method === 'Input.dispatchMouseEvent');
      assert.ok(mouseEvents.length >= 4, `nouvelle tentative attendue (${mouseEvents.length} événements)`);
    } finally { await session.close(); await cdp.close(); }
  });

  it('une erreur non transitoire remonte telle quelle, sans nouvelle tentative', async () => {
    const { cdp, session } = await openSession(cdpEvaluator(), undefined, {
      method: 'Input.dispatchKeyEvent',
      message: 'net::ERR_FAILED',
    });
    try {
      await assert.rejects(() => session.act({ type: 'press', key: 'Tab' }, { allowSubmit: true }), /net::ERR_FAILED/);
      assert.equal(cdp.commands.filter((c) => c.method === 'Input.dispatchKeyEvent').length, 1);
    } finally { await session.close(); await cdp.close(); }
  });
});
