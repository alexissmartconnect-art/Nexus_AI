/** Doubles de test du navigateur interne : aucune page réelle, aucun Chromium lancé. */
import type { BrowserManager } from '../../server/browser/manager';
import type { BrowserSession } from '../../server/browser/session';
import type { BrowserSnapshot } from '../../server/browser/pageScript';
import { SubmitConfirmationRequired, type PendingSubmitView, type SubmitRecord } from '../../server/browser/session';
import type { FormSurvey, PendingSubmit } from '../../server/browser/forms';

export const SNAPSHOT: BrowserSnapshot = {
  url: 'https://exemple.fr/',
  title: 'Exemple',
  text: 'Bienvenue sur Exemple. Ceci est un texte de page.',
  elements: [
    { ref: 1, tag: 'input', role: 'search', name: 'Rechercher' },
    { ref: 2, tag: 'button', role: 'button', name: 'Valider' },
    { ref: 3, tag: 'a', role: 'link', name: 'Article', href: 'https://exemple.fr/article' },
  ],
  scroll: { y: 0, maxY: 1200 },
  viewport: { width: 1280, height: 900 },
  capturedAt: '2026-01-01T00:00:00.000Z',
};

/** Référence convenue dans les doubles de test : ce clic demande une confirmation d'envoi. */
export const CONFIRM_REF = 999;

export const FORM_SURVEY: FormSurvey = {
  url: 'https://exemple.fr/contact',
  title: 'Contact',
  capturedAt: '2026-01-01T00:00:00.000Z',
  forms: [{
    index: 0,
    name: 'contact',
    action: '/envoyer',
    method: 'POST',
    hasFileInput: false,
    fields: [
      { ref: 11, name: 'nom', label: 'Nom complet', kind: 'text', type: 'text', required: false, filled: false },
      { ref: 12, name: 'email', label: 'Courriel', kind: 'email', type: 'email', required: true, filled: false },
      { ref: 13, name: 'password', label: 'Mot de passe', kind: 'password', type: 'password', required: false, filled: false, sensitive: 'password' },
    ],
    submit: [{ ref: 14, label: 'Envoyer', risky: true, step: false }],
  }],
};

export const PENDING_SUBMIT: PendingSubmit = {
  id: 'pf_fake',
  createdAt: 1_000,
  expiresAt: 121_000,
  action: { type: 'click', ref: CONFIRM_REF },
  targetLabel: 'Envoyer',
  formIndex: 0,
  formAction: '/envoyer',
  fields: [{ label: 'Nom complet', value: 'Ada' }],
  warning: 'Cette action envoie le formulaire et transmet les champs à distance.',
};

export interface FakeSessionOptions {
  navigate?: (url: string) => void;
  act?: (action: Record<string, unknown>) => void;
  snapshot?: BrowserSnapshot;
  closed?: boolean;
}

export function makeFakeSession(opts: FakeSessionOptions = {}) {
  let snapshot: BrowserSnapshot = opts.snapshot ?? SNAPSHOT;
  const calls: string[] = [];
  const draft: Array<{ label: string; value: string }> = [];
  const submits: SubmitRecord[] = [];
  let pending: PendingSubmit | null = null;
  const info = { sessionId: 'br_fake_session', engine: 'local-chromium' as const, createdAt: 1_000, lastUsedAt: 2_000, actions: 0 };

  const session = {
    id: info.sessionId,
    uid: 'uid-A',
    engine: info.engine,
    get isClosed() { return opts.closed === true; },
    info: () => ({ ...info }),
    recentActions: () => [{ at: 2_000, summary: 'test' }],
    state: async () => ({ ...info, url: snapshot.url, title: snapshot.title, snapshot, tabs: [], screenshot: 'data:image/jpeg;base64,FAKE', submits: submits.map((record) => ({ ...record })) }),
    snapshot: async () => snapshot,
    navigate: async (url: string) => {
      calls.push(`navigate:${url}`);
      opts.navigate?.(url);
      snapshot = { ...snapshot, url, title: `Page ${url}`, elements: SNAPSHOT.elements };
      return snapshot;
    },
    act: async (action: Record<string, unknown>, actOpts: { allowSubmit?: boolean } = {}) => {
      calls.push(`act:${JSON.stringify(action)}`);
      opts.act?.(action);
      if (action.type === 'click' && Number(action.ref) === CONFIRM_REF && !actOpts.allowSubmit) {
        pending = PENDING_SUBMIT;
        throw new SubmitConfirmationRequired(PENDING_SUBMIT);
      }
      return { summary: `action ${String(action?.type || '?')}`, state: await (session as unknown as { state: () => Promise<unknown> }).state() };
    },
    surveyForms: async () => FORM_SURVEY,
    draftEntries: () => draft.slice(),
    clearDraft: () => { draft.length = 0; },
    fillForm: async (values: Record<string, unknown>, fillOpts: { dryRun?: boolean } = {}) => {
      calls.push(`fill:${Object.keys(values).join(',')}`);
      const applied = fillOpts.dryRun ? 0 : Object.keys(values).length;
      if (!fillOpts.dryRun) for (const [key, value] of Object.entries(values)) draft.push({ label: key, value: String(value) });
      return {
        plan: {
          assignments: Object.entries(values).map(([key, value], i) => ({
            field: FORM_SURVEY.forms[0].fields[i] ?? FORM_SURVEY.forms[0].fields[0],
            key,
            value: String(value),
            action: 'type' as const,
            applied: String(value),
          })),
          skipped: [{ label: 'Mot de passe', reason: 'Champ protégé (mot de passe, paiement ou fichier) : jamais rempli automatiquement.' }],
          unmatchedKeys: [],
        },
        summary: `${applied} champ(s) rempli(s).`,
        applied,
        failures: [],
        survey: FORM_SURVEY,
        draft: draft.slice(),
      };
    },
    pendingSubmit: (): PendingSubmitView | null => (pending ? {
      id: pending.id,
      createdAt: pending.createdAt,
      expiresAt: pending.expiresAt,
      targetLabel: pending.targetLabel,
      formIndex: pending.formIndex,
      fields: pending.fields,
      warning: pending.warning || '',
      risky: true,
    } : null),
    cancelSubmit: (id?: string) => {
      if (!pending) return false;
      if (id && pending.id !== id) throw new Error('Confirmation inconnue : relancez l’action.');
      submits.push({ at: 1_100, label: pending.targetLabel, decision: 'annule', ...(pending.formIndex === undefined ? {} : { formIndex: pending.formIndex }) });
      pending = null;
      return true;
    },
    recentSubmits: () => submits.map((record) => ({ ...record })),
    confirmSubmit: async (id: string) => {
      if (!pending) throw new Error('Aucune action en attente de confirmation.');
      if (pending.id !== id) throw new Error('Confirmation inconnue : relancez l’action.');
      submits.push({ at: 1_200, label: pending.targetLabel, decision: 'confirme', ok: true, ...(pending.formIndex === undefined ? {} : { formIndex: pending.formIndex }) });
      pending = null;
      const outcome = await session.act({ type: 'click', ref: CONFIRM_REF }, { allowSubmit: true });
      return { ...outcome, summary: `Confirmé : ${outcome.summary}` };
    },
    text: async () => snapshot.text,
    extract: async (kind: string) => (calls.push(`extract:${kind}`), ({
      url: snapshot.url,
      title: snapshot.title,
      kind,
      capturedAt: '2026-01-01T00:00:00.000Z',
      ...(kind === 'links' ? { links: [{ text: 'Article', href: 'https://exemple.fr/article' }] } : {}),
      ...(kind === 'text' ? { text: snapshot.text } : {}),
      ...(kind === 'tables' ? { tables: [{ headers: ['Prix'], rows: [['999 €']] }] } : {}),
      ...(kind === 'forms' ? { forms: [{ method: 'GET', fields: [{ type: 'search', name: 'q' }] }] } : {}),
      ...(kind === 'headings' ? { headings: [{ level: 1, text: 'Produits' }] } : {}),
    })),
    screenshot: async () => ({ dataUrl: 'data:image/jpeg;base64,FAKE', width: 1280, height: 900 }),
    tabs: async () => [],
    close: async () => { calls.push('close'); },
  };

  return { session: session as unknown as BrowserSession, calls, snapshot: () => snapshot };
}

export function makeFakeManager(session = makeFakeSession().session, opts: { available?: boolean } = {}) {
  const closed: string[] = [];
  const manager = {
    status: () => ({
      available: opts.available !== false,
      engine: 'local-chromium',
      sessions: 1,
      accounts: 1,
      maxSessionsPerUser: 1,
      maxSessionsTotal: 3,
      idleTimeoutMs: 300_000,
    }),
    list: (_uid: string) => [session],
    get: (uid: string, id: string) => (uid === 'uid-A' && id === (session as unknown as { id: string }).id ? session : undefined),
    create: async () => session,
    closeSession: async (_uid: string, id: string) => { closed.push(id); return true; },
    disposeAll: async () => undefined,
    closed,
  };
  return manager as unknown as BrowserManager & { closed: string[] };
}
