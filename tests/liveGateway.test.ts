import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { attachLiveGateway, type LiveGatewayDeps, type LiveConnectParams } from '../server/live/gateway';

/** Passerelle /api/live : vraies connexions WebSocket sur un serveur éphémère, session Gemini simulée. */
const TOKENS: Record<string, { sub: string; admin?: boolean }> = {
  'tok.A.ok': { sub: 'uid-A' },
  'tok.B.ok': { sub: 'uid-B' },
  'tok.admin.ok': { sub: 'uid-admin', admin: true },
};
const GEMINI_KEY = 'AIzaSyAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const SERVER_KEY = 'AIzaSySERVERKEYSERVERKEYSERVERKEYSERVER0';

async function setup(overrides: Partial<LiveGatewayDeps> = {}) {
  const connects: LiveConnectParams[] = [];
  const sent: any[] = [];
  const server = http.createServer();
  const gw = attachLiveGateway(server, {
    isOriginAllowed: (origin) => !origin || origin === 'https://app.test',
    verifyToken: async (t) => (TOKENS[t] ? ({ sub: TOKENS[t].sub, admin: TOKENS[t].admin } as never) : null),
    isAdmin: (c) => Boolean((c as { admin?: boolean }).admin),
    isValidApiKey: (k) => typeof k === 'string' && k.startsWith('AIza'),
    serverKey: () => SERVER_KEY,
    sanitizeVoice: (v) => (typeof v === 'string' && v ? v : 'Zephyr'),
    connectLive: async (p) => {
      connects.push(p);
      return { sendRealtimeInput: (i) => sent.push(['audio', i]), sendClientContent: (i) => sent.push(['text', i]), close: () => sent.push(['closed']) };
    },
    log: () => {},
    ...overrides,
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  const open = (headers: Record<string, string> = {}) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/live`, { headers });
    const msgs: any[] = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
    const closed = new Promise<{ code: number; reason: string }>((r) => ws.on('close', (code, reason) => r({ code, reason: reason.toString() })));
    const opened = new Promise<void>((r, j) => { ws.on('open', () => r()); ws.on('error', j); });
    return { ws, msgs, closed, opened };
  };
  const waitFor = async (cond: () => boolean, ms = 2000) => {
    const end = Date.now() + ms;
    while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    assert.ok(cond(), 'condition non atteinte à temps');
  };
  const stop = async () => { gw.close(); await new Promise<void>((r) => server.close(() => r())); };
  return { port, open, connects, sent, waitFor, stop, gw };
}

describe('/api/live : identité obligatoire', () => {
  it('sans jeton : aucune session ouverte, fermeture 4401', async () => {
    const t = await setup();
    try {
      const c = t.open();
      await c.opened;
      c.ws.send(JSON.stringify({ type: 'init', apiKey: GEMINI_KEY }));
      const { code } = await c.closed;
      assert.equal(code, 4401);
      assert.equal(t.connects.length, 0);
      assert.equal(c.msgs[0]?.code, 'AUTH_REQUIRED');
    } finally { await t.stop(); }
  });

  it('jeton invalide / forgé : refusé, jamais de session', async () => {
    const t = await setup();
    try {
      for (const idToken of ['tok.forged.zz', 'eyJhbGciOiJub25lIn0.e30.', '']) {
        const c = t.open();
        await c.opened;
        c.ws.send(JSON.stringify({ type: 'init', apiKey: GEMINI_KEY, idToken, userEmail: 'admin@x.test', uid: 'uid-admin' }));
        assert.equal((await c.closed).code, 4401);
      }
      assert.equal(t.connects.length, 0);
    } finally { await t.stop(); }
  });

  it('premier message autre que init (audio, texte) : refusé', async () => {
    const t = await setup();
    try {
      const c = t.open();
      await c.opened;
      c.ws.send(JSON.stringify({ audio: 'AAAA', idToken: 'tok.A.ok' }));
      assert.equal((await c.closed).code, 4401);
      assert.equal(t.sent.length, 0);
    } finally { await t.stop(); }
  });

  it('aucun message dans le délai : fermeture 4401', async () => {
    const t = await setup({ limits: { handshakeTimeoutMs: 100 } });
    try {
      const c = t.open();
      await c.opened;
      assert.equal((await c.closed).code, 4401);
    } finally { await t.stop(); }
  });

  it('jeton valide : session ouverte avec la clé du client, audio et texte relayés', async () => {
    const t = await setup();
    try {
      const c = t.open();
      await c.opened;
      c.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.A.ok', apiKey: GEMINI_KEY, model: 'evil-model', voiceName: 'Puck' }));
      await t.waitFor(() => c.msgs.some((m) => m.type === 'ready'));
      assert.equal(t.connects[0].apiKey, GEMINI_KEY);
      assert.equal(t.connects[0].model, 'live', 'modèle imposé par le client ignoré : alias « live » résolu côté serveur');
      assert.equal(t.connects[0].uid, 'uid-A', 'remplacements de modèles mémorisés par compte vérifié');
      assert.equal(t.connects[0].thinking, false);
      c.ws.send(JSON.stringify({ audio: 'AAAA', mimeType: 'audio/pcm;rate=16000' }));
      c.ws.send(JSON.stringify({ text: 'x'.repeat(20_000) }));
      await t.waitFor(() => t.sent.length >= 2);
      assert.equal(t.sent[0][0], 'audio');
      assert.equal(t.sent[1][1].turns[0].parts[0].text.length, 8000, 'texte tronqué');
      c.ws.close();
      await c.closed;
    } finally { await t.stop(); }
  });

  it('jeton dans l\'en-tête x-id-token (client non navigateur)', async () => {
    const t = await setup();
    try {
      const c = t.open({ 'x-id-token': 'tok.B.ok' });
      await c.opened;
      c.ws.send(JSON.stringify({ type: 'init', apiKey: GEMINI_KEY }));
      await t.waitFor(() => c.msgs.some((m) => m.type === 'ready'));
      c.ws.close();
      await c.closed;
    } finally { await t.stop(); }
  });

  it('la clé serveur est réservée à l\'administrateur vérifié', async () => {
    const t = await setup();
    try {
      const user = t.open();
      await user.opened;
      user.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.A.ok' }));
      await t.waitFor(() => user.msgs.some((m) => m.type === 'error'));
      assert.equal(t.connects.length, 0, 'compte ordinaire sans clé : pas de repli sur la clé serveur');

      const admin = t.open();
      await admin.opened;
      admin.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.admin.ok' }));
      await t.waitFor(() => t.connects.length === 1);
      assert.equal(t.connects[0].apiKey, SERVER_KEY);
      user.ws.close(); admin.ws.close();
    } finally { await t.stop(); }
  });

  it('origine refusée : upgrade détruit', async () => {
    const t = await setup();
    try {
      const ws = new WebSocket(`ws://127.0.0.1:${t.port}/api/live`, { headers: { origin: 'https://evil.test' } });
      await new Promise<void>((r) => { ws.on('error', () => r()); ws.on('close', () => r()); });
      assert.notEqual(ws.readyState, WebSocket.OPEN);
    } finally { await t.stop(); }
  });
});

describe('/api/live : limites', () => {
  it('trame trop grande : connexion fermée (1009)', async () => {
    const t = await setup({ limits: { maxPayloadBytes: 1024 } });
    try {
      const c = t.open();
      await c.opened;
      c.ws.send('x'.repeat(5000));
      assert.equal((await c.closed).code, 1009);
    } finally { await t.stop(); }
  });

  it('débit de messages : au-delà du seuil, fermeture 4429', async () => {
    const t = await setup({ limits: { maxMessagesPerSecond: 5 } });
    try {
      const c = t.open();
      await c.opened;
      c.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.A.ok', apiKey: GEMINI_KEY }));
      await t.waitFor(() => c.msgs.some((m) => m.type === 'ready'));
      for (let i = 0; i < 20; i++) c.ws.send(JSON.stringify({ audio: 'AAAA' }));
      assert.equal((await c.closed).code, 4429);
    } finally { await t.stop(); }
  });

  it('au plus N sessions simultanées par compte ; la place est rendue à la fermeture', async () => {
    const t = await setup({ limits: { maxConnectionsPerUid: 1 } });
    try {
      const a = t.open();
      await a.opened;
      a.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.A.ok', apiKey: GEMINI_KEY }));
      await t.waitFor(() => a.msgs.some((m) => m.type === 'ready'));

      const a2 = t.open();
      await a2.opened;
      a2.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.A.ok', apiKey: GEMINI_KEY }));
      assert.equal((await a2.closed).code, 4429);

      const b = t.open();
      await b.opened;
      b.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.B.ok', apiKey: GEMINI_KEY }));
      await t.waitFor(() => b.msgs.some((m) => m.type === 'ready'));

      a.ws.close();
      await a.closed;
      await t.waitFor(() => !t.gw.stats().perUid.has('uid-A'));
      const a3 = t.open();
      await a3.opened;
      a3.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.A.ok', apiKey: GEMINI_KEY }));
      await t.waitFor(() => a3.msgs.some((m) => m.type === 'ready'));
      a3.ws.close(); b.ws.close();
    } finally { await t.stop(); }
  });

  it('connexions par IP et nouvelles connexions par minute plafonnées (réponse HTTP 503/429)', async () => {
    const t = await setup({ limits: { maxConnectionsPerIp: 2, maxUpgradesPerIpPerMinute: 4 } });
    try {
      const c1 = t.open(); const c2 = t.open();
      await Promise.all([c1.opened, c2.opened]);
      const c3 = new WebSocket(`ws://127.0.0.1:${t.port}/api/live`);
      const status3 = await new Promise<number>((r) => { c3.on('unexpected-response', (_q, res) => r(res.statusCode || 0)); c3.on('error', () => {}); });
      assert.equal(status3, 503);
      c1.ws.close(); c2.ws.close();
      await Promise.all([c1.closed, c2.closed]);
      await t.waitFor(() => t.gw.stats().total === 0);
      const c4 = t.open(); await c4.opened;
      const c5 = new WebSocket(`ws://127.0.0.1:${t.port}/api/live`);
      const status5 = await new Promise<number>((r) => { c5.on('unexpected-response', (_q, res) => r(res.statusCode || 0)); c5.on('error', () => {}); });
      assert.equal(status5, 429);
      c4.ws.close();
    } finally { await t.stop(); }
  });

  it('les compteurs reviennent à zéro (pas de fuite) après fermeture', async () => {
    const t = await setup();
    try {
      const c = t.open();
      await c.opened;
      c.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.A.ok', apiKey: GEMINI_KEY }));
      await t.waitFor(() => c.msgs.some((m) => m.type === 'ready'));
      c.ws.close();
      await c.closed;
      await t.waitFor(() => t.gw.stats().total === 0 && t.gw.stats().perUid.size === 0 && t.gw.stats().perIp.size === 0);
      assert.ok(t.sent.some((s) => s[0] === 'closed'), 'session Gemini fermée');
    } finally { await t.stop(); }
  });

  it('erreur de connexion Gemini : message générique, aucun détail interne ni clé', async () => {
    const t = await setup({ connectLive: async () => { throw new Error(`boom ${GEMINI_KEY} /home/app/secret.ts`); } });
    try {
      const c = t.open();
      await c.opened;
      c.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.A.ok', apiKey: GEMINI_KEY }));
      await t.waitFor(() => c.msgs.some((m) => m.type === 'error'));
      const text = JSON.stringify(c.msgs);
      assert.ok(!text.includes(GEMINI_KEY) && !text.includes('/home/app') && !text.includes('boom'));
      c.ws.close();
    } finally { await t.stop(); }
  });
});

describe('/api/live : relais des messages Gemini', () => {
  it('transcriptions lues dans inputTranscription / outputTranscription (noms réels du SDK)', async () => {
    const { liveServerFrames } = await import('../server/live/gateway');
    const frames = liveServerFrames({
      serverContent: {
        inputTranscription: { text: 'Bonjour Nexus' },
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAA=' } }, { inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'BBB=' } }] },
        outputTranscription: { text: 'Bonjour !' },
        turnComplete: true,
      },
    });
    assert.deepEqual(frames.map((f) => f.type), ['user_transcript', 'audio', 'audio', 'model_transcript', 'turn_complete']);
    assert.equal(frames[0].text, 'Bonjour Nexus');
    assert.equal(frames[3].text, 'Bonjour !');
    assert.deepEqual(liveServerFrames({ serverContent: { interrupted: true } }), [{ type: 'interrupted', interrupted: true }]);
    assert.deepEqual(liveServerFrames({ setupComplete: {} }), []);
  });

  it('ancien nom de modèle « extended-thinking » → réflexion demandée sur l’alias live', async () => {
    const t = await setup();
    try {
      const c = t.open();
      await c.opened;
      c.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.A.ok', apiKey: GEMINI_KEY, model: 'gemini-3.8-live-extended-thinking' }));
      await t.waitFor(() => c.msgs.some((m) => m.type === 'ready'));
      assert.equal(t.connects[0].model, 'live');
      assert.equal(t.connects[0].thinking, true);
      c.ws.close();
    } finally { await t.stop(); }
  });

  it('le vrai modèle ouvert est renvoyé au navigateur ; un refus Google à l’ouverture garde son code et son motif', async () => {
    let attempt = 0;
    const t = await setup({
      connectLive: async () => {
        attempt += 1;
        if (attempt === 2) throw Object.assign(new Error('x'), { code: 1008, reason: 'API key not valid. key=AIzaSySECRETSECRETSECRETSECRETSECRET00' });
        return { model: 'gemini-4-live', sendRealtimeInput: () => {}, sendClientContent: () => {}, close: () => {} };
      },
    });
    try {
      const a = t.open();
      await a.opened;
      a.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.A.ok', apiKey: GEMINI_KEY }));
      await t.waitFor(() => a.msgs.some((m) => m.type === 'ready'));
      assert.equal(a.msgs.find((m) => m.type === 'ready').model, 'gemini-4-live');
      a.ws.close();
      await a.closed;
      const b = t.open();
      await b.opened;
      b.ws.send(JSON.stringify({ type: 'init', idToken: 'tok.B.ok', apiKey: GEMINI_KEY }));
      await t.waitFor(() => b.msgs.some((m) => m.type === 'session_closed'));
      const closed = b.msgs.find((m) => m.type === 'session_closed');
      assert.equal(closed.code, 1008);
      assert.match(closed.reason, /API key not valid/);
      assert.ok(!String(closed.reason).includes('SECRETSECRET'), 'clé masquée dans le motif');
      b.ws.close();
    } finally { await t.stop(); }
  });
});
