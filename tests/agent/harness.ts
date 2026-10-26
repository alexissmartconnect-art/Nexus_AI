/** Outils communs aux tests du mini-agent : modèle scripté, serveur HTTP de test, lecteur SSE. Aucun réseau externe. */
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AgentAudit } from '../../server/agent/audit';
import { PendingStore, type ClientResult, type ConfirmDecision } from '../../server/agent/confirmations';
import { UserLimiter } from '../../server/agent/limits';
import { registerAgentRoutes, type AgentRouteOptions } from '../../server/agent/routes';
import type { RunnerDeps } from '../../server/agent/runner';
import { buildRegistry } from '../../server/agent/tools';
import type { AgentEvent, AgentLlm, AgentTool, LlmRequest } from '../../server/agent/types';

export const KEY_A = 'AIzaSyA-test-key-for-user-a-0123456789';
export const KEY_B = 'AIzaSyB-test-key-for-user-b-9876543210';

export const tmpDir = (p = 'nexus-agent-') => fs.mkdtempSync(path.join(os.tmpdir(), p));

export const decision = (tool: string, args: Record<string, unknown>, thought = 'ok') => JSON.stringify({ thought, action: { tool, args } });
export const final = (text: string) => JSON.stringify({ final: text });

/** Modèle scripté : renvoie les réponses dans l'ordre (la dernière est répétée). Conserve les requêtes reçues. */
export function scriptedLlm(script: Array<string | ((req: LlmRequest) => string)>, tier: 'free' | 'paid' = 'free') {
  const calls: LlmRequest[] = [];
  const llm: AgentLlm = async (req) => {
    calls.push(req);
    const item = script[Math.min(calls.length - 1, script.length - 1)];
    const text = typeof item === 'function' ? item(req) : item;
    return { text, provider: 'mock', model: `m${calls.length}`, tier };
  };
  return { llm, calls };
}

/** Outil serveur de test : renvoie un texte fixe et compte ses appels. */
export function fakeTool(name: string, run?: AgentTool['run'], extra: Partial<AgentTool> = {}): AgentTool & { calls: Array<Record<string, unknown>> } {
  const calls: Array<Record<string, unknown>> = [];
  return {
    name,
    description: `outil de test ${name}`,
    args: { n: { type: 'number', integer: true, min: 0, max: 1000, description: 'n' }, text: { type: 'string', max: 300, description: 't' } },
    kind: 'server',
    confirm: 'never',
    timeoutMs: 5000,
    label: (a) => ({ label: `${name} ${JSON.stringify(a)}`.slice(0, 120), spoken: `Je lance ${name}.` }),
    run: async (ctx, args) => {
      calls.push(args);
      return run ? run(ctx, args) : { ok: true, summary: `${name} fait`, data: `résultat de ${name}` };
    },
    calls,
    ...extra,
  };
}

export function makeRunnerDeps(over: Partial<RunnerDeps> & { tools?: AgentTool[]; auditDir?: string } = {}): RunnerDeps & { audit: AgentAudit } {
  const audit = over.audit ?? new AgentAudit({ dir: over.auditDir ?? tmpDir(), secret: () => 'secret-de-test' });
  return {
    llm: over.llm ?? scriptedLlm([final('ok')]).llm,
    registry: over.registry ?? buildRegistry(over.tools),
    limiter: over.limiter ?? new UserLimiter(),
    audit,
    confirmations: over.confirmations ?? new PendingStore<ConfirmDecision>(60_000),
    clientActions: over.clientActions ?? new PendingStore<ClientResult>(60_000),
    keys: over.keys ?? {},
    knownSecrets: over.knownSecrets ?? [],
    env: over.env ?? ({} as NodeJS.ProcessEnv),
    fetchImpl: over.fetchImpl,
    lookup: over.lookup ?? (async () => ['93.184.216.34']),
    limits: over.limits,
    now: over.now,
  };
}

export async function run(deps: RunnerDeps, goal: string, enabled: string[], more: { maxSteps?: number; options?: { paidFallback?: boolean; allowPublicImages?: boolean }; signal?: AbortSignal; uid?: string; runId?: string; onEvent?: (e: AgentEvent) => void } = {}) {
  const { runAgent } = await import('../../server/agent/runner');
  const events: AgentEvent[] = [];
  const ctrl = new AbortController();
  const result = await runAgent(
    { runId: more.runId ?? 'run_test_000001', uid: more.uid ?? 'uid-A', goal, enabled, maxSteps: more.maxSteps, options: more.options },
    deps,
    (e) => { events.push(e); more.onEvent?.(e); },
    more.signal ?? ctrl.signal,
  );
  return { result, events };
}

// ---------- Serveur HTTP de test ----------

export interface TestServer {
  base: string;
  close: () => Promise<void>;
  runtime: ReturnType<typeof registerAgentRoutes>;
  auditDir: string;
}

export async function startAgentServer(opts: Partial<AgentRouteOptions> & { users?: Record<string, { uid: string; keys?: Record<string, string> }> } = {}): Promise<TestServer> {
  const auditDir = tmpDir();
  const users = opts.users ?? {
    A: { uid: 'uid-A', keys: { gemini: KEY_A } },
    B: { uid: 'uid-B', keys: { gemini: KEY_B } },
    NOKEY: { uid: 'uid-N', keys: {} },
  };
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  const runtime = registerAgentRoutes(app, {} as never, {
    env: {} as NodeJS.ProcessEnv,
    audit: new AgentAudit({ dir: auditDir, secret: () => 'secret-de-test' }),
    lookup: async () => ['93.184.216.34'],
    resolveContext: async (req) => {
      const u = users[String(req.headers['x-test-user'] ?? '')];
      return u ? { uid: u.uid, apiKeys: u.keys ?? {}, settings: {} } : { uid: null, apiKeys: {}, settings: {} };
    },
    ...opts,
  });
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, runtime, auditDir, close: () => new Promise<void>((r) => { server.closeAllConnections?.(); server.close(() => r()); }) };
}

export const api = (base: string, user: string | null, p: string, init: { method?: string; body?: unknown } = {}) =>
  fetch(base + p, {
    method: init.method ?? 'POST',
    headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': user } : {}) },
    body: init.method === 'GET' ? undefined : JSON.stringify(init.body ?? {}),
  });

/** Parse un flux SSE ; collecte les événements et permet d'attendre l'un d'eux. */
export async function openRun(base: string, user: string, body: unknown) {
  const ctrl = new AbortController();
  const res = await fetch(`${base}/api/agent/runs`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-user': user }, body: JSON.stringify(body), signal: ctrl.signal });
  const events: Array<AgentEvent & { seq: number; ts: number }> = [];
  const waiters: Array<{ type: string; resolve: (e: any) => void }> = [];
  let raw = '';
  const finished = (async () => {
    if (!res.body || !String(res.headers.get('content-type')).includes('text/event-stream')) return;
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = dec.decode(value, { stream: true });
        raw += chunk;
        buf += chunk;
        let i: number;
        while ((i = buf.indexOf('\n\n')) !== -1) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const data = block.split('\n').find((l) => l.startsWith('data: '));
          if (!data) continue;
          const ev = JSON.parse(data.slice(6));
          events.push(ev);
          for (const w of waiters.filter((x) => x.type === ev.type)) { w.resolve(ev); waiters.splice(waiters.indexOf(w), 1); }
        }
      }
    } catch { /* annulé */ }
  })();
  const waitFor = <T = any>(type: string, timeoutMs = 5000): Promise<T> => {
    const hit = events.find((e) => e.type === type);
    if (hit) return Promise.resolve(hit as T);
    return new Promise<T>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`événement « ${type} » non reçu`)), timeoutMs);
      waiters.push({ type, resolve: (e) => { clearTimeout(t); resolve(e); } });
    });
  };
  return { res, status: res.status, events, waitFor, finished, abort: () => ctrl.abort(), raw: () => raw };
}
