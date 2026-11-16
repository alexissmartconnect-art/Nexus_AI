/**
 * API du navigateur interne (Chromium) — derrière la barrière /api/* déjà authentifiée.
 *
 *   GET    /api/browser/status                 disponibilité du moteur (sans lancer Chromium)
 *   POST   /api/browser/sessions               démarre (ou réutilise) la session du compte
 *   GET    /api/browser/sessions/:id           état : instantané + capture + onglets
 *   POST   /api/browser/sessions/:id/navigate  adresse ou recherche tapée dans la barre
 *   POST   /api/browser/sessions/:id/act       clic, saisie, touche, défilement, onglets…
 *   GET    /api/browser/sessions               sessions actives du compte (reprise après rechargement)
 *   POST   /api/browser/sessions/:id/extract   extraction structurée (liens, tableaux, formulaires, titres)
 *   GET    /api/browser/sessions/:id/forms     description des formulaires de la page (jamais les valeurs)
 *   POST   /api/browser/sessions/:id/fill      remplissage assisté (n'envoie jamais le formulaire)
 *   DELETE /api/browser/sessions/:id/draft     efface le brouillon de formulaire
 *   GET    /api/browser/sessions/:id/submit-confirmation  envoi en attente de confirmation
 *   POST   /api/browser/sessions/:id/submit-confirmation  approbation ou abandon explicite
 *   POST   /api/browser/sessions/:id/task      mission autonome (flux SSE d'étapes réelles)
 *   DELETE /api/browser/sessions/:id           ferme la session
 *
 * L'identité vient du jeton vérifié (jamais du corps). Une session appartient à UN compte :
 * toute autre session est « introuvable » (aucun indice).
 */
import { randomBytes } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import type { AiRouteDeps } from '../ai/routes';
import { resolveRequestAccountContext } from '../account/store';
import { createOrchestratorLlm, hasTextKey, mergeAgentTextKeys } from '../agent/llm';
import type { AgentLlm } from '../agent/types';
import { BrowserUnavailableError } from './chromium';
import { BrowserManager } from './manager';
import { interpretAddress, resolveSearchEngine, type SearchEngine } from './policy';
import { isExtractionKind, type ExtractionKind } from './pageScript';
import { DEFAULT_TASK_STEPS, MAX_TASK_STEPS, runBrowserTask, type BrowserTaskEvent } from './task';
import { SubmitConfirmationRequired, parseBrowserAction, type BrowserState } from './session';
import type { HostLookup } from '../security/ssrf';

export interface BrowserContext {
  uid: string | null;
  apiKeys: Record<string, string>;
  settings: Record<string, unknown>;
}

export interface BrowserRouteOptions {
  manager?: BrowserManager;
  env?: NodeJS.ProcessEnv;
  lookup?: HostLookup;
  engine?: SearchEngine;
  resolveContext?: (req: Request) => Promise<BrowserContext>;
  llmFactory?: (input: { uid: string; apiKeys: Record<string, string>; settings: Record<string, unknown> }) => AgentLlm;
  maxTaskSteps?: number;
  /** Missions autonomes autorisées par heure et par compte. */
  tasksPerHour?: number;
  now?: () => number;
}

export interface BrowserRuntime {
  manager: BrowserManager;
  dispose(): Promise<void>;
}

const SESSION_ID_RE = /^[A-Za-z0-9_-]{6,80}$/;
const MAX_GOAL_CHARS = 1200;

const jsonError = (res: Response, status: number, code: string, error: string, extra: Record<string, unknown> = {}) =>
  res.status(status).json({ ok: false, code, error, ...extra });

/** Traduit une erreur du moteur en réponse HTTP honnête (jamais de fausse capture). */
export function browserErrorResponse(res: Response, err: unknown, fallbackStatus = 502): void {
  if (res.headersSent) return;
  if (err instanceof BrowserUnavailableError) {
    jsonError(res, 503, 'BROWSER_UNAVAILABLE', err.message, { hint: err.hint });
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  if (/Trop d’actions|Trop d'actions/.test(message)) {
    jsonError(res, 429, 'TOO_MANY_ACTIONS', message);
    return;
  }
  if (/introuvable|inconnu|fermée/.test(message)) {
    jsonError(res, 404, 'NOT_FOUND', message);
    return;
  }
  jsonError(res, fallbackStatus, 'BROWSER_ERROR', message.slice(0, 500));
}

function statePayload(state: BrowserState, recent: Array<{ at: number; summary: string }>) {
  return {
    ok: true,
    sessionId: state.sessionId,
    engine: state.engine,
    createdAt: state.createdAt,
    lastUsedAt: state.lastUsedAt,
    actions: state.actions,
    url: state.url,
    title: state.title,
    snapshot: state.snapshot,
    tabs: state.tabs,
    ...(state.screenshot ? { screenshot: state.screenshot } : {}),
    ...(state.screenshotError ? { screenshotError: state.screenshotError } : {}),
    ...(state.interrupted && state.interrupted.length ? { interrupted: state.interrupted } : {}),
    submits: state.submits ?? [],
    recentActions: recent,
  };
}

export function registerBrowserRoutes(app: Express, aiDeps: AiRouteDeps, opts: BrowserRouteOptions = {}): BrowserRuntime {
  const env = opts.env ?? (aiDeps && aiDeps.env) ?? process.env;
  const manager = opts.manager ?? new BrowserManager({ env, lookup: opts.lookup });
  const engineDefault = opts.engine ?? resolveSearchEngine(env.BROWSER_SEARCH_ENGINE);
  const resolveContext = opts.resolveContext ?? ((req: Request) => resolveRequestAccountContext(req));
  const maxTaskSteps = Math.max(1, Math.min(MAX_TASK_STEPS, Math.floor(opts.maxTaskSteps ?? DEFAULT_TASK_STEPS)));
  const tasksPerHour = Math.max(1, Math.floor(opts.tasksPerHour ?? 12));
  const now = opts.now ?? Date.now;
  const activeTasks = new Map<string, AbortController>();
  const taskMarks = new Map<string, number[]>();

  const requireUid = async (req: Request, res: Response): Promise<string | null> => {
    let ctx: BrowserContext;
    try {
      ctx = await resolveContext(req);
    } catch {
      jsonError(res, 503, 'ACCOUNT_UNAVAILABLE', 'Compte indisponible : réessayez dans un instant.');
      return null;
    }
    if (!ctx?.uid) {
      jsonError(res, 401, 'UNAUTHENTICATED', 'Connexion requise pour utiliser le navigateur interne.');
      return null;
    }
    return ctx.uid;
  };

  const ownedSession = (req: Request, res: Response, uid: string) => {
    const id = String(req.params.id || '');
    if (!SESSION_ID_RE.test(id)) { jsonError(res, 404, 'NOT_FOUND', 'Session de navigation introuvable.'); return null; }
    const session = manager.get(uid, id);
    if (!session) { jsonError(res, 404, 'NOT_FOUND', 'Session de navigation introuvable ou expirée.'); return null; }
    if (session.isClosed) { jsonError(res, 410, 'SESSION_CLOSED', 'La session du navigateur est fermée : redémarrez-la.'); return null; }
    return session;
  };

  /** Quota simple des missions : glisse sur une heure, par compte. */
  const takeTaskMark = (uid: string): boolean => {
    const t = now();
    const marks = (taskMarks.get(uid) ?? []).filter((at) => t - at < 3_600_000);
    if (marks.length >= tasksPerHour) return false;
    marks.push(t);
    taskMarks.set(uid, marks);
    return true;
  };

  // ---- Disponibilité du moteur (aucun lancement) ----
  app.get('/api/browser/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...manager.status(), searchEngine: engineDefault, maxTaskSteps });
  });

  // ---- Démarrer / réutiliser la session du compte ----
  app.post('/api/browser/sessions', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    try {
      const session = await manager.create(uid);
      const state = await session.state({ screenshot: false });
      res.setHeader('Cache-Control', 'no-store');
      res.json(statePayload(state, session.recentActions()));
    } catch (err) {
      browserErrorResponse(res, err, 503);
    }
  });

  // ---- Sessions actives du compte (permet de reprendre après un rechargement de page) ----
  app.get('/api/browser/sessions', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    res.setHeader('Cache-Control', 'no-store');
    const sessions = manager.list(uid).map((session) => ({ ...session.info(), closed: session.isClosed }));
    res.json({ ok: true, ...manager.status(), sessions });
  });

  // ---- État courant (instantané + capture) ----
  app.get('/api/browser/sessions/:id', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const session = ownedSession(req, res, uid);
    if (!session) return;
    try {
      const withShot = String(req.query.shot ?? '1') !== '0';
      const state = await session.state({ screenshot: withShot });
      res.setHeader('Cache-Control', 'no-store');
      res.json(statePayload(state, session.recentActions()));
    } catch (err) {
      browserErrorResponse(res, err);
    }
  });

  // ---- Barre d'adresse : site ou recherche exécutée dans Chromium ----
  app.post('/api/browser/sessions/:id/navigate', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const session = ownedSession(req, res, uid);
    if (!session) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const target = interpretAddress(body.address ?? body.url, resolveSearchEngine(body.engine ?? engineDefault));
    if (target.ok === false) return void jsonError(res, target.status, 'BAD_ADDRESS', target.error);
    try {
      await session.navigate(target.url);
      const state = await session.state();
      res.json({ ...statePayload(state, session.recentActions()), kind: target.kind, ...(target.kind === 'search' ? { query: target.query } : {}) });
    } catch (err) {
      browserErrorResponse(res, err);
    }
  });

  // ---- Une action réelle dans la page ----
  app.post('/api/browser/sessions/:id/act', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const session = ownedSession(req, res, uid);
    if (!session) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const parsed = parseBrowserAction(body.action);
    if (parsed.ok === false) return void jsonError(res, 400, 'BAD_ACTION', parsed.error);
    try {
      const outcome = await session.act(parsed.action);
      res.json({ ...statePayload(outcome.state, session.recentActions()), summary: outcome.summary });
    } catch (err) {
      if (err instanceof SubmitConfirmationRequired) {
        return void jsonError(res, 409, 'SUBMIT_CONFIRMATION_REQUIRED', err.message, { pending: session.pendingSubmit() });
      }
      browserErrorResponse(res, err, 400);
    }
  });

  // ---- Formulaires de la page : structure seulement, jamais les valeurs saisies ----
  app.get('/api/browser/sessions/:id/forms', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const session = ownedSession(req, res, uid);
    if (!session) return;
    try {
      const survey = await session.surveyForms();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, survey, draft: session.draftEntries(), pending: session.pendingSubmit() });
    } catch (err) {
      browserErrorResponse(res, err, 400);
    }
  });

  // ---- Remplissage assisté : remplit les champs, n'envoie rien ----
  app.post('/api/browser/sessions/:id/fill', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const session = ownedSession(req, res, uid);
    if (!session) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawValues = body.values && typeof body.values === 'object' && !Array.isArray(body.values)
      ? (body.values as Record<string, unknown>)
      : null;
    if (!rawValues || Object.keys(rawValues).length === 0) {
      return void jsonError(res, 400, 'BAD_VALUES', 'Fournissez au moins une valeur : { "values": { "email": "…" } }.');
    }
    if (Object.keys(rawValues).length > 40) {
      return void jsonError(res, 400, 'BAD_VALUES', 'Trop de valeurs en une seule fois (40 maximum).');
    }
    const formIndex = typeof body.formIndex === 'number' && Number.isFinite(body.formIndex)
      ? Math.max(0, Math.min(9, Math.trunc(body.formIndex)))
      : undefined;
    try {
      const outcome = await session.fillForm(rawValues, { ...(formIndex === undefined ? {} : { formIndex }), dryRun: body.dryRun === true });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        summary: outcome.summary,
        applied: outcome.applied,
        failures: outcome.failures,
        plan: {
          assignments: outcome.plan.assignments.map((assignment) => ({
            ref: assignment.field.ref,
            label: assignment.field.label || assignment.field.name || `champ ${assignment.field.ref}`,
            action: assignment.action,
            value: assignment.applied,
          })),
          skipped: outcome.plan.skipped,
          unmatchedKeys: outcome.plan.unmatchedKeys,
        },
        survey: outcome.survey,
        draft: outcome.draft,
      });
    } catch (err) {
      browserErrorResponse(res, err, 400);
    }
  });

  // ---- Brouillon de formulaire : effacement explicite par l'utilisateur ----
  app.delete('/api/browser/sessions/:id/draft', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const session = ownedSession(req, res, uid);
    if (!session) return;
    session.clearDraft();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, cleared: true, draft: session.draftEntries() });
  });

  // ---- Envoi : lecture de la confirmation en attente ----
  app.get('/api/browser/sessions/:id/submit-confirmation', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const session = ownedSession(req, res, uid);
    if (!session) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, pending: session.pendingSubmit() });
  });

  // ---- Envoi : approbation ou abandon explicite de l'utilisateur ----
  app.post('/api/browser/sessions/:id/submit-confirmation', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const session = ownedSession(req, res, uid);
    if (!session) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const decision = String(body.decision || '').toLowerCase();
    const id = typeof body.id === 'string' ? body.id.slice(0, 80) : '';
    if (decision === 'cancel') {
      const cancelled = session.cancelSubmit(id || undefined);
      return void res.json({ ok: true, cancelled, pending: null });
    }
    if (decision !== 'approve') {
      return void jsonError(res, 400, 'BAD_DECISION', 'Décision attendue : « approve » ou « cancel ».');
    }
    if (!id) return void jsonError(res, 400, 'BAD_DECISION', 'Identifiant de confirmation requis.');
    try {
      const outcome = await session.confirmSubmit(id);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ...statePayload(outcome.state, session.recentActions()), summary: outcome.summary, confirmed: true, pending: null });
    } catch (err) {
      if (err instanceof SubmitConfirmationRequired) {
        return void jsonError(res, 409, 'SUBMIT_CONFIRMATION_REQUIRED', err.message, { pending: session.pendingSubmit() });
      }
      const message = err instanceof Error ? err.message : String(err);
      if (/Confirmation|Aucune action en attente/.test(message)) {
        return void jsonError(res, 400, 'BAD_CONFIRMATION', message);
      }
      browserErrorResponse(res, err, 400);
    }
  });

  // ---- Extraction structurée de la page courante ----
  app.post('/api/browser/sessions/:id/extract', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const session = ownedSession(req, res, uid);
    if (!session) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const kind = body.kind;
    if (!isExtractionKind(kind)) {
      return void jsonError(res, 400, 'BAD_EXTRACTION', 'Type d’extraction attendu : text, links, tables, forms ou headings.');
    }
    const limit = typeof body.limit === 'number' && Number.isFinite(body.limit)
      ? Math.max(1, Math.min(200, Math.trunc(body.limit)))
      : 50;
    try {
      const extraction = await session.extract(kind as ExtractionKind, limit);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, extraction });
    } catch (err) {
      browserErrorResponse(res, err, 400);
    }
  });

  // ---- Mission autonome dans le navigateur (SSE) ----
  app.post('/api/browser/sessions/:id/task', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const session = ownedSession(req, res, uid);
    if (!session) return;

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const goal = typeof body.goal === 'string' ? body.goal.trim().slice(0, MAX_GOAL_CHARS) : '';
    if (goal.length < 5) return void jsonError(res, 400, 'BAD_REQUEST', 'Décrivez la mission à accomplir (au moins quelques mots).');
    if (activeTasks.has(session.id)) return void jsonError(res, 409, 'TASK_ACTIVE', 'Une mission est déjà en cours dans cette session.');
    if (!takeTaskMark(uid)) return void jsonError(res, 429, 'TASK_QUOTA', 'Trop de missions lancées cette heure : réessayez plus tard.');

    let apiKeys: Record<string, string> = {};
    let settings: Record<string, unknown> = {};
    try {
      const ctx = await resolveContext(req);
      apiKeys = mergeAgentTextKeys(ctx.apiKeys, body.apiKeys);
      settings = ctx.settings || {};
    } catch {
      return void jsonError(res, 503, 'ACCOUNT_UNAVAILABLE', 'Compte indisponible : réessayez dans un instant.');
    }
    if (!hasTextKey(apiKeys) && !opts.llmFactory) {
      return void jsonError(res, 400, 'NO_KEYS', 'Aucune clé de modèle texte dans votre Coffre API : ajoutez-en une pour lancer une mission autonome.');
    }

    const llm = opts.llmFactory
      ? opts.llmFactory({ uid, apiKeys, settings })
      : createOrchestratorLlm({
          uid,
          apiKeys,
          deps: {
            quota: aiDeps.quota,
            fetchImpl: aiDeps.fetchImpl,
            timeoutMs: Math.min(aiDeps.timeoutMs || 30_000, 40_000),
            env,
            freeCatalog: aiDeps.freeCatalog,
            maxAttempts: 1,
          },
        });

    const requestedSteps = typeof body.maxSteps === 'number' && Number.isFinite(body.maxSteps)
      ? Math.max(1, Math.min(maxTaskSteps, Math.trunc(body.maxSteps)))
      : maxTaskSteps;

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const ctrl = new AbortController();
    activeTasks.set(session.id, ctrl);
    let closed = false;
    const write = (chunk: string) => { if (!closed && !res.writableEnded) { res.write(chunk); (res as unknown as { flush?: () => void }).flush?.(); } };
    const emit = (event: BrowserTaskEvent) => {
      write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    };
    const ping = setInterval(() => write(': ping\n\n'), 15_000);
    ping.unref?.();
    res.on('close', () => {
      closed = true;
      if (!res.writableEnded) ctrl.abort();
    });

    try {
      await runBrowserTask({
        goal,
        maxSteps: requestedSteps,
        engine: resolveSearchEngine(body.engine ?? engineDefault),
        session,
        llm,
        signal: ctrl.signal,
        emit,
        now,
      });
    } catch (err: any) {
      emit({ type: 'final', status: 'error', summary: String(err?.message || err).slice(0, 300), steps: 0 });
    } finally {
      clearInterval(ping);
      activeTasks.delete(session.id);
      if (!res.writableEnded) res.end();
    }
  });

  // ---- Fermer la session ----
  app.delete('/api/browser/sessions/:id', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const session = ownedSession(req, res, uid);
    if (!session) return;
    const ctrl = activeTasks.get(session.id);
    if (ctrl) ctrl.abort();
    activeTasks.delete(session.id);
    await manager.closeSession(uid, session.id);
    res.json({ ok: true, closed: session.id });
  });

  return {
    manager,
    dispose: () => manager.disposeAll(),
  };
}

/** Identifiant aléatoire utilitaire (ré-export pour les tests/tools). */
export const newBrowserId = () => `br_${randomBytes(9).toString('hex')}`;
