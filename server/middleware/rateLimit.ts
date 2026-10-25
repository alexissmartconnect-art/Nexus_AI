import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { getVerifiedUid } from './auth.ts';

interface Bucket { count: number; resetTime: number }

export interface RateLimitOptions {
  /** Limite de requêtes /api par minute et par IP pour une requête SANS identité vérifiée. */
  ipMax: number;
  /** Limite par compte vérifié (uid issu du token, jamais d'un en-tête libre). */
  userMax: number;
  /** Plafond IP pour les requêtes d'un compte vérifié (réseaux partagés : bureau, wifi, NAT). Défaut : 5 × ipMax. */
  ipMaxVerified?: number;
  windowMs?: number;
  now?: () => number;
}

/**
 * Deux compteurs indépendants (jamais mélangés) :
 *  - `uid:<sub>` : un compte ne peut pas épuiser le quota d'un autre, même derrière la même IP ;
 *  - `ip:<adresse>` : protège contre les clients sans identité et contre une même machine qui multiplie les comptes.
 * Aucune donnée utilisateur n'est stockée : seulement un compteur par clé, purgé à l'expiration.
 */
export function createApiRateLimiter(opts: RateLimitOptions): RequestHandler & { _size: () => number; _purge: () => void } {
  const windowMs = opts.windowMs ?? 60_000;
  const now = opts.now ?? Date.now;
  const buckets = new Map<string, Bucket>();
  const ipMaxVerified = opts.ipMaxVerified ?? opts.ipMax * 5;

  const hit = (key: string): Bucket => {
    const t = now();
    let b = buckets.get(key);
    if (!b || t > b.resetTime) {
      b = { count: 1, resetTime: t + windowMs };
      buckets.set(key, b);
    } else {
      b.count++;
    }
    return b;
  };
  const purge = () => {
    const t = now();
    for (const [k, b] of buckets) if (t > b.resetTime) buckets.delete(k);
  };
  const timer = setInterval(purge, 5 * 60_000);
  timer.unref?.();

  const handler = ((req: Request, res: Response, next: NextFunction) => {
    if (!req.path.toLowerCase().startsWith('/api/')) return next();
    const uid = getVerifiedUid(req);
    const ipBucket = hit(`ip:${req.ip || 'unknown-ip'}`);
    const ipLimit = uid ? ipMaxVerified : opts.ipMax;
    const userBucket = uid ? hit(`uid:${uid}`) : null;

    const [bucket, limit] = userBucket && userBucket.count / opts.userMax >= ipBucket.count / ipLimit
      ? [userBucket, opts.userMax] as const
      : [ipBucket, ipLimit] as const;
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetTime - now()) / 1000));
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, limit - bucket.count)));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    const overUser = userBucket ? userBucket.count > opts.userMax : false;
    if (overUser || ipBucket.count > ipLimit) {
      res.setHeader('Retry-After', String(resetSeconds));
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: `Trop de requêtes. Limite de ${limit} requêtes/minute dépassée.`,
        retryAfter: resetSeconds,
      });
    }
    next();
  }) as RequestHandler & { _size: () => number; _purge: () => void };
  handler._size = () => buckets.size;
  handler._purge = purge;
  return handler;
}
