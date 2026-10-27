/**
 * Sonde de santé des fournisseurs : UNE minuscule requête réelle par clé configurée.
 * - Aucune donnée personnelle (prompt fixe « ok »), non-rétention demandée via la politique stricte.
 * - Jamais de clé dans le résultat : les messages d'erreur sont expurgés de toute clé connue.
 * - Résultat mis en cache (défaut 60 s) pour ne pas consommer le quota gratuit à chaque rafraîchissement.
 */
import { dispatchText } from './orchestrator';
import { tierOf } from './freeTier';
import { assessRequest } from './policy';
import { AiProviderError, type AiAdapterContext, type ProviderId } from './types';
import { AGNES_FLASH, DEEPSEEK_DIRECT_FLASH, GEMINI_FLASH_LITE, GROQ_GPT_OSS_120B } from '../../src/lib/modelDefaults';

export const PROBE_MODELS: Partial<Record<ProviderId, string>> = {
  gemini: GEMINI_FLASH_LITE,
  groq: GROQ_GPT_OSS_120B,
  mistral: 'mistral-small-latest',
  openrouter: 'openrouter/free',
  qwen: 'qwen3.8-flash',
  agnes: AGNES_FLASH,
  openai: 'gpt-4o-mini',
  deepseek: DEEPSEEK_DIRECT_FLASH,
};

export interface ProbeResult {
  provider: ProviderId;
  model: string;
  tier: 'free' | 'paid';
  ok: boolean;
  latencyMs: number;
  /** Cause réelle si échec : credit, rate_limit, auth, not_found, timeout, empty… */
  kind?: string;
  status?: number;
  message?: string;
}

export interface ProbeDeps {
  serverKeys: Partial<Record<ProviderId, string>>;
  fetchImpl: typeof fetch;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  now?: () => number;
}

export function redactKeys(text: string, keys: string[]): string {
  let out = text;
  for (const k of keys) if (k && k.length >= 6) out = out.split(k).join('[clé]');
  return out.replace(/(AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{16,}|gsk_[A-Za-z0-9]{16,}|Bearer\s+[A-Za-z0-9._-]{12,})/g, '[clé]');
}

export async function probeProvider(provider: ProviderId, apiKey: string, deps: ProbeDeps): Promise<ProbeResult> {
  const env = deps.env ?? process.env;
  const model = PROBE_MODELS[provider] ?? '';
  const now = deps.now ?? Date.now;
  const started = now();
  const base = { provider, model, tier: tierOf(provider, model, env) } as const;
  const ctx: AiAdapterContext = {
    decision: assessRequest({ text: 'ok', env, allProviders: [provider], paidProviders: [provider] }),
    apiKey,
    fetchImpl: deps.fetchImpl,
    timeoutMs: deps.timeoutMs ?? 20_000,
    maxAttempts: 1,
  };
  try {
    const res = await dispatchText(
      { provider, model, messages: [{ role: 'user', content: 'Réponds par le seul mot : ok' }], maxOutputTokens: 512, temperature: 0 },
      ctx,
    );
    if (!res.text?.trim()) return { ...base, ok: false, latencyMs: now() - started, kind: 'empty', message: 'Réponse vide.' };
    return { ...base, ok: true, latencyMs: now() - started };
  } catch (err) {
    const pe = err instanceof AiProviderError ? err : null;
    return {
      ...base,
      ok: false,
      latencyMs: now() - started,
      kind: pe?.kind ?? 'unknown',
      status: pe?.status,
      message: redactKeys(String((err as any)?.message ?? err).slice(0, 240), [apiKey]),
    };
  }
}

let cache: { at: number; payload: ProbeResult[] } | null = null;
export function resetProbeCache(): void { cache = null; }

export async function probeAllProviders(deps: ProbeDeps, ttlMs = 60_000): Promise<{ results: ProbeResult[]; cached: boolean }> {
  const now = (deps.now ?? Date.now)();
  if (cache && now - cache.at < ttlMs) return { results: cache.payload, cached: true };
  const entries = (Object.entries(deps.serverKeys) as [ProviderId, string][]).filter(([p, k]) => k && PROBE_MODELS[p]);
  const results = await Promise.all(entries.map(([p, k]) => probeProvider(p, k, deps)));
  cache = { at: now, payload: results };
  return { results, cached: false };
}
