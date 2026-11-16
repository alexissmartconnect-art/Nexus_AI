/**
 * Session de navigation : protocole CDP réel contre un faux point de pilotage local (WebSocket).
 * Aucun Chromium n'est lancé — on vérifie le transport, les commandes envoyées, la validation
 * des adresses, l'interception réseau et le format des états renvoyés à l'interface.
 */
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocketServer, type WebSocket } from 'ws';
import type { AddressInfo } from 'node:net';
import { BrowserSession, MAX_ACTIONS_PER_MINUTE, parseBrowserAction } from '../../server/browser/session';
import type { BrowserSnapshot } from '../../server/browser/pageScript';

const SNAPSHOT: BrowserSnapshot = {
  url: 'https://exemple.fr/',
  title: 'Exemple',
  text: 'Contenu de la page de test.',
  elements: [{ ref: 1, tag: 'button', role: 'button', name: 'Valider' }],
  scroll: { y: 0, maxY: 500 },
  viewport: { width: 1280, height: 900 },
  capturedAt: '2026-01-01T00:00:00.000Z',
};

interface FakeCdp {
  wsEndpoint: string;
  commands: Array<{ method: string; params: Record<string, unknown>; sessionId?: string }>;
  emit(method: string, params: Record<string, unknown>, sessionId?: string): void;
  close(): Promise<void>;
}

async function startFakeCdp(): Promise<FakeCdp> {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise<void>((resolve) => wss.once('listening', () => resolve()));
  const commands: FakeCdp['commands'] = [];
  const sockets = new Set<WebSocket>();
  let targets = [{ targetId: 'T1', type: 'page', url: 'about:blank', title: '' }];
  let activeUrl = 'about:blank';

  wss.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('message', (raw) => {
      const message = JSON.parse(String(raw)) as { id?: number; method?: string; params?: Record<string, unknown>; sessionId?: string };
      if (typeof message.id !== 'number' || !message.method) return;
      const { id, method, sessionId } = message;
      const params = message.params || {};
      commands.push({ method, params, sessionId });
      const reply = (result: unknown) => socket.send(JSON.stringify({ id, result, ...(sessionId ? { sessionId } : {}) }));
      switch (method) {
        case 'Target.getTargets':
          reply({ targetInfos: targets });
          return;
        case 'Target.attachToTarget':
          reply({ sessionId: `S-${String(params.targetId)}` });
          return;
        case 'Target.createTarget':
          targets = [...targets, { targetId: 'T2', type: 'page', url: 'about:blank', title: '' }];
          reply({ targetId: 'T2' });
          return;
        case 'Target.closeTarget':
          targets = targets.filter((t) => t.targetId !== params.targetId);
          reply({ success: true });
          return;
        case 'Runtime.evaluate': {
          const expression = String(params.expression || '');
          if (expression.includes('pageSnapshotFn')) {
            reply({ result: { type: 'string', value: JSON.stringify({ ...SNAPSHOT, url: activeUrl === 'about:blank' ? SNAPSHOT.url : activeUrl }) } });
            return;
          }
          if (expression.includes('document.readyState')) {
            reply({ result: { type: 'string', value: JSON.stringify({ r: 'complete', u: activeUrl }) } });
            return;
          }
          if (expression.includes('(() => { const el = document.querySelector')) {
            reply({ result: { type: 'string', value: 'ok' } });
            return;
          }
          if (expression.includes('elementCenterFn') || expression.includes('getBoundingClientRect')) {
            reply({ result: { type: 'string', value: JSON.stringify({ x: 120, y: 80, width: 100, height: 30 }) } });
            return;
          }
          if (expression.includes('extractPageFn')) {
            reply({ result: { type: 'string', value: JSON.stringify({
              url: activeUrl, title: 'Exemple', kind: 'links', capturedAt: '2026-01-01T00:00:00.000Z',
              links: [{ text: 'Article', href: 'https://exemple.fr/article' }],
            }) } });
            return;
          }
          if (expression.includes('pageTextFn')) {
            reply({ result: { type: 'string', value: 'Texte complet de la page.' } });
            return;
          }
          if (expression.includes('focusFieldFn')) {
            reply({ result: { type: 'string', value: 'ok' } });
            return;
          }
          reply({ result: { type: 'string', value: 'ok' } });
          return;
        }
        case 'Page.navigate':
          activeUrl = String(params.url || 'about:blank');
          reply({ frameId: 'F1', loaderId: 'L1' });
          return;
        case 'Page.getNavigationHistory':
          reply({ currentIndex: 0, entries: [{ id: 1, url: activeUrl }] });
          return;
        case 'Page.navigateToHistoryEntry':
          reply({});
          return;
        case 'Page.captureScreenshot':
          reply({ data: Buffer.from('capture').toString('base64') });
          return;
        case 'Page.reload':
          reply({});
          return;
        case 'Page.handleJavaScriptDialog':
          reply({});
          return;
        default:
          reply({});
      }
    });
  });

  return {
    wsEndpoint: `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`,
    commands,
    emit: (method, params, sessionId) => {
      const payload = JSON.stringify({ method, params, ...(sessionId ? { sessionId } : {}) });
      for (const socket of sockets) socket.send(payload);
    },
    close: () => new Promise<void>((resolve) => {
      for (const socket of sockets) { try { socket.terminate(); } catch { /* déjà fermé */ } }
      wss.close(() => resolve());
    }),
  };
}

const waitFor = async (probe: () => boolean, timeoutMs = 3000): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (probe()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('condition non atteinte');
};

const cdp = await startFakeCdp();
after(async () => { await cdp.close(); });

const openSession = () => BrowserSession.open({
  id: 'br_integration',
  uid: 'uid-A',
  wsEndpoint: cdp.wsEndpoint,
  engine: 'local-chromium',
  lookup: async (host) => (host === 'rebind.test' ? ['10.0.0.7'] : ['93.184.216.34']),
});

describe('session CDP : ouverture et observation', () => {
  it('se connecte, s’attache à la page et active les domaines nécessaires', async () => {
    const session = await openSession();
    try {
      const methods = cdp.commands.map((c) => c.method);
      for (const required of ['Target.getTargets', 'Target.attachToTarget', 'Page.enable', 'Runtime.enable', 'Network.enable', 'Fetch.enable', 'Emulation.setDeviceMetricsOverride']) {
        assert.ok(methods.includes(required), required);
      }
      const state = await session.state();
      assert.equal(state.title, 'Exemple');
      assert.equal(state.snapshot.elements.length, 1);
      assert.match(String(state.screenshot), /^data:image\/jpeg;base64,/);
      assert.equal(state.tabs.length, 1);
      assert.equal(state.engine, 'local-chromium');
    } finally {
      await session.close();
    }
  });

  it('la capture respecte le format et les dimensions demandés', async () => {
    const session = await openSession();
    try {
      const png = await session.screenshot('png');
      assert.match(png.dataUrl, /^data:image\/png;base64,/);
      assert.equal(png.width, 1280);
      assert.equal(png.height, 900);
    } finally {
      await session.close();
    }
  });
});

describe('session CDP : navigation', () => {
  it('navigue, attend le chargement puis renvoie un instantané', async () => {
    const session = await openSession();
    try {
      const snapshot = await session.navigate('https://exemple.fr/page');
      assert.equal(snapshot.url, 'https://exemple.fr/page');
      const nav = cdp.commands.filter((c) => c.method === 'Page.navigate').pop();
      assert.equal(nav?.params.url, 'https://exemple.fr/page');
      assert.equal(nav?.sessionId, 'S-T1');
    } finally {
      await session.close();
    }
  });

  it('refuse une adresse interne avant toute commande de navigation', async () => {
    const session = await openSession();
    try {
      const before = cdp.commands.filter((c) => c.method === 'Page.navigate').length;
      for (const url of ['http://127.0.0.1:3000/', 'http://169.254.169.254/latest/meta-data', 'http://10.0.0.4/']) {
        await assert.rejects(() => session.navigate(url), /interne|SSRF|refus/i, url);
      }
      await assert.rejects(() => session.navigate('https://rebind.test/'), /SSRF|non publique|refus/i);
      assert.equal(cdp.commands.filter((c) => c.method === 'Page.navigate').length, before);
    } finally {
      await session.close();
    }
  });
});

describe('session CDP : actions', () => {
  it('un clic envoie de vrais événements souris aux coordonnées de l’élément', async () => {
    const session = await openSession();
    try {
      await session.snapshot();
      await session.act({ type: 'click', ref: 1 });
      const types = cdp.commands.filter((c) => c.method === 'Input.dispatchMouseEvent').map((c) => c.params.type);
      assert.deepEqual(types, ['mouseMoved', 'mousePressed', 'mouseReleased']);
      const pressed = cdp.commands.filter((c) => c.method === 'Input.dispatchMouseEvent' && c.params.type === 'mousePressed')[0];
      assert.equal(pressed.params.x, 120);
      assert.equal(pressed.params.y, 80);
      assert.equal(pressed.params.button, 'left');
    } finally {
      await session.close();
    }
  });

  it('la saisie focalise le champ puis insère le texte ; Entrée est optionnelle', async () => {
    const session = await openSession();
    try {
      await session.act({ type: 'type', ref: 1, text: 'bonjour', submit: true });
      const insert = cdp.commands.find((c) => c.method === 'Input.insertText');
      assert.equal(insert?.params.text, 'bonjour');
      const keys = cdp.commands.filter((c) => c.method === 'Input.dispatchKeyEvent').map((c) => c.params.type);
      assert.deepEqual(keys, ['keyDown', 'keyUp']);
      const down = cdp.commands.find((c) => c.method === 'Input.dispatchKeyEvent' && c.params.type === 'keyDown');
      assert.equal(down?.params.windowsVirtualKeyCode, 13);
    } finally {
      await session.close();
    }
  });

  it('défilement, retour arrière et rechargement passent par les commandes CDP', async () => {
    const session = await openSession();
    try {
      await session.act({ type: 'scroll', dy: 400 });
      assert.ok(cdp.commands.some((c) => c.method === 'Input.dispatchMouseEvent' && c.params.type === 'mouseWheel' && c.params.deltaY === 400));
      await session.act({ type: 'back' });
      assert.ok(cdp.commands.some((c) => c.method === 'Page.getNavigationHistory'));
      await session.act({ type: 'reload' });
      assert.ok(cdp.commands.some((c) => c.method === 'Page.reload'));
    } finally {
      await session.close();
    }
  });

  it('l’extraction structurée renvoie les données de la page', async () => {
    const session = await openSession();
    try {
      const extraction = await session.extract('links', 10);
      assert.equal(extraction.kind, 'links');
      assert.deepEqual(extraction.links, [{ text: 'Article', href: 'https://exemple.fr/article' }]);
      await assert.rejects(() => session.extract('inconnu' as never), /Extraction inconnue/);
    } finally {
      await session.close();
    }
  });

  it('une action invalide est refusée sans commande', async () => {
    const session = await openSession();
    try {
      const count = cdp.commands.length;
      await assert.rejects(() => session.act({ type: 'exec', code: 'x' }), /inconnue/i);
      assert.equal(cdp.commands.length, count);
    } finally {
      await session.close();
    }
  });
});

describe('session CDP : interception réseau', () => {
  it('laisse passer un site public et bloque une requête interne', async () => {
    const session = await openSession();
    try {
      cdp.emit('Fetch.requestPaused', { requestId: 'R1', request: { url: 'https://exemple.fr/app.js' } }, 'S-T1');
      await waitFor(() => cdp.commands.some((c) => c.method === 'Fetch.continueRequest' && c.params.requestId === 'R1'));
      const cont = cdp.commands.find((c) => c.method === 'Fetch.continueRequest');
      assert.equal(cont?.params.requestId, 'R1');

      cdp.emit('Fetch.requestPaused', { requestId: 'R2', request: { url: 'http://169.254.169.254/latest/meta-data' } }, 'S-T1');
      await waitFor(() => cdp.commands.some((c) => c.method === 'Fetch.failRequest' && c.params.requestId === 'R2'));
      const failed = cdp.commands.find((c) => c.method === 'Fetch.failRequest');
      assert.equal(failed?.params.errorReason, 'BlockedByClient');

      const state = await session.state({ screenshot: false });
      assert.ok((state.interrupted || []).some((line) => line.includes('Requête bloquée')));
    } finally {
      await session.close();
    }
  });
});

describe('session CDP : limites et fermeture', () => {
  it('la limite d’actions par minute est appliquée', async () => {
    const session = await openSession();
    try {
      for (let i = 0; i < MAX_ACTIONS_PER_MINUTE; i += 1) await session.act({ type: 'wait', ms: 0 });
      await assert.rejects(() => session.act({ type: 'wait', ms: 0 }), /Trop d’actions/);
    } finally {
      await session.close();
    }
  });

  it('après fermeture, toute action échoue explicitement', async () => {
    const session = await openSession();
    await session.close();
    assert.equal(session.isClosed, true);
    await assert.rejects(() => session.snapshot(), /fermée/);
  });
});

describe('session CDP : validation des actions exposée', () => {
  it('refuse une coordonnée hors limites', () => {
    assert.equal(parseBrowserAction({ type: 'click', x: 9999, y: 10 }).ok, false);
    assert.equal(parseBrowserAction({ type: 'click', x: 10, y: 10 }).ok, true);
  });
});
