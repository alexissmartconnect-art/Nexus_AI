/**
 * Routes du garde-fou de coût (« coût avant appel »).
 *  GET  /api/cost/models?kind=video   tarifs + badge Gratuit / Payant ≈ x €
 *  POST /api/cost/quote               devis (jamais d'appel fournisseur)
 *  POST /api/cost/confirm             jeton à usage unique, lié à l'estimation (clic « Continuer »)
 *  GET  /api/cost/summary             plafonds, dépense du jour, journal récent de CET utilisateur
 *  POST /api/cost/caps                plafonds par génération / par jour (compte connecté uniquement)
 *  POST /api/media/openrouter-video   création (payante) d'une vidéo OpenRouter, derrière le garde-fou
 *  GET  /api/media/openrouter-video/status | /content
 */
import type { Express, Request, Response } from 'express';
import { CostGuard, CostGuardError, sharedCostGuard, type Authorization, type MediaCostRequest } from './costGuard';
import {
  estimateCost, formatEur, tariffs, type EstimateQuery, type ModelTariff,
} from '../../src/lib/mediaTariffs';
import {
  OR_VIDEO_ID, OpenRouterVideoError, getOpenRouterVideo, openOpenRouterVideoContent,
  refreshOpenRouterVideoTariffs, submitOpenRouterVideo,
} from './openrouterVideo';
import { quotaSubjectOf } from '../ai/routes';
import { resolveRequestAccountContext } from '../account/store';
import { isServerAdminUser } from '../middleware/auth';
import { getVerifiedUid } from '../middleware/auth';
import { guardThirdPartyPrompt, assessRequest } from '../ai/policy';
import type { AiRouteDeps } from '../ai/routes';

/** Requête de devis lue dans un corps JSON, avec bornes strictes. */
export function parseCostRequest(body: any): MediaCostRequest {
  const modelId = typeof body?.modelId === 'string' ? body.modelId.trim().slice(0, 200) : '';
  const num = (v: unknown, min: number, max: number): number | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? n : NaN;
  };
  const seconds = num(body?.seconds, 1, 120);
  const count = num(body?.count, 1, 20);
  if (Number.isNaN(seconds) || Number.isNaN(count)) throw new CostGuardError('BAD_OPTION', 'Durée ou nombre invalide.', 400);
  return {
    modelId,
    ...(seconds !== undefined ? { seconds } : {}),
    ...(typeof body?.resolution === 'string' && body.resolution.trim() ? { resolution: body.resolution.trim().slice(0, 12) } : {}),
    ...(body?.audio === true ? { audio: true } : {}),
    ...(count !== undefined ? { count } : {}),
  };
}

/** Option la moins chère d'un modèle (affichage « à partir de »). */
export function cheapestDefault(t: ModelTariff): { query: EstimateQuery; eur: number; approx: boolean } | null {
  const secondsChoices = t.durations?.length
    ? [t.durations.includes(5) ? 5 : t.durations[0]]
    : t.unit === 'second' ? [Math.min(t.maxSeconds ?? 5, Math.max(t.minSeconds ?? 5, 5))] : [undefined];
  let best: { query: EstimateQuery; eur: number; approx: boolean } | null = null;
  for (const resolution of t.resolutions?.length ? t.resolutions : [undefined]) {
    for (const seconds of secondsChoices) {
      const query: EstimateQuery = { ...(seconds !== undefined ? { seconds } : {}), ...(resolution ? { resolution } : {}) };
      try {
        const e = estimateCost(t, query);
        const cmp = t.free ? e.listEur : e.eur;
        if (!best || cmp < (t.free ? estimateCost(t, best.query).listEur : best.eur)) best = { query, eur: e.eur, approx: e.approx };
      } catch { /* combinaison incompatible */ }
    }
  }
  return best;
}

export function publicTariff(t: ModelTariff) {
  const d = cheapestDefault(t);
  const eur = d?.eur ?? 0;
  const badge = t.free ? 'Gratuit' : `Payant ${formatEur(eur, true)}/${t.kind === 'video' ? 'vidéo' : 'appel'}`;
  return {
    id: t.id, provider: t.provider, model: t.model, kind: t.kind, label: t.label, free: t.free, badge,
    defaultQuery: d?.query ?? {}, defaultEur: eur, approx: d?.approx ?? t.confidence === 'approx',
    resolutions: t.resolutions ?? [], durations: t.durations ?? [], minSeconds: t.minSeconds, maxSeconds: t.maxSeconds,
    supportsAudio: !!t.supportsAudio, note: t.note ?? '',
    ...(t.free && t.listUsd ? { promoNote: 'Gratuit pour le moment (promotion) : tarif public susceptible de s’appliquer plus tard.' } : {}),
  };
}

/** Répond par l'erreur HTTP adaptée ; renvoie vrai si une réponse a été envoyée. */
export function respondGuardError(res: Response, e: unknown): boolean {
  if (e instanceof CostGuardError) {
    res.status(e.status).json({ error: e.message, code: e.code, ...(e.quote ? { quote: e.quote } : {}) });
    return true;
  }
  return false;
}

/**
 * Barrière unique pour toute route qui lance une génération : gratuit = passe ; payant = jeton + plafonds.
 * Renvoie null (réponse déjà envoyée) en cas de refus.
 */
export async function authorizeOrRespond(
  req: Request, res: Response, guard: CostGuard, cost: MediaCostRequest, token: unknown
): Promise<{ subject: string; auth: Authorization } | null> {
  try {
    const subject = await quotaSubjectOf(req);
    const auth = await guard.authorize(subject, cost, typeof token === 'string' ? token : undefined);
    return { subject, auth };
  } catch (e) {
    if (respondGuardError(res, e)) return null;
    console.error('[cost] erreur interne :', e instanceof Error ? e.name : 'inconnue');
    res.status(500).json({ error: 'Erreur interne du garde-fou de coût : rien n’a été lancé.', code: 'INTERNAL' });
    return null;
  }
}

/** Résumé renvoyé après un appel : « Coût estimé : x € ». */
export function costSummary(auth: Authorization, finalEur?: number) {
  const eur = auth.free ? 0 : finalEur ?? auth.reservedEur;
  return {
    modelId: auth.modelId, free: auth.free, eur, approx: !auth.free && finalEur === undefined,
    text: auth.free ? 'Coût : 0 € (gratuit).' : `Coût ${finalEur === undefined ? 'estimé' : 'réel'} : ${formatEur(eur, finalEur === undefined)}.`,
  };
}

export function registerCostRoutes(app: Express, deps: AiRouteDeps, guard: CostGuard = sharedCostGuard()): void {
  app.get('/api/cost/models', async (req, res) => {
    const kind = ['video', 'image', 'audio', 'text'].includes(String(req.query.kind)) ? (String(req.query.kind) as ModelTariff['kind']) : 'video';
    if (kind === 'video') await refreshOpenRouterVideoTariffs(deps.fetchImpl).catch(() => 0);
    const list = tariffs.list(kind).map(publicTariff).sort((a, b) => Number(b.free) - Number(a.free) || a.defaultEur - b.defaultEur);
    res.json({ kind, usdToEur: 0.92, models: list });
  });

  const withGuard = (fn: (req: Request, res: Response, subject: string) => Promise<void>) => async (req: Request, res: Response) => {
    try {
      await fn(req, res, await quotaSubjectOf(req));
    } catch (e) {
      if (respondGuardError(res, e)) return;
      console.error('[cost] erreur interne :', e instanceof Error ? e.name : 'inconnue');
      res.status(500).json({ error: 'Erreur interne.', code: 'INTERNAL' });
    }
  };

  app.post('/api/cost/quote', withGuard(async (req, res, subject) => {
    res.json(await guard.quote(subject, parseCostRequest(req.body)));
  }));

  app.post('/api/cost/confirm', withGuard(async (req, res, subject) => {
    res.json(await guard.confirm(subject, parseCostRequest(req.body)));
  }));

  app.get('/api/cost/summary', withGuard(async (_req, res, subject) => {
    const [caps, spentTodayEur] = await Promise.all([guard.getCaps(subject), guard.spentToday(subject)]);
    res.json({ caps, spentTodayEur, hardMax: guard.hardMax(), recent: guard.recent(subject).slice(-20), signedIn: subject.startsWith('uid:') });
  }));

  app.post('/api/cost/caps', withGuard(async (req, res, subject) => {
    if (!subject.startsWith('uid:')) {
      res.status(401).json({ error: 'Connectez-vous (Google ou e-mail) pour régler vos plafonds.', code: 'AUTH_REQUIRED' });
      return;
    }
    const caps = await guard.setCaps(subject, { perGenerationEur: req.body?.perGenerationEur, perDayEur: req.body?.perDayEur });
    res.json({ caps });
  }));

  // ---- Vidéo OpenRouter (payante) -------------------------------------------------------------------------------
  const orKeyOf = async (req: Request): Promise<string> => {
    const ctx = await resolveRequestAccountContext(req);
    const hdr = String(req.headers.authorization || '');
    return (
      (hdr.startsWith('Bearer ') ? hdr.slice(7).trim() : '') ||
      (typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '') ||
      ctx.apiKeys.openrouter ||
      (isServerAdminUser(req) ? deps.serverKeys.openrouter : undefined) ||
      ''
    );
  };

  app.post('/api/media/openrouter-video', async (req: Request, res: Response) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt) return res.status(400).json({ error: 'prompt est requis.', code: 'BAD_REQUEST' });
    if (prompt.length > 4000) return res.status(400).json({ error: 'prompt trop long (max 4000 caractères).', code: 'BAD_REQUEST' });
    const model = typeof req.body?.model === 'string' ? req.body.model.trim().slice(0, 160) : '';
    if (!getVerifiedUid(req) && !(await quotaSubjectOf(req)).startsWith('uid:')) {
      return res.status(401).json({ error: 'Connectez-vous pour lancer une vidéo payante.', code: 'AUTH_REQUIRED' });
    }
    const assessment = assessRequest({ text: prompt, env: deps.env, allProviders: ['openrouter'] });
    if (assessment.level === 'secret') {
      return res.status(422).json({ error: 'Contenu sensible détecté dans le prompt : vidéo non lancée, rien n’a été envoyé.', code: 'PRIVACY_REFUSED', blocked: true });
    }
    await refreshOpenRouterVideoTariffs(deps.fetchImpl).catch(() => 0);
    let cost: MediaCostRequest;
    try {
      cost = parseCostRequest({ ...req.body, modelId: `openrouter:${model}` });
    } catch (e) {
      if (respondGuardError(res, e)) return;
      throw e;
    }
    const tariff = tariffs.get(cost.modelId);
    if (!tariff || tariff.provider !== 'openrouter') return res.status(400).json({ error: 'Modèle vidéo OpenRouter inconnu.', code: 'UNKNOWN_MODEL' });
    const key = await orKeyOf(req);
    if (!key) return res.status(503).json({ error: 'Clé OpenRouter non configurée dans votre compte.', code: 'CONFIG' });
    const granted = await authorizeOrRespond(req, res, guard, cost, req.body?.costConfirmToken);
    if (!granted) return;
    try {
      const task = await submitOpenRouterVideo({
        apiKey: key, model, prompt: guardThirdPartyPrompt(prompt), seconds: cost.seconds, resolution: cost.resolution,
        aspectRatio: typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio.slice(0, 8) : undefined,
        audio: cost.audio, fetchImpl: deps.fetchImpl,
      });
      return res.status(202).json({
        taskId: task.id, status: 'queued', provider: 'openrouter', model, cost: costSummary(granted.auth),
        privacy: { zeroRetention: false, note: 'La vidéo OpenRouter n’est pas éligible à la rétention zéro.' },
      });
    } catch (err) {
      await guard.release(granted.subject, granted.auth).catch(() => undefined);
      const e = err instanceof OpenRouterVideoError ? err : null;
      return res.status(e?.status ?? 502).json({ error: e?.message || 'Échec de la soumission vidéo. Rien n’a été facturé.', code: e?.code || 'INTERNAL' });
    }
  });

  app.get('/api/media/openrouter-video/status', async (req: Request, res: Response) => {
    const id = String(req.query.id || '');
    if (!OR_VIDEO_ID.test(id)) return res.status(400).json({ error: 'id invalide.', code: 'BAD_REQUEST' });
    const key = await orKeyOf(req);
    if (!key) return res.status(503).json({ error: 'Clé OpenRouter non configurée dans votre compte.', code: 'CONFIG' });
    try {
      const st = await getOpenRouterVideo(id, key, deps.fetchImpl);
      if (st.status === 'completed') {
        const real = st.costUsd !== undefined ? Math.ceil(st.costUsd * 0.92 * 1000) / 1000 : undefined;
        return res.json({
          status: 'done', provider: 'openrouter', videoUrl: `/api/media/openrouter-video/content?id=${encodeURIComponent(id)}`,
          ...(real !== undefined ? { cost: { eur: real, approx: false, text: `Coût réel : ${formatEur(real)}.` } } : {}),
        });
      }
      if (['failed', 'cancelled', 'expired'].includes(st.status)) {
        return res.status(200).json({ status: 'failed', error: st.error || `Vidéo ${st.status}.`, provider: 'openrouter' });
      }
      return res.json({ status: st.status === 'pending' ? 'queued' : 'processing', provider: 'openrouter' });
    } catch (err) {
      const e = err instanceof OpenRouterVideoError ? err : null;
      return res.status(e?.status ?? 502).json({ error: e?.message || 'Suivi vidéo impossible.', code: e?.code || 'INTERNAL' });
    }
  });

  app.get('/api/media/openrouter-video/content', async (req: Request, res: Response) => {
    const id = String(req.query.id || '');
    if (!OR_VIDEO_ID.test(id)) return res.status(400).json({ error: 'id invalide.', code: 'BAD_REQUEST' });
    const key = await orKeyOf(req);
    if (!key) return res.status(503).json({ error: 'Clé OpenRouter non configurée dans votre compte.', code: 'CONFIG' });
    try {
      const st = await getOpenRouterVideo(id, key, deps.fetchImpl);
      const idx = Math.max(0, Math.min(st.urls.length - 1, Number(req.query.index) || 0));
      if (st.status !== 'completed' || !st.urls[idx]) return res.status(409).json({ error: 'Vidéo pas encore prête.', code: 'NOT_READY' });
      const upstream = await openOpenRouterVideoContent(st.urls[idx], key, deps.fetchImpl);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'video/mp4');
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(Buffer.from(await upstream.arrayBuffer()));
    } catch (err) {
      const e = err instanceof OpenRouterVideoError ? err : null;
      if (!res.headersSent) res.status(e?.status ?? 502).json({ error: e?.message || 'Téléchargement impossible.', code: e?.code || 'INTERNAL' });
    }
  });
}
