/**
 * Redirige les modèles retirés AVANT toute route /api (y compris les routes directes de server.ts :
 * /api/qwen/chat, /api/mistral/…, studio vidéo, Académie…). Un identifiant mémorisé côté navigateur
 * (localStorage, préréglage, ancienne fiche) qui n'existe plus est remplacé par son successeur
 * (DEAD_MODEL_REDIRECTS) au lieu de partir en 404 model_not_found.
 * Champs couverts : model, modelId, fallbackModels[], fallbackModelsChain[].
 */
import type { Request, Response, NextFunction } from 'express';
import { redirectDeadModel } from '../../src/lib/modelDefaults';

const SINGLE = ['model', 'modelId', 'agnesModel', 'chefModel'] as const;
const LISTS = ['fallbackModels', 'fallbackModelsChain', 'models'] as const;

export function redirectDeadModelsInBody(body: unknown): Array<{ from: string; to: string }> {
  const changes: Array<{ from: string; to: string }> = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) return changes;
  const b = body as Record<string, unknown>;
  const fix = (v: string): string => {
    const to = redirectDeadModel(v);
    if (to && to !== v.trim()) changes.push({ from: v, to });
    return to || v;
  };
  for (const k of SINGLE) if (typeof b[k] === 'string' && b[k]) b[k] = fix(b[k] as string);
  for (const k of LISTS) {
    if (Array.isArray(b[k])) b[k] = (b[k] as unknown[]).map((x) => (typeof x === 'string' ? fix(x) : x));
  }
  return changes;
}

export function deadModelMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (req.path.startsWith('/api/')) {
    const changes = redirectDeadModelsInBody(req.body);
    if (changes.length && !res.headersSent) {
      res.setHeader('X-Model-Redirected', changes.map((c) => `${c.from}->${c.to}`).join(',').slice(0, 500));
    }
  }
  next();
}
