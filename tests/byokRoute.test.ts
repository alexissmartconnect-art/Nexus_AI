/**
 * Régression « mes API ne sont plus prises en compte » (PR #30) au niveau de la ROUTE /api/ai/run, clés FACTICES, fetch injecté :
 *  - un modèle payant choisi explicitement avec la clé perso part SANS 402, plafonds à 0 ;
 *  - le palier payant AUTOMATIQUE reste refusé, avec un vrai 402 JSON même en SSE (le client peut alors demander l'accord).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { registerAiRoutes } from '../server/ai/routes';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CostGuard } from '../server/cost/costGuard';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const OK = (model: string) => ({ model, choices: [{ message: { content: 'réponse-ok' } }], usage: { prompt_tokens: 3, completion_tokens: 3, total_tokens: 6 } });

async function withApp(handler: (url: string, body: any) => Response, run: (base: string, calls: string[]) => Promise<void>) {
  const calls: string[] = [];
  const fetchImpl = (async (url: any, init: any) => {
    let body: any; try { body = init?.body ? JSON.parse(String(init.body)) : undefined; } catch { body = undefined; }
    calls.push(`${url} ${body?.model ?? ''}`);
    return handler(String(url), body);
  }) as unknown as typeof fetch;
  const app = express();
  app.use(express.json());
  const deps: any = { quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }), fetchImpl, timeoutMs: 5000, serverKeys: {}, env: { AI_ZDR_MODE: 'client' } };
  registerAiRoutes(app, deps);
  const server = await new Promise<import('node:http').Server>((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  try { await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls); }
  finally { await new Promise<void>((r) => server.close(() => r())); }
}

const post = (base: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/ai/run`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

describe('/api/ai/run : clé personnelle choisie explicitement', () => {
  it('OpenRouter + modèle payant + clé perso factice : HTTP 200, texte reçu, aucun 402', async () => {
    await withApp((_u, b) => json(200, OK(b?.model)), async (base, calls) => {
      const res = await post(base, { provider: 'openrouter', model: 'moonshotai/kimi-k2.5', zeroRetention: false, messages: [{ role: 'user', content: 'Bonjour' }], apiKeys: { openrouter: 'sk-or-factice-123456789' } });
      assert.equal(res.status, 200);
      const data: any = await res.json();
      assert.equal(data.text, 'réponse-ok');
      assert.equal(calls.length, 1);
    });
  });

  it('OpenAI payant + clé perso factice, en SSE : le flux contient le texte, pas d’erreur', async () => {
    await withApp((_u, b) => json(200, OK(b?.model)), async (base) => {
      const res = await post(base, { provider: 'openai', model: 'gpt-4o-mini', zeroRetention: false, stream: true, messages: [{ role: 'user', content: 'Bonjour' }], apiKeys: { openai: 'sk-factice-123456789' } }, { accept: 'text/event-stream' });
      const txt = await res.text();
      assert.equal(res.status, 200);
      assert.match(txt, /réponse-ok/);
      assert.doesNotMatch(txt, /"error"/);
    });
  });

  it('palier payant AUTOMATIQUE (aucun fournisseur choisi) : vrai 402 JSON, même quand le client demande du SSE', async () => {
    await withApp((url, b) => (/free|:free/.test(`${url} ${b?.model ?? ''}`) ? json(429, { error: 'quota' }) : json(200, OK(b?.model))), async (base, calls) => {
      const res = await post(base, { strategy: 'BALANCED', zeroRetention: false, stream: true, messages: [{ role: 'user', content: 'Bonjour' }], apiKeys: { openrouter: 'sk-or-factice-123456789' } }, { accept: 'text/event-stream' });
      assert.equal(res.status, 402);
      assert.match(String(res.headers.get('content-type')), /json/);
      const data: any = await res.json();
      assert.equal(data.code, 'PAID_CONFIRMATION_REQUIRED');
      assert.ok(data.paid);
      assert.ok(!calls.some((c) => /gpt-4o-mini/.test(c)), 'aucun appel payant');
    });
  });
});
