import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { apiNotFoundHandler, globalErrorHandler, installProcessHandlers } from '../server/runtime/errorHandling';
import { buildCreditsStatus } from '../server/credits/status';

async function withApp(setup: (app: express.Express) => void, fn: (base: string) => Promise<void>) {
  const app = express();
  app.use(express.json({ limit: '1kb' }));
  setup(app);
  app.use(apiNotFoundHandler);
  app.get('/*splat', (_req, res) => res.type('html').send('<html>spa</html>'));
  app.use(globalErrorHandler);
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  try { await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); }
  finally { await new Promise((r) => server.close(r)); }
}

describe('gestionnaire d’erreurs Express global', () => {
  it('une route qui lève (sync) renvoie du JSON 500 avec le vrai message, sans stack', async () => {
    await withApp((app) => { app.get('/api/boom', () => { throw new Error('clé fournisseur invalide'); }); }, async (base) => {
      const r = await fetch(`${base}/api/boom`);
      assert.equal(r.status, 500);
      assert.match(r.headers.get('content-type') ?? '', /json/);
      const j: any = await r.json();
      assert.equal(j.ok, false);
      assert.equal(j.error, 'clé fournisseur invalide');
      assert.ok(!JSON.stringify(j).includes('at '), 'pas de stack');
    });
  });

  it('une erreur avec status 4xx garde son statut', async () => {
    await withApp((app) => { app.get('/api/nope', (_q, _r, next) => next(Object.assign(new Error('interdit'), { status: 403 }))); }, async (base) => {
      const r = await fetch(`${base}/api/nope`);
      assert.equal(r.status, 403);
      assert.equal(((await r.json()) as any).error, 'interdit');
    });
  });

  it('JSON invalide : 400 ; corps trop gros : 413 (jamais une page HTML)', async () => {
    await withApp((app) => { app.post('/api/x', (_q, r) => r.json({ ok: true })); }, async (base) => {
      const bad = await fetch(`${base}/api/x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
      assert.equal(bad.status, 400);
      assert.match(bad.headers.get('content-type') ?? '', /json/);
      const big = await fetch(`${base}/api/x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ a: 'x'.repeat(5000) }) });
      assert.equal(big.status, 413);
    });
  });

  it('route /api inconnue : 404 JSON, mais le reste du site garde le fallback SPA', async () => {
    await withApp(() => {}, async (base) => {
      const r = await fetch(`${base}/api/inconnue`);
      assert.equal(r.status, 404);
      assert.equal(((await r.json()) as any).code, 'API_NOT_FOUND');
      const spa = await fetch(`${base}/page`);
      assert.equal(spa.status, 200);
      assert.match(await spa.text(), /spa/);
    });
  });
});

describe('handlers de processus', () => {
  function fakeProc() {
    const handlers: Record<string, (...a: any[]) => void> = {};
    let exitCode: number | undefined;
    return { handlers, get exitCode() { return exitCode; }, on(ev: string, fn: any) { handlers[ev] = fn; return this; }, exit(c?: number) { exitCode = c; return undefined as never; } };
  }

  it('unhandledRejection : journalisé, le processus continue', () => {
    const p = fakeProc(); const logs: unknown[][] = [];
    installProcessHandlers({ proc: p as any, log: (...a) => logs.push(a), env: {}, exitDelayMs: 0 });
    p.handlers.unhandledRejection(new Error('promesse oubliée'));
    assert.equal(p.exitCode, undefined);
    assert.match(String(logs[0][1]), /promesse oubliée/);
  });

  it('uncaughtException : arrêt propre (onFatal) puis exit(1)', () => {
    const p = fakeProc(); let fatal = 0;
    installProcessHandlers({ proc: p as any, log: () => {}, env: {}, onFatal: () => { fatal++; }, exitDelayMs: 0 });
    p.handlers.uncaughtException(new Error('état corrompu'));
    assert.equal(fatal, 1);
    assert.equal(p.exitCode, 1);
  });

  it('NEXUS_KEEP_ALIVE_ON_UNCAUGHT=1 conserve le processus en vie', () => {
    const p = fakeProc();
    installProcessHandlers({ proc: p as any, log: () => {}, env: { NEXUS_KEEP_ALIVE_ON_UNCAUGHT: '1' }, exitDelayMs: 0 });
    p.handlers.uncaughtException(new Error('x'));
    assert.equal(p.exitCode, undefined);
  });
});

describe('/api/credits/status honnête', () => {
  it('sans aucune clé : rien n’est « active/ready », aucun solde ni « illimité » inventé', () => {
    const d = buildCreditsStatus({} as NodeJS.ProcessEnv);
    const txt = JSON.stringify(d).toLowerCase();
    assert.ok(!txt.includes('illimit'));
    assert.ok(!txt.includes('opérationnel'));
    assert.equal(d.summary.configuredCount, 0);
    assert.equal(d.summary.measured, false);
    for (const s of d.services) {
      assert.equal(s.balance, null);
      assert.equal(s.measured, false);
      assert.ok(s.status === 'not_configured' || s.status === 'no_key_required', `${s.id}: ${s.status}`);
    }
    assert.equal(d.services.find((s) => s.id === 'gemini-banana')!.status, 'not_configured');
  });

  it('avec une clé : « configured » (présence), pas « active », et on dit que la validité n’est pas vérifiée', () => {
    const d = buildCreditsStatus({ GROQ_API_KEY: 'gsk_x', GEMINI_API_KEY: '   ' } as unknown as NodeJS.ProcessEnv);
    const groq = d.services.find((s) => s.id === 'groq-cloud')!;
    assert.equal(groq.status, 'configured');
    assert.match(groq.quota, /non vérifiée/);
    assert.equal(d.services.find((s) => s.id === 'gemini-banana')!.status, 'not_configured', 'une clé vide ne compte pas');
    assert.equal(d.summary.configuredCount, 1);
  });
});
