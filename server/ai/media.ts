/**
 * Images et vidéos.
 *  - POST /api/ai/image : Cloudflare FLUX d'abord, Pollinations en secours (prompt masqué, image auto-évaluée).
 *  - POST /api/ai/video : fal Kling, tâche ASYNCHRONE ; GET /api/ai/video/:taskId pour le suivi.
 *
 * Règle media (choix explicite, à valider) : un prompt d'image est court et n'est pas une conversation.
 * Il est donc MASQUÉ avant envoi à un tiers gratuit (Cloudflare, Pollinations), et REFUSÉ s'il contient un secret.
 * La rétention zéro ne exclut pas ces fournisseurs pour les images (sinon aucune image ne serait générable en mode strict).
 */
import type { Express, Request, Response } from 'express';
import { guardThirdPartyPrompt, assessRequest, PrivacyRefusalError } from './policy';
import { quotaSubjectOf, type AiRouteDeps } from './routes';
import { isServerAdminUser } from '../middleware/auth';
import { resolveRequestAccountContext } from '../account/store';
import * as cloudflare from './adapters/cloudflare';
import * as fal from './adapters/fal';
import { AiProviderError, type AiAdapterContext } from './types';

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

const POLLINATIONS_TIMEOUT_MS = 25_000;

async function pollinationsImage(prompt: string, width: number, height: number, seed: number, fetchImpl: typeof fetch): Promise<{ bytes: Buffer; mime: string }> {
  // Le prompt est masqué (ou refusé) AVANT d'entrer dans l'URL. Jamais de prompt en clair dans une URL tierce.
  const safe = guardThirdPartyPrompt(prompt);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(safe)}?width=${width}&height=${height}&seed=${seed}&nologo=true`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), POLLINATIONS_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res.ok) throw new AiProviderError('cloudflare', 'http', `Pollinations a répondu HTTP ${res.status}.`, { status: res.status });
    const bytes = Buffer.from(await res.arrayBuffer());
    return { bytes, mime: (res.headers.get('content-type') || '').split(';')[0].trim() };
  } catch (err: any) {
    if (err?.name === 'AbortError') throw new AiProviderError('cloudflare', 'timeout', 'Délai dépassé pour Pollinations.');
    if (err instanceof AiProviderError) throw err;
    throw new AiProviderError('cloudflare', 'network', 'Pollinations injoignable.');
  } finally {
    clearTimeout(timer);
  }
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

export function registerMediaRoutes(app: Express, deps: AiRouteDeps): void {
  app.post('/api/ai/image', async (req: Request, res: Response) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt) return res.status(400).json({ error: 'prompt est requis.', code: 'BAD_REQUEST' });
    if (prompt.length > 4000) return res.status(400).json({ error: 'prompt trop long (max 4000 caractères).', code: 'BAD_REQUEST' });
    const width = clampInt(req.body?.width, 256, 1536, 1024);
    const height = clampInt(req.body?.height, 256, 1536, 1024);
    const seed = clampInt(req.body?.seed, 0, 2_147_483_647, Math.floor(Math.random() * 1_000_000));

    // Politique : un secret n'est jamais envoyé à un tiers, pas même masqué.
    const assessment = assessRequest({ text: prompt, env: deps.env, allProviders: ['cloudflare'] });
    if (assessment.level === 'secret') {
      return res.status(422).json({ error: 'Contenu sensible détecté dans le prompt : image non générée, rien n’a été envoyé.', code: 'PRIVACY_REFUSED', blocked: true });
    }

    const [subject, accountCtx] = await Promise.all([
      quotaSubjectOf(req),
      resolveRequestAccountContext(req),
    ]);
    const fallbacks: Array<{ provider: string; reason: string }> = [];
    await deps.quota.prime(subject, ['cloudflare', 'pollinations']);

    // 1. Cloudflare FLUX (clé du compte utilisateur ou clé serveur)
    const userCfToken =
      (typeof req.body?.cloudflareApiToken === 'string' && req.body.cloudflareApiToken.trim()) ||
      (typeof accountCtx.settings.cloudflareApiToken === 'string' && accountCtx.settings.cloudflareApiToken.trim()) ||
      accountCtx.apiKeys.cloudflare ||
      '';
    const userCfAccount =
      (typeof req.body?.cloudflareAccountId === 'string' && req.body.cloudflareAccountId.trim()) ||
      (typeof accountCtx.settings.cloudflareAccountId === 'string' && accountCtx.settings.cloudflareAccountId.trim()) ||
      '';
    const cfKey = userCfToken || (isServerAdminUser(req) ? deps.serverKeys.cloudflare : undefined);
    const cfAccountId = userCfAccount || deps.cloudflareAccountId;
    if (!cfKey || !cfAccountId) {
      fallbacks.push({ provider: 'cloudflare', reason: 'Token ou Account ID Cloudflare non configuré dans le compte.' });
    } else {
      const q = deps.quota.peek(subject, 'cloudflare');
      if (q.allowed === false) {
        fallbacks.push({ provider: 'cloudflare', reason: q.message });
      } else {
        try {
          const ctx: AiAdapterContext = {
            decision: assessment,
            apiKey: cfKey,
            fetchImpl: deps.fetchImpl,
            timeoutMs: deps.timeoutMs,
            cloudflareAccountId: cfAccountId,
          };
          const img = await cloudflare.generateImage(guardThirdPartyPrompt(prompt), '@cf/black-forest-labs/flux-1-schnell', ctx);
          const ev = evaluateImage(img.bytes, img.mime);
          if (!ev.ok) throw new AiProviderError('cloudflare', 'empty', `Image Cloudflare rejetée : ${ev.reasons.join(' ')}`);
          const quotaSource = await deps.quota.commit(subject, 'cloudflare', { promptTokens: 0, completionTokens: 0, measured: false, costEur: 0 });
          return res.json({
            provider: 'cloudflare',
            model: img.model,
            mime: ev.mime,
            dataUrl: `data:${ev.mime};base64,${img.bytes.toString('base64')}`,
            evaluation: { ok: true, bytes: ev.bytes },
            privacy: { level: assessment.level, zeroRetention: assessment.zeroRetention, redacted: guardThirdPartyPrompt(prompt) !== prompt, blocked: false },
            fallbacks,
            quota: { quotaSource },
          });
        } catch (err) {
          if (err instanceof PrivacyRefusalError) throw err;
          const msg = err instanceof Error ? err.message : 'Erreur Cloudflare.';
          if (err instanceof AiProviderError && err.kind === 'rate_limit') {
            await deps.quota.recordRateLimit(subject, 'cloudflare', err.retryAfterSec);
          }
          fallbacks.push({ provider: 'cloudflare', reason: msg });
        }
      }
    }

    // 2. Pollinations (secours) : prompt masqué, image auto-évaluée.
    try {
      const q = deps.quota.peek(subject, 'pollinations');
      if (q.allowed === false) throw new AiProviderError('cloudflare', 'rate_limit', q.message, { retryAfterSec: q.retryAfterSec });
      const img = await pollinationsImage(prompt, width, height, seed, deps.fetchImpl);
      const ev = evaluateImage(img.bytes, img.mime);
      if (!ev.ok) throw new AiProviderError('cloudflare', 'empty', `Image Pollinations rejetée : ${ev.reasons.join(' ')}`);
      const quotaSource = await deps.quota.commit(subject, 'pollinations', { promptTokens: 0, completionTokens: 0, measured: false, costEur: 0 });
      return res.json({
        provider: 'pollinations',
        model: 'pollinations',
        mime: ev.mime,
        dataUrl: `data:${ev.mime};base64,${img.bytes.toString('base64')}`,
        evaluation: { ok: true, bytes: ev.bytes },
        privacy: { level: assessment.level, zeroRetention: assessment.zeroRetention, redacted: guardThirdPartyPrompt(prompt) !== prompt, blocked: false },
        fallbacks,
        quota: { quotaSource },
      });
    } catch (err) {
      if (err instanceof PrivacyRefusalError) {
        return res.status(422).json({ error: err.message, code: err.code, blocked: true });
      }
      fallbacks.push({ provider: 'pollinations', reason: err instanceof Error ? err.message : 'Erreur Pollinations.' });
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
    try {
      const ctx: AiAdapterContext = { decision: assessment, apiKey: key, fetchImpl: deps.fetchImpl, timeoutMs: deps.timeoutMs };
      const task = await fal.submitVideo(guardThirdPartyPrompt(prompt), model, ctx);
      return res.status(202).json({ taskId: task.taskId, status: 'queued', provider: 'fal', model: task.model, costEur: null, privacy: { level: assessment.level, zeroRetention: assessment.zeroRetention, blocked: false } });
    } catch (err) {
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
