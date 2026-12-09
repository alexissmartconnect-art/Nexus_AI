/**
 * Catalogue VIVANT des modèles par fournisseur (GET /models) avec cache BORNÉ.
 *
 * - Isolation par clé : le cache est indexé par sha256(fournisseur + région + clé) ; la clé n'est jamais stockée
 *   ni journalisée, et deux comptes ne partagent jamais une entrée (un catalogue peut dépendre du compte).
 * - Rafraîchissement : TTL (AI_CATALOG_TTL_MS, 6 h par défaut) ; passé ce délai, le prochain accès relit /models ;
 *   en cas d'échec on garde la dernière liste connue (« stale-on-error », 24 h max). Appels simultanés fusionnés.
 * - Borné : 200 entrées max (éviction de la plus ancienne), entrées inactives purgées par `sweep()`.
 * - `Cache-Control: no-store` côté requête ; la clé n'est envoyée qu'à l'hôte du fournisseur correspondant.
 */
import { createHash } from 'node:crypto';
import { providerApiBase, resolveProviderApiBase } from '../config/providerUrls';
import { parseMetaModels } from './metaCatalog';

export type CatalogProvider = 'openrouter' | 'openai' | 'groq' | 'mistral' | 'deepseek' | 'qwen' | 'agnes' | 'gemini' | 'anthropic' | 'huggingface' | 'meta';

export const CATALOG_PROVIDERS: readonly CatalogProvider[] = ['openrouter', 'openai', 'groq', 'mistral', 'deepseek', 'qwen', 'agnes', 'gemini', 'anthropic', 'huggingface', 'meta'];

const MAX_ENTRIES = 200;
const MAX_STALE_MS = 24 * 3_600_000;

export function isCatalogProvider(p: string): p is CatalogProvider {
  return (CATALOG_PROVIDERS as readonly string[]).includes(p);
}

export interface CatalogRequest {
  provider: CatalogProvider;
  apiKey: string;
  fetchImpl: typeof fetch;
  region?: { id?: string; workspaceId?: string };
  timeoutMs?: number;
}

export function modelsRequestFor(args: Pick<CatalogRequest, 'provider' | 'apiKey' | 'region'>): { url: string; headers: Record<string, string> } | null {
  const { provider, apiKey } = args;
  if (provider === 'gemini') {
    return { url: `${providerApiBase('gemini')}/models?pageSize=1000`, headers: { 'x-goog-api-key': apiKey } };
  }
  if (provider === 'anthropic') {
    return { url: `${providerApiBase('anthropic')}/models?limit=1000`, headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' } };
  }
  const base = provider === 'qwen' ? resolveProviderApiBase('qwen', args.region?.id, args.region?.workspaceId) : providerApiBase(provider);
  if (!base) return null;
  return { url: `${base}/models`, headers: { Authorization: `Bearer ${apiKey}` } };
}

/** Extrait les identifiants de modèles utilisables en génération de texte/médias d'une réponse /models. */
export function parseModelIds(provider: CatalogProvider, json: any): string[] {
  if (provider === 'gemini') {
    const list: any[] = Array.isArray(json?.models) ? json.models : [];
    return list
      .filter((m) => !Array.isArray(m?.supportedGenerationMethods) || m.supportedGenerationMethods.some((x: string) => /generateContent|predict|embed/i.test(x)))
      .map((m) => String(m?.name ?? '').replace(/^models\//, ''))
      .filter(Boolean);
  }
  // Meta : seulement les modèles de texte Standard (jamais image/voix/SAM ni variantes « contributor » qui entraînent sur le contenu).
  if (provider === 'meta') return parseMetaModels(json);
  const list: any[] = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
  return list.map((m) => (typeof m === 'string' ? m : String(m?.id ?? ''))).filter(Boolean);
}

interface Entry {
  ids: string[];
  at: number;
  lastUsed: number;
}

export class LiveModelCatalog {
  private readonly entries = new Map<string, Entry>();
  private readonly inflight = new Map<string, Promise<string[] | null>>();

  constructor(private readonly opts: { ttlMs?: number; now?: () => number; maxEntries?: number } = {}) {}

  private get ttl(): number {
    return this.opts.ttlMs ?? (Number(process.env.AI_CATALOG_TTL_MS) > 0 ? Number(process.env.AI_CATALOG_TTL_MS) : 6 * 3_600_000);
  }
  private now(): number {
    return (this.opts.now ?? Date.now)();
  }

  static cacheKey(req: Pick<CatalogRequest, 'provider' | 'apiKey' | 'region'>): string {
    return createHash('sha256').update(`${req.provider}\0${req.region?.id ?? ''}\0${req.region?.workspaceId ?? ''}\0${req.apiKey}`).digest('hex');
  }

  /** Liste des modèles du compte ; null si jamais récupérée et indisponible. */
  async list(req: CatalogRequest): Promise<string[] | null> {
    const key = LiveModelCatalog.cacheKey(req);
    const now = this.now();
    const hit = this.entries.get(key);
    if (hit) hit.lastUsed = now;
    if (hit && now - hit.at < this.ttl) return hit.ids;
    let p = this.inflight.get(key);
    if (!p) {
      p = this.fetchIds(req).finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    const ids = await p;
    if (ids) {
      this.put(key, ids);
      return ids;
    }
    // Échec : on garde la dernière liste connue tant qu'elle a moins de 24 h.
    return hit && now - hit.at < MAX_STALE_MS ? hit.ids : null;
  }

  private put(key: string, ids: string[]): void {
    const max = this.opts.maxEntries ?? MAX_ENTRIES;
    this.entries.delete(key);
    while (this.entries.size >= max) this.entries.delete(this.entries.keys().next().value as string);
    const t = this.now();
    this.entries.set(key, { ids, at: t, lastUsed: t });
  }

  private async fetchIds(req: CatalogRequest): Promise<string[] | null> {
    const spec = modelsRequestFor(req);
    if (!spec) return null;
    try {
      const res = await req.fetchImpl(spec.url, {
        method: 'GET',
        headers: { ...spec.headers, Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(req.timeoutMs ?? 6000),
      });
      if (!res.ok) return null;
      const ids = parseModelIds(req.provider, await res.json());
      return ids.length ? ids : null;
    } catch {
      return null;
    }
  }

  /** Supprime les entrées inactives (> 24 h) ou périmées de plus de 24 h. */
  sweep(): number {
    const now = this.now();
    let removed = 0;
    for (const [k, e] of this.entries) {
      if (now - e.lastUsed > MAX_STALE_MS || now - e.at > MAX_STALE_MS) {
        this.entries.delete(k);
        removed += 1;
      }
    }
    return removed;
  }

  size(): number {
    return this.entries.size;
  }
}

export const sharedLiveCatalog = new LiveModelCatalog();
let sweeper: NodeJS.Timeout | null = null;
/** Purge périodique des entrées inactives (n'empêche pas l'arrêt du processus). */
export function startCatalogSweeper(catalog: LiveModelCatalog = sharedLiveCatalog, everyMs = 3_600_000): void {
  if (sweeper) return;
  sweeper = setInterval(() => catalog.sweep(), everyMs);
  sweeper.unref?.();
}
