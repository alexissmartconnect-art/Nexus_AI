/** Doubles de test du navigateur interne : aucune page réelle, aucun Chromium lancé. */
import type { BrowserManager } from '../../server/browser/manager';
import type { BrowserSession } from '../../server/browser/session';
import type { BrowserSnapshot } from '../../server/browser/pageScript';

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

export interface FakeSessionOptions {
  navigate?: (url: string) => void;
  act?: (action: Record<string, unknown>) => void;
  snapshot?: BrowserSnapshot;
  closed?: boolean;
}

export function makeFakeSession(opts: FakeSessionOptions = {}) {
  let snapshot: BrowserSnapshot = opts.snapshot ?? SNAPSHOT;
  const calls: string[] = [];
  const info = { sessionId: 'br_fake_session', engine: 'local-chromium' as const, createdAt: 1_000, lastUsedAt: 2_000, actions: 0 };

  const session = {
    id: info.sessionId,
    uid: 'uid-A',
    engine: info.engine,
    get isClosed() { return opts.closed === true; },
    info: () => ({ ...info }),
    recentActions: () => [{ at: 2_000, summary: 'test' }],
    state: async () => ({ ...info, url: snapshot.url, title: snapshot.title, snapshot, tabs: [], screenshot: 'data:image/jpeg;base64,FAKE' }),
    snapshot: async () => snapshot,
    navigate: async (url: string) => {
      calls.push(`navigate:${url}`);
      opts.navigate?.(url);
      snapshot = { ...snapshot, url, title: `Page ${url}`, elements: SNAPSHOT.elements };
      return snapshot;
    },
    act: async (action: Record<string, unknown>) => {
      calls.push(`act:${JSON.stringify(action)}`);
      opts.act?.(action);
      return { summary: `action ${String(action?.type || '?')}`, state: await (session as unknown as { state: () => Promise<unknown> }).state() };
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
