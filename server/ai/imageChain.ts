/**
 * Génération d'image côté serveur : chaîne de modèles réels, JAMAIS de faux succès.
 *
 *   GRATUIT d'abord :
 *     1. Agnes agnes-image-2.0-flash → 2.1-flash → 2.5-flash (gratuit en promotion, 10 req/min en 1K)
 *     2. Cloudflare Workers AI FLUX.1 schnell (gratuit, jeton Workers AI + Account ID requis)
 *     3. Gemini image (palier gratuit de la clé, souvent à quota nul sur les comptes facturés)
 *     4. Pollinations FLUX — UNIQUEMENT si `allowPublicFree` (service public, filigrane, prompt non confidentiel)
 *   PAYANT en dernier recours, jamais par défaut :
 *     5. OpenRouter google/gemini-3.1-flash-lite-image (~0,03 €/image, rétention zéro) si `allowPaid`
 *        ET si le plafond quotidien (AI_PAID_BUDGET_EUR_PER_DAY, 0,50 € par défaut) le permet.
 *
 * - Chaque appel passe par callJson : délai total borné, reprises sur 5xx/réseau/délai, 402 = crédit
 *   (pas de reprise), 404 = modèle introuvable, 429 = pause (CooldownStore) puis étape suivante.
 * - Disjoncteur : 3 échecs techniques consécutifs d'une étape ⇒ pause de 2 min ; 401/403 ⇒ pause de 10 min.
 * - Retouche d'image (inputImages) : seul Agnes sait la faire ; jamais d'ignorance silencieuse des images fournies.
 * - Le résultat dit honnêtement quel modèle a servi, s'il est gratuit, s'il porte un filigrane et ce qu'il a coûté.
 * - Si tout échoue : ImageChainError en français avec chaque tentative. Aucun faux succès, aucun repli caché.
 */
import { providerApiBase } from '../config/providerUrls';
import { assessRequest, guardThirdPartyPrompt, openRouterPrivacyProvider } from './policy';
import { callJson } from './adapters/common';
import { generateImage as cloudflareImage } from './adapters/cloudflare';
import { CooldownStore, PaidBudgetGuard, cooldownPlan, sharedCooldowns, sharedPaidBudget, tierOf, type Tier } from './freeTier';
import { AiProviderError, type AiAdapterContext, type ProviderId } from './types';
import { AGNES_IMAGE_PRIMARY, AGNES_IMAGE_SECONDARY } from '../../src/lib/modelDefaults';
import { getUsdToEur } from '../../src/lib/pricing';

export const GEMINI_IMAGE_MODEL = 'gemini-3.1-flash-lite-image';
export const AGNES_IMAGE_TERTIARY = 'agnes-image-2.5-flash';
export const CLOUDFLARE_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
export const POLLINATIONS_IMAGE_MODEL = 'flux';
export const OPENROUTER_IMAGE_MODEL = 'google/gemini-3.1-flash-lite-image';
/** Estimation haute (€) d'une image payante OpenRouter, avant d'engager l'appel. Mesuré : ~0,031 €. */
export const PAID_IMAGE_ESTIMATE_EUR = 0.04;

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
  /** URL distante (Agnes) ou data: URL (b64 / Gemini / Cloudflare / Pollinations / OpenRouter). */
  image: string;
  revisedPrompt?: string | null;
  taskId?: string;
  attempts: ImageAttempt[];
  /** « free » = aucun débit ; « paid » = dépense réelle (plafonnée). */
  tier: Tier;
  /** Libellé lisible par l'utilisateur (ex. « Agnes 2.0 Flash »). */
  label: string;
  /** Image avec filigrane du service (Pollinations). */
  watermark: boolean;
  /** Dépense estimée/mesurée en € (0 si gratuit). */
  costEur: number;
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
  cloudflareToken?: string;
  cloudflareAccountId?: string;
  openrouterKey?: string;
  /** Autorise le service public Pollinations (filigrane, prompt envoyé en clair). Défaut : non. */
  allowPublicFree?: boolean;
  /** Autorise l'étape payante de dernier recours (sous plafond quotidien). Défaut : non. */
  allowPaid?: boolean;
  budget?: PaidBudgetGuard;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
  cooldowns?: CooldownStore;
  env?: NodeJS.ProcessEnv;
}

export interface ImageStep {
  provider: ProviderId;
  model: string;
  key: string;
  tier: Tier;
  label: string;
}

const PROVIDER_LABEL: Record<string, string> = {
  agnes: 'Agnes',
  cloudflare: 'Cloudflare FLUX',
  gemini: 'Gemini',
  pollinations: 'Pollinations FLUX',
  openrouter: 'OpenRouter',
};

function labelOf(provider: ProviderId, model: string): string {
  if (provider === 'agnes') return `Agnes ${model.replace(/^agnes-image-/, '').replace(/-flash$/, '')} Flash`;
  if (provider === 'cloudflare') return 'Cloudflare FLUX.1 schnell';
  if (provider === 'pollinations') return 'Pollinations FLUX';
  if (provider === 'gemini') return 'Gemini Image';
  if (provider === 'openrouter') return 'Gemini Image (OpenRouter, payant)';
  return `${provider} ${model}`;
}

export type ImageStepInput = Pick<ImageChainInput, 'agnesModel' | 'agnesKey' | 'geminiKey' | 'cloudflareToken' | 'cloudflareAccountId' | 'openrouterKey' | 'allowPublicFree' | 'allowPaid' | 'inputImages'>;

/** Ordre des étapes : gratuit d'abord, payant en tout dernier (et seulement si autorisé). */
export function imageChainSteps(input: ImageStepInput, env: NodeJS.ProcessEnv = process.env): ImageStep[] {
  const steps: ImageStep[] = [];
  const add = (provider: ProviderId, model: string, key: string) =>
    steps.push({ provider, model, key, tier: tierOf(provider, model, env), label: labelOf(provider, model) });
  if (input.agnesKey) {
    const wanted = input.agnesModel && /^agnes-image-/i.test(input.agnesModel) ? input.agnesModel : AGNES_IMAGE_PRIMARY;
    const order = [wanted, AGNES_IMAGE_PRIMARY, AGNES_IMAGE_SECONDARY, AGNES_IMAGE_TERTIARY].filter((m, i, a) => a.indexOf(m) === i);
    for (const model of order) add('agnes', model, input.agnesKey);
  }
  // Retouche (image(s) en entrée) : seul Agnes sait la faire. Les autres générateurs ignoreraient les images.
  if (input.inputImages?.length) return steps;
  if (input.cloudflareToken && input.cloudflareAccountId) add('cloudflare', CLOUDFLARE_IMAGE_MODEL, input.cloudflareToken);
  if (input.geminiKey) add('gemini', GEMINI_IMAGE_MODEL, input.geminiKey);
  if (input.allowPublicFree) add('pollinations', POLLINATIONS_IMAGE_MODEL, 'public');
  if (input.allowPaid && input.openrouterKey) steps.push({ provider: 'openrouter', model: OPENROUTER_IMAGE_MODEL, key: input.openrouterKey, tier: 'paid', label: labelOf('openrouter', OPENROUTER_IMAGE_MODEL) });
  return steps;
}

function agnesRequest(step: ImageStep, input: ImageChainInput) {
  const extra: Record<string, unknown> = { response_format: 'url' };
  if (input.inputImages?.length) extra.image = input.inputImages;
  return {
    url: `${providerApiBase('agnes')}/images/generations`,
    headers: { Authorization: `Bearer ${step.key}`, 'Content-Type': 'application/json', 'X-Anonymize': 'true', 'X-Data-Collection': 'deny' },
    body: { model: step.model, prompt: input.prompt, size: `${input.width}x${input.height}`, extra_body: extra },
  };
}

function geminiRequest(step: ImageStep, input: ImageChainInput) {
  const ratio = ['16:9', '9:16', '4:3', '3:4'].includes(input.aspectRatio || '') ? input.aspectRatio : '1:1';
  return {
    url: `${providerApiBase('gemini')}/models/${step.model}:generateContent`,
    headers: { 'x-goog-api-key': step.key, 'Content-Type': 'application/json' },
    body: {
      contents: [{ role: 'user', parts: [{ text: input.prompt }] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: ratio } },
    },
  };
}

function openRouterRequest(step: ImageStep, input: ImageChainInput) {
  const ratio = ['16:9', '9:16', '4:3', '3:4'].includes(input.aspectRatio || '') ? input.aspectRatio : '1:1';
  return {
    url: `${providerApiBase('openrouter')}/images`,
    headers: { Authorization: `Bearer ${step.key}`, 'Content-Type': 'application/json' },
    // Rétention zéro imposée (data_collection=deny + zdr) : aucune exemption.
    body: { model: step.model, prompt: input.prompt, aspect_ratio: ratio, provider: openRouterPrivacyProvider() },
  };
}

async function pollinationsImage(input: ImageChainInput, ctx: AiAdapterContext): Promise<string> {
  const w = Math.min(Math.max(Math.round(input.width) || 1024, 256), 1536);
  const h = Math.min(Math.max(Math.round(input.height) || 1024, 256), 1536);
  // Service public : le prompt est masqué ici même si l'appelant l'a déjà fait (garde idempotent).
  const safePrompt = guardThirdPartyPrompt(input.prompt.slice(0, 900));
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(safePrompt)}?model=${POLLINATIONS_IMAGE_MODEL}&width=${w}&height=${h}&nologo=true`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ctx.timeoutMs);
  try {
    const res = await ctx.fetchImpl(url, { signal: controller.signal });
    if (res.status === 429) throw new AiProviderError('pollinations', 'rate_limit', 'Pollinations : limite atteinte (HTTP 429).', { status: 429 });
    if (!res.ok) throw new AiProviderError('pollinations', 'http', `Pollinations a répondu HTTP ${res.status}.`, { status: res.status });
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (!type.startsWith('image/')) throw new AiProviderError('pollinations', 'empty', 'Pollinations n’a pas renvoyé une image.');
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length < 1000) throw new AiProviderError('pollinations', 'empty', 'Pollinations a renvoyé une image vide.');
    return `data:${type.split(';')[0]};base64,${bytes.toString('base64')}`;
  } catch (err: any) {
    if (err instanceof AiProviderError) throw err;
    if (err?.name === 'AbortError') throw new AiProviderError('pollinations', 'timeout', 'Délai dépassé pour Pollinations.');
    throw new AiProviderError('pollinations', 'network', `Connexion à Pollinations impossible : ${err?.message || 'erreur réseau'}.`);
  } finally {
    clearTimeout(timer);
  }
}

/** Disjoncteur : échecs techniques consécutifs par étape (par store de pauses). */
const streaks = new WeakMap<CooldownStore, Map<string, number>>();
const TECHNICAL_KINDS = new Set(['http', 'timeout', 'network', 'empty']);
const BREAKER_THRESHOLD = 3;

function frenchKind(kind?: string): string {
  switch (kind) {
    case 'rate_limit': return 'quota atteint';
    case 'credit': return 'crédit épuisé';
    case 'not_found': return 'modèle indisponible';
    case 'auth': return 'clé refusée';
    case 'timeout': return 'trop lent';
    case 'network': return 'réseau injoignable';
    case 'circuit_open': return 'en pause après des pannes répétées';
    case 'budget': return 'plafond payant du jour atteint';
    case 'empty': return 'aucune image renvoyée';
    default: return 'erreur du service';
  }
}

export async function generateImageChain(input: ImageChainInput): Promise<ImageChainSuccess> {
  const env = input.env ?? process.env;
  const cooldowns = input.cooldowns ?? sharedCooldowns;
  const budget = input.budget ?? sharedPaidBudget;
  const steps = imageChainSteps(input, env);
  const attempts: ImageAttempt[] = [];
  if (steps.length === 0) {
    const edit = input.inputImages?.length;
    throw new ImageChainError(
      edit
        ? 'La retouche d’image nécessite une clé Agnes (seul Agnes sait modifier une image existante). Ajoutez-la dans le Coffre API.'
        : 'Aucun générateur d’image disponible. Ajoutez une clé gratuite (Agnes, Cloudflare Workers AI ou Gemini) dans le Coffre API, ou activez le service public gratuit Pollinations.',
      [],
      400
    );
  }
  const streakMap = streaks.get(cooldowns) ?? new Map<string, number>();
  streaks.set(cooldowns, streakMap);

  for (const step of steps) {
    const cdKey = CooldownStore.key(step.provider, step.key, step.model);
    const paused = cooldowns.active(step.provider, step.key, step.model);
    if (paused) {
      attempts.push({ provider: step.provider, model: step.model, ok: false, kind: paused.kind, reason: `En pause ${paused.remainingSec} s (${paused.kind}) : ${paused.reason}` });
      continue;
    }
    const paid = step.tier === 'paid';
    if (paid) {
      const decision = budget.check(PAID_IMAGE_ESTIMATE_EUR, env);
      if (!decision.allowed) {
        attempts.push({ provider: step.provider, model: step.model, ok: false, kind: 'budget', reason: decision.message });
        continue;
      }
    }
    const ctx: AiAdapterContext = {
      decision: assessRequest({ text: '', env, allProviders: [step.provider] }),
      apiKey: step.key,
      fetchImpl: input.fetchImpl ?? globalThis.fetch,
      timeoutMs: input.timeoutMs ?? 60_000,
      maxAttempts: input.maxAttempts ?? 2,
      sleep: input.sleep,
      cloudflareAccountId: input.cloudflareAccountId,
    };
    try {
      let image = '';
      let revisedPrompt: string | null | undefined;
      let taskId: string | undefined;
      let costEur = 0;
      if (step.provider === 'cloudflare') {
        const out = await cloudflareImage(input.prompt, step.model, ctx);
        image = `data:${out.mime};base64,${out.bytes.toString('base64')}`;
      } else if (step.provider === 'pollinations') {
        image = await pollinationsImage(input, ctx);
      } else {
        const req = step.provider === 'agnes' ? agnesRequest(step, input) : step.provider === 'openrouter' ? openRouterRequest(step, input) : geminiRequest(step, input);
        const { json } = await callJson(ctx, { provider: step.provider, url: req.url, headers: req.headers, body: req.body });
        if (step.provider === 'agnes') {
          const item = json?.data?.[0];
          image = item?.url || (item?.b64_json ? `data:image/png;base64,${item.b64_json}` : '');
          revisedPrompt = item?.revised_prompt ?? null;
          taskId = json?.task_id;
        } else if (step.provider === 'openrouter') {
          const item = json?.data?.[0];
          if (item?.b64_json) image = `data:${item.media_type || 'image/png'};base64,${item.b64_json}`;
          const usd = Number(json?.usage?.cost);
          costEur = Number.isFinite(usd) && usd > 0 ? usd * getUsdToEur() : PAID_IMAGE_ESTIMATE_EUR;
        } else {
          for (const p of json?.candidates?.[0]?.content?.parts ?? []) {
            const d = p?.inlineData ?? p?.inline_data;
            if (d?.data) { image = `data:${d.mimeType || d.mime_type || 'image/png'};base64,${d.data}`; break; }
          }
        }
      }
      if (!image) throw new AiProviderError(step.provider, 'empty', `${step.model} n'a renvoyé aucune image.`);
      if (paid) budget.record(costEur || PAID_IMAGE_ESTIMATE_EUR);
      streakMap.delete(cdKey);
      attempts.push({ provider: step.provider, model: step.model, ok: true });
      return {
        provider: step.provider, model: step.model, image, revisedPrompt, taskId, attempts,
        tier: step.tier, label: step.label, watermark: step.provider === 'pollinations', costEur: paid ? costEur || PAID_IMAGE_ESTIMATE_EUR : 0,
      };
    } catch (err) {
      const pe = err instanceof AiProviderError ? err : new AiProviderError(step.provider, 'network', err instanceof Error ? err.message : 'Erreur inconnue');
      attempts.push({ provider: step.provider, model: step.model, ok: false, kind: pe.kind, reason: pe.message });
      const plan = cooldownPlan(pe, env);
      if (plan) {
        const key = plan.scope === 'account' ? CooldownStore.accountKey(step.provider, step.key) : cdKey;
        cooldowns.set(key, plan.seconds, pe.kind, pe.message);
      } else if (pe.kind === 'auth') {
        cooldowns.set(CooldownStore.accountKey(step.provider, step.key), 600, 'auth', pe.message);
      } else if (TECHNICAL_KINDS.has(pe.kind)) {
        const n = (streakMap.get(cdKey) ?? 0) + 1;
        streakMap.set(cdKey, n);
        if (n >= BREAKER_THRESHOLD) {
          cooldowns.set(cdKey, 120, 'circuit_open', `${n} échecs techniques consécutifs`);
          streakMap.delete(cdKey);
        }
      }
    }
  }

  const kinds = attempts.map((a) => a.kind);
  const allQuota = kinds.every((k) => k === 'rate_limit' || k === 'credit' || k === 'budget');
  const allAuth = kinds.length > 0 && kinds.every((k) => k === 'auth');
  const status = allAuth ? 401 : allQuota ? 429 : 502;
  const detail = attempts.map((a) => `${PROVIDER_LABEL[a.provider] ?? a.provider} (${a.model}) : ${frenchKind(a.kind)}`).join(' ; ');
  const hint = allQuota
    ? 'Les quotas gratuits sont atteints : réessayez dans quelques minutes.'
    : 'Réessayez dans un instant ou ajoutez une autre clé gratuite dans le Coffre API.';
  throw new ImageChainError(`Aucune image n’a pu être créée. ${hint} Détail : ${detail}.`, attempts, status);
}
