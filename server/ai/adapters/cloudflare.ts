import { providerApiBase } from '../../config/providerUrls';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { AiProviderError } from '../types';
import { callJson, requireText } from './common';

const BASE = providerApiBase('cloudflare');
const AUTH_HINT = 'Vérifiez que le jeton possède la permission « Workers AI » (un jeton de déploiement seul renvoie 403).';

function accountOrThrow(ctx: AiAdapterContext): string {
  if (!ctx.cloudflareAccountId) {
    throw new AiProviderError('cloudflare', 'config', 'CLOUDFLARE_ACCOUNT_ID non configuré.');
  }
  return ctx.cloudflareAccountId;
}

/** Texte (Workers AI). */
export async function run(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  const account = accountOrThrow(ctx);
  const messages = [
    ...(req.systemInstruction ? [{ role: 'system', content: req.systemInstruction }] : []),
    ...req.messages.map((m) => ({ role: m.role, content: m.content })),
  ];
  const body: Record<string, unknown> = { messages };
  if (req.maxOutputTokens !== undefined) body.max_tokens = req.maxOutputTokens;
  const { json } = await callJson(ctx, {
    provider: 'cloudflare',
    url: `${BASE}/${encodeURIComponent(account)}/ai/run/${req.model.split('/').map(encodeURIComponent).join('/')}`,
    headers: { Authorization: `Bearer ${ctx.apiKey}` },
    body,
    authHint: AUTH_HINT,
  });
  const text = requireText('cloudflare', json?.result?.response ?? '', req.model);
  const u = json?.result?.usage;
  return {
    text,
    provider: 'cloudflare',
    model: req.model,
    usage: {
      promptTokens: num(u?.prompt_tokens),
      completionTokens: num(u?.completion_tokens),
      totalTokens: num(u?.total_tokens),
      measured: typeof u?.total_tokens === 'number',
    },
  };
}

export interface CloudflareImage {
  bytes: Buffer;
  mime: string;
  model: string;
}

/**
 * Image (FLUX). Gère la réponse JSON { result: { image: base64 } } et les octets bruts.
 * Une image vide ou non décodable est une erreur, jamais un succès.
 */
export async function generateImage(
  prompt: string,
  model: string,
  ctx: AiAdapterContext
): Promise<CloudflareImage> {
  const account = accountOrThrow(ctx);
  const url = `${BASE}/${encodeURIComponent(account)}/ai/run/${model.split('/').map(encodeURIComponent).join('/')}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ctx.timeoutMs);
  let response: Response;
  try {
    response = await ctx.fetchImpl(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ctx.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timer);
    if (err?.name === 'AbortError') throw new AiProviderError('cloudflare', 'timeout', 'Délai dépassé pour la génération Cloudflare.');
    throw new AiProviderError('cloudflare', 'network', `Connexion à Cloudflare impossible : ${err?.message || 'erreur réseau'}.`);
  }
  clearTimeout(timer);

  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    const status = response.status;
    if (status === 401 || status === 403) throw new AiProviderError('cloudflare', 'auth', `Cloudflare a refusé le jeton (HTTP ${status}). ${AUTH_HINT}`, { status });
    if (status === 429) throw new AiProviderError('cloudflare', 'rate_limit', 'Cloudflare : limite atteinte (HTTP 429).', { status, retryAfterSec: Number(response.headers.get('retry-after')) || undefined });
    throw new AiProviderError('cloudflare', 'http', `Cloudflare a répondu HTTP ${status}${raw ? ` : ${raw.slice(0, 200)}` : ''}.`, { status });
  }

  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (type.startsWith('image/')) {
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0) throw new AiProviderError('cloudflare', 'empty', 'Cloudflare a renvoyé une image vide.');
    return { bytes, mime: type, model };
  }
  const json: any = await response.json().catch(() => null);
  const b64 = json?.result?.image;
  if (typeof b64 !== 'string' || b64.length === 0) {
    throw new AiProviderError('cloudflare', 'empty', 'Cloudflare n’a renvoyé aucune image (champ result.image absent ou vide).');
  }
  const bytes = Buffer.from(b64, 'base64');
  if (bytes.length === 0) throw new AiProviderError('cloudflare', 'empty', 'Image Cloudflare non décodable (base64 vide).');
  return { bytes, mime: 'image/jpeg', model };
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
