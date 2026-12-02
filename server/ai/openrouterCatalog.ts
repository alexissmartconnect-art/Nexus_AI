/**
 * Catalogue VIVANT des modèles gratuits OpenRouter (suffixe « :free », prix 0) + solde de crédit.
 *
 * - GET /api/v1/models (public) : filtré texte→texte, prix nuls, trié par contexte décroissant.
 * - Cache TTL (AI_OR_CATALOG_TTL_MS, défaut 1 h) ; en cas d'échec du rafraîchissement on garde la
 *   dernière liste connue (« stale-on-error »), sinon on retombe sur le routeur `openrouter/free`.
 * - Les modèles retirés (404) sont exclus jusqu'au prochain rafraîchissement.
 * - Aucune clé n'est stockée ; la clé n'est utilisée que pour /api/v1/key (solde).
 */
import { providerApiBase } from '../config/providerUrls';

export const OPENROUTER_FREE_ROUTER = 'openrouter/free';
const MODELS_URL = `${providerApiBase('openrouter')}/models`;
const KEY_URL = `${providerApiBase('openrouter')}/key`;

export interface FreeModelInfo {
  id: string;
  contextLength: number;
  vision: boolean;
}

/**
 * Modèle de chat utilisable avec de simples messages : exclut les modèles « outils seulement »
 * (ex. scaledown/toolcall:free : sortie contrainte aux outils fournis, jamais de texte) et les modèles expirés.
 */
export function isPlainChatModel(m: any, nowMs: number = Date.now()): boolean {
  const params: unknown = m?.supported_parameters;
  if (Array.isArray(params) && !params.includes('max_tokens')) return false;
  const desc = String(m?.description ?? '');
  if (/never generates text|only returns? the tool|constrained to the tools you supply/i.test(desc)) return false;
  const exp = typeof m?.expiration_date === 'string' ? Date.parse(m.expiration_date) : NaN;
  if (Number.isFinite(exp) && exp <= nowMs) return false;
  return true;
}

export function parseFreeModels(json: any, nowMs: number = Date.now()): FreeModelInfo[] {
  const rows: any[] = Array.isArray(json?.data) ? json.data : [];
  const out: FreeModelInfo[] = [];
  for (const m of rows) {
    const id = typeof m?.id === 'string' ? m.id : '';
    if (!id || id === OPENROUTER_FREE_ROUTER) continue;
    const price = (v: unknown) => Number(v ?? NaN);
    const free = id.endsWith(':free') && price(m?.pricing?.prompt) === 0 && price(m?.pricing?.completion) === 0;
    if (!free || !isPlainChatModel(m, nowMs)) continue;
    const input: string[] = m?.architecture?.input_modalities ?? ['text'];
    const output: string[] = m?.architecture?.output_modalities ?? ['text'];
    if (!input.includes('text') || !output.includes('text') || output.some((o) => o !== 'text' && o !== 'reasoning')) continue;
    out.push({ id, contextLength: Number(m?.context_length) || 0, vision: input.includes('image') });
  }
  return out.sort((a, b) => b.contextLength - a.contextLength);
}

export class OpenRouterCatalog {
  private models: FreeModelInfo[] = [];
  private fetchedAt = -1;
  private inflight: Promise<void> | null = null;
  private readonly removed = new Set<string>();
  private creditCache: { at: number; remainingUsd: number | null } | null = null;

  constructor(
    private readonly fetchImpl: typeof fetch,
    private readonly opts: { ttlMs?: number; now?: () => number; timeoutMs?: number } = {}
  ) {}

  private now(): number {
    return (this.opts.now ?? Date.now)();
  }

  private ttl(): number {
    return this.opts.ttlMs ?? (Number(process.env.AI_OR_CATALOG_TTL_MS) > 0 ? Number(process.env.AI_OR_CATALOG_TTL_MS) : 3_600_000);
  }

  /** Force le rafraîchissement ; renvoie true si la liste a été mise à jour. */
  async refresh(): Promise<boolean> {
    if (!this.inflight) {
      this.inflight = this.doRefresh().finally(() => {
        this.inflight = null;
      });
    }
    await this.inflight;
    return this.fetchedAt >= 0 && this.now() - this.fetchedAt < this.ttl();
  }

  private async doRefresh(): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.opts.timeoutMs ?? 8_000);
    try {
      const res = await this.fetchImpl(MODELS_URL, { signal: controller.signal });
      if (!res.ok) return;
      const list = parseFreeModels(await res.json());
      if (list.length > 0) {
        this.models = list;
        this.removed.clear();
      }
      this.fetchedAt = this.now();
    } catch {
      /* stale-on-error : on garde la dernière liste connue */
    } finally {
      clearTimeout(timer);
    }
  }

  /** Modèles gratuits vivants (rafraîchis si le cache a expiré). Jamais d'exception. */
  async freeModels(): Promise<FreeModelInfo[]> {
    if (this.fetchedAt < 0 || this.now() - this.fetchedAt >= this.ttl()) await this.refresh();
    return this.models.filter((m) => !this.removed.has(m.id));
  }

  /** Marque un modèle comme retiré (404) ; rafraîchi au prochain TTL. */
  markRemoved(id: string): void {
    this.removed.add(id);
  }

  /**
   * Chaîne `models` à envoyer à OpenRouter (3 max, ordre = priorité) : les modèles gratuits vivants
   * non exclus, puis le routeur gratuit en dernier recours.
   */
  async fallbackChain(exclude: (id: string) => boolean = () => false, max = 3): Promise<string[]> {
    const live = (await this.freeModels()).map((m) => m.id).filter((id) => !exclude(id));
    return [...live, OPENROUTER_FREE_ROUTER].slice(0, max);
  }

  /** Solde restant en USD (limit_remaining de /api/v1/key) ; null si inconnu/illimité. Cache 5 min. */
  async creditRemainingUsd(apiKey: string): Promise<number | null> {
    if (this.creditCache && this.now() - this.creditCache.at < 300_000) return this.creditCache.remainingUsd;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.opts.timeoutMs ?? 8_000);
    try {
      const res = await this.fetchImpl(KEY_URL, { headers: { Authorization: `Bearer ${apiKey}` }, signal: controller.signal });
      if (!res.ok) return null;
      const json: any = await res.json();
      const remaining = json?.data?.limit_remaining;
      const value = typeof remaining === 'number' && Number.isFinite(remaining) ? remaining : null;
      this.creditCache = { at: this.now(), remainingUsd: value };
      return value;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
