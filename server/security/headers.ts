import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { isProductionMode } from '../runtime/mode.ts';

function parseList(raw: string | undefined): string[] {
  return (raw || '').split(',').map((s) => s.trim()).filter(Boolean);
}

/**
 * En-têtes de sécurité. La CSP impose frame-ancestors, base-uri, object-src et form-action. Le script-src n'est
 * volontairement pas restreint : Vite/Firebase injectent des scripts et l'application charge des CDN ; les aperçus HTML
 * générés sont, eux, isolés par un iframe sandbox SANS allow-same-origin (voir src/lib/previewSandbox.ts).
 * On impose en outre l'anti-clickjacking, HSTS, le non-sniffing et la limitation des API navigateur.
 *  - ALLOWED_FRAME_ANCESTORS : origines autorisées à intégrer l'app dans une iframe (ex. AI Studio). Défaut : 'self'.
 */
export function createSecurityHeadersMiddleware(env: NodeJS.ProcessEnv = process.env): RequestHandler {
  const ancestors = parseList(env.ALLOWED_FRAME_ANCESTORS);
  const frameAncestors = ["'self'", ...ancestors].join(' ');
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(self), geolocation=(), payment=(), usb=()');
    res.setHeader('Content-Security-Policy', `frame-ancestors ${frameAncestors}; base-uri 'self'; object-src 'none'; form-action 'self'`);
    if (ancestors.length === 0) res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    // Popup de connexion Google (Firebase) : « same-origin » seul casserait window.opener.
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    if (isProductionMode(env) && (req.secure || req.headers['x-forwarded-proto'] === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    }
    if (req.path.toLowerCase().startsWith('/api/')) {
      // Réponses personnelles : jamais mises en cache par un proxy / CDN partagé.
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Vary', 'Origin');
    }
    next();
  };
}

/**
 * CORS fermé par défaut : l'API n'est destinée qu'à l'application servie par le même hôte.
 * Une requête /api/* portant un en-tête Origin d'un autre site est refusée (403), sauf si l'origine
 * figure dans ALLOWED_ORIGINS (liste séparée par des virgules). Pas de « * », pas de cookies.
 * Les appels serveur-à-serveur (webhooks, scripts) n'envoient pas d'Origin et ne sont pas concernés.
 */
export function createCorsMiddleware(env: NodeJS.ProcessEnv = process.env): RequestHandler {
  const allowed = new Set(parseList(env.ALLOWED_ORIGINS).map((o) => o.replace(/\/$/, '').toLowerCase()));
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.path.toLowerCase().startsWith('/api/')) return next();
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/$/, '').toLowerCase() : '';
    if (!origin) return next();
    let originHost = '';
    try { originHost = new URL(origin).host; } catch { /* origine invalide */ }
    const sameOrigin = originHost !== '' && originHost === String(req.headers.host || '').toLowerCase();
    if (sameOrigin) return next();
    if (allowed.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-id-token, x-app-key, x-gemini-api-key, x-openrouter-key');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '600');
      if (req.method === 'OPTIONS') return res.status(204).end();
      return next();
    }
    // Dev local : Vite/outils sur un autre port.
    if (!isProductionMode(env) && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return next();
    // Le proxy d'images est public et sans identité ; il pose lui-même son en-tête CORS.
    if (req.path.toLowerCase() === '/api/media/image-proxy' && req.method === 'GET') return next();
    return res.status(403).json({ ok: false, code: 'CORS_FORBIDDEN', error: 'Origine non autorisée.' });
  };
}

/** Même règle que le CORS, pour l'upgrade WebSocket (qui contourne les middlewares Express). */
export function isRequestOriginAllowed(originHeader: string | undefined, hostHeader: string | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!originHeader) return true;
  const origin = originHeader.replace(/\/$/, '').toLowerCase();
  const allowed = new Set(parseList(env.ALLOWED_ORIGINS).map((o) => o.replace(/\/$/, '').toLowerCase()));
  if (allowed.has(origin)) return true;
  try {
    if (new URL(origin).host === String(hostHeader || '').toLowerCase()) return true;
  } catch { return false; }
  return !isProductionMode(env) && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}
