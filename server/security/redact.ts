import type { NextFunction, Request, Response } from 'express';
import { isProductionMode } from '../runtime/mode';

const MASK = '[secret masqué]';

const SECRET_PATTERNS: RegExp[] = [
  /\bsk-or-v1-[A-Za-z0-9]{16,}/g,
  /\bsk-ant-[A-Za-z0-9_-]{16,}/g,
  /\bsk-[A-Za-z0-9_-]{20,}/g,
  /\bgsk_[A-Za-z0-9]{20,}/g,
  /\bxai-[A-Za-z0-9]{20,}/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\bAQ\.[A-Za-z0-9_-]{20,}/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bhf_[A-Za-z0-9]{20,}/g,
  /\bxox[baprs]-[A-Za-z0-9-]{16,}/g,
  /\bglpat-[A-Za-z0-9_-]{16,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, // JWT / Firebase ID token
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  /\bapi key provided:?\s*[^\s.,;]+/gi, // fournisseur qui recopie un morceau de la clé refusée (IFM, OpenAI)
];
const QUERY_SECRET_RE = /([?&](?:key|api[_-]?key|apikey|token|access_token|id_token)=)[^&\s"'<>]+/gi;

/** Masque les formes connues de clés/jetons dans un texte (messages d'erreur, journaux). */
export function redactSecrets(text: string, knownSecrets: readonly string[] = []): string {
  let out = text;
  for (const s of knownSecrets) {
    if (s && s.length >= 8 && out.includes(s)) out = out.split(s).join(MASK);
  }
  for (const re of SECRET_PATTERNS) out = out.replace(re, MASK);
  return out.replace(QUERY_SECRET_RE, `$1${MASK}`);
}

const INTERNAL_PATH_RE = /(?:[A-Za-z]:\\[^\s"'<>)]+|\/(?:home|app|workspace|srv|var|usr|opt|root|tmp|build|node_modules)\/[^\s"'<>)]+)/g;
const STACK_LINE_RE = /^\s*at\s.+$/gm;
const STACK_KEYS = new Set(['stack', 'stacktrace', 'trace', 'traceback']);

/** Production : retire stacks et chemins du serveur d'un corps d'erreur (aucun détail d'implémentation côté navigateur). */
export function scrubInternals<T>(value: T, depth = 0): T {
  if (depth > 8) return value;
  if (typeof value === 'string') return value.replace(STACK_LINE_RE, '').replace(INTERNAL_PATH_RE, '[chemin masqué]').trim() as unknown as T;
  if (Array.isArray(value)) return value.map((v) => scrubInternals(v, depth + 1)) as unknown as T;
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (STACK_KEYS.has(k.toLowerCase())) continue;
      out[k] = scrubInternals(v, depth + 1);
    }
    return out as T;
  }
  return value;
}

export function redactDeep<T>(value: T, knownSecrets: readonly string[] = [], depth = 0): T {
  if (depth > 8) return value;
  if (typeof value === 'string') return redactSecrets(value, knownSecrets) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, knownSecrets, depth + 1)) as unknown as T;
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = redactDeep(v, knownSecrets, depth + 1);
    return out as T;
  }
  return value;
}

/**
 * Les réponses d'erreur (>= 400) peuvent citer la clé de l'utilisateur renvoyée par le fournisseur
 * (« Incorrect API key provided: sk-… »). Tout texte d'une erreur JSON est masqué avant l'envoi.
 */
export function createErrorResponseRedactor(env: NodeJS.ProcessEnv = process.env) {
  return (req: Request, res: Response, next: NextFunction) => {
    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode >= 400) {
        const own: string[] = [];
        for (const h of ['authorization', 'x-api-key', 'x-gemini-api-key', 'x-openrouter-key']) {
          const v = req.headers[h];
          if (typeof v === 'string') own.push(v.replace(/^Bearer\s+/i, ''));
        }
        const redacted = redactDeep(body, own);
        return originalJson(isProductionMode(env) ? scrubInternals(redacted) : redacted);
      }
      return originalJson(body);
    }) as Response['json'];
    next();
  };
}

let consolePatched = false;

/** Journaux serveur : aucune clé ni jeton ne doit atterrir dans un fichier de log (PM2, Hostinger…). */
export function installLogRedaction(target: Pick<Console, 'log' | 'info' | 'warn' | 'error'> = console): void {
  if (consolePatched && target === console) return;
  if (target === console) consolePatched = true;
  for (const method of ['log', 'info', 'warn', 'error'] as const) {
    const original = target[method].bind(target);
    target[method] = (...args: unknown[]) => {
      original(
        ...args.map((a) => {
          if (typeof a === 'string') return redactSecrets(a);
          if (a instanceof Error) {
            try {
              a.message = redactSecrets(a.message);
              if (a.stack) a.stack = redactSecrets(a.stack);
            } catch { /* propriété non modifiable */ }
            return a;
          }
          if (a && typeof a === 'object') {
            try {
              return redactDeep(a);
            } catch {
              return a;
            }
          }
          return a;
        }),
      );
    };
  }
}
