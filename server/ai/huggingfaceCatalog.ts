/**
 * Hugging Face Inference Providers — catalogue VIVANT du routeur (GET https://router.huggingface.co/v1/models).
 *
 * Sources officielles (vérifiées le 30/10/2026) :
 * - https://huggingface.co/docs/inference-providers/index : routeur compatible OpenAI, suffixes `:fastest` (défaut),
 *   `:cheapest`, `:preferred`, ou `:<fournisseur>` ; GET /v1/models renvoie prix, contexte, statut par fournisseur.
 * - https://huggingface.co/docs/inference-providers/pricing : AUCUN crédit mensuel pour les comptes gratuits ;
 *   2,00 $/mois pour PRO (et par siège Team/Enterprise) ; au-delà, paiement à l'usage sans marge HF.
 * - https://huggingface.co/docs/inference-providers/security : HF ne stocke ni le corps de requête ni la réponse ;
 *   journaux de débogage ≤ 30 jours sans données utilisateur ; chaque fournisseur aval a sa propre politique.
 *
 * La liste est PUBLIQUE : elle est lue SANS jeton (aucune clé utilisateur n'est envoyée pour la lister,
 * donc aucun mélange possible entre comptes). Cache 6 h, dernière liste conservée 24 h en cas d'échec.
 */
export const HF_ROUTER_BASE = 'https://router.huggingface.co/v1';
export const HF_DEFAULT_MODEL = 'openai/gpt-oss-120b';
const TTL_MS = 6 * 3_600_000;
const MAX_STALE_MS = 24 * 3_600_000;

export interface HfModelEntry {
  id: string;
  /** Prix le plus bas parmi les fournisseurs « live » (USD / million de jetons), null si non publié. */
  inputPerM: number | null;
  outputPerM: number | null;
  /** Au moins un fournisseur déclare `is_free: true`. */
  free: boolean;
  textOut: boolean;
}

export function parseHfModels(json: any): HfModelEntry[] {
  const list: any[] = Array.isArray(json?.data) ? json.data : [];
  const out: HfModelEntry[] = [];
  for (const m of list) {
    const id = typeof m?.id === 'string' ? m.id : '';
    if (!id) continue;
    const providers: any[] = Array.isArray(m?.providers) ? m.providers : [];
    const live = providers.filter((p) => !p?.status || p.status === 'live');
    if (providers.length && !live.length) continue;
    let inputPerM: number | null = null;
    let outputPerM: number | null = null;
    for (const p of live) {
      const i = p?.pricing?.input;
      const o = p?.pricing?.output;
      if (typeof o === 'number' && (outputPerM === null || o < outputPerM)) {
        outputPerM = o;
        inputPerM = typeof i === 'number' ? i : inputPerM;
      }
    }
    const outMods: unknown = m?.architecture?.output_modalities;
    const textOut = !Array.isArray(outMods) || outMods.includes('text');
    out.push({ id, inputPerM, outputPerM, free: live.some((p) => p?.is_free === true), textOut });
  }
  return out;
}

/** Retire le préfixe de routage « huggingface/ » et la politique (« :cheapest », « :groq »…). */
export function hfBaseModelId(model: string): string {
  return String(model || '').replace(/^huggingface\//i, '').replace(/:[a-z0-9-]+$/i, '');
}

/**
 * Successeur d'un modèle retiré : même auteur (préfixe « org/ ») sinon le défaut, sinon le premier modèle texte.
 * Jamais d'exception : la requête part toujours avec un identifiant présent au catalogue (si connu).
 */
export function resolveHfModel(requested: string, entries: HfModelEntry[] | null): string {
  const base = hfBaseModelId(requested) || HF_DEFAULT_MODEL;
  if (!entries || !entries.length) return base;
  const text = entries.filter((e) => e.textOut);
  if (text.some((e) => e.id.toLowerCase() === base.toLowerCase())) return base;
  const owner = base.split('/')[0]?.toLowerCase();
  const sameOwner = text.find((e) => e.id.toLowerCase().startsWith(`${owner}/`));
  if (sameOwner) return sameOwner.id;
  if (text.some((e) => e.id === HF_DEFAULT_MODEL)) return HF_DEFAULT_MODEL;
  return text[0]?.id ?? base;
}

/** Identifiant envoyé au routeur : politique `:cheapest` par défaut (règle « le moins cher »), sauf suffixe explicite. */
export function hfWireModel(requested: string, resolved: string): string {
  const raw = String(requested || '').replace(/^huggingface\//i, '');
  const suffix = /:([a-z0-9-]+)$/i.exec(raw)?.[1];
  return `${resolved}:${suffix || 'cheapest'}`;
}

export class HfRouterCatalog {
  private entries: HfModelEntry[] | null = null;
  private at = 0;
  private inflight: Promise<HfModelEntry[] | null> | null = null;
  constructor(private readonly opts: { now?: () => number; ttlMs?: number } = {}) {}
  private now() {
    return (this.opts.now ?? Date.now)();
  }

  /** Dernière liste connue, sans réseau (estimation de coût synchrone). */
  snapshot(): HfModelEntry[] | null {
    return this.entries;
  }

  async list(fetchImpl: typeof fetch, timeoutMs = 6000): Promise<HfModelEntry[] | null> {
    const now = this.now();
    if (this.entries && now - this.at < (this.opts.ttlMs ?? TTL_MS)) return this.entries;
    this.inflight ??= (async () => {
      try {
        const res = await fetchImpl(`${HF_ROUTER_BASE}/models`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) return null;
        const parsed = parseHfModels(await res.json());
        return parsed.length ? parsed : null;
      } catch {
        return null;
      }
    })().finally(() => {
      this.inflight = null;
    });
    const fresh = await this.inflight;
    if (fresh) {
      this.entries = fresh;
      this.at = this.now();
      return fresh;
    }
    return this.entries && now - this.at < MAX_STALE_MS ? this.entries : null;
  }

  /** Prix connu (USD/M) d'un modèle, null si inconnu. */
  price(model: string): { inputPerM: number; outputPerM: number } | null {
    const base = hfBaseModelId(model).toLowerCase();
    const e = this.entries?.find((x) => x.id.toLowerCase() === base);
    if (!e || e.outputPerM === null) return null;
    return { inputPerM: e.inputPerM ?? e.outputPerM, outputPerM: e.outputPerM };
  }

  isFree(model: string): boolean {
    const base = hfBaseModelId(model).toLowerCase();
    return Boolean(this.entries?.find((x) => x.id.toLowerCase() === base)?.free);
  }

  reset(): void {
    this.entries = null;
    this.at = 0;
  }
}

export const sharedHfCatalog = new HfRouterCatalog();
