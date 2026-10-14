/**
 * Orchestrateur serveur : classification, filtrage par POLITIQUE puis par QUOTA,
 * disjoncteur, bascule, contrôle qualité avant rendu.
 *
 * Invariant : la liste des candidats est filtrée par assessment.allowedProviders AVANT
 * toute tentative. Une bascule ne relâche jamais la politique.
 */
import { classifyTask } from '../../src/lib/aiRouter/taskClassifier';
import { CircuitBreaker } from '../../src/lib/aiRouter/circuitBreaker';
import { QualityGate } from '../../src/lib/aiRouter/qualityGate';
import type { RouterMessage, RoutingStrategy, TaskIntent } from '../../src/lib/aiRouter/types';
import { MASTER_MODELS_CATALOG, USD_TO_EUR } from '../../src/lib/pricing';
import { assessRequest, messagesToText, paidProvidersFromEnv, PrivacyRefusalError, redactText, type PrivacyAssessment } from './policy';
import { PROVIDER_RETENTION } from './policy';
import type { AiQuota, PeekDecision, QuotaSource } from './quota';
import * as gemini from './adapters/gemini';
import * as openrouter from './adapters/openrouter';
import * as groq from './adapters/groq';
import * as mistral from './adapters/mistral';
import * as cloudflare from './adapters/cloudflare';
import { AiProviderError, type AiAdapterContext, type AiProviderResult, type AiRunRequest, type AiUsage, type ChatMessage, type ProviderId } from './types';

export const TEXT_PROVIDERS: ProviderId[] = ['openrouter', 'gemini', 'groq', 'mistral', 'cloudflare'];

export interface Candidate {
  provider: ProviderId;
  model: string;
}

/** Ordre de bascule par stratégie. Les modèles par défaut sont surchargeables par env. */
export function candidatesFor(strategy: RoutingStrategy, env: NodeJS.ProcessEnv = process.env): Candidate[] {
  const geminiFlash = env.AI_MODEL_GEMINI_FLASH || 'gemini-2.5-flash';
  const geminiLite = env.AI_MODEL_GEMINI_LITE || 'gemini-2.5-flash-lite';
  const geminiPro = env.AI_MODEL_GEMINI_PRO || 'gemini-2.5-pro';
  const groqModel = env.AI_MODEL_GROQ || 'llama-3.3-70b-versatile';
  const mistralModel = env.AI_MODEL_MISTRAL || 'mistral-small-latest';
  const cfModel = env.AI_MODEL_CLOUDFLARE || '@cf/meta/llama-3.1-8b-instruct';
  const orFree = 'openrouter/free';
  const orAuto = 'openrouter/auto';
  switch (strategy) {
    case 'FREE':
      return [
        { provider: 'groq', model: groqModel },
        { provider: 'gemini', model: geminiLite },
        { provider: 'mistral', model: mistralModel },
        { provider: 'cloudflare', model: cfModel },
        { provider: 'openrouter', model: orFree },
      ];
    case 'ECO':
      return [
        { provider: 'gemini', model: geminiLite },
        { provider: 'openrouter', model: orFree },
        { provider: 'groq', model: groqModel },
      ];
    case 'MAX_QUALITY':
      return [
        { provider: 'gemini', model: geminiPro },
        { provider: 'openrouter', model: orAuto },
        { provider: 'gemini', model: geminiFlash },
      ];
    case 'BALANCED':
    default:
      return [
        { provider: 'gemini', model: geminiFlash },
        { provider: 'openrouter', model: orAuto },
        { provider: 'groq', model: groqModel },
      ];
  }
}

export interface PriceInfo {
  costEur: number | null;
  known: boolean;
}

/**
 * Coût en euros. null = tarif inconnu (jamais 0 par défaut). 0 = modèle déclaré gratuit au catalogue
 * ou variante ':free' d'OpenRouter.
 */
export function priceEur(provider: ProviderId, model: string, usage: AiUsage): PriceInfo {
  if (provider === 'openrouter' && (model === 'openrouter/free' || model.endsWith(':free'))) return { costEur: 0, known: true };
  const entry = MASTER_MODELS_CATALOG.find((m: any) => m.id === model) as any;
  if (!entry || !entry.pricing) return { costEur: null, known: false };
  if (entry.cost === 'free') return { costEur: 0, known: true };
  if (!usage.measured) return { costEur: null, known: false };
  const usd =
    (usage.promptTokens / 1_000_000) * entry.pricing.promptPerM + (usage.completionTokens / 1_000_000) * entry.pricing.completionPerM;
  return { costEur: Number((usd * USD_TO_EUR).toFixed(5)), known: true };
}

export interface FallbackRecord {
  provider: ProviderId;
  model: string;
  reason: string;
}

export interface OrchestratorInput {
  messages: ChatMessage[];
  systemInstruction?: string;
  strategy?: RoutingStrategy;
  /** Fournisseur préféré (placé en tête, les autres restent des secours). */
  provider?: ProviderId;
  /** Modèle explicite, essayé en premier. */
  model?: string;
  temperature?: number;
  maxOutputTokens?: number;
  zeroRetentionPreference?: boolean | null;
  /** Clés fournies par l'utilisateur (coffre). Prioritaires sur les clés serveur. */
  apiKeys?: Partial<Record<ProviderId, string>>;
  subject: string;
}

export interface OrchestratorDeps {
  quota: AiQuota;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  serverKeys: Partial<Record<ProviderId, string>>;
  cloudflareAccountId?: string;
  env?: NodeJS.ProcessEnv;
}

export interface OrchestratorOutput {
  text: string;
  model: string;
  provider: ProviderId;
  usage: AiUsage;
  costEur: number | null;
  privacy: { level: PrivacyAssessment['level']; zeroRetention: boolean; redacted: boolean; blocked: false };
  fallbacks: FallbackRecord[];
  quota: { quotaSource: QuotaSource; remaining?: number };
  intent: TaskIntent;
  strategy: RoutingStrategy;
}

export class AiOrchestratorError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fallbacks: FallbackRecord[];
  constructor(message: string, status: number, code: string, fallbacks: FallbackRecord[]) {
    super(message);
    this.name = 'AiOrchestratorError';
    this.status = status;
    this.code = code;
    this.fallbacks = fallbacks;
  }
}

/** Dispatch vers l'adaptateur. Un seul point d'entrée pour les adaptateurs texte. */
export async function dispatchText(req: AiRunRequest, ctx: AiAdapterContext): Promise<AiProviderResult> {
  switch (req.provider) {
    case 'openrouter': return openrouter.run(req, ctx);
    case 'gemini': return gemini.run(req, ctx);
    case 'groq': return groq.run(req, ctx);
    case 'mistral': return mistral.run(req, ctx);
    case 'cloudflare': return cloudflare.run(req, ctx);
    default:
      throw new AiProviderError(req.provider, 'unsupported', `${req.provider} ne sert pas de texte.`);
  }
}

/**
 * Prépare le contenu pour un fournisseur. Les fournisseurs sérieux (rétention zéro) reçoivent le
 * prompt tel quel. Un tiers qui COLLECTE reçoit une version masquée.
 */
function prepareFor(provider: ProviderId, messages: ChatMessage[], system?: string): { messages: ChatMessage[]; system?: string; redacted: boolean } {
  if (PROVIDER_RETENTION[provider] !== 'collects') return { messages, system, redacted: false };
  let redacted = false;
  const mask = (t: string) => {
    const r = redactText(t);
    if (r.text !== t) redacted = true;
    return r.text;
  };
  return {
    messages: messages.map((m) => ({ ...m, content: mask(m.content) })),
    system: system ? mask(system) : undefined,
    redacted,
  };
}

export async function runOrchestrated(input: OrchestratorInput, deps: OrchestratorDeps): Promise<OrchestratorOutput> {
  const env = deps.env ?? process.env;
  const strategy: RoutingStrategy = input.strategy ?? 'BALANCED';
  const fullText = messagesToText(input.messages) + (input.systemInstruction ? `\n${input.systemInstruction}` : '');

  // 1. POLITIQUE — décidée ici, une seule fois.
  const assessment = assessRequest({
    text: fullText,
    zeroRetentionPreference: input.zeroRetentionPreference,
    env,
    allProviders: TEXT_PROVIDERS,
    paidProviders: paidProvidersFromEnv(env),
  });

  // 2. CLASSIFICATION (réutilise le classifieur du client).
  const routerMessages: RouterMessage[] = input.messages.map((m, i) => ({ id: String(i), role: m.role, content: m.content }));
  const classification = classifyTask(routerMessages, false, false);

  // 3. ORDRE DES CANDIDATS.
  let candidates = candidatesFor(strategy, env);
  if (input.provider) {
    candidates = [...candidates.filter((c) => c.provider === input.provider), ...candidates.filter((c) => c.provider !== input.provider)];
  }
  if (input.model) {
    const provider = input.provider ?? inferProvider(input.model);
    candidates = [{ provider, model: input.model }, ...candidates];
  }

  await deps.quota.prime(input.subject, [...new Set(candidates.map((c) => c.provider))]);

  const fallbacks: FallbackRecord[] = [];
  const triedNoted = new Set<string>();
  const note = (c: Candidate, reason: string) => {
    fallbacks.push({ provider: c.provider, model: c.model, reason });
  };

  for (const c of candidates) {
    // 4a. POLITIQUE — jamais relâchée.
    if (!assessment.allowedProviders.includes(c.provider)) {
      if (!triedNoted.has(`pol:${c.provider}`)) {
        triedNoted.add(`pol:${c.provider}`);
        note(c, `Refusé par la politique de confidentialité (niveau ${assessment.level}, rétention zéro requise).`);
      }
      continue;
    }
    // 4b. CLÉ.
    const apiKey = input.apiKeys?.[c.provider] || deps.serverKeys[c.provider];
    if (!apiKey) {
      note(c, 'Aucune clé disponible (ni dans le coffre, ni côté serveur).');
      continue;
    }
    // 4c. DISJONCTEUR.
    if (CircuitBreaker.getHealth(c.provider) === 'TEMPORARILY_UNAVAILABLE') {
      note(c, 'Disjoncteur ouvert : fournisseur temporairement indisponible.');
      continue;
    }
    // 4d. QUOTA (synchrone).
    const q: PeekDecision = deps.quota.peek(input.subject, c.provider);
    if (q.allowed === false) {
      note(c, q.message);
      continue;
    }

    const prepared = prepareFor(c.provider, input.messages, input.systemInstruction);
    const req: AiRunRequest = {
      provider: c.provider,
      model: c.model,
      messages: prepared.messages,
      systemInstruction: prepared.system,
      temperature: input.temperature,
      maxOutputTokens: input.maxOutputTokens,
    };
    const ctx: AiAdapterContext = {
      decision: assessment,
      apiKey,
      fetchImpl: deps.fetchImpl,
      timeoutMs: deps.timeoutMs,
      cloudflareAccountId: deps.cloudflareAccountId,
    };

    try {
      const result = await dispatchText(req, ctx);
      // 5. CONTRÔLE QUALITÉ — dernier mot avant rendu.
      const gate = QualityGate.evaluate(classification.intent, result.text);
      if (gate.status === 'FAIL') {
        CircuitBreaker.recordFailure(c.provider, undefined, gate.notes.join(' '));
        note(c, `Contrôle qualité : ${gate.notes.join(' ')}`);
        continue;
      }
      CircuitBreaker.recordSuccess(c.provider);
      const price = priceEur(c.provider, result.model, result.usage);
      const quotaSource = await deps.quota.commit(
        input.subject,
        c.provider,
        { promptTokens: result.usage.promptTokens, completionTokens: result.usage.completionTokens, measured: result.usage.measured, costEur: price.costEur ?? 0 },
        result.rateLimit
      );
      return {
        text: result.text,
        model: result.model,
        provider: c.provider,
        usage: result.usage,
        costEur: price.costEur,
        privacy: { level: assessment.level, zeroRetention: assessment.zeroRetention, redacted: prepared.redacted, blocked: false },
        fallbacks,
        quota: { quotaSource, remaining: result.rateLimit?.remaining },
        intent: classification.intent,
        strategy,
      };
    } catch (err) {
      if (err instanceof PrivacyRefusalError) throw err;
      const pe = err instanceof AiProviderError ? err : new AiProviderError(c.provider, 'http', err instanceof Error ? err.message : 'Erreur inconnue.');
      CircuitBreaker.recordFailure(c.provider, pe.status, pe.message);
      if (pe.kind === 'rate_limit') {
        await deps.quota.recordRateLimit(input.subject, c.provider, pe.retryAfterSec, pe.remaining);
      }
      note(c, pe.message);
    }
  }

  // 6. Aucun candidat conforme et disponible : erreur honnête, jamais de réponse simulée.
  const policyBlocked = fallbacks.some((f) => f.reason.startsWith('Refusé par la politique'));
  if (policyBlocked && assessment.level === 'secret') {
    throw new AiOrchestratorError(
      'Contenu sensible détecté : aucun fournisseur conforme (rétention zéro) n’est disponible pour cette requête. Rien n’a été envoyé à un tiers non protégé.',
      422, 'PRIVACY_NO_COMPLIANT_PROVIDER', fallbacks
    );
  }
  const allRate = fallbacks.length > 0 && fallbacks.every((f) => /quota|pause|Budget|Quota/i.test(f.reason));
  throw new AiOrchestratorError(
    allRate
      ? 'Tous les fournisseurs disponibles sont limités pour le moment (quota ou pause). Réessayez plus tard.'
      : 'Aucun fournisseur n’a pu produire une réponse valide. Détails dans fallbacks.',
    allRate ? 429 : 502,
    allRate ? 'QUOTA_EXHAUSTED' : 'ALL_PROVIDERS_FAILED',
    fallbacks
  );
}

function inferProvider(model: string): ProviderId {
  if (model.startsWith('openrouter/') || model.includes(':free') || model.includes('/')) return 'openrouter';
  if (model.startsWith('gemini')) return 'gemini';
  if (model.startsWith('@cf/')) return 'cloudflare';
  return 'groq';
}
