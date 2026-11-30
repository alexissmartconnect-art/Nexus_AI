/**
 * Routes Gemini Omni (vidéo Google, clé Gemini de l'utilisateur) :
 *  GET  /api/ai/omni-video/models        modèles vidéo de TA clé (GET /v1beta/models) + prix officiel ou « prix non communiqué »
 *  POST /api/ai/omni-video               lance une vidéo (devis confirmé + plafonds du garde-fou), répond 202 { jobId }
 *  GET  /api/ai/omni-video/:id           suivi (processing | done | failed), coût réel quand Google renvoie les jetons
 *  GET  /api/ai/omni-video/:id/content   la vidéo (propriétaire uniquement, jamais en cache)
 */
import type { Express, Request, Response } from 'express';
import type { AiRouteDeps } from './routes';
import { quotaSubjectOf } from './routes';
import { resolveRequestAccountContext } from '../account/store';
import { assessRequest, guardThirdPartyPrompt } from './policy';
import { authorizeOrRespond, costSummary } from '../cost/routes';
import { sharedCostGuard, type CostGuard } from '../cost/costGuard';
import { formatEur, usdToEur } from '../../src/lib/mediaTariffs';
import { GEMINI_PRICING_SOURCE, GEMINI_VIDEO_MODELS, GEMINI_VIDEO_PRICE_PER_SECOND_USD, geminiVideoCostUsd } from '../../src/lib/geminiOfficialPricing';
import { sharedGeminiDirectory, pickGeminiAlias, type GeminiModelDirectory } from './modelResolver';
import {
  OMNI_DOC_URL, OMNI_JOB_ID, OMNI_SPEND_URL, OmniJobStore, OmniVideoError, generateOmniVideo, parseOmniOptions, sharedOmniJobs,
} from './omniVideo';

export interface OmniRouteDeps {
  guard?: CostGuard;
  jobs?: OmniJobStore;
  directory?: GeminiModelDirectory;
}

/** Clé Gemini de l'utilisateur : en-tête (Coffre local), corps, puis Coffre du compte. JAMAIS la clé du serveur. */
export async function userGeminiKey(req: Request): Promise<{ key: string; uid?: string }> {
  const ctx = await resolveRequestAccountContext(req);
  const hdr = String(req.headers['x-gemini-api-key'] || req.headers['x-gemini-key'] || '').trim();
  const body = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  return { key: hdr || body || ctx.apiKeys.gemini || '', uid: ctx.uid ?? undefined };
}

const VIDEO_ID = /^(?:gemini-omni-[a-z0-9.\-]+|veo-[a-z0-9.\-]+|genie-[a-z0-9.\-]+)$/i;

/** Devis Omni : toujours « ≈ », la réflexion du modèle n'est connue qu'après le rendu. */
function omniQuoteSummary(c: ReturnType<typeof costSummary>) {
  return { ...c, approx: true, text: `${c.text.replace(/\.$/, '')} (jetons de réflexion non inclus : quelques centimes en plus possibles).` };
}

export function registerOmniVideoRoutes(app: Express, deps: AiRouteDeps, opts: OmniRouteDeps = {}): void {
  const guard = opts.guard ?? sharedCostGuard();
  const jobs = opts.jobs ?? sharedOmniJobs;
  const directory = opts.directory ?? sharedGeminiDirectory;

  app.get('/api/ai/omni-video/models', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const { key, uid } = await userGeminiKey(req);
    const known = Object.values(GEMINI_VIDEO_MODELS);
    const priced = (id: string) => {
      const m = GEMINI_VIDEO_MODELS[id];
      return {
        id, label: m?.label ?? id, clip: m ? m.clip : true,
        pricePerSecondUsd: m ? { ...GEMINI_VIDEO_PRICE_PER_SECOND_USD[id] } : null,
        priceText: m ? `≈ ${geminiVideoCostUsd(id, 1, '720p') ?? '—'} $/s en 720p (hors réflexion)` : 'prix non communiqué',
        launchable: Boolean(m?.clip),
      };
    };
    if (!key) {
      return res.json({ source: 'price-table', defaultModel: 'gemini-omni-1.2-flash', models: known.map((m) => priced(m.id)), pricingSource: GEMINI_PRICING_SOURCE, keyMissing: true });
    }
    const live = await directory.list({ apiKey: key, uid, fetchImpl: deps.fetchImpl });
    if (!live) return res.json({ source: 'price-table', defaultModel: 'gemini-omni-1.2-flash', models: known.map((m) => priced(m.id)), pricingSource: GEMINI_PRICING_SOURCE });
    const ids = live.map((m) => m.id).filter((id) => VIDEO_ID.test(id) && !/^veo-/i.test(id));
    const best = pickGeminiAlias('video', live);
    const defaultModel = best && GEMINI_VIDEO_MODELS[best]?.clip ? best : 'gemini-omni-1.2-flash';
    return res.json({ source: 'live-catalog', defaultModel, models: ids.map(priced), pricingSource: GEMINI_PRICING_SOURCE });
  });

  app.post('/api/ai/omni-video', async (req: Request, res: Response) => {
    let options;
    try {
      options = parseOmniOptions(req.body);
    } catch (e) {
      const err = e as OmniVideoError;
      return res.status(err.status || 400).json({ ok: false, error: err.message, code: err.code || 'BAD_OPTION' });
    }
    const subject = await quotaSubjectOf(req);
    if (!subject.startsWith('uid:')) return res.status(401).json({ ok: false, error: 'Connecte-toi pour lancer une vidéo Gemini Omni (payante).', code: 'AUTH_REQUIRED' });
    const assessment = assessRequest({ text: options.prompt, env: deps.env, allProviders: ['gemini'] });
    if (assessment.level === 'secret') {
      return res.status(422).json({ ok: false, error: 'Contenu sensible détecté dans le prompt : vidéo non lancée, rien n’a été envoyé.', code: 'PRIVACY_REFUSED', blocked: true });
    }
    const { key, uid } = await userGeminiKey(req);
    if (!key) return res.status(400).json({ ok: false, error: 'Ajoute ta clé Gemini (palier payant) dans le Coffre d’API pour utiliser Omni.', code: 'CONFIG' });
    if (geminiVideoCostUsd(options.model, options.seconds, options.resolution) === null) {
      return res.status(409).json({ ok: false, error: `Prix non communiqué pour ${options.model} en ${options.resolution} : lancement bloqué.`, code: 'PRICE_UNKNOWN' });
    }
    let job;
    try {
      job = jobs.create(subject, options);
    } catch (e) {
      const err = e as OmniVideoError;
      return res.status(err.status || 429).json({ ok: false, error: err.message, code: err.code });
    }
    // Garde-fou : devis confirmé (jeton à usage unique) + plafond par génération / par jour (défaut 0 = refus).
    const granted = await authorizeOrRespond(
      req, res, guard,
      { modelId: `gemini:${options.model}`, seconds: options.seconds, resolution: options.resolution, audio: true },
      req.body?.costConfirmToken
    );
    if (!granted) {
      jobs.fail(job.id, { code: 'COST_REFUSED', message: 'Coût non confirmé.' });
      return;
    }
    const safe = { ...options, prompt: guardThirdPartyPrompt(options.prompt) };
    res.status(202).json({
      ok: true, jobId: job.id, taskId: job.id, status: 'processing', provider: 'gemini', model: options.model,
      cost: omniQuoteSummary(costSummary(granted.auth)), privacy: { store: false, note: 'store: false — Google ne conserve pas l’interaction.' },
    });
    // Rendu en arrière-plan (la requête HTTP est déjà rendue : l'interface ne reste jamais bloquée).
    void (async () => {
      try {
        const out = await generateOmniVideo({ apiKey: key, uid, options: safe, fetchImpl: deps.fetchImpl, confirmedUsd: granted.auth.estimate.usd, directory });
        const realEur = out.realUsd !== null ? usdToEur(out.realUsd) : undefined;
        await guard.settle(granted.subject, granted.auth, realEur).catch(() => undefined);
        jobs.finish(job.id, out);
      } catch (e) {
        const err = e instanceof OmniVideoError ? e : new OmniVideoError('UPSTREAM', 'Erreur interne pendant la génération.', 500);
        // Délai dépassé : Google a pu facturer → on garde la réservation (prudence). Sinon rien n'a été produit → remboursé.
        if (err.code === 'TIMEOUT') await guard.settle(granted.subject, granted.auth).catch(() => undefined);
        else await guard.release(granted.subject, granted.auth).catch(() => undefined);
        jobs.fail(job.id, { code: err.code, message: err.message });
        console.warn('[omni-video] échec :', err.code);
      }
    })();
  });

  app.get('/api/ai/omni-video/:id', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const id = String(req.params.id || '');
    if (!OMNI_JOB_ID.test(id)) return res.status(400).json({ ok: false, error: 'Identifiant invalide.', code: 'BAD_REQUEST' });
    const job = jobs.get(id, await quotaSubjectOf(req));
    if (!job) return res.status(404).json({ ok: false, error: 'Vidéo introuvable (expirée après 1 h, ou pas sur ce compte).', code: 'NOT_FOUND' });
    if (job.state === 'processing') return res.json({ ok: true, status: 'processing', elapsedSec: Math.round((Date.now() - job.createdAt) / 1000) });
    if (job.state === 'failed') {
      return res.json({ ok: false, status: 'failed', error: job.error?.message, code: job.error?.code, ...(job.error?.code === 'SPEND_CAP' || job.error?.code === 'PAID_TIER' || job.error?.code === 'QUOTA' ? { helpUrl: OMNI_SPEND_URL } : {}) });
    }
    const r = job.result!;
    const real = r.realUsd !== null;
    const usd = real ? r.realUsd! : r.estimatedUsd;
    const eur = usdToEur(usd);
    return res.json({
      ok: true, status: 'done', videoUrl: `/api/ai/omni-video/${id}/content`, model: r.model, ...(r.replacedFrom ? { replacedFrom: r.replacedFrom } : {}),
      seconds: job.seconds, resolution: job.resolution, aspectRatio: job.aspectRatio,
      usage: r.usage,
      cost: { usd, eur, real, text: `Coût ${real ? 'réel' : 'estimé'} : ${formatEur(eur, !real)} (${usd.toFixed(3)} $)`, source: GEMINI_PRICING_SOURCE },
      doc: OMNI_DOC_URL,
    });
  });

  app.get('/api/ai/omni-video/:id/content', async (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    if (!OMNI_JOB_ID.test(id)) return res.status(400).json({ error: 'Identifiant invalide.', code: 'BAD_REQUEST' });
    const job = jobs.get(id, await quotaSubjectOf(req));
    if (!job || job.state !== 'done' || !job.result) return res.status(404).json({ error: 'Vidéo pas prête ou introuvable.', code: 'NOT_FOUND' });
    res.setHeader('Content-Type', job.result.mimeType || 'video/mp4');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `inline; filename="nexus-omni-${id.slice(-6)}.mp4"`);
    return res.send(job.result.bytes);
  });
}
