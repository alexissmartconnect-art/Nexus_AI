/**
 * Orchestrateur serveur : classification, filtrage par POLITIQUE puis par QUOTA,
 * disjoncteur, bascule, contrôle qualité avant rendu.
 *
 * Invariant : la liste des candidats est filtrée par assessment.allowedProviders AVANT
 * toute tentative. Une bascule ne relâche jamais la politique.
 */
import { requestHasMedia, supportsNativePdf, supportsVision, withPdfText } from './chatMedia';
import { CostGuardError, sharedCostGuard, type Authorization as CostAuthorization, type CostGuard, type Quote as CostQuote } from '../cost/costGuard';
import { explainAuthError } from './regionDiagnosis';
import { findSuccessor, successorNotice, type SuccessorResult } from './modelSuccessor';
import { parseGeminiAlias, parseRecommendedModel, type GeminiModelDirectory, type ModelReplacementStore } from './modelResolver';
import { isCatalogProvider, type LiveModelCatalog } from './liveCatalog';
import { classifyTask } from '../../src/lib/aiRouter/taskClassifier';
import { CircuitBreaker } from '../../src/lib/aiRouter/circuitBreaker';
import { breakerKey } from './breakerKey';
import { resolveAnthropicModel } from '../../src/lib/anthropicModels';
import { QualityGate } from '../../src/lib/aiRouter/qualityGate';
import type { RouterMessage, RoutingStrategy, TaskIntent } from '../../src/lib/aiRouter/types';
import { MASTER_MODELS_CATALOG, getUsdToEur } from '../../src/lib/pricing';
import { providerKeyUrl } from '../../src/lib/providerUrls';
import { assessRequest, messagesToText, paidProvidersFromEnv, PrivacyRefusalError, redactText, type PrivacyAssessment } from './policy';
import { PROVIDER_RETENTION } from './policy';
import type { AiQuota, PeekDecision, QuotaSource } from './quota';
import { supportsWebSearch } from './webSearch';
import { currentDateContext, needsLiveSearch } from '../../src/lib/liveFreshness';
import { CAPABILITIES } from './capability';
import * as gemini from './adapters/gemini';
import * as openrouter from './adapters/openrouter';
import * as groq from './adapters/groq';
import * as mistral from './adapters/mistral';
import * as huggingface from './adapters/huggingface';
import * as ifm from './adapters/ifm';
import * as meta from './adapters/meta';
import * as zai from './adapters/zai';
import { HF_DEFAULT_MODEL, sharedHfCatalog } from './huggingfaceCatalog';
import { META_DEFAULT_MODEL, metaPricePerM } from './metaCatalog';
import * as openai from './adapters/openai';
import * as anthropic from './adapters/anthropic';
import * as deepseek from './adapters/deepseek';
import * as qwen from './adapters/qwen';
import * as agnes from './adapters/agnes';
import * as cloudflare from './adapters/cloudflare';
import { CooldownStore, PaidBudgetGuard, cooldownPlan, estimateCallEur, isZaiFreeModel, orderFreeCascade, rotateFree, sharedCooldowns, sharedPaidBudget, tierOf, type Tier } from './freeTier';
import { OPENROUTER_FREE_ROUTER, type OpenRouterCatalog } from './openrouterCatalog';
import {
  CLOUDFLARE_LLAMA_8B,
  AGNES_FLASH,
  GEMINI_FLASH,
  GEMINI_FLASH_FAST,
  GEMINI_FLASH_LITE,
  DEEPSEEK_DIRECT_FLASH,
  GROQ_GPT_OSS_120B,
  OPENROUTER_FALLBACK,
  deepseekDirectToOpenRouter,
  inferProviderFromModelId,
  redirectDeadModel,
  stripRoutingPrefix,
} from '../../src/lib/modelDefaults';
import { AiProviderError, type AiAdapterContext, type AiProviderResult, type AiRunRequest, type AiUsage, type ChatMessage, type ProviderId } from './types';

export const TEXT_PROVIDERS: ProviderId[] = [
  'openrouter',
  'gemini',
  'groq',
  'mistral',
  'openai',
  'anthropic',
  'deepseek',
  'qwen',
  'agnes',
  'cloudflare',
  'huggingface',
  'ifm',
  'zai',
  'meta',
];

export function defaultModelFor(provider: ProviderId, env: NodeJS.ProcessEnv = process.env): string {
  switch (provider) {
    case 'gemini': return env.AI_MODEL_GEMINI_FLASH || GEMINI_FLASH;
    case 'openrouter': return 'openrouter/free';
    case 'groq': return env.AI_MODEL_GROQ || GROQ_GPT_OSS_120B;
    case 'mistral': return env.AI_MODEL_MISTRAL || 'mistral-small-latest';
    case 'openai': return env.AI_MODEL_OPENAI || 'gpt-4o-mini';
    case 'anthropic': return resolveAnthropicModel(env.AI_MODEL_ANTHROPIC);
    case 'deepseek': return env.AI_MODEL_DEEPSEEK || DEEPSEEK_DIRECT_FLASH;
    case 'qwen': return env.AI_MODEL_QWEN || env.AI_MODEL_QWEN_FREE || 'qwen3.8-flash';
    case 'agnes': return env.AI_MODEL_AGNES || AGNES_FLASH;
    case 'cloudflare': return env.AI_MODEL_CLOUDFLARE || CLOUDFLARE_LLAMA_8B;
    case 'huggingface': return env.AI_MODEL_HUGGINGFACE || HF_DEFAULT_MODEL;
    case 'ifm': return env.AI_MODEL_IFM || 'IFM/K2-Horizon-375B-A23B';
    case 'zai': return env.AI_MODEL_ZAI || 'glm-4.7-flash';
    case 'meta': return env.AI_MODEL_META || META_DEFAULT_MODEL;
    default: return 'openrouter/free';
  }
}

export interface Candidate {
  provider: ProviderId;
  model: string;
}

/** Ordre de bascule par stratégie. Les modèles par défaut sont surchargeables par env. */
export function candidatesFor(strategy: RoutingStrategy, env: NodeJS.ProcessEnv = process.env): Candidate[] {
  const geminiFlash = env.AI_MODEL_GEMINI_FLASH || GEMINI_FLASH;
  const geminiFast = env.AI_MODEL_GEMINI_FAST || GEMINI_FLASH_FAST;
  const geminiLite = env.AI_MODEL_GEMINI_LITE || GEMINI_FLASH_LITE;
  const geminiPro = env.AI_MODEL_GEMINI_PRO || 'gemini-3.1-pro-preview';
  const groqModel = env.AI_MODEL_GROQ || GROQ_GPT_OSS_120B;
  const cfModel = env.AI_MODEL_CLOUDFLARE || CLOUDFLARE_LLAMA_8B;
  const ifmModel = env.AI_MODEL_IFM || 'IFM/K2-Horizon-375B-A23B';
  const zaiText = env.AI_MODEL_ZAI || 'glm-4.7-flash';
  const orFree = 'openrouter/free';
  // Repli OpenRouter de la chaîne chat : gpt-4o-mini (≈ 0,15 $/M tokens, testé OK). Mettre
  // AI_MODEL_OPENROUTER_FALLBACK=openrouter/free pour revenir à un repli strictement gratuit.
  const orFallback = env.AI_MODEL_OPENROUTER_FALLBACK || OPENROUTER_FALLBACK;
  const orAuto = 'openrouter/auto';
  const geminiReserve = (env.AI_MODEL_GEMINI_RESERVE || 'gemini-3-flash-preview,gemma-4-26b-a4b-it')
    .split(',').map((m) => m.trim()).filter((m) => m && m !== geminiFlash && m !== geminiFast && m !== geminiLite);
  switch (strategy) {
    case 'FREE':
      return [
        { provider: 'ifm', model: ifmModel },
        { provider: 'zai', model: zaiText },
        { provider: 'groq', model: groqModel },
        { provider: 'gemini', model: geminiLite },
        { provider: 'openrouter', model: orFree },
        { provider: 'cloudflare', model: cfModel },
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
      // GRATUIT D'ABORD : gemini-3.8-flash → repli rapide gemini-3.5-flash → gemini-3.5-flash-lite → Groq gpt-oss-120b → OpenRouter
      // `:free` (catalogue vivant) ; Qwen (si clé) et Agnes sont ajoutés plus bas ; l'étape PAYANTE
      // (OpenRouter gpt-4o-mini) vient en tout dernier, derrière le plafond de dépense.
      // Réserves Gemini : chaque modèle a SON quota gratuit (par minute et par jour) sur la même clé —
      // vérifié en réel le 02/11/2026 (gemini-3-flash-preview, gemma-4-26b-a4b-it : 200).
      // Quand 3.5-flash sature (429), la cascade reste gratuite et capable (vision) au lieu de tomber sur le payant.
      // Charge répartie entre fournisseurs (limites mesurées le 02/11/2026) : on alterne pour ne pas
      // épuiser un seul quota. Groq : 1000 req/j, 8000 tok/min ; Gemini : quota par modèle ; Mistral : vision,
      // seulement si le plan gratuit est actif (sinon pause du compte sur 429 « limite 0 »).
      return [
        { provider: 'ifm', model: ifmModel },
        { provider: 'zai', model: zaiText },
        { provider: 'gemini', model: geminiFlash },
        ...(geminiFast !== geminiFlash ? [{ provider: 'gemini' as ProviderId, model: geminiFast }] : []),
        { provider: 'gemini', model: geminiLite },
        { provider: 'groq', model: groqModel },
        ...geminiReserve.map((model) => ({ provider: 'gemini' as ProviderId, model })),
        { provider: 'openrouter', model: orFree },
        { provider: 'cloudflare', model: cfModel },
        ...(orFallback !== orFree ? [{ provider: 'openrouter' as ProviderId, model: orFallback }] : []),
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
  // Modèles du palier gratuit Mistral : coût 0 (jamais d'alerte de coût sur la clé personnelle).
  if (provider === 'ifm' || provider === 'cloudflare' || (provider === 'zai' && isZaiFreeModel(model))) return { costEur: 0, known: true };
  if (provider === 'openrouter' && (model === 'openrouter/free' || model.endsWith(':free'))) return { costEur: 0, known: true };
  if (provider === 'meta') {
    const rate = metaPricePerM(model);
    if (!rate || !usage.measured) return { costEur: null, known: false };
    const usd = (usage.promptTokens / 1_000_000) * rate.inputPerM + (usage.completionTokens / 1_000_000) * rate.outputPerM;
    return { costEur: Number((usd * getUsdToEur()).toFixed(5)), known: true };
  }
  const entry = MASTER_MODELS_CATALOG.find((m: any) => m.id === model || (provider === 'openrouter' && m.id === `openrouter/${model}`)) as any;
  if (provider === 'huggingface' && !entry) {
    const hf = sharedHfCatalog.price(model);
    if (!hf || !usage.measured) return { costEur: null, known: false };
    const usd = (usage.promptTokens / 1_000_000) * hf.inputPerM + (usage.completionTokens / 1_000_000) * hf.outputPerM;
    return { costEur: Number((usd * getUsdToEur()).toFixed(5)), known: true };
  }
  if (!entry || !entry.pricing) return { costEur: null, known: false };
  if (entry.cost === 'free') return { costEur: 0, known: true };
  if (!usage.measured) return { costEur: null, known: false };
  const usd =
    (usage.promptTokens / 1_000_000) * entry.pricing.promptPerM + (usage.completionTokens / 1_000_000) * entry.pricing.completionPerM;
  return { costEur: Number((usd * getUsdToEur()).toFixed(5)), known: true };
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
  /** Recherche web temps réel demandée (bascule « Web Actif » du client). */
  webSearch?: boolean;
  /**
   * Chat/ORB : question d'actualité détectée (météo, infos, cours…) ⇒ recherche web automatique, sur Gemini GRATUIT
   * uniquement (jamais le plugin OpenRouter, facturé). Sans Gemini utilisable : réponse marquée « peut ne pas être à jour ».
   */
  autoWebSearch?: boolean;
  /** Fuseau IANA de l'utilisateur pour la date injectée (repli Europe/Paris). */
  timeZone?: string;
  zeroRetentionPreference?: boolean | null;
  /** Clés fournies par l'utilisateur (coffre). Prioritaires sur les clés serveur. */
  apiKeys?: Partial<Record<ProviderId, string>>;
  subject: string;
  /** Identifiant opaque de conversation (en-tête X-Session-ID pour IFM). Jamais un e-mail ni un uid brut. */
  sessionId?: string;
  /** Palier gratuit UNIQUEMENT : tout candidat payant est retiré de la cascade (mini-agent : aucune dépense silencieuse). */
  freeOnly?: boolean;
  /**
   * Routes utilisateur (/api/ai/run…) : un palier PAYANT n'est jamais atteint sans estimation ni confirmation explicite.
   * Sans jeton valide (`paidConfirmToken`, à usage unique, lié à l'estimation), le candidat payant est écarté et la requête
   * échoue en 402 PAID_CONFIRMATION_REQUIRED avec le montant. S'applique aussi aux clés personnelles (BYOK).
   * Le mini-agent ne l'active pas : il garde ses propres plafonds (DEFAULT_PAID_CAPS).
   */
  requirePaidConfirmation?: boolean;
  paidConfirmToken?: string;
  /** Couples fournisseur+modèle à ne pas utiliser (bascule de modèle après une sortie invalide). */
  excludeCandidates?: Array<{ provider: ProviderId; model: string }>;
  /** Seul le modèle épinglé (`provider`+`model`) est tenté : aucune cascade (mini-agent : rôle payant plafonné). */
  pinnedOnly?: boolean;
  /** Choix explicite d'une fiche : sans clé pour ce fournisseur, erreur claire (lien de clé) au lieu d'une bascule silencieuse. */
  requireChosenKey?: boolean;
  /** Mention payante (@claude, @gpt…) proposée APRÈS les gratuits : l'accord explicite est exigé même sur clé perso. */
  askBeforePaid?: boolean;
  /** Ordre de préférence de l'utilisateur (Réglages > Routeur), appliqué derrière le modèle demandé. */
  preferredModels?: string[];
  /** Région choisie par l'utilisateur pour les fournisseurs à clés régionales (coffre : réglages du compte). */
  providerRegions?: Partial<Record<string, { region?: string; workspaceId?: string }>>;
}

export interface OrchestratorDeps {
  quota: AiQuota;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  serverKeys: Partial<Record<ProviderId, string>>;
  cloudflareAccountId?: string;
  env?: NodeJS.ProcessEnv;
  /** Pauses par fournisseur+clé+modèle (429, crédit, 404). Défaut : instance partagée du processus. */
  cooldowns?: CooldownStore;
  /** Garde-fou de coût (plafonds par utilisateur, jeton de confirmation). Défaut : instance partagée. */
  costGuard?: CostGuard;
  /** Plafond de dépense payante. Défaut : instance partagée du processus. */
  paidBudget?: PaidBudgetGuard;
  /** Catalogue vivant des modèles OpenRouter gratuits ; absent = on n'envoie que `openrouter/free`. */
  freeCatalog?: OpenRouterCatalog;
  /** Catalogue vivant par fournisseur (/models de la clé) : sert à trouver un successeur quand un modèle est retiré. */
  liveCatalog?: LiveModelCatalog;
  /**
   * Catalogue Gemini détaillé (alias logiques flash/pro/… → meilleur modèle actuel de la clé, cache par uid + clé)
   * et remplacements mémorisés des modèles retirés (404). Absent = alias statiques, aucun remplacement mémorisé.
   */
  geminiDirectory?: GeminiModelDirectory;
  /** Remplacements mémorisés pour les autres fournisseurs (défaut : ceux de geminiDirectory). */
  modelReplacements?: ModelReplacementStore;
  /** Horloge injectable (tests) pour la date ajoutée à chaque appel. */
  now?: () => number;
  /** Nouvelles tentatives HTTP par appel (défaut 2) et attente injectable (tests). */
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Flux mot à mot : appelé à chaque jeton réellement reçu (jamais avant le premier). */
  onDelta?: (chunk: string) => void;
}

export interface OrchestratorOutput {
  text: string;
  model: string;
  provider: ProviderId;
  usage: AiUsage;
  costEur: number | null;
  /** Palier réellement utilisé : 'free' (quota gratuit) ou 'paid' (dépense comptée au plafond). */
  tier: Tier;
  paidBudget?: { spentEur: number; capEur: number };
  /** Information non bloquante : appel payant direct sur la clé personnelle choisie par l'utilisateur (montant estimé). */
  costNotice?: string;
  privacy: { level: PrivacyAssessment['level']; zeroRetention: boolean; redacted: boolean; blocked: false };
  fallbacks: FallbackRecord[];
  quota: { quotaSource: QuotaSource; remaining?: number };
  intent: TaskIntent;
  strategy: RoutingStrategy;
  /** État réel de la recherche web : demandée, effectivement appliquée, sources retournées. */
  webSearch: { requested: boolean; applied: boolean; sources: Array<{ title: string; url: string }>; auto?: boolean };
  /** Trace de raisonnement IFM à rejouer dans l'historique. Peut être "". */
  reasoning_content?: string;
}

export class AiOrchestratorError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fallbacks: FallbackRecord[];
  /** 402 PAID_CONFIRMATION_REQUIRED : montant estimé, message d'alerte et jeton à usage unique à renvoyer après accord. */
  paid?: { quote: CostQuote; confirmToken?: string; confirmExpiresAt?: number; code: string };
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
    case 'openai': return openai.run(req, ctx);
    case 'anthropic': return anthropic.run(req, ctx);
    case 'deepseek': return deepseek.run(req, ctx);
    case 'qwen': return qwen.run(req, ctx);
    case 'agnes': return agnes.run(req, ctx);
    case 'cloudflare': return cloudflare.run(req, ctx);
    case 'huggingface': return huggingface.run(req, ctx);
    case 'ifm': return ifm.run(req, ctx);
    case 'zai': return zai.run(req, ctx);
    case 'meta': return meta.run(req, ctx);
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
  // Texte des PDF joints extrait AVANT l'analyse de confidentialité (il est donc lui aussi évalué/caviardé).
  if (requestHasMedia(input.messages).pdf) input = { ...input, messages: await withPdfText(input.messages) };
  const env = deps.env ?? process.env;
  // Budget temps GLOBAL de la cascade : sans lui, N fournisseurs lents × délai
  // unitaire pouvaient empiler plusieurs minutes avant la moindre réponse.
  const startedAt = Date.now();
  const deadlineMs = Number(env.AI_ORCHESTRATOR_DEADLINE_MS) > 0 ? Number(env.AI_ORCHESTRATOR_DEADLINE_MS) : 90_000;
  // Grâce : après la deadline douce, la cascade ne s'arrête plus — chaque candidat restant
  // est essayé avec une part équitable du budget restant (jamais « aucun modèle disponible »
  // alors qu'il en restait). Seul le plafond dur (deadline + grâce) borne le temps total.
  const graceMs = Number(env.AI_ORCHESTRATOR_GRACE_MS) > 0 ? Number(env.AI_ORCHESTRATOR_GRACE_MS) : 60_000;
  const hardDeadlineMs = deadlineMs + graceMs;
  const strategy: RoutingStrategy = input.strategy ?? 'BALANCED';
  // FRAÎCHEUR : date/heure du moment dans CHAQUE appel (tous fournisseurs, flux, membres d'équipe, agent),
  // placée APRÈS la consigne système pour garder un préfixe stable (cache de prompt des fournisseurs).
  const dateContext = currentDateContext((deps.now ?? Date.now)(), input.timeZone);
  const lastUserText = [...input.messages].reverse().find((m) => m.role === 'user')?.content;
  const autoWeb = input.autoWebSearch === true && input.webSearch !== true && !input.pinnedOnly && needsLiveSearch(typeof lastUserText === 'string' ? lastUserText : '');
  const fullText = messagesToText(input.messages) + (input.systemInstruction ? `\n${input.systemInstruction}` : '');

  // 1. POLITIQUE — décidée ici, une seule fois.
  // Toute clé fournie directement par l'utilisateur depuis son compte personnel (input.apiKeys)
  // est reconnue comme offre personnelle autorisée sans exiger AI_PAID_PROVIDERS dans .env.
  const personalProviders = Object.entries(input.apiKeys || {})
    .filter(([, k]) => typeof k === 'string' && k.trim().length > 0)
    .map(([p]) => p.toLowerCase());
  const paidProviders = Array.from(new Set([...paidProvidersFromEnv(env), ...personalProviders]));

  const assessment = assessRequest({
    text: fullText,
    zeroRetentionPreference: input.zeroRetentionPreference,
    env,
    allProviders: TEXT_PROVIDERS,
    paidProviders,
    providerRegions: input.providerRegions,
  });

  // 2. CLASSIFICATION (réutilise le classifieur du client).
  const routerMessages: RouterMessage[] = input.messages.map((m, i) => ({ id: String(i), role: m.role, content: m.content }));
  const classification = classifyTask(routerMessages, false, false);

  // 3. ORDRE DES CANDIDATS.
  let candidates = candidatesFor(strategy, env);
  // Clés personnelles : seuls les fournisseurs à PALIER GRATUIT rejoignent la
  // cascade automatique (chat + analyse gratuits uniquement — aucune dépense
  // silencieuse sur une clé payante). Un fournisseur payant reste utilisable
  // s'il est explicitement demandé (input.provider/model ci-dessous).
  for (const p of personalProviders as ProviderId[]) {
    if (TEXT_PROVIDERS.includes(p) && CAPABILITIES[p]?.freeTier && !candidates.some((c) => c.provider === p)) {
      candidates.push({ provider: p, model: defaultModelFor(p, env) });
    }
  }
  // Hugging Face : clé personnelle ⇒ candidat ajouté à la cascade ; orderFreeFirst le place après les gratuits
  // (palier PAYANT par défaut ⇒ estimation + confirmation exigées avant tout appel facturable).
  if (personalProviders.includes('huggingface') && !candidates.some((c) => c.provider === 'huggingface')) {
    candidates.push({ provider: 'huggingface', model: defaultModelFor('huggingface', env) });
  }
  // Meta Muse : clé personnelle ⇒ candidat ajouté en fin de cascade (payant, jamais gratuit : estimation ≈ + confirmation
  // exigées avant tout appel facturable). Jamais de clé serveur injectée dans un compte utilisateur.
  if (personalProviders.includes('meta') && !candidates.some((c) => c.provider === 'meta')) {
    candidates.push({ provider: 'meta', model: defaultModelFor('meta', env) });
  }
  // Agnes AI : SECOURS texte uniquement — ajouté en toute fin de cascade quand
  // une clé est disponible (personnelle ou serveur), jamais en position ordinaire.
  if ((personalProviders.includes('agnes') || deps.serverKeys?.agnes) && !candidates.some((c) => c.provider === 'agnes')) {
    candidates.push({ provider: 'agnes', model: defaultModelFor('agnes', env) });
  }
  if (input.provider) {
    const hasPreferred = candidates.some((c) => c.provider === input.provider);
    if (!hasPreferred) {
      candidates = [{ provider: input.provider, model: input.model ? stripRoutingPrefix(redirectDeadModel(input.model), input.provider) : defaultModelFor(input.provider, env) }, ...candidates];
    } else {
      candidates = [...candidates.filter((c) => c.provider === input.provider), ...candidates.filter((c) => c.provider !== input.provider)];
    }
  }
  if (input.model) {
    // Un modèle retiré/mort est remplacé AVANT tout appel réseau (jamais de 404 volontaire).
    const requestedModel = redirectDeadModel(input.model);
    const provider = input.provider ?? inferProvider(requestedModel);
    candidates = [{ provider, model: stripRoutingPrefix(requestedModel, provider) }, ...candidates.filter((c) => !(c.provider === provider && c.model === stripRoutingPrefix(requestedModel, provider)))];
  }

  // 3a'. PRIORITÉ PERSONNELLE : les modèles GRATUITS listés passent juste derrière la tête demandée, dans l'ordre
  // choisi ; les payants listés restent derrière tous les gratuits (3e), donc toujours soumis à l'accord.
  const headCount = input.model ? 1 : input.provider ? candidates.filter((c) => c.provider === input.provider).length : 0;
  let preferredLead = 0;
  if (input.preferredModels?.length) {
    const head = candidates.slice(0, headCount);
    const rest = candidates.slice(headCount);
    const preferred: Candidate[] = [];
    for (const raw of input.preferredModels) {
      const id = redirectDeadModel(raw);
      const provider = inferProvider(id);
      const model = stripRoutingPrefix(id, provider);
      if (!TEXT_PROVIDERS.includes(provider) || tierOf(provider, model, env) !== 'free') continue;
      if ([...head, ...preferred].some((c) => c.provider === provider && c.model === model)) continue;
      const existing = rest.find((c) => c.provider === provider && c.model === model);
      if (existing) preferred.push(existing);
      else if (input.apiKeys?.[provider] || deps.serverKeys?.[provider]) preferred.push({ provider, model });
    }
    candidates = [...head, ...preferred, ...rest.filter((c) => !preferred.includes(c))];
    preferredLead = preferred.length;
  }

  // 3b. RECHERCHE WEB : les fournisseurs capables (grounding/plugin natif)
  // passent devant — sinon la demande web aboutissait chez un modèle hors-ligne.
  if (input.webSearch) {
    candidates = [
      ...candidates.filter((c) => supportsWebSearch(c.provider)),
      ...candidates.filter((c) => !supportsWebSearch(c.provider)),
    ];
  }

  // 3b'. ACTUALITÉ DÉTECTÉE (Chat/ORB) : Gemini gratuit (grounding Google) passe devant, sauf fiche imposée.
  if (autoWeb && !input.requireChosenKey) {
    const webFree = (c: Candidate) => c.provider === 'gemini' && tierOf(c.provider, c.model, env) === 'free';
    candidates = [...candidates.filter(webFree), ...candidates.filter((c) => !webFree(c))];
  }

  // 3c. AGNES = SECOURS : quoi qu'il arrive (ordre personnalisé, recherche web),
  // Agnes reste en fin de cascade texte — sauf demande explicite d'Agnes.
  const agnesExplicit = input.provider === 'agnes' || (input.model ? inferProvider(redirectDeadModel(input.model)) === 'agnes' : false);
  if (!agnesExplicit && candidates.some((c) => c.provider === 'agnes')) {
    candidates = [
      ...candidates.filter((c) => c.provider !== 'agnes'),
      ...candidates.filter((c) => c.provider === 'agnes'),
    ];
  }

  // 3d. QWEN gratuit (qwen3.8-flash) : rotation de charge, seulement si une clé existe.
  if ((personalProviders.includes('qwen') || deps.serverKeys?.qwen) && !candidates.some((c) => c.provider === 'qwen')) {
    candidates.push({ provider: 'qwen', model: env.AI_MODEL_QWEN_FREE || 'qwen3.8-flash' });
  }

  // 3e. GRATUIT D'ABORD (sauf MAX_QUALITY, choisi pour la qualité) : le modèle explicitement demandé
  // reste en tête, puis tous les paliers gratuits, puis les payants (derrière le plafond de dépense).
  if (strategy !== 'MAX_QUALITY') {
    const pinned = headCount + preferredLead;
    candidates = rotateFree(orderFreeCascade(candidates, env, pinned), env, pinned);
  }

  if (input.freeOnly) candidates = candidates.filter((c) => tierOf(c.provider, c.model, env) === 'free');
  if (input.excludeCandidates?.length) {
    const banned = input.excludeCandidates;
    candidates = candidates.filter((c) => !banned.some((b) => b.provider === c.provider && b.model === c.model));
  }

  // 3f. PIÈCES JOINTES : seuls les modèles capables de les lire restent (jamais d'image chez un modèle texte seul).
  // Gemini Flash (vision + PDF natif) en tête, puis OpenRouter vision gratuit. Le texte extrait du PDF voyage
  // toujours dans le message : un PDF seul peut donc aussi aller chez un modèle texte en dernier recours.
  const mediaNeeds = requestHasMedia(input.messages);
  const mediaDropped: Candidate[] = [];
  if (mediaNeeds.images || mediaNeeds.pdf) {
    const capable = (c: Candidate) =>
      (mediaNeeds.images ? supportsVision(c.provider, c.model) : true) && (mediaNeeds.pdfNeedsNative ? supportsNativePdf(c.provider, c.model) : true);
    const rank = (c: Candidate) =>
      (c.provider === 'zai' && supportsVision(c.provider, c.model) && tierOf(c.provider, c.model, env) === 'free' ? -1
        : c.provider === 'gemini' && supportsVision(c.provider, c.model) ? 0
        : supportsNativePdf(c.provider, c.model) && supportsVision(c.provider, c.model) ? 1 : 2) +
      (tierOf(c.provider, c.model, env) === 'free' ? 0 : 10);
    let kept = candidates.filter(capable);
    if (mediaNeeds.images && !kept.some((c) => c.provider === 'zai' && supportsVision('zai', c.model))) {
      kept.unshift({ provider: 'zai', model: env.AI_MODEL_ZAI_VISION || 'glm-4.6v-flash' });
    }
    if (!kept.some((c) => c.provider === 'gemini' && /flash/i.test(c.model))) kept.unshift({ provider: 'gemini', model: defaultModelFor('gemini', env) });
    if (!kept.some((c) => c.provider === 'openrouter' && c.model === 'openrouter/free')) kept.push({ provider: 'openrouter', model: 'openrouter/free' });
    const pinnedFirst = input.model && kept[0] && capable(candidates[0]) && candidates[0] === kept[0] ? [kept[0]] : [];
    kept = [...pinnedFirst, ...kept.filter((c) => !pinnedFirst.includes(c)).sort((a, b) => rank(a) - rank(b))];
    for (const c of candidates) if (!kept.includes(c) && !capable(c)) mediaDropped.push(c);
    candidates = input.freeOnly ? kept.filter((c) => tierOf(c.provider, c.model, env) === 'free') : kept;
  }

  // Fiche choisie explicitement sans clé : message clair, AUCUN autre fournisseur appelé à sa place.
  if (input.requireChosenKey && (input.model || input.provider)) {
    const chosen = input.provider ?? inferProvider(redirectDeadModel(input.model as string));
    const hasKey = Boolean(input.apiKeys?.[chosen] || (chosen !== 'mistral' && deps.serverKeys[chosen]));
    if (!hasKey) throw new AiOrchestratorError(missingChosenKeyMessage(chosen), 400, 'PROVIDER_KEY_MISSING', []);
  }

  // ÉPINGLAGE (mode Équipe, mini-agent) : seul le fournisseur demandé est tenté, jamais un autre en silence.
  // Filtré par fournisseur (et non « premier de la liste ») : si freeOnly a retiré le modèle épinglé, la liste
  // devient vide et l'erreur est honnête au lieu de basculer chez un autre fournisseur.
  if (input.pinnedOnly && (input.model || input.provider)) {
    const pinProvider = input.provider ?? inferProvider(redirectDeadModel(input.model as string));
    candidates = candidates.filter((c) => c.provider === pinProvider).slice(0, 1);
  }

  await deps.quota.prime(input.subject, [...new Set(candidates.map((c) => c.provider))]);

  const cooldowns = deps.cooldowns ?? sharedCooldowns;
  const paidBudget = deps.paidBudget ?? sharedPaidBudget;
  const promptChars = fullText.length;
  const fallbacks: FallbackRecord[] = [];
  const triedNoted = new Set<string>();
  let lateBudgetNoted = false;
  let paidRefusal: CostGuardError | null = null;
  let networkAttempts = 0;
  // CHOIX EXPLICITE DE L'UTILISATEUR + SA PROPRE CLÉ : l'appel est facturé par SON fournisseur, il l'a demandé :
  // il passe sans jeton (le montant estimé est seulement indiqué, `costNotice`). Seuls les replis automatiques
  // (autre fournisseur de la cascade, clé serveur) restent soumis à l'alerte + plafonds.
  const requestedModelId = input.model ? stripRoutingPrefix(redirectDeadModel(input.model), input.provider ?? inferProvider(redirectDeadModel(input.model))) : null;
  const requestedProvider: ProviderId | null = input.provider ?? (input.model ? inferProvider(redirectDeadModel(input.model)) : null);
  const derivedFromChoice = new Set<Candidate>();
  const isUserChoiceOnOwnKey = (c: Candidate): boolean => {
    if (input.askBeforePaid) return false;
    if (!input.apiKeys?.[c.provider]) return false;
    if (derivedFromChoice.has(c)) return true;
    if (!requestedProvider || c.provider !== requestedProvider) return false;
    return requestedModelId ? c.model === requestedModelId : true;
  };
  const note = (c: Candidate, reason: string) => {
    fallbacks.push({ provider: c.provider, model: c.model, reason });
  };
  for (const c of mediaDropped) note(c, mediaNeeds.images ? 'Écarté : ce modèle ne lit pas les images jointes.' : 'Écarté : ce modèle ne lit pas ce PDF (sans texte extractible).');

  // Bascule DeepSeek direct → DeepSeek via OpenRouter : sans clé DeepSeek, ou clé refusée (401) / solde épuisé (402).
  // Jamais en mode gratuit seul (le candidat OpenRouter est payant), jamais deux fois, et la politique/le plafond
  // de dépense s'appliquent ensuite comme pour tout autre candidat.
  const orKeyAvailable = Boolean(input.apiKeys?.openrouter || deps.serverKeys.openrouter);
  const openRouterEquivalentOf = (c: Candidate, why: string): boolean => {
    if (c.provider !== 'deepseek' || !orKeyAvailable || input.freeOnly || input.pinnedOnly) return false;
    const target: Candidate = { provider: 'openrouter', model: deepseekDirectToOpenRouter(c.model) };
    const banned = input.excludeCandidates?.some((b) => b.provider === target.provider && b.model === target.model);
    if (banned || candidates.some((x) => x.provider === target.provider && x.model === target.model)) return false;
    candidates.splice(candidates.indexOf(c) + 1, 0, target);
    // DeepSeek demandé explicitement + clé OpenRouter personnelle : l'équivalent OpenRouter est ce que l'utilisateur veut.
    if (isUserChoiceOnOwnKey(c) && input.apiKeys?.openrouter) derivedFromChoice.add(target);
    fallbacks.push({
      provider: c.provider,
      model: c.model,
      reason: `${why} Bascule automatique sur DeepSeek via OpenRouter (${target.model}).`,
    });
    return true;
  };

  const modelReplacements = deps.modelReplacements ?? deps.geminiDirectory?.replacements;
  /** Successeur inséré après un 404 → modèle mort qu'il remplace (mémorisé seulement si le successeur répond). */
  const pendingReplacement = new Map<Candidate, string>();
  for (const c of candidates) {
    // 4a. POLITIQUE — jamais relâchée.
    if (!assessment.allowedProviders.includes(c.provider)) {
      if (!triedNoted.has(`pol:${c.provider}`)) {
        triedNoted.add(`pol:${c.provider}`);
        note(c, `Refusé par la politique de confidentialité (niveau ${assessment.level}, rétention zéro requise).`);
        // DeepSeek direct n'offre pas de rétention zéro vérifiable : la même requête passe par OpenRouter (deny + zdr) si possible.
        openRouterEquivalentOf(c, 'DeepSeek direct non autorisé par la politique de confidentialité.');
      }
      continue;
    }
    // 4b. CLÉ.
    // Mistral : uniquement la clé personnelle (Réglages > Clés), jamais une clé serveur partagée entre comptes.
    const apiKey = input.apiKeys?.[c.provider] || (c.provider === 'mistral' ? undefined : deps.serverKeys[c.provider]);
    if (!apiKey) {
      if (!openRouterEquivalentOf(c, 'Aucune clé DeepSeek (ni dans le coffre, ni côté serveur).')) {
        note(c, 'Aucune clé disponible (ni dans le coffre, ni côté serveur).');
      }
      continue;
    }
    // 4b'. MODÈLE À JOUR — alias logique Gemini → meilleur modèle actuel listé pour CETTE clé ; modèle retiré
    // déjà rencontré (404) → remplaçant mémorisé pour ce compte, sans repasser par l'ancien nom.
    if (c.provider === 'gemini' && deps.geminiDirectory) {
      const alias = parseGeminiAlias(c.model);
      if (alias) {
        const resolved = await deps.geminiDirectory.resolveAlias(alias, { apiKey, uid: input.subject, fetchImpl: deps.fetchImpl });
        c.model = resolved.model;
      }
    }
    if (modelReplacements) {
      const replaced = modelReplacements.lookup(c.provider, input.subject, apiKey, c.model);
      if (replaced && replaced !== c.model) {
        fallbacks.push({ provider: c.provider, model: c.model, reason: `Modèle « ${c.model} » retiré chez ${c.provider} : remplacement mémorisé « ${replaced} ».` });
        c.model = replaced;
      }
    }
    // 4c. DISJONCTEUR — par fournisseur + clé + modèle (jamais global à tous les utilisateurs).
    const bk = breakerKey(c.provider, apiKey, c.model);
    if (CircuitBreaker.getHealth(bk) === 'TEMPORARILY_UNAVAILABLE') {
      note(c, 'Disjoncteur ouvert : fournisseur temporairement indisponible.');
      continue;
    }
    // 4c'. PAUSE (429/crédit/404 récents) — par fournisseur + clé + modèle, durée lue dans les en-têtes.
    // Recherche web Gemini : quota googleSearch distinct → pause propre (« modèle#web ») qui ne coupe pas le chat simple.
    const webKeyed = (input.webSearch === true || autoWeb) && c.provider === 'gemini';
    const cooldownModel = webKeyed ? `${c.model}#web` : c.model;
    const paused = cooldowns.active(c.provider, apiKey, c.model) ?? (webKeyed ? cooldowns.active(c.provider, apiKey, cooldownModel) : null);
    if (paused) {
      const switched = (paused.kind === 'credit' || paused.kind === 'auth') && openRouterEquivalentOf(c, `DeepSeek direct en pause (${paused.kind}) : ${paused.reason}.`);
      if (!switched) note(c, `En pause ${paused.remainingSec} s (${paused.kind}) : ${paused.reason}`);
      continue;
    }
    // 4c''. PLAFOND DE DÉPENSE — uniquement pour un palier payant sur clé SERVEUR (une clé
    // personnelle de l'utilisateur ne dépense pas le budget de l'opérateur).
    const tier = tierOf(c.provider, c.model, env);
    const serverBilled = tier === 'paid' && !input.apiKeys?.[c.provider];
    let estimatedEur = 0;
    if (serverBilled) {
      estimatedEur = estimateCallEur(c.model, promptChars, input.maxOutputTokens);
      const verdict = paidBudget.check(estimatedEur, env);
      if (!verdict.allowed) {
        note(c, verdict.message || 'Budget payant plafonné.');
        continue;
      }
      if (c.provider === 'openrouter' && deps.freeCatalog) {
        const minUsd = Number(env.AI_PAID_MIN_CREDIT_USD) >= 0 && env.AI_PAID_MIN_CREDIT_USD !== undefined ? Number(env.AI_PAID_MIN_CREDIT_USD) : 1;
        const left = await deps.freeCatalog.creditRemainingUsd(apiKey);
        if (left !== null && left < minUsd) {
          note(c, `Budget payant OpenRouter insuffisant (${left.toFixed(2)} $ restants < ${minUsd} $) : étape payante refusée.`);
          continue;
        }
      }
    }
    // 4d. QUOTA (synchrone).
    const q: PeekDecision = deps.quota.peek(input.subject, c.provider);
    if (q.allowed === false) {
      note(c, q.message);
      continue;
    }

    // 4e. BUDGET TEMPS — la deadline douce ne coupe plus la cascade : après elle, chaque
    // candidat restant est tenté avec une part équitable du budget restant (voir attemptTimeoutMs).
    // Seul le plafond dur arrête la boucle : jamais de « aucun modèle disponible » prématuré
    // alors que des candidats n'ont pas encore été essayés.
    const elapsedMs = Date.now() - startedAt;
    const fmtBudget = (ms: number) => (ms < 1000 ? `${ms} ms` : `${Math.round(ms / 1000)} s`);
    if (networkAttempts > 0 && elapsedMs >= hardDeadlineMs) {
      note(c, `Plafond temps global atteint (${fmtBudget(hardDeadlineMs)}) : cascade interrompue.`);
      break;
    }
    if (networkAttempts > 0 && elapsedMs >= deadlineMs && !lateBudgetNoted) {
      lateBudgetNoted = true;
      note(c, `Budget temps dépassé (${fmtBudget(deadlineMs)}) : tentative express sur les candidats restants.`);
    }
    // 4f. CONFIRMATION PAYANTE (routes utilisateur) : estimation + jeton à usage unique + plafonds par utilisateur,
    // y compris avec une clé personnelle. Jamais de dépense sans cela.
    let costAuth: CostAuthorization | null = null;
    let costNotice: string | undefined;
    const costGuard = deps.costGuard ?? sharedCostGuard();
    if (tier === 'paid' && input.requirePaidConfirmation) {
      if (isUserChoiceOnOwnKey(c)) {
        // Appel direct sur la clé personnelle du modèle choisi : jamais bloqué, simple information de coût.
        const eur = estimatedEur || estimateCallEur(c.model, promptChars, input.maxOutputTokens);
        costNotice = `Modèle payant sur votre propre clé ${c.provider} : coût estimé ≈ ${eur < 0.01 ? '< 0,01' : eur.toFixed(2).replace('.', ',')} € (facturé par ${c.provider}, pas par l'application).`;
      } else {
        if (paidRefusal) {
          note(c, 'Palier payant non confirmé : écarté.');
          continue;
        }
        try {
          estimatedEur = estimatedEur || estimateCallEur(c.model, promptChars, input.maxOutputTokens);
          costAuth = await costGuard.authorizeEstimate(
            input.subject,
            { modelId: `text:${c.provider}/${c.model}`, label: c.model, eur: estimatedEur, kind: 'text' },
            input.paidConfirmToken
          );
        } catch (e) {
          if (!(e instanceof CostGuardError)) throw e;
          paidRefusal = e;
          note(c, e.message);
          continue;
        }
      }
    }
    const releaseCost = async () => {
      if (costAuth) await costGuard.release(input.subject, costAuth).catch(() => undefined);
    };
    networkAttempts += 1;
    // Délai par tentative : avant la deadline douce, le budget restant (plafonné par deps.timeoutMs).
    // Après : part équitable du budget dur restant entre les candidats restants — un fournisseur
    // lent ne peut plus affamer les suivants (plancher 3 s, jamais plus de la moitié du budget
    // restant sauf pour le dernier candidat, qui hérite de tout ce qui reste).
    const remainingCandidates = Math.max(1, candidates.length - candidates.indexOf(c));
    const remainingHardMs = Math.max(0, hardDeadlineMs - (Date.now() - startedAt));
    const remainingSoftMs = deadlineMs - (Date.now() - startedAt);
    const attemptTimeoutMs = remainingSoftMs > 0
      ? Math.max(1_000, Math.min(deps.timeoutMs, remainingSoftMs))
      : Math.max(1_000, Math.min(deps.timeoutMs, Math.max(remainingHardMs / remainingCandidates, Math.min(3_000, remainingHardMs / 2))));

    // Recherche web demandée mais modèle hors-ligne : consigne explicite, sinon il invente des « actualités ».
    // OpenRouter facture TOUJOURS la recherche web (Exa/natif), même sur un modèle ':free' :
    // en stratégie FREE, pas de plugin web (coût 0 garanti) → réponse honnête hors-ligne.
    // Automatique : uniquement le grounding Gemini GRATUIT (aucun coût caché).
    const webUsable = input.webSearch === true
      ? supportsWebSearch(c.provider) && !(c.provider === 'openrouter' && strategy === 'FREE')
      : autoWeb && c.provider === 'gemini' && tier === 'free';
    const offlineWebNote = input.webSearch && !webUsable
      ? "Recherche web indisponible pour cette réponse (aucun accès Internet). Dis-le clairement en une phrase, n'invente aucune actualité, date d'événement ni source ; réponds seulement avec ce que tu sais de façon sûre."
      : autoWeb && !webUsable
      ? "Cette question porte sur une information récente et tu n'as PAS d'accès web pour cette réponse. Dis en une phrase que ta réponse peut ne pas être à jour, puis n'invente aucun chiffre, événement, date ni source."
      : '';
    const prepared = prepareFor(c.provider, input.messages, [input.systemInstruction, dateContext, offlineWebNote].filter(Boolean).join('\n\n'));
    const req: AiRunRequest = {
      provider: c.provider,
      model: c.model,
      messages: prepared.messages,
      systemInstruction: prepared.system,
      temperature: input.temperature,
      maxOutputTokens: input.maxOutputTokens,
      ...(webUsable ? { webSearch: true } : {}),
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    };
    // OpenRouter gratuit : repli côté serveur sur le catalogue vivant (`models`, 3 max).
    if (c.provider === 'openrouter' && tier === 'free' && deps.freeCatalog) {
      const chain = await deps.freeCatalog.fallbackChain((id) => cooldowns.active('openrouter', apiKey, id) !== null);
      if (c.model === OPENROUTER_FREE_ROUTER || c.model.endsWith(':free')) {
        req.fallbackModels = chain.filter((m) => m !== c.model);
        if (c.model === OPENROUTER_FREE_ROUTER) {
          // Routeur en dernier : les modèles vivants d'abord, `openrouter/free` ferme la chaîne.
          req.model = chain[0] ?? OPENROUTER_FREE_ROUTER;
          req.fallbackModels = chain.slice(1);
        }
      }
    }
    let streamCommitted = false;
    let streamedText = '';
    const ctx: AiAdapterContext = {
      decision: assessment,
      apiKey,
      fetchImpl: deps.fetchImpl,
      timeoutMs: attemptTimeoutMs,
      ...(deps.maxAttempts !== undefined ? { maxAttempts: deps.maxAttempts } : {}),
      ...(deps.sleep ? { sleep: deps.sleep } : {}),
      cloudflareAccountId: deps.cloudflareAccountId,
      ...(input.providerRegions?.[c.provider]
        ? { region: { id: input.providerRegions[c.provider]?.region, workspaceId: input.providerRegions[c.provider]?.workspaceId } }
        : {}),
      ...(deps.onDelta
        ? {
            onDelta: (chunk: string) => {
              if (!chunk) return;
              streamCommitted = true;
              streamedText += chunk;
              deps.onDelta?.(chunk);
            },
          }
        : {}),
    };

    try {
      const result = await dispatchText(req, ctx);
      if (modelReplacements) {
        const dead = pendingReplacement.get(c);
        if (dead) modelReplacements.remember(c.provider, input.subject, apiKey, dead, result.model || c.model);
        // L'adaptateur Gemini a suivi le modèle recommandé par Google dans un 404 : on le mémorise aussi.
        if (c.provider === 'gemini' && result.model && result.model !== req.model) modelReplacements.remember(c.provider, input.subject, apiKey, req.model, result.model);
      }
      // 5. CONTRÔLE QUALITÉ — dernier mot avant rendu.
      const gate = QualityGate.evaluate(classification.intent, result.text);
      if (gate.status === 'FAIL' && !streamCommitted) {
        CircuitBreaker.recordFailure(bk, undefined, gate.notes.join(' '));
        await releaseCost();
        note(c, `Contrôle qualité : ${gate.notes.join(' ')}`);
        continue;
      }
      if (gate.status === 'FAIL' && streamCommitted) {
        // Jetons déjà montrés : on ne bascule pas vers un autre fournisseur (textes mélangés).
        fallbacks.push({ provider: c.provider, model: req.model, reason: `Contrôle qualité (flux déjà commencé) : ${gate.notes.join(' ')}` });
      }
      CircuitBreaker.recordSuccess(bk);
      // Fenêtre de quota épuisée d'après les en-têtes : pause préventive plutôt qu'un 429 au prochain appel.
      if (result.rateLimit?.remaining === 0) {
        cooldowns.set(CooldownStore.key(c.provider, apiKey, c.model), result.rateLimit.retryAfterSec ?? 60, 'rate_limit', 'fenêtre de quota épuisée (en-têtes x-ratelimit-remaining=0)');
      }
      const price = priceEur(c.provider, result.model, result.usage);
      const quotaSource = await deps.quota.commit(
        input.subject,
        c.provider,
        { promptTokens: result.usage.promptTokens, completionTokens: result.usage.completionTokens, measured: result.usage.measured, costEur: price.costEur ?? 0 },
        result.rateLimit
      );
      if (serverBilled) paidBudget.record(price.costEur ?? estimatedEur);
      if (costAuth) await costGuard.settle(input.subject, costAuth, price.costEur ?? undefined).catch(() => undefined);
      console.info(`[ai] ${c.provider}/${result.model} palier=${tier === 'free' ? 'gratuit' : 'PAYANT'} bascules=${fallbacks.length}${serverBilled ? ` dépense_jour=${paidBudget.spentToday().toFixed(4)}€` : ''}`);
      return {
        text: result.text,
        model: result.model,
        provider: c.provider,
        usage: result.usage,
        costEur: price.costEur,
        tier,
        ...(costNotice ? { costNotice } : {}),
        ...(tier === 'paid' ? { paidBudget: { spentEur: Number(paidBudget.spentToday().toFixed(5)), capEur: PaidBudgetGuard.capEur(env) } } : {}),
        privacy: { level: assessment.level, zeroRetention: assessment.zeroRetention, redacted: prepared.redacted, blocked: false },
        fallbacks,
        quota: { quotaSource, remaining: result.rateLimit?.remaining },
        intent: classification.intent,
        strategy,
        webSearch: {
          requested: input.webSearch === true || autoWeb,
          applied: webUsable && result.webSearchApplied === true,
          sources: webUsable ? result.sources ?? [] : [],
          ...(autoWeb ? { auto: true } : {}),
        },
        ...(result.reasoning_content !== undefined ? { reasoning_content: result.reasoning_content } : {}),
      };
    } catch (err) {
      await releaseCost();
      if (err instanceof PrivacyRefusalError) throw err;
      if (streamCommitted && streamedText.trim()) {
        // Flux interrompu après des jetons : on conserve le partiel, sans basculer (sinon les textes se mélangeraient).
        CircuitBreaker.recordSuccess(bk);
        return {
          text: streamedText,
          model: req.model,
          provider: c.provider,
          usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, measured: false },
          costEur: 0,
          tier,
          privacy: { level: assessment.level, zeroRetention: assessment.zeroRetention, redacted: prepared.redacted, blocked: false },
          fallbacks: [...fallbacks, { provider: c.provider, model: req.model, reason: 'Flux interrompu : réponse partielle conservée.' }],
          quota: { quotaSource: 'memory' },
          intent: classification.intent,
          strategy,
          webSearch: { requested: input.webSearch === true || autoWeb, applied: false, sources: [], ...(autoWeb ? { auto: true } : {}) },
        };
      }
      if (streamCommitted) {
        throw new AiOrchestratorError(
          err instanceof Error ? err.message : 'Flux interrompu après les premiers jetons.',
          502,
          'STREAM_INTERRUPTED',
          fallbacks,
        );
      }
      let pe = err instanceof AiProviderError ? err : new AiProviderError(c.provider, 'http', err instanceof Error ? err.message : 'Erreur inconnue.');
      // Clé refusée sur une région : on cherche où la clé répond réellement (jamais sur un 403 de quota).
      if (pe.kind === 'auth') {
        pe = await explainAuthError(pe, { provider: c.provider, apiKey, region: input.providerRegions?.[c.provider]?.region, fetchImpl: deps.fetchImpl });
      }
      // Seules les pannes systémiques (timeout, réseau, 5xx, réponse vide) ouvrent le disjoncteur ;
      // auth, crédit, quota 429, modèle introuvable, config et politique passent par la PAUSE ciblée.
      const nonSystemic: string[] = ['auth', 'config', 'policy', 'unsupported', 'credit', 'not_found', 'rate_limit'];
      if (!nonSystemic.includes(pe.kind)) {
        CircuitBreaker.recordFailure(bk, pe.status, pe.message);
      }
      const plan = cooldownPlan(pe, env);
      if (plan) {
        const key = plan.scope === 'account' ? CooldownStore.accountKey(c.provider, apiKey) : CooldownStore.key(c.provider, apiKey, cooldownModel);
        cooldowns.set(key, plan.seconds, pe.kind, pe.message.slice(0, 160));
      }
      if (pe.kind === 'not_found' && c.provider === 'openrouter') deps.freeCatalog?.markRemoved(req.model);
      note(c, pe.message);
      if (pe.kind === 'credit' || pe.kind === 'auth') {
        const why =
          pe.kind === 'credit'
            ? 'Solde DeepSeek direct insuffisant (HTTP 402).'
            : 'Clé DeepSeek refusée (HTTP 401/403).';
        openRouterEquivalentOf(c, why);
      }
      // Modèle retiré/renommé : bascule automatique vers un successeur (table statique, puis catalogue vivant).
      if (pe.kind === 'not_found') {
        const live =
          deps.liveCatalog && isCatalogProvider(c.provider)
            ? await deps.liveCatalog.list({
                provider: c.provider,
                apiKey,
                fetchImpl: deps.fetchImpl,
                region: ctx.region,
              })
            : null;
        const tried = new Set(candidates.filter((x) => x.provider === c.provider).map((x) => x.model));
        // (1) modèle recommandé dans le message du fournisseur, (2) Gemini : meilleur modèle actuel du même alias
        // dans GET /models de la clé, (3) table statique puis même famille dans le catalogue vivant.
        let successor: SuccessorResult | null = null;
        if (c.provider === 'gemini' && deps.geminiDirectory) {
          successor = await deps.geminiDirectory.replacementFor(req.model, pe.message, { apiKey, uid: input.subject, fetchImpl: deps.fetchImpl, exclude: tried });
        }
        if (!successor) {
          const recommended = parseRecommendedModel(pe.message, req.model);
          if (recommended && !tried.has(recommended)) successor = { model: recommended, source: 'provider-recommendation' };
        }
        if (!successor) successor = findSuccessor(req.model, live, { exclude: tried });
        if (successor) {
          // Inséré juste après le candidat courant : le successeur est essayé AVANT les autres fournisseurs.
          const succ: Candidate = { provider: c.provider, model: successor.model };
          if (isUserChoiceOnOwnKey(c)) derivedFromChoice.add(succ);
          candidates.splice(candidates.indexOf(c) + 1, 0, succ);
          pendingReplacement.set(succ, req.model);
          fallbacks.push({ provider: c.provider, model: req.model, reason: successorNotice(c.provider, req.model, successor) });
        }
      }
    }
  }

  // 6a. Seul un palier payant non confirmé restait : on le dit, avec le montant (jamais de dépense silencieuse).
  if (paidRefusal && (paidRefusal.code === 'CONFIRMATION_REQUIRED' || paidRefusal.code === 'CONFIRMATION_INVALID' || paidRefusal.code === 'PAID_DISABLED' || paidRefusal.code === 'OVER_PER_GENERATION' || paidRefusal.code === 'OVER_PER_DAY' || paidRefusal.code === 'PRICE_CHANGED')) {
    const err = new AiOrchestratorError(
      `${paidRefusal.quote?.message || paidRefusal.message} Les paliers gratuits essayés pour cette requête n'ont pas répondu ; rien n'a été facturé.`,
      paidRefusal.status === 409 ? 409 : 402,
      'PAID_CONFIRMATION_REQUIRED',
      fallbacks
    );
    if (paidRefusal.quote) err.paid = { quote: paidRefusal.quote, confirmToken: paidRefusal.confirmToken, confirmExpiresAt: paidRefusal.confirmExpiresAt, code: paidRefusal.code };
    throw err;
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
  return (inferProviderFromModelId(model) as ProviderId | null) ?? 'groq';
}

/**
 * Routes de flux directes (/api/stream/{anthropic,openai,qwen,agnes}) : elles gardent le vrai streaming token par
 * token, mais passent par la MÊME politique que la cascade avant tout envoi : refus si la confidentialité l'exige
 * (rétention zéro), caviardage pour un fournisseur qui collecte, pause partagée (429/crédit) respectée et alimentée.
 */
export type DirectStreamGate =
  | {
      ok: true;
      messages: Array<{ role: string; content: unknown }>;
      systemInstruction?: string;
      redacted: boolean;
      /** À appeler sur un échec HTTP amont : alimente la même pause que la cascade (le prochain appel l'évite). */
      recordFailure: (status: number, retryAfterSec?: number) => void;
    }
  | { ok: false; status: number; code: string; error: string };

const CHOSEN_KEY_LABELS: Partial<Record<string, string>> = {
  gemini: 'Google Gemini', groq: 'Groq', openrouter: 'OpenRouter', mistral: 'Mistral', ifm: 'IFM', zai: 'Z.ai (GLM)',
  cloudflare: 'Cloudflare Workers AI', qwen: 'Qwen (Alibaba DashScope)', agnes: 'Agnes AI', openai: 'OpenAI',
  anthropic: 'Anthropic (Claude)', deepseek: 'DeepSeek', huggingface: 'Hugging Face', meta: 'Meta Muse',
};

/** Message français pour une fiche choisie sans clé : nom du fournisseur + lien officiel pour créer la clé. */
export function missingChosenKeyMessage(provider: string): string {
  const label = CHOSEN_KEY_LABELS[provider] ?? provider;
  const url = providerKeyUrl(provider);
  const extra = provider === 'cloudflare' ? ' (ajoutez aussi votre Account ID dans Réglages)' : '';
  return `Pas de clé ${label} dans votre Coffre API${extra}.${url ? ` Créez-en une ici : ${url}` : ''} Ou choisissez un autre modèle : aucun autre fournisseur n’a été appelé à sa place.`;
}

export function gateDirectStream(input: {
  provider: ProviderId;
  model: string;
  messages: Array<{ role: string; content: unknown }>;
  systemInstruction?: string;
  apiKey: string;
  /** Clé de l'utilisateur (coffre ou corps) : son fournisseur est alors une offre personnelle autorisée. */
  ownKey: boolean;
  zeroRetentionPreference?: boolean;
  env?: NodeJS.ProcessEnv;
  cooldowns?: CooldownStore;
}): DirectStreamGate {
  const env = input.env ?? process.env;
  const cooldowns = input.cooldowns ?? sharedCooldowns;
  const messages = Array.isArray(input.messages) ? input.messages : [];
  const text = messagesToText(messages) + (input.systemInstruction ? `\n${input.systemInstruction}` : '');
  const assessment = assessRequest({
    text,
    zeroRetentionPreference: input.zeroRetentionPreference,
    env,
    allProviders: TEXT_PROVIDERS,
    paidProviders: Array.from(new Set([...paidProvidersFromEnv(env), ...(input.ownKey ? [input.provider] : [])])),
  });
  if (!assessment.allowedProviders.includes(input.provider)) {
    return {
      ok: false,
      status: 422,
      code: 'PRIVACY_NO_COMPLIANT_PROVIDER',
      error: `Refusé par la politique de confidentialité (niveau ${assessment.level}) : ${input.provider} n'est pas autorisé pour ce contenu. Rien n'a été envoyé.`,
    };
  }
  const paused = cooldowns.active(input.provider, input.apiKey, input.model);
  if (paused) {
    return { ok: false, status: 429, code: 'PROVIDER_PAUSED', error: `${input.provider} en pause ${paused.remainingSec} s (${paused.kind}) : ${paused.reason}` };
  }
  let redacted = false;
  const mask = (t: string) => {
    const r = redactText(t);
    if (r.text !== t) redacted = true;
    return r.text;
  };
  const collects = PROVIDER_RETENTION[input.provider] === 'collects';
  const maskContent = (c: unknown): unknown =>
    typeof c === 'string'
      ? mask(c)
      : Array.isArray(c)
        ? c.map((part) => (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? { ...part, text: mask((part as { text: string }).text) } : part))
        : c;
  return {
    ok: true,
    messages: collects ? messages.map((m) => ({ ...m, content: maskContent(m.content) })) : messages,
    systemInstruction: collects && input.systemInstruction ? mask(input.systemInstruction) : input.systemInstruction,
    get redacted() {
      return redacted;
    },
    recordFailure: (status: number, retryAfterSec?: number) => {
      const kind = status === 429 ? 'rate_limit' : status === 402 ? 'credit' : status === 401 || status === 403 ? 'auth' : status === 404 ? 'not_found' : 'http';
      const plan = cooldownPlan(new AiProviderError(input.provider, kind, `${input.provider} : HTTP ${status}`, { status, retryAfterSec }), env);
      if (!plan) return;
      const key = plan.scope === 'account' ? CooldownStore.accountKey(input.provider, input.apiKey) : CooldownStore.key(input.provider, input.apiKey, input.model);
      cooldowns.set(key, plan.seconds, kind, `${input.provider} : HTTP ${status}`);
    },
  };
}
