/**
 * Vidéo OpenRouter (API asynchrone) : tarifs vivants, soumission, suivi, téléchargement authentifié.
 * Aucun appel n'est fait ici sans que la route ait obtenu une autorisation du garde-fou de coût.
 */
import { providerApiBase } from '../../src/lib/providerUrls';
import { builtinTariffs, tariffsFromOpenRouterVideoModels } from '../../src/lib/mediaTariffs';
import { fetchWithTimeout } from '../net/fetchWithTimeout';

const TTL_MS = 6 * 3600_000;
let lastRefresh = 0;
let inflight: Promise<number> | null = null;

export class OpenRouterVideoError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
    this.name = 'OpenRouterVideoError';
  }
}

const base = () => providerApiBase('openrouter');

/** Met à jour la table de tarifs depuis `GET /videos/models` (public, sans clé). Échec = on garde l'instantané. */
export async function refreshOpenRouterVideoTariffs(fetchImpl: typeof fetch = fetch, now: () => number = Date.now): Promise<number> {
  if (now() - lastRefresh < TTL_MS) return 0;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const r = await fetchWithTimeout(`${base()}/videos/models`, { method: 'GET', headers: { Accept: 'application/json' } }, { timeoutMs: 8000, fetchImpl });
      if (!r.ok) return 0;
      const j: any = await r.json();
      const list = tariffsFromOpenRouterVideoModels(Array.isArray(j?.data) ? j.data : [], `Tarif OpenRouter du ${new Date(now()).toLocaleDateString('fr-FR')} (hors rétention zéro)`);
      if (list.length) builtinTariffs.upsert(list);
      lastRefresh = now();
      return list.length;
    } catch {
      return 0;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export function resetOpenRouterVideoRefresh(): void { lastRefresh = 0; inflight = null; }

const headersFor = (apiKey: string) => ({ Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'Nexus III' });

export interface OrVideoSubmit {
  apiKey: string; model: string; prompt: string; seconds?: number; resolution?: string; aspectRatio?: string; audio?: boolean;
  fetchImpl?: typeof fetch; timeoutMs?: number;
}

export async function submitOpenRouterVideo(o: OrVideoSubmit): Promise<{ id: string; status: string }> {
  const body: Record<string, unknown> = {
    model: o.model,
    prompt: o.prompt,
    // Audio explicitement désactivé sauf demande : le défaut du modèle peut être payant.
    generate_audio: o.audio === true,
  };
  if (o.seconds) body.duration = o.seconds;
  if (o.resolution) body.resolution = o.resolution;
  if (o.aspectRatio) body.aspect_ratio = o.aspectRatio;
  const r = await fetchWithTimeout(`${base()}/videos`, { method: 'POST', headers: headersFor(o.apiKey), body: JSON.stringify(body) }, { timeoutMs: o.timeoutMs ?? 30_000, retries: 0, fetchImpl: o.fetchImpl ?? fetch });
  const text = await r.text();
  let j: any = {};
  try { j = JSON.parse(text); } catch { /* corps non JSON */ }
  if (!r.ok) {
    const msg = String(j?.error?.message || j?.message || `HTTP ${r.status}`).slice(0, 300);
    throw new OpenRouterVideoError(`OpenRouter a refusé la vidéo : ${msg}`, r.status === 429 ? 429 : r.status === 401 || r.status === 403 ? 401 : r.status === 402 ? 402 : 502, r.status === 402 ? 'PROVIDER_CREDIT' : 'PROVIDER_ERROR');
  }
  const id = typeof j?.id === 'string' ? j.id : '';
  if (!id) throw new OpenRouterVideoError('Réponse OpenRouter sans identifiant de tâche.', 502, 'PROVIDER_ERROR');
  return { id, status: String(j?.status || 'pending') };
}

export const OR_VIDEO_ID = /^[A-Za-z0-9_.:-]{3,160}$/;

export interface OrVideoStatus { status: 'pending' | 'in_progress' | 'completed' | 'failed' | 'cancelled' | 'expired'; urls: string[]; costUsd?: number; error?: string }

export async function getOpenRouterVideo(id: string, apiKey: string, fetchImpl: typeof fetch = fetch, timeoutMs = 20_000): Promise<OrVideoStatus> {
  if (!OR_VIDEO_ID.test(id)) throw new OpenRouterVideoError('Identifiant de tâche invalide.', 400, 'BAD_REQUEST');
  const r = await fetchWithTimeout(`${base()}/videos/${encodeURIComponent(id)}`, { method: 'GET', headers: headersFor(apiKey) }, { timeoutMs, fetchImpl });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new OpenRouterVideoError(`Suivi OpenRouter impossible : ${String(j?.error?.message || `HTTP ${r.status}`).slice(0, 200)}`, r.status === 404 ? 404 : 502, 'PROVIDER_ERROR');
  const status = (['pending', 'in_progress', 'completed', 'failed', 'cancelled', 'expired'] as const).find((s) => s === j?.status) ?? 'in_progress';
  const cost = Number(j?.usage?.cost);
  return {
    status,
    urls: Array.isArray(j?.unsigned_urls) ? j.unsigned_urls.filter((u: unknown): u is string => typeof u === 'string') : [],
    ...(Number.isFinite(cost) && cost >= 0 ? { costUsd: cost } : {}),
    ...(typeof j?.error === 'string' ? { error: j.error.slice(0, 300) } : j?.error?.message ? { error: String(j.error.message).slice(0, 300) } : {}),
  };
}

/** Le fichier n'est servi que depuis https://openrouter.ai : la clé n'est jamais envoyée ailleurs (SSRF). */
export function isOpenRouterContentUrl(u: string): boolean {
  try {
    const p = new URL(u);
    return p.protocol === 'https:' && p.hostname === 'openrouter.ai' && !p.username && !p.password;
  } catch {
    return false;
  }
}

export async function openOpenRouterVideoContent(url: string, apiKey: string, fetchImpl: typeof fetch = fetch, timeoutMs = 120_000): Promise<Response> {
  if (!isOpenRouterContentUrl(url)) throw new OpenRouterVideoError('URL de contenu non autorisée.', 502, 'PROVIDER_ERROR');
  const r = await fetchWithTimeout(url, { method: 'GET', headers: { Authorization: `Bearer ${apiKey}` }, redirect: 'error' }, { timeoutMs, retries: 0, fetchImpl });
  if (!r.ok) throw new OpenRouterVideoError(`Téléchargement impossible (HTTP ${r.status}).`, 502, 'PROVIDER_ERROR');
  return r;
}
