/**
 * Garde des routes « directes » de server.ts (flux /api/stream/*, /api/qwen/chat, transcription, TTS, MiniMax/Krea…)
 * qui appellent un fournisseur avec la clé de l'utilisateur (ou, pour l'administrateur, celle du serveur) sans passer par
 * l'orchestrateur `/api/ai/run`. Elles n'avaient ni plafond journalier ni limite de simultanéité : seule la limite
 * globale de requêtes par minute s'appliquait, donc une boucle côté client pouvait consommer la clé sans fin.
 *
 *  - plafond d'appels par jour et par utilisateur (persistant : survit aux redémarrages) ;
 *  - nombre maximal d'appels simultanés par utilisateur (les flux SSE longs comptent jusqu'à la fermeture).
 *
 * Les générations payantes avec tarif connu (vidéo) restent contrôlées par le garde de coût (plafonds en € + jeton).
 */
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { docIdFor, parisDay, EMPTY_COUNTER, type QuotaStore } from '../ai/quota';

export interface DirectGuardOptions {
  store: QuotaStore;
  subjectOf: (req: Request) => Promise<string>;
  /** 0 = désactivé. */
  maxPerDay?: number;
  maxConcurrent?: number;
  now?: () => number;
}

export function directGuardLimitsFromEnv(env: NodeJS.ProcessEnv = process.env): { maxPerDay: number; maxConcurrent: number } {
  const num = (v: string | undefined, d: number) => { const n = Number(v); return v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : d; };
  return { maxPerDay: num(env.DIRECT_ROUTE_CALLS_PER_DAY, 1000), maxConcurrent: num(env.DIRECT_ROUTE_MAX_CONCURRENT, 6) };
}

export function createDirectRouteGuard(opts: DirectGuardOptions): RequestHandler {
  const maxPerDay = opts.maxPerDay ?? 1000;
  const maxConcurrent = opts.maxConcurrent ?? 6;
  const now = opts.now ?? Date.now;
  const inflight = new Map<string, number>();
  const mirror = new Map<string, { calls: number }>();
  const chains = new Map<string, Promise<unknown>>();

  const serial = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
    const prev = chains.get(key) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    const tail = run.catch(() => undefined);
    chains.set(key, tail);
    void tail.then(() => { if (chains.get(key) === tail) chains.delete(key); });
    return run;
  };

  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'OPTIONS' || req.method === 'HEAD') return next();
    (async () => {
      const subject = await opts.subjectOf(req);
      if (maxConcurrent > 0 && (inflight.get(subject) ?? 0) >= maxConcurrent) {
        res.setHeader('Retry-After', '5');
        res.status(429).json({ ok: false, code: 'TOO_MANY_CONCURRENT', error: `Trop de générations en parallèle (maximum ${maxConcurrent}). Attendez la fin d'une demande en cours.` });
        return;
      }
      if (maxPerDay > 0) {
        const id = docIdFor(subject, '_direct_calls', parisDay(now()));
        const allowed = await serial(id, async () => {
          let c = mirror.get(id);
          if (!c) {
            let loaded = { ...EMPTY_COUNTER };
            try { loaded = (await opts.store.load(id)) ?? loaded; } catch { /* mémoire seule */ }
            c = { calls: loaded.calls };
            mirror.set(id, c);
          }
          if (c.calls >= maxPerDay) return false;
          c.calls += 1;
          try { await opts.store.save(id, { ...EMPTY_COUNTER, calls: c.calls }); } catch { console.warn('[direct-guard] persistance impossible : compteur conservé en mémoire.'); }
          return true;
        });
        if (!allowed) {
          res.status(429).json({ ok: false, code: 'DAILY_CALL_CAP', error: `Plafond journalier d'appels atteint (${maxPerDay}). Il se réinitialise à minuit (heure de Paris).` });
          return;
        }
      }
      inflight.set(subject, (inflight.get(subject) ?? 0) + 1);
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        const n = (inflight.get(subject) ?? 1) - 1;
        if (n <= 0) inflight.delete(subject); else inflight.set(subject, n);
      };
      res.once('finish', release);
      res.once('close', release);
      next();
    })().catch((err) => next(err));
  };
}

/** Chemins protégés (préfixes Express) : tout ce qui appelle un fournisseur externe hors `/api/ai/run`. */
export const DIRECT_GUARDED_PATHS: string[] = [
  '/api/stream',
  '/api/qwen/chat',
  '/api/transcribe-audio',
  '/api/gemini/tts',
  '/api/audio/transcribe-srt',
  '/api/video/analyze-viral',
  '/api/krea/generate',
  '/api/minimax/generate',
  '/api/minimax/video/create',
  '/api/media/generate-image',
  '/api/media/generate-video',
  '/api/videos',
  '/api/media/storyboard',
  // Dépôt de référence image éphémère (image-to-vidéo) : pas d'appel payant, mais on borne aussi les appels/jour par utilisateur.
  '/api/media/reference-image',
];
