/**
 * Routes du mini-agent (derrière la barrière d'API authentifiée et le limiteur de débit global) :
 *   POST /api/agent/runs                       lance une exécution (flux SSE)
 *   POST /api/agent/runs/:id/confirm           répond à une carte de confirmation
 *   POST /api/agent/runs/:id/client-result     résultat d'un outil exécuté dans le navigateur
 *   POST /api/agent/runs/:id/cancel            annule
 *   GET  /api/agent/runs                       historique de l'utilisateur vérifié uniquement
 *
 * L'identité vient UNIQUEMENT du jeton vérifié (jamais du corps). Clés : celles du Coffre de cet utilisateur.
 */
import { randomBytes } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import type { AiRouteDeps } from '../ai/routes';
import { resolveImageKeys } from '../ai/imageKeys';
import { resolveRequestAccountContext } from '../account/store';
import { redactDeep } from '../security/redact';
import { AgentAudit } from './audit';
import { PendingStore, type ClientResult, type ConfirmDecision } from './confirmations';
import { DEFAULT_RUN_LIMITS, DEFAULT_USER_QUOTA, UserLimiter, paidCapsFromEnv, type RunLimits, type UserQuota } from './limits';
import { createOrchestratorLlm, hasTextKey, mergeAgentTextKeys } from './llm';
import { runAgent } from './runner';
import { FREE_RANKING } from './strategy';
import { DEFAULT_TOOLS, buildRegistry, selectEnabled } from './tools';
import { browserAgentTools } from './tools/browser';
import type { BrowserManager } from '../browser/manager';
import { PUBLIC_API_TOOLS } from './tools/publicApis';
import { validateArgs } from './decide';
import type { AgentEvent, AgentLlm, AgentTool, EmittedEvent, ToolKeys } from './types';

export const MAX_GOAL_CHARS = 2000;
const ID_RE = /^[A-Za-z0-9_-]{8,80}$/;

export interface AgentContext {
  uid: string | null;
  apiKeys: Record<string, string>;
  settings: Record<string, unknown>;
}

export interface AgentRouteOptions {
  resolveContext?: (req: Request) => Promise<AgentContext>;
  llmFactory?: (ctx: { uid: string; apiKeys: Record<string, string>; settings: Record<string, unknown> }) => AgentLlm;
  tools?: AgentTool[];
  audit?: AgentAudit;
  limiter?: UserLimiter;
  /** Duo/trio selon la complexité. Par défaut actif avec le vrai orchestrateur, inactif avec un `llmFactory` injecté (sauf `true`). `AGENT_STRATEGY=off` le coupe. */
  strategy?: boolean;
  quota?: UserQuota;
  limits?: Partial<RunLimits>;
  fetchImpl?: typeof fetch;
  lookup?: (hostname: string) => Promise<string[]>;
  env?: NodeJS.ProcessEnv;
  /** Navigateur interne : si présent, les outils browser_* sont proposés au modèle. */
  browser?: BrowserManager;
}

export interface AgentRuntime {
  limiter: UserLimiter;
  audit: AgentAudit;
  confirmations: PendingStore<ConfirmDecision>;
  clientActions: PendingStore<ClientResult>;
  activeRuns: Map<string, { uid: string; ctrl: AbortController }>;
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function registerAgentRoutes(app: Express, aiDeps: AiRouteDeps, opts: AgentRouteOptions = {}): AgentRuntime {
  const env = opts.env ?? aiDeps.env ?? process.env;
  const limits: RunLimits = { ...DEFAULT_RUN_LIMITS, ...opts.limits };
  const registry = buildRegistry(opts.browser ? [...(opts.tools ?? DEFAULT_TOOLS), ...browserAgentTools(opts.browser, env)] : opts.tools);
  const audit = opts.audit ?? new AgentAudit();
  const limiter = opts.limiter ?? new UserLimiter(opts.quota ?? DEFAULT_USER_QUOTA);
  const confirmations = new PendingStore<ConfirmDecision>(limits.confirmTtlMs);
  const clientActions = new PendingStore<ClientResult>(limits.clientActionTtlMs);
  const activeRuns = new Map<string, { uid: string; ctrl: AbortController }>();
  const resolveContext = opts.resolveContext ?? ((req: Request) => resolveRequestAccountContext(req));

  const reject = (res: Response, status: number, code: string, error: string, extra: Record<string, unknown> = {}) => {
    if (typeof extra.retryAfterSec === 'number') res.setHeader('Retry-After', String(extra.retryAfterSec));
    return res.status(status).json({ ok: false, code, error, ...extra });
  };

  const requireUid = async (req: Request, res: Response): Promise<{ uid: string; ctx: AgentContext } | null> => {
    let ctx: AgentContext;
    try { ctx = await resolveContext(req); } catch {
      reject(res, 503, 'ACCOUNT_UNAVAILABLE', 'Compte indisponible : réessayez dans un instant.');
      return null;
    }
    if (!ctx.uid) {
      reject(res, 401, 'UNAUTHENTICATED', 'Connexion requise pour utiliser l’agent.');
      return null;
    }
    return { uid: ctx.uid, ctx };
  };

  // ---- Lancer une exécution (SSE) ----
  app.post('/api/agent/runs', async (req: Request, res: Response) => {
    const who = await requireUid(req, res);
    if (!who) return;
    const { uid, ctx } = who;

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const goal = str(body.goal, MAX_GOAL_CHARS + 1);
    if (goal.length < 3) return void reject(res, 400, 'BAD_REQUEST', 'Décrivez ce que l’agent doit faire (au moins quelques mots).');
    if (goal.length > MAX_GOAL_CHARS) return void reject(res, 400, 'BAD_REQUEST', `La demande dépasse ${MAX_GOAL_CHARS} caractères.`);
    const githubToken = typeof ctx.settings?.githubToken === 'string' ? ctx.settings.githubToken.trim() : '';
    // Sans connecteur GitHub, ses outils ne sont même pas proposés au modèle.
    const enabled = selectEnabled(registry, body.tools).filter((n) => githubToken || !n.startsWith('github_'));
    if (enabled.length === 0) return void reject(res, 400, 'BAD_REQUEST', 'Aucun outil valide demandé.');
    let maxSteps: number | undefined;
    if (body.maxSteps !== undefined) {
      if (typeof body.maxSteps !== 'number' || !Number.isInteger(body.maxSteps) || body.maxSteps < 1 || body.maxSteps > limits.hardMaxSteps) {
        return void reject(res, 400, 'BAD_REQUEST', `maxSteps doit être un entier entre 1 et ${limits.hardMaxSteps}.`);
      }
      maxSteps = body.maxSteps;
    }
    const optIn = body.options && typeof body.options === 'object' ? (body.options as Record<string, unknown>) : {};
    const options = { paidFallback: optIn.paidFallback === true, allowPublicImages: optIn.allowPublicImages === true };

    // Même modèle que /api/ai/run : coffre du compte + clés BYOK de la requête (jamais les clés serveur).
    const apiKeys = mergeAgentTextKeys(ctx.apiKeys, body.apiKeys);
    if (!hasTextKey(apiKeys)) {
      return void reject(res, 400, 'NO_KEYS', 'Aucune clé gratuite trouvée dans votre Coffre API (Gemini, OpenRouter, Groq, Mistral, Qwen ou Agnes). Ajoutez-en une pour utiliser l’agent.');
    }

    try {
      if (!limiter.isHydrated(uid)) limiter.seed(uid, await audit.usageOf(uid));
    } catch { limiter.seed(uid, { runStarts: [], toolCalls: [], paid: [] }); }
    const started = limiter.tryStart(uid);
    if (started.ok === false) {
      const slot = started as { code: 'ACTIVE_RUN' | 'HOURLY_CAP' | 'DAILY_CAP'; retryAfterSec: number };
      const msg = slot.code === 'ACTIVE_RUN'
        ? 'Une exécution de l’agent est déjà en cours pour votre compte.'
        : slot.code === 'HOURLY_CAP'
          ? 'Limite de lancements par heure atteinte.'
          : 'Limite quotidienne d’actions atteinte.';
      return void reject(res, slot.code === 'ACTIVE_RUN' ? 409 : 429, slot.code, msg, { retryAfterSec: slot.retryAfterSec });
    }

    const img = resolveImageKeys({ accountKeys: apiKeys, accountSettings: ctx.settings, body: {}, serverKeys: {}, isAdmin: false, env });
    const keys: ToolKeys = {
      agnesKey: img.agnesKey, geminiKey: img.geminiKey, cloudflareToken: img.cloudflareToken,
      cloudflareAccountId: img.cloudflareAccountId, openrouterKey: img.openrouterKey,
      githubToken: githubToken || undefined,
    };
    const knownSecrets = [...Object.values(apiKeys), keys.cloudflareToken, keys.githubToken].filter((v): v is string => typeof v === 'string' && v.length >= 8);
    const llm = opts.llmFactory
      ? opts.llmFactory({ uid, apiKeys, settings: ctx.settings })
      : createOrchestratorLlm({
          uid,
          apiKeys,
          deps: { quota: aiDeps.quota, fetchImpl: opts.fetchImpl ?? aiDeps.fetchImpl, timeoutMs: Math.min(aiDeps.timeoutMs || 30_000, 40_000), env, freeCatalog: aiDeps.freeCatalog, maxAttempts: 1 },
          cloudflareAccountId: keys.cloudflareAccountId,
        });

    const strategyOn = (opts.strategy ?? !opts.llmFactory) && String(env.AGENT_STRATEGY ?? '').toLowerCase() !== 'off';
    const has = (k: string) => typeof apiKeys[k] === 'string' && apiKeys[k].trim().length > 0;
    const strategy = strategyOn
      ? {
          available: FREE_RANKING.map((f) => f.provider).filter(has),
          paidKeys: { openrouter: has('openrouter'), deepseek: has('deepseek') },
          caps: paidCapsFromEnv(env),
          refine: !opts.llmFactory,
        }
      : undefined;

    const runId = `run_${randomBytes(12).toString('hex')}`;
    const ctrl = new AbortController();
    activeRuns.set(runId, { uid, ctrl });

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let closed = false;
    let seq = 0;
    const write = (chunk: string) => { if (!closed && !res.writableEnded) { res.write(chunk); (res as any).flush?.(); } };
    const emit = (e: AgentEvent) => {
      const ev: EmittedEvent = { ...e, seq: ++seq, ts: Date.now() } as EmittedEvent;
      write(`event: ${e.type}\ndata: ${JSON.stringify(redactDeep(ev, knownSecrets))}\n\n`);
    };
    const ping = setInterval(() => write(': ping\n\n'), 15_000);
    ping.unref?.();
    res.on('close', () => {
      closed = true;
      if (!res.writableEnded) ctrl.abort();
    });

    try {
      await runAgent(
        { runId, uid, goal, enabled, maxSteps, options },
        { llm, registry, limiter, audit, confirmations, clientActions, keys, knownSecrets, env, fetchImpl: opts.fetchImpl, lookup: opts.lookup, limits: opts.limits, strategy },
        emit,
        ctrl.signal,
      );
    } catch (err: any) {
      console.error('[agent] échec de l’exécution :', String(err?.message || err).slice(0, 200));
      emit({ type: 'error', code: 'INTERNAL', message: 'L’exécution a été interrompue par une erreur interne.' });
    } finally {
      clearInterval(ping);
      confirmations.cancelRun(runId);
      clientActions.cancelRun(runId);
      activeRuns.delete(runId);
      (started as { release: () => void }).release();
      if (!res.writableEnded) res.end();
    }
  });

  const ownedRun = (req: Request, res: Response, uid: string) => {
    const id = String(req.params.id || '');
    const run = ID_RE.test(id) ? activeRuns.get(id) : undefined;
    // Pas d'indice : une exécution d'un autre utilisateur est « introuvable ».
    if (!run || run.uid !== uid) { reject(res, 404, 'NOT_FOUND', 'Exécution introuvable ou terminée.'); return null; }
    return { id, run };
  };

  app.post('/api/agent/runs/:id/confirm', async (req: Request, res: Response) => {
    const who = await requireUid(req, res);
    if (!who) return;
    const owned = ownedRun(req, res, who.uid);
    if (!owned) return;
    const confirmId = String(req.body?.confirmId ?? '');
    if (!ID_RE.test(confirmId) || typeof req.body?.approve !== 'boolean') return void reject(res, 400, 'BAD_REQUEST', 'confirmId et approve (booléen) sont requis.');
    const code = confirmations.resolve(who.uid, owned.id, confirmId, { approve: req.body.approve });
    if (code === 'ok') return void res.json({ ok: true });
    if (code === 'expired') return void reject(res, 410, 'EXPIRED', 'Cette confirmation a expiré.');
    if (code === 'replay') return void reject(res, 409, 'ALREADY_ANSWERED', 'Cette confirmation a déjà reçu une réponse.');
    return void reject(res, 404, 'NOT_FOUND', 'Confirmation introuvable.');
  });

  app.post('/api/agent/runs/:id/client-result', async (req: Request, res: Response) => {
    const who = await requireUid(req, res);
    if (!who) return;
    const owned = ownedRun(req, res, who.uid);
    if (!owned) return;
    const b = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const actionId = String(b.actionId ?? '');
    if (!ID_RE.test(actionId) || typeof b.ok !== 'boolean') return void reject(res, 400, 'BAD_REQUEST', 'actionId et ok (booléen) sont requis.');
    const result: ClientResult = { ok: b.ok, summary: str(b.summary, 500), error: str(b.error, 500) || undefined };
    const code = clientActions.resolve(who.uid, owned.id, actionId, result);
    if (code === 'ok') return void res.json({ ok: true });
    if (code === 'expired') return void reject(res, 410, 'EXPIRED', 'Cette action a expiré.');
    if (code === 'replay') return void reject(res, 409, 'ALREADY_ANSWERED', 'Cette action a déjà reçu un résultat.');
    return void reject(res, 404, 'NOT_FOUND', 'Action introuvable.');
  });

  app.post('/api/agent/runs/:id/cancel', async (req: Request, res: Response) => {
    const who = await requireUid(req, res);
    if (!who) return;
    const owned = ownedRun(req, res, who.uid);
    if (!owned) return;
    owned.run.ctrl.abort();
    res.json({ ok: true });
  });

  // ---- API publiques gratuites en appel direct (atelier de site, UI) : mêmes outils, mêmes garde-fous ----
  app.get('/api/agent/public-tools', (_req: Request, res: Response) => {
    res.json({ ok: true, tools: PUBLIC_API_TOOLS.map((t) => ({ name: t.name, description: t.description, args: t.args })) });
  });
  app.post('/api/agent/public-tools/:name', async (req: Request, res: Response) => {
    const who = await requireUid(req, res);
    if (!who) return;
    const tool = PUBLIC_API_TOOLS.find((t) => t.name === req.params.name);
    if (!tool?.run) return void reject(res, 404, 'UNKNOWN_TOOL', 'Outil public inconnu.');
    const v = validateArgs(tool.args, (req.body as Record<string, unknown> | undefined)?.args);
    if (v.ok === false) return void reject(res, 400, 'BAD_REQUEST', (v as { error: string }).error);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), tool.timeoutMs);
    req.on('close', () => { if (!res.writableEnded) ctrl.abort(); });
    try {
      const out = await tool.run({
        uid: who.uid, signal: ctrl.signal, fetchImpl: opts.fetchImpl, lookup: opts.lookup, keys: {}, env,
        llm: (async () => { throw new Error('indisponible'); }) as AgentLlm,
        memory: { allowedUrls: new Set<string>(), sources: [] },
        options: { paidFallback: false, allowPublicImages: false }, confirm: async () => false, now: () => Date.now(),
      }, v.args);
      res.setHeader('Cache-Control', 'no-store');
      res.status(out.ok ? 200 : 502).json({ ok: out.ok, summary: out.summary, text: typeof out.data === 'string' ? out.data : JSON.stringify(out.data), ...(out.artifact?.kind === 'weather' ? { artifact: out.artifact } : {}) });
    } finally { clearTimeout(timer); }
  });

  app.get('/api/agent/runs', async (req: Request, res: Response) => {
    const who = await requireUid(req, res);
    if (!who) return;
    const runs = await audit.recentRuns(who.uid, 20);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, active: limiter.hasActiveRun(who.uid), runs });
  });

  return { limiter, audit, confirmations, clientActions, activeRuns };
}
