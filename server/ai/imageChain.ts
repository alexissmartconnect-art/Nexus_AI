/**
 * Génération d'image côté serveur : chaîne de modèles réels, JAMAIS de faux succès.
 *
 *   Agnes agnes-image-2.0-flash → Agnes agnes-image-2.1-flash → Gemini image (si la clé a du quota).
 *
 * - Chaque appel passe par callJson : délai total borné (AbortController), reprises avec attente sur
 *   5xx/réseau/délai, 402 = crédit (pas de reprise, on change de modèle), 404 = modèle introuvable
 *   (modèle suivant), 429 = pause du modèle (CooldownStore) puis modèle suivant.
 * - Plus aucun secours Pollinations : si tout échoue, ImageChainError liste chaque tentative.
 * - Le résultat dit honnêtement quel modèle a servi et si le palier est gratuit ; aucun libellé « Vérifié ».
 */
import { assessRequest } from './policy';
import { callJson } from './adapters/common';
import { CooldownStore, cooldownPlan, sharedCooldowns } from './freeTier';
import { AiProviderError, type AiAdapterContext, type ProviderId } from './types';
import { AGNES_IMAGE_PRIMARY, AGNES_IMAGE_SECONDARY } from '../../src/lib/modelDefaults';

export const GEMINI_IMAGE_MODEL = 'gemini-3.1-flash-lite-image';

export interface ImageAttempt {
  provider: ProviderId;
  model: string;
  ok: boolean;
  kind?: string;
  reason?: string;
}

export interface ImageChainSuccess {
  provider: ProviderId;
  model: string;
  /** URL distante (Agnes) ou data: URL (b64 / Gemini). */
  image: string;
  revisedPrompt?: string | null;
  taskId?: string;
  attempts: ImageAttempt[];
}

export class ImageChainError extends Error {
  constructor(message: string, readonly attempts: ImageAttempt[], readonly status: number) {
    super(message);
    this.name = 'ImageChainError';
  }
}

export interface ImageChainInput {
  prompt: string;
  width: number;
  height: number;
  aspectRatio?: string;
  /** Modèle Agnes demandé par le client (sinon la chaîne par défaut). */
  agnesModel?: string;
  inputImages?: string[];
  agnesKey?: string;
  geminiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
  cooldowns?: CooldownStore;
  env?: NodeJS.ProcessEnv;
}

type Step = { provider: ProviderId; model: string; key: string };

export function imageChainSteps(input: Pick<ImageChainInput, 'agnesModel' | 'agnesKey' | 'geminiKey'>): Step[] {
  const steps: Step[] = [];
  if (input.agnesKey) {
    const wanted = input.agnesModel && /^agnes-image-/i.test(input.agnesModel) ? input.agnesModel : AGNES_IMAGE_PRIMARY;
    const order = [wanted, AGNES_IMAGE_PRIMARY, AGNES_IMAGE_SECONDARY].filter((m, i, a) => a.indexOf(m) === i);
    for (const model of order) steps.push({ provider: 'agnes', model, key: input.agnesKey });
  }
  if (input.geminiKey) steps.push({ provider: 'gemini', model: GEMINI_IMAGE_MODEL, key: input.geminiKey });
  return steps;
}

function agnesRequest(step: Step, input: ImageChainInput) {
  const extra: Record<string, unknown> = { response_format: 'url' };
  if (input.inputImages?.length) extra.image = input.inputImages;
  return {
    url: 'https://apihub.agnes-ai.com/v1/images/generations',
    headers: { Authorization: `Bearer ${step.key}`, 'Content-Type': 'application/json', 'X-Anonymize': 'true', 'X-Data-Collection': 'deny' },
    body: { model: step.model, prompt: input.prompt, size: `${input.width}x${input.height}`, extra_body: extra },
  };
}

function geminiRequest(step: Step, input: ImageChainInput) {
  const ratio = ['16:9', '9:16', '4:3', '3:4'].includes(input.aspectRatio || '') ? input.aspectRatio : '1:1';
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${step.model}:generateContent`,
    headers: { 'x-goog-api-key': step.key, 'Content-Type': 'application/json' },
    body: {
      contents: [{ role: 'user', parts: [{ text: input.prompt }] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: ratio } },
    },
  };
}

export async function generateImageChain(input: ImageChainInput): Promise<ImageChainSuccess> {
  const env = input.env ?? process.env;
  const cooldowns = input.cooldowns ?? sharedCooldowns;
  const steps = imageChainSteps(input);
  const attempts: ImageAttempt[] = [];
  if (steps.length === 0) {
    throw new ImageChainError('Aucune clé image configurée (Agnes ou Gemini). Ajoutez une clé dans le Coffre API.', [], 400);
  }

  for (const step of steps) {
    const paused = cooldowns.active(step.provider, step.key, step.model);
    if (paused) {
      attempts.push({ provider: step.provider, model: step.model, ok: false, kind: 'rate_limit', reason: `En pause ${paused.remainingSec} s (${paused.kind}) : ${paused.reason}` });
      continue;
    }
    const ctx: AiAdapterContext = {
      decision: assessRequest({ text: '', env, allProviders: [step.provider] }),
      apiKey: step.key,
      fetchImpl: input.fetchImpl ?? globalThis.fetch,
      timeoutMs: input.timeoutMs ?? 60_000,
      maxAttempts: input.maxAttempts ?? 2,
      sleep: input.sleep,
    };
    try {
      const req = step.provider === 'agnes' ? agnesRequest(step, input) : geminiRequest(step, input);
      const { json } = await callJson(ctx, { provider: step.provider, url: req.url, headers: req.headers, body: req.body });
      let image = '';
      let revisedPrompt: string | null | undefined;
      let taskId: string | undefined;
      if (step.provider === 'agnes') {
        const item = json?.data?.[0];
        image = item?.url || (item?.b64_json ? `data:image/png;base64,${item.b64_json}` : '');
        revisedPrompt = item?.revised_prompt ?? null;
        taskId = json?.task_id;
      } else {
        for (const p of json?.candidates?.[0]?.content?.parts ?? []) {
          const d = p?.inlineData ?? p?.inline_data;
          if (d?.data) { image = `data:${d.mimeType || d.mime_type || 'image/png'};base64,${d.data}`; break; }
        }
      }
      if (!image) throw new AiProviderError(step.provider, 'empty', `${step.model} n'a renvoyé aucune image.`);
      attempts.push({ provider: step.provider, model: step.model, ok: true });
      return { provider: step.provider, model: step.model, image, revisedPrompt, taskId, attempts };
    } catch (err) {
      const pe = err instanceof AiProviderError ? err : new AiProviderError(step.provider, 'network', err instanceof Error ? err.message : 'Erreur inconnue');
      attempts.push({ provider: step.provider, model: step.model, ok: false, kind: pe.kind, reason: pe.message });
      const plan = cooldownPlan(pe, env);
      if (plan) {
        const key = plan.scope === 'account' ? CooldownStore.accountKey(step.provider, step.key) : CooldownStore.key(step.provider, step.key, step.model);
        cooldowns.set(key, plan.seconds, pe.kind, pe.message);
      }
    }
  }

  const kinds = attempts.map((a) => a.kind);
  const allQuota = kinds.every((k) => k === 'rate_limit' || k === 'credit');
  const allAuth = kinds.length > 0 && kinds.every((k) => k === 'auth');
  const status = allAuth ? 401 : allQuota ? 429 : 502;
  const detail = attempts.map((a) => `${a.provider}/${a.model} : ${a.reason}`).join(' ; ');
  throw new ImageChainError(`Aucun modèle d'image n'a produit d'image. ${detail}`, attempts, status);
}
