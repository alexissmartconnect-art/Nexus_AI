/**
 * Collecte multi-fournisseurs des clés API d’une requête (sans exception) et
 * réponses d’erreur de facturation lisibles.
 *
 * Extrait de server.ts (ratchet de taille) : la décision « admin » et la lecture
 * du coffre restent injectées par l’appelant — ce module ne décide jamais du rôle.
 */
import type { Request, Response } from 'express';
import { AiOrchestratorError } from './orchestrator';
import {
  classifyProviderBillingError,
  GROQ_CONSOLE_URL,
  type ClassifiedProviderError,
} from '../../src/lib/providerBillingErrors';

export const PROVIDER_KEY_HEADERS: Record<string, string> = {
  gemini: 'x-gemini-api-key',
  groq: 'x-groq-api-key',
  openrouter: 'x-openrouter-api-key',
  openai: 'x-openai-api-key',
  mistral: 'x-mistral-api-key',
  anthropic: 'x-anthropic-api-key',
  deepseek: 'x-deepseek-api-key',
  qwen: 'x-qwen-api-key',
  agnes: 'x-agnes-api-key',
  huggingface: 'x-huggingface-api-key',
};

const PROVIDER_ENV_VARS: Record<string, string> = {
  gemini: 'GEMINI_API_KEY',
  groq: 'GROQ_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  openai: 'OPENAI_API_KEY',
  mistral: 'MISTRAL_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  qwen: 'QWEN_API_KEY',
  agnes: 'AGNES_API_KEY',
  huggingface: 'HF_TOKEN',
};

export interface ProviderKeyCollectorDeps {
  resolveAccountKeys: (req?: Request) => Promise<Record<string, string>>;
  isAdminUser: (req?: Request) => boolean;
  allowServerFallback: boolean;
  isValidGeminiKey: (key?: string | null) => boolean;
  env?: NodeJS.ProcessEnv;
}

/**
 * Fusionne les clés disponibles pour la requête, sans jamais lever d’exception :
 * corps explicite (client) → en-têtes → coffre du compte vérifié → clés serveur
 * (admins uniquement, comme partout ailleurs). La première valeur gagne.
 */
export function createProviderKeyCollector(deps: ProviderKeyCollectorDeps) {
  return async function collectRequestProviderKeys(
    req?: Request,
    bodyApiKeys?: unknown,
    opts?: { geminiKey?: unknown }
  ): Promise<Record<string, string>> {
    const env = deps.env ?? process.env;
    const map: Record<string, string> = {};
    const put = (provider: string, value: unknown) => {
      if (!provider || map[provider]) return;
      if (typeof value !== 'string') return;
      const trimmed = value.trim();
      if (trimmed.length < 8 || trimmed.includes(' ') || trimmed.includes('Intégré') || trimmed.includes('serveur')) return;
      map[provider] = trimmed;
    };

    put('gemini', opts?.geminiKey);
    if (bodyApiKeys && typeof bodyApiKeys === 'object') {
      for (const provider of Object.keys(PROVIDER_KEY_HEADERS)) {
        put(provider, (bodyApiKeys as Record<string, unknown>)[provider]);
      }
      // Alias historiques envoyés par d’anciens clients.
      put('gemini', (bodyApiKeys as Record<string, unknown>).google);
      put('anthropic', (bodyApiKeys as Record<string, unknown>).claude);
      put('qwen', (bodyApiKeys as Record<string, unknown>).dashscope);
      put('huggingface', (bodyApiKeys as Record<string, unknown>).hf);
    }
    if (req) {
      for (const [provider, header] of Object.entries(PROVIDER_KEY_HEADERS)) {
        put(provider, req.headers[header]);
      }
    }
    const vaultKeys = await deps.resolveAccountKeys(req).catch(() => ({} as Record<string, string>));
    for (const provider of Object.keys(PROVIDER_KEY_HEADERS)) {
      put(provider, vaultKeys[provider]);
    }
    if (req && deps.allowServerFallback && deps.isAdminUser(req)) {
      for (const [provider, envVar] of Object.entries(PROVIDER_ENV_VARS)) {
        put(provider, env[envVar]);
      }
    }
    if (map.gemini && !deps.isValidGeminiKey(map.gemini)) delete map.gemini;
    return map;
  };
}

export class ClassifiedHttpError extends Error {
  readonly classified: ClassifiedProviderError;
  constructor(classified: ClassifiedProviderError) {
    super(classified.message);
    this.name = 'ClassifiedHttpError';
    this.classified = classified;
  }
}

/** Répond avec un message français actionnable — jamais le JSON brut du fournisseur. */
export function sendClassifiedAiError(
  res: Response,
  error: unknown,
  fallbackMessage: string,
  provider: string = 'gemini'
): void {
  if (error instanceof ClassifiedHttpError) {
    const c = error.classified;
    res.status(c.status).json({ error: c.message, code: c.code, hint: c.hint, actionUrl: c.actionUrl, provider });
    return;
  }
  if (error instanceof AiOrchestratorError) {
    res.status(error.status).json({
      error: error.message,
      code: error.code,
      fallbacks: error.fallbacks,
      hint: 'Vérifiez vos clés dans le Coffre API. Astuce : une clé Groq ou OpenRouter gratuite permet de continuer même quand les crédits Gemini sont épuisés.',
      actionUrl: GROQ_CONSOLE_URL,
    });
    return;
  }
  const classified = classifyProviderBillingError(error, provider);
  if (classified.kind === 'other' && error instanceof Error && error.message && !error.message.trim().startsWith('{')) {
    res.status(classified.status).json({
      error: error.message.slice(0, 300) || fallbackMessage,
      code: classified.code,
      hint: classified.hint,
      actionUrl: classified.actionUrl,
      provider,
    });
    return;
  }
  res.status(classified.status).json({
    error: classified.kind === 'other' ? fallbackMessage : classified.message,
    code: classified.code,
    hint: classified.hint,
    actionUrl: classified.actionUrl,
    provider,
  });
}
