/**
 * Images et vidéos.
 *  - POST /api/ai/image : chaîne gratuite d'abord (Agnes, Cloudflare FLUX, Gemini), payant OpenRouter en dernier recours plafonné (prompt masqué).
 *  - POST /api/ai/video : fal Kling, tâche ASYNCHRONE ; GET /api/ai/video/:taskId pour le suivi.
 *
 * Règle media (choix explicite, à valider) : un prompt d'image est court et n'est pas une conversation.
 * Il est donc MASQUÉ avant envoi à un tiers gratuit (Cloudflare, Agnes, Gemini), et REFUSÉ s'il contient un secret.
 * La rétention zéro ne exclut pas ces fournisseurs pour les images (sinon aucune image ne serait générable en mode strict).
 */
import type { Express, Request, Response } from 'express';
import { guardThirdPartyPrompt, assessRequest, PrivacyRefusalError } from './policy';
import type { AiRouteDeps } from './routes';
import { isServerAdminUser } from '../middleware/auth';
import { resolveRequestAccountContext } from '../account/store';
import { resolveImageKeys } from './imageKeys';
import * as fal from './adapters/fal';
import { AiProviderError, type AiAdapterContext } from './types';
import { generateImageChain, ImageChainError } from './imageChain';
import { authorizeOrRespond, costSummary } from '../cost/routes';
import { sharedCostGuard } from '../cost/costGuard';
import { registerOmniVideoRoutes } from './omniVideoRoutes';

export interface ImageEvaluation {
  ok: boolean;
  mime: string;
  bytes: number;
  reasons: string[];
}

/** Auto-évaluation d'une image : signature de format, taille minimale. Une image douteuse échoue. */
export function evaluateImage(bytes: Buffer, mimeHint: string): ImageEvaluation {
  const reasons: string[] = [];
  let mime = '';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) mime = 'image/png';
  else if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mime = 'image/jpeg';
  else if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') mime = 'image/webp';
  if (!mime) reasons.push('Signature d’image non reconnue (PNG, JPEG ou WEBP attendu).');
  if (bytes.length < 2048) reasons.push(`Image trop petite (${bytes.length} octets).`);
  if (mimeHint && !mimeHint.startsWith('image/') && mimeHint !== 'application/octet-stream') reasons.push(`Type annoncé non image : ${mimeHint}.`);
  return { ok: reasons.length === 0, mime: mime || mimeHint, bytes: bytes.length, reasons };
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

export function registerMediaRoutes(app: Express, deps: AiRouteDeps): void {
  // Vidéo Google (Gemini Omni Flash, clé de l'utilisateur) : avant les autres routes vidéo.
  registerOmniVideoRoutes(app, deps);
  app.post('/api/ai/image', async (req: Request, res: Response) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt) return res.status(400).json({ error: 'prompt est requis.', code: 'BAD_REQUEST' });
    if (prompt.length > 4000) return res.status(400).json({ error: 'prompt trop long (max 4000 caractères).', code: 'BAD_REQUEST' });
    const width = clampInt(req.body?.width, 256, 1536, 1024);
    const height = clampInt(req.body?.height, 256, 1536, 1024);
    const seed = clampInt(req.body?.seed, 0, 2_147_483_647, Math.floor(Math.random() * 1_000_000));

    // Politique : un secret n'est jamais envoyé à un tiers, pas même masqué.
    const assessment = assessRequest({ text: prompt, env: deps.env, allProviders: ['agnes', 'cloudflare', 'gemini'] });
    if (assessment.level === 'secret') {
      return res.status(422).json({ error: 'Contenu sensible détecté dans le prompt : image non générée, rien n’a été envoyé.', code: 'PRIVACY_REFUSED', blocked: true });
    }

    const accountCtx = await resolveRequestAccountContext(req);
    const keys = resolveImageKeys({
      accountKeys: accountCtx.apiKeys,
      accountSettings: accountCtx.settings,
      body: req.body ?? {},
      serverKeys: deps.serverKeys,
      serverCloudflareAccountId: deps.cloudflareAccountId,
      isAdmin: isServerAdminUser(req),
      env: deps.env,
    });
    const fallbacks: Array<{ provider: string; reason: string }> = [];

    // Gratuit d'abord (Agnes, Cloudflare FLUX, Gemini), payant en dernier et plafonné.
    try {
      const safePrompt = guardThirdPartyPrompt(prompt);
      const out = await generateImageChain({
        prompt: safePrompt, width, height, ...keys,
        fetchImpl: deps.fetchImpl, timeoutMs: Math.max(deps.timeoutMs, 30_000), env: deps.env,
      });
      for (const a of out.attempts.filter((x) => !x.ok)) fallbacks.push({ provider: a.provider, reason: `${a.model} : ${a.reason}` });
      const dataUrl = out.image.startsWith('data:') ? out.image : undefined;
      if (dataUrl) {
        const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl);
        const ev = m ? evaluateImage(Buffer.from(m[2], 'base64'), m[1]) : { ok: false, reasons: ['data URL illisible'] };
        if (!ev.ok) throw new ImageChainError(`Image rejetée à l’auto-contrôle : ${ev.reasons.join(' ')}`, out.attempts, 502);
      }
      return res.json({
        provider: out.provider,
        model: out.model,
        label: out.label,
        tier: out.tier,
        watermark: out.watermark,
        costEur: out.costEur,
        seed,
        url: dataUrl ? undefined : out.image,
        dataUrl,
        privacy: { level: assessment.level, zeroRetention: assessment.zeroRetention, redacted: safePrompt !== prompt, blocked: false },
        fallbacks,
      });
    } catch (err) {
      if (err instanceof PrivacyRefusalError) {
        return res.status(422).json({ error: err.message, code: err.code, blocked: true });
      }
      if (err instanceof ImageChainError) {
        for (const a of err.attempts) fallbacks.push({ provider: a.provider, reason: `${a.model} : ${a.reason}` });
        return res.status(err.status === 401 ? 502 : err.status).json({
          error: err.message,
          code: err.status === 429 ? 'QUOTA_EXHAUSTED' : err.status === 400 ? 'NO_IMAGE_KEY' : 'ALL_PROVIDERS_FAILED',
          fallbacks,
        });
      }
      fallbacks.push({ provider: 'image', reason: 'Erreur interne de génération.' });
    }

    return res.status(502).json({
      error: 'Aucun générateur d’image n’a produit une image valide. Détails dans fallbacks.',
      code: 'ALL_PROVIDERS_FAILED',
      fallbacks,
    });
  });

  /** Vidéo : soumission asynchrone (fal). Le suivi se fait via GET /api/ai/video/:taskId. */
  app.post('/api/ai/video', async (req: Request, res: Response) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt) return res.status(400).json({ error: 'prompt est requis.', code: 'BAD_REQUEST' });
    if (prompt.length > 4000) return res.status(400).json({ error: 'prompt trop long (max 4000 caractères).', code: 'BAD_REQUEST' });
    const model = typeof req.body?.model === 'string' && req.body.model.trim() ? req.body.model.trim() : (deps.env.AI_MODEL_FAL_VIDEO || 'fal-ai/kling-video/v2.1/master/text-to-video');
    const assessment = assessRequest({ text: prompt, env: deps.env, allProviders: ['fal'] });
    if (assessment.level === 'secret') {
      return res.status(422).json({ error: 'Contenu sensible détecté dans le prompt : vidéo non lancée, rien n’a été envoyé.', code: 'PRIVACY_REFUSED', blocked: true });
    }
    const accountCtx = await resolveRequestAccountContext(req);
    const key =
      (typeof req.body?.apiKey === 'string' && req.body.apiKey.trim()) ||
      (typeof req.body?.falApiKey === 'string' && req.body.falApiKey.trim()) ||
      (typeof accountCtx.settings.falApiKey === 'string' && accountCtx.settings.falApiKey.trim()) ||
      accountCtx.apiKeys.fal ||
      (isServerAdminUser(req) ? deps.serverKeys.fal : undefined) ||
      '';
    if (!key) return res.status(503).json({ error: 'Clé fal.ai non configurée dans votre compte.', code: 'CONFIG' });
    // Coût avant appel : fal est PAYANT (Kling 0,28 $/s). Modèle hors table = refusé ; jeton de confirmation + plafond requis.
    const granted = await authorizeOrRespond(req, res, sharedCostGuard(), { modelId: `fal:${model}`, seconds: 5 }, req.body?.costConfirmToken);
    if (!granted) return;
    try {
      const ctx: AiAdapterContext = { decision: assessment, apiKey: key, fetchImpl: deps.fetchImpl, timeoutMs: deps.timeoutMs };
      const task = await fal.submitVideo(guardThirdPartyPrompt(prompt), model, ctx);
      return res.status(202).json({ taskId: task.taskId, status: 'queued', provider: 'fal', model: task.model, costEur: granted.auth.reservedEur, cost: costSummary(granted.auth), privacy: { level: assessment.level, zeroRetention: assessment.zeroRetention, blocked: false } });
    } catch (err) {
      await sharedCostGuard().release(granted.subject, granted.auth).catch(() => undefined);
      if (err instanceof PrivacyRefusalError) return res.status(422).json({ error: err.message, code: err.code, blocked: true });
      const pe = err instanceof AiProviderError ? err : null;
      return res.status(pe?.kind === 'rate_limit' ? 429 : 502).json({ error: pe?.message || 'Échec de la soumission vidéo.', code: pe?.kind?.toUpperCase() || 'INTERNAL' });
    }
  });

  app.get('/api/ai/video/:taskId', async (req: Request, res: Response) => {
    const accountCtx = await resolveRequestAccountContext(req);
    const key =
      (typeof accountCtx.settings.falApiKey === 'string' && accountCtx.settings.falApiKey.trim()) ||
      accountCtx.apiKeys.fal ||
      (isServerAdminUser(req) ? deps.serverKeys.fal : undefined) ||
      '';
    if (!key) return res.status(503).json({ error: 'Clé fal.ai non configurée dans votre compte.', code: 'CONFIG' });
    try {
      const ctx: AiAdapterContext = { decision: assessRequest({ text: '', env: deps.env, allProviders: ['fal'] }), apiKey: key, fetchImpl: deps.fetchImpl, timeoutMs: deps.timeoutMs };
      const st = await fal.getVideoStatus(String(req.params.taskId || ''), ctx);
      if (st.state === 'done') return res.json({ status: 'done', videoUrl: st.videoUrl, provider: 'fal' });
      if (st.state === 'failed') return res.status(502).json({ status: 'failed', error: st.message, provider: 'fal' });
      return res.json({ status: st.state, provider: 'fal' });
    } catch (err) {
      const pe = err instanceof AiProviderError ? err : null;
      return res.status(pe?.kind === 'config' ? 400 : 502).json({ error: pe?.message || 'Suivi vidéo impossible.', code: pe?.kind?.toUpperCase() || 'INTERNAL' });
    }
  });
}
