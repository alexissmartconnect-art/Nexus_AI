import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { probeAllProviders, probeProvider, redactKeys, resetProbeCache } from '../server/ai/providerProbe';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const SECRET = 'gsk_SUPERSECRETKEY1234567890';

describe('sonde /api/health/providers', () => {
  beforeEach(resetProbeCache);

  it('succès Groq : ok, palier gratuit, aucune clé dans le résultat', async () => {
    const f = (async () => json(200, { model: 'm', choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })) as unknown as typeof fetch;
    const r = await probeProvider('groq', SECRET, { serverKeys: {}, fetchImpl: f, env: {} as NodeJS.ProcessEnv });
    assert.equal(r.ok, true);
    assert.equal(r.tier, 'free');
    assert.ok(!JSON.stringify(r).includes('SUPERSECRET'));
  });

  it('échec : cause réelle (402/429/401) et message expurgé de la clé', async () => {
    for (const [status, kind] of [[402, 'credit'], [429, 'rate_limit'], [401, 'auth']] as const) {
      const f = (async () => json(status, { error: { message: `bad key ${SECRET}` } })) as unknown as typeof fetch;
      const r = await probeProvider('groq', SECRET, { serverKeys: {}, fetchImpl: f, env: {} as NodeJS.ProcessEnv });
      assert.equal(r.ok, false);
      assert.equal(r.kind, kind);
      assert.ok(!JSON.stringify(r).includes('SUPERSECRET'), 'clé jamais renvoyée');
    }
  });

  it('une réponse vide est signalée, pas comptée comme succès', async () => {
    const f = (async () => json(200, { choices: [{ message: { content: '' } }] })) as unknown as typeof fetch;
    const r = await probeProvider('groq', SECRET, { serverKeys: {}, fetchImpl: f, env: {} as NodeJS.ProcessEnv });
    assert.equal(r.ok, false);
    assert.equal(r.kind, 'empty');
  });

  it('une seule requête par fournisseur configuré, résultat mis en cache', async () => {
    let calls = 0;
    const f = (async () => { calls++; return json(200, { choices: [{ message: { content: 'ok' } }] }); }) as unknown as typeof fetch;
    const deps = { serverKeys: { groq: SECRET }, fetchImpl: f, env: {} as NodeJS.ProcessEnv };
    const a = await probeAllProviders(deps);
    const b = await probeAllProviders(deps);
    assert.equal(calls, 1);
    assert.equal(a.cached, false);
    assert.equal(b.cached, true);
  });

  it('redactKeys masque les clés connues et les motifs usuels', () => {
    assert.ok(!redactKeys(`x ${SECRET} y`, [SECRET]).includes('SUPERSECRET'));
    assert.ok(!redactKeys('Bearer abcdefghijklmnop123', []).includes('abcdefghijklmnop'));
  });

  it('la route est réservée aux administrateurs', () => {
    const src = readFileSync('server/ai/routes.ts', 'utf8');
    const block = src.slice(src.indexOf("'/api/health/providers'"), src.indexOf("'/api/health/privacy'"));
    assert.match(block, /isServerAdminUser\(req\)/);
    assert.match(block, /403/);
  });
});
