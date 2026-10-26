import { providerApiBase } from '../../config/providerUrls';
import type { AiAdapterContext, AiProviderResult, AiRunRequest } from '../types';
import { AiProviderError } from '../types';
import { callJson } from './common';

/** fal ne fait pas de texte dans ce projet : refus explicite, jamais de réponse simulée. */
export async function run(_req: AiRunRequest, _ctx: AiAdapterContext): Promise<AiProviderResult> {
  throw new AiProviderError('fal', 'unsupported', 'fal.ai ne sert ici que la génération vidéo (POST /api/ai/video).');
}

const QUEUE = providerApiBase('fal');
const MODEL_RE = /^fal-ai\/[a-z0-9][a-z0-9._/-]{2,120}$/;
const REQUEST_RE = /^[0-9a-f-]{20,64}$/i;

export interface VideoTask {
  /** Identifiant opaque renvoyé au client : model + requestId encodés (sans état serveur). */
  taskId: string;
  model: string;
  requestId: string;
}

export function encodeTaskId(model: string, requestId: string): string {
  return Buffer.from(JSON.stringify({ m: model, r: requestId }), 'utf8').toString('base64url');
}

export function decodeTaskId(taskId: string): { model: string; requestId: string } {
  let parsed: any;
  try {
    parsed = JSON.parse(Buffer.from(taskId, 'base64url').toString('utf8'));
  } catch {
    throw new AiProviderError('fal', 'config', 'Identifiant de tâche vidéo invalide.');
  }
  if (!parsed || typeof parsed.m !== 'string' || typeof parsed.r !== 'string' || !MODEL_RE.test(parsed.m) || !REQUEST_RE.test(parsed.r)) {
    throw new AiProviderError('fal', 'config', 'Identifiant de tâche vidéo invalide.');
  }
  return { model: parsed.m, requestId: parsed.r };
}

/** Soumission asynchrone : renvoie immédiatement un identifiant de tâche. */
export async function submitVideo(prompt: string, model: string, ctx: AiAdapterContext): Promise<VideoTask> {
  if (!MODEL_RE.test(model)) throw new AiProviderError('fal', 'config', 'Modèle fal invalide.');
  const { json } = await callJson(ctx, {
    provider: 'fal',
    url: `${QUEUE}/${model}`,
    headers: { Authorization: `Key ${ctx.apiKey}` },
    body: { prompt, duration: '5', aspect_ratio: '16:9' },
    authHint: 'Vérifiez la clé FAL_KEY et le crédit du compte fal.ai.',
  });
  const requestId = json?.request_id;
  if (typeof requestId !== 'string' || !REQUEST_RE.test(requestId)) {
    throw new AiProviderError('fal', 'empty', 'fal.ai n’a pas renvoyé d’identifiant de tâche.');
  }
  return { taskId: encodeTaskId(model, requestId), model, requestId };
}

export type VideoStatus =
  | { state: 'queued' | 'running'; progress?: string }
  | { state: 'done'; videoUrl: string }
  | { state: 'failed'; message: string };

/** Suivi : statut puis, si terminé, résultat (URL vidéo). Aucune URL n'est inventée. */
export async function getVideoStatus(taskId: string, ctx: AiAdapterContext): Promise<VideoStatus> {
  const { model, requestId } = decodeTaskId(taskId);
  const status = await callJson(ctx, {
    provider: 'fal',
    url: `${QUEUE}/${model}/requests/${requestId}/status`,
    method: 'GET',
    headers: { Authorization: `Key ${ctx.apiKey}` },
  });
  const s = String(status.json?.status || '').toUpperCase();
  if (s === 'IN_QUEUE') return { state: 'queued' };
  if (s === 'IN_PROGRESS') return { state: 'running' };
  if (s !== 'COMPLETED') {
    return { state: 'failed', message: `Statut fal inattendu : ${s || 'vide'}` };
  }
  const result = await callJson(ctx, {
    provider: 'fal',
    url: `${QUEUE}/${model}/requests/${requestId}`,
    method: 'GET',
    headers: { Authorization: `Key ${ctx.apiKey}` },
  });
  const videoUrl = result.json?.video?.url;
  if (typeof videoUrl !== 'string' || !videoUrl.startsWith('https://')) {
    return { state: 'failed', message: 'fal a terminé sans fournir de vidéo (champ video.url absent).' };
  }
  return { state: 'done', videoUrl };
}
