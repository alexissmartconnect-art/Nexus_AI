/**
 * Appels vers les fournisseurs média à clé personnelle : Krea et MiniMax (hôtes issus de la source unique des URLs).
 *
 * Krea (docs officielles https://www.krea.ai/docs/api-reference/introduction) :
 *   POST /generate/image/{vendor}/{model} → { job_id } puis GET /jobs/{id} → { status, result.urls[] }.
 *   Aucune route /v1/... n'existe côté Krea (l'ancien code appelait /v1/images/generate et /generate).
 * MiniMax : DEUX plateformes (International api.minimax.io, Chine api.minimaxi.com) à clés NON interchangeables ;
 *   on n'appelle que l'hôte de la région choisie (jamais d'hôte non documenté, jamais la clé sur l'autre région).
 */
import { providerApiBase, resolveProviderApiBase } from '../config/providerUrls';

export type FetchLike = typeof fetch;

export function kreaModelPath(model: unknown): string {
  const m = String(model ?? '').toLowerCase();
  if (m.includes('flux')) return 'bfl/flux-1-dev';
  if (m.includes('nano-banana') || m.includes('nano_banana')) return 'google/nano-banana';
  return 'krea/krea-3';
}

const KREA_ASPECTS = new Set(['1:1', '4:5', '3:4', '2:3', '9:16', '5:4', '4:3', '3:2', '16:9', '21:9']);

export function kreaImageRequest(args: { model?: unknown; prompt: string; aspectRatio?: string; width?: number; height?: number; seed?: unknown }): { url: string; body: Record<string, unknown> } {
  const path = kreaModelPath(args.model);
  const body: Record<string, unknown> = { prompt: args.prompt };
  if (path.startsWith('krea/')) {
    if (args.aspectRatio && KREA_ASPECTS.has(args.aspectRatio)) body.aspect_ratio = args.aspectRatio;
  } else {
    if (args.width) body.width = args.width;
    if (args.height) body.height = args.height;
  }
  if (typeof args.seed === 'number') body.seed = args.seed;
  return { url: `${providerApiBase('krea')}/generate/image/${path}`, body };
}

export interface KreaImageOutcome {
  ok: boolean;
  imageUrl?: string;
  jobId?: string;
  status?: string;
  httpStatus?: number;
  error?: string;
}

export async function kreaGenerateImage(args: {
  apiKey: string;
  fetchImpl: FetchLike;
  prompt: string;
  model?: unknown;
  aspectRatio?: string;
  width?: number;
  height?: number;
  seed?: unknown;
  waitMs?: number;
  pollMs?: number;
  sleep?: (ms: number) => Promise<void>;
}): Promise<KreaImageOutcome> {
  const headers = { Authorization: `Bearer ${args.apiKey}`, 'Content-Type': 'application/json' };
  const req = kreaImageRequest(args);
  const sleep = args.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const create = await args.fetchImpl(req.url, { method: 'POST', headers, body: JSON.stringify(req.body), cache: 'no-store' });
  const created: any = await create.json().catch(() => ({}));
  if (!create.ok) {
    return { ok: false, httpStatus: create.status, error: created?.error?.message || created?.message || `Erreur Krea (HTTP ${create.status})` };
  }
  const jobId: string | undefined = created?.job_id || created?.id;
  if (!jobId) return { ok: false, httpStatus: create.status, error: 'Krea n’a renvoyé aucun identifiant de tâche.' };
  const deadline = Date.now() + (args.waitMs ?? 50_000);
  let status = String(created?.status ?? 'queued');
  for (;;) {
    const poll = await args.fetchImpl(`${providerApiBase('krea')}/jobs/${encodeURIComponent(jobId)}`, { headers: { Authorization: `Bearer ${args.apiKey}` }, cache: 'no-store' });
    const job: any = await poll.json().catch(() => ({}));
    status = String(job?.status ?? status);
    if (status === 'completed') {
      const url = job?.result?.urls?.[0];
      return url ? { ok: true, imageUrl: String(url), jobId, status } : { ok: false, jobId, status, error: 'Krea : tâche terminée sans image.' };
    }
    if (status === 'failed' || status === 'cancelled') {
      return { ok: false, jobId, status, error: String(job?.result?.error || `Krea : tâche ${status}.`) };
    }
    if (Date.now() >= deadline) return { ok: true, jobId, status };
    await sleep(args.pollMs ?? 2500);
  }
}

/** Test de clé Krea : GET /jobs (lecture seule). 401 = clé invalide. */
export async function kreaCheckKey(apiKey: string, fetchImpl: FetchLike): Promise<{ ok: boolean; httpStatus?: number }> {
  try {
    const r = await fetchImpl(`${providerApiBase('krea')}/jobs?limit=1`, { headers: { Authorization: `Bearer ${apiKey}` }, cache: 'no-store' });
    return { ok: r.ok, httpStatus: r.status };
  } catch {
    return { ok: false };
  }
}

/** Base d'API MiniMax de la région choisie (International par défaut). */
export function minimaxBase(region?: unknown): string {
  return resolveProviderApiBase('minimax', region) as string;
}

/** Région MiniMax enregistrée dans les réglages du compte (validée), sinon International. */
export function minimaxRegionOf(settings: Record<string, unknown> | undefined): string {
  const r = (settings as any)?.providerRegions?.minimax?.region;
  return r === 'china' ? 'china' : 'international';
}
