import type { ErrorRequestHandler, RequestHandler } from 'express';
import { isProductionMode } from './mode';
import { safeErrorMessage } from '../security/publicError';

/** 404 JSON pour toute route /api/* inconnue (sinon le fallback SPA renverrait du HTML avec un 200). */
export const apiNotFoundHandler: RequestHandler = (req, res, next) => {
  if (!req.path.toLowerCase().startsWith('/api/') && req.path.toLowerCase() !== '/api') return next();
  res.status(404).json({ ok: false, error: `Route API introuvable : ${req.method} ${req.path}`, code: 'API_NOT_FOUND' });
};

function statusOf(err: any): number {
  const s = Number(err?.status ?? err?.statusCode);
  if (Number.isInteger(s) && s >= 400 && s <= 599) return s;
  return 500;
}

/**
 * Gestionnaire d'erreurs Express global : aucune exception ne doit fuiter en page HTML Express
 * ni laisser une requête pendante. Le vrai message est renvoyé (jamais la stack), avec le bon statut HTTP.
 */
export const globalErrorHandler: ErrorRequestHandler = (err, req, res, next) => {
  const status = statusOf(err);
  const message =
    status === 413 ? 'Requête trop volumineuse.' :
    err?.type === 'entity.parse.failed' ? 'Corps de requête JSON invalide.' :
    // Production : un 5xx ne renvoie jamais le message brut (chemins, SDK, requêtes) ; il reste dans le journal.
    status >= 500 && isProductionMode() ? 'Erreur interne du serveur.' :
    // 4xx : seuls les messages rédigés pour l'utilisateur passent ; une exception interne est remplacée.
    status >= 500 ? safeErrorMessage(err, 'Erreur interne du serveur.') : safeErrorMessage(err, 'Requête invalide.');

  console.error(`[Erreur ${status}] ${req.method} ${req.path}:`, err instanceof Error ? err.stack || err.message : err);

  if (res.headersSent) {
    // Réponse (souvent SSE) déjà commencée : on ne peut plus changer le statut, on ferme proprement.
    try { res.end(); } catch { /* socket déjà fermé */ }
    return;
  }
  res.status(status).json({ ok: false, error: message, code: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR' });
};

export interface ProcessHandlerDeps {
  proc?: Pick<NodeJS.Process, 'on' | 'exit'>;
  log?: (...args: unknown[]) => void;
  env?: NodeJS.ProcessEnv;
  /** Appelé avant la sortie (fermeture du serveur HTTP). */
  onFatal?: () => void;
  exitDelayMs?: number;
}

/**
 * - unhandledRejection : journalisé avec la cause, le processus continue (une promesse oubliée ne doit pas tuer le service).
 * - uncaughtException : l'état du processus est indéterminé → arrêt propre puis sortie code 1 (le superviseur redémarre).
 *   NEXUS_KEEP_ALIVE_ON_UNCAUGHT=1 conserve l'ancien comportement (journaliser et continuer).
 */
export function installProcessHandlers(deps: ProcessHandlerDeps = {}): void {
  const proc = deps.proc ?? process;
  const log = deps.log ?? ((...a: unknown[]) => console.error(...a));
  const env = deps.env ?? process.env;
  proc.on('unhandledRejection', (reason) => {
    log('[Rejet non géré]', reason instanceof Error ? reason.stack || reason.message : reason);
  });
  proc.on('uncaughtException', (error) => {
    log('[Exception non interceptée]', error instanceof Error ? error.stack || error.message : error);
    if (env.NEXUS_KEEP_ALIVE_ON_UNCAUGHT === '1') return;
    try { deps.onFatal?.(); } catch { /* on sort quand même */ }
    const t = setTimeout(() => proc.exit(1), deps.exitDelayMs ?? 5000);
    t.unref?.();
    if ((deps.exitDelayMs ?? 5000) === 0) proc.exit(1);
  });
}
