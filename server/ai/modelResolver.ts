/**
 * Règle d'or : les modèles viennent de l'API du fournisseur, jamais d'une liste figée.
 *
 * - Alias logiques Gemini (flash, pro, flash-lite, image, tts, live, video) résolus vers le meilleur modèle ACTUEL
 *   listé par GET /v1beta/models pour la clé de l'utilisateur (cache par uid + clé, `no-store`).
 *   Les préversions (preview/exp) ne sont retenues que s'il n'existe aucun modèle stable pour l'alias.
 * - Modèle retiré/renommé (404 « no longer available », « not found ») : on lit le modèle recommandé dans le message
 *   du fournisseur s'il y en a un, sinon on prend le suivant de la liste, on réessaie UNE fois et on mémorise le
 *   remplacement (par uid + clé) pour ne plus jamais rappeler l'ancien nom.
 * Module serveur sans dépendance réseau directe : `fetchImpl` est injecté (tests sans réseau).
 */
import { createHash } from 'node:crypto';
import { providerApiBase } from '../config/providerUrls';
import { DEAD_MODEL_REDIRECTS } from '../../src/lib/modelDefaults';
import { RETIRED_GEMINI_MODELS, VERIFIED_MODELS } from '../config/models';
import { modelVersion } from './modelSuccessor';

export type GeminiAlias = 'flash' | 'pro' | 'flash-lite' | 'image' | 'tts' | 'live' | 'video';
export const GEMINI_ALIASES: readonly GeminiAlias[] = ['flash', 'pro', 'flash-lite', 'image', 'tts', 'live', 'video'];

/** Modèle vidéo Gemini actuel (Veo 3.1 Preview arrêté le 22/10/2026 dans l'API Gemini → Gemini Omni Flash). */
export const GEMINI_VIDEO_DEFAULT = 'gemini-omni-1.2-flash';

/** Repli statique quand GET /models est injoignable (valeurs vérifiées par appel réel le 30/11/2026). */
export const GEMINI_ALIAS_FALLBACKS: Record<GeminiAlias, string> = {
  flash: VERIFIED_MODELS.gemini.flash,
  pro: VERIFIED_MODELS.gemini.pro,
  'flash-lite': VERIFIED_MODELS.gemini.flashLite,
  image: VERIFIED_MODELS.gemini.image,
  tts: VERIFIED_MODELS.gemini.tts,
  live: VERIFIED_MODELS.gemini.live,
  video: GEMINI_VIDEO_DEFAULT,
};

interface AliasRule {
  match: RegExp;
  methods: RegExp;
  /** Variante préférée à version égale (ex. « lite » = défaut Nexus, le moins cher). Plus petit = préféré. */
  variantRank?: (id: string) => number;
  /** Famille préférée (vidéo : Omni avant Veo). Plus petit = préféré. */
  familyRank?: (id: string) => number;
}

const liteFirst = (id: string) => (/-lite-/.test(id) ? 0 : /-flash-/.test(id) ? 1 : 2);

const ALIAS_RULES: Record<GeminiAlias, AliasRule> = {
  flash: { match: /^gemini-\d+(?:\.\d+)?-flash(?:-preview)?$/, methods: /^generateContent$/i },
  'flash-lite': { match: /^gemini-\d+(?:\.\d+)?-flash-lite(?:-preview)?$/, methods: /^generateContent$/i },
  pro: { match: /^gemini-\d+(?:\.\d+)?-pro(?:-preview)?$/, methods: /^generateContent$/i },
  image: { match: /^gemini-\d+(?:\.\d+)?-(?:flash|pro)(?:-lite)?-image(?:-preview)?$/, methods: /^generateContent$/i, variantRank: liteFirst },
  tts: { match: /^gemini-\d+(?:\.\d+)?-(?:flash|pro)(?:-lite)?-tts(?:-preview)?$/, methods: /^generateContent$/i, variantRank: liteFirst },
  live: { match: /^gemini-\d+(?:\.\d+)?-(?:flash-)?live(?:-preview)?$/, methods: /^bidiGenerateContent$/i },
  video: {
    match: /^gemini-omni-(?:\d+(?:\.\d+)?-)?flash(?:-preview)?$|^veo-\d+(?:\.\d+)?-(?:fast-|lite-)?generate(?:-preview|-\d{3})?$/,
    methods: /^(?:generateContent|predictLongRunning)$/i,
    familyRank: (id) => (id.startsWith('gemini-omni') ? 0 : 1),
  },
};

const UNSTABLE = /(?:^|-)(?:preview|exp|experimental|alpha|beta)(?:-|$)/i;

export interface GeminiModelInfo {
  id: string;
  methods: string[];
}

/** Liste détaillée (id + méthodes) d'une réponse GET /v1beta/models. */
export function parseGeminiModelInfos(json: unknown): GeminiModelInfo[] {
  const list: any[] = Array.isArray((json as any)?.models) ? (json as any).models : [];
  return list
    .map((m) => ({
      id: String(m?.name ?? '').replace(/^models\//, '').trim(),
      methods: Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods.filter((x: unknown) => typeof x === 'string') : [],
    }))
    .filter((m) => m.id);
}

/** « gemini-flash », « alias:flash », « gemini:pro », « gemini-video »… → alias logique ; null pour un vrai nom de modèle. */
export function parseGeminiAlias(model: string | undefined | null): GeminiAlias | null {
  const m = String(model ?? '').trim().toLowerCase().replace(/^models\//, '');
  const short = m.replace(/^(?:alias:|gemini:|gemini-auto:|gemini-)/, '');
  if (m === short && !m.startsWith('alias:')) {
    // Sans préfixe : seuls les alias explicites courts sont acceptés (« flash », « pro »…).
    return (GEMINI_ALIASES as readonly string[]).includes(m) ? (m as GeminiAlias) : null;
  }
  if (short === 'lite') return 'flash-lite';
  return (GEMINI_ALIASES as readonly string[]).includes(short) ? (short as GeminiAlias) : null;
}

/** Alias logique d'un vrai nom de modèle (« gemini-2.5-flash » → flash), pour choisir le suivant de la liste. */
export function aliasOfGeminiModel(id: string): GeminiAlias | null {
  const m = id.toLowerCase().replace(/^models\//, '');
  for (const alias of GEMINI_ALIASES) if (ALIAS_RULES[alias].match.test(m)) return alias;
  return null;
}

/** Modèle Gemini connu comme arrêté (tables statiques). */
export function isStaticallyDeadGemini(id: string): boolean {
  const m = id.toLowerCase();
  return Boolean(RETIRED_GEMINI_MODELS[m] || (m.startsWith('gemini') && DEAD_MODEL_REDIRECTS[m]));
}

function compareVersionsDesc(a: string, b: string): number {
  const va = modelVersion(a);
  const vb = modelVersion(b);
  for (let i = 0; i < Math.max(va.length, vb.length); i++) {
    const d = (vb[i] ?? -1) - (va[i] ?? -1);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * Meilleur modèle actuel pour un alias, parmi les modèles listés pour la clé.
 * Ordre : modèles stables d'abord (préversions seulement s'il n'y a rien d'autre), famille préférée,
 * version la plus récente, puis variante préférée. Les modèles arrêtés/mémorisés morts sont écartés.
 */
export function pickGeminiAlias(alias: GeminiAlias, models: readonly GeminiModelInfo[], opts: { isDead?: (id: string) => boolean } = {}): string | null {
  const rule = ALIAS_RULES[alias];
  const dead = (id: string) => isStaticallyDeadGemini(id) || Boolean(opts.isDead?.(id));
  const eligible = models
    .filter((m) => rule.match.test(m.id.toLowerCase()))
    .filter((m) => m.methods.length === 0 || m.methods.some((x) => rule.methods.test(x)))
    .filter((m) => !dead(m.id))
    .map((m) => m.id);
  if (!eligible.length) return null;
  const stable = eligible.filter((id) => !UNSTABLE.test(id));
  const pool = stable.length ? stable : eligible;
  pool.sort((a, b) =>
    (rule.familyRank?.(a) ?? 0) - (rule.familyRank?.(b) ?? 0) ||
    compareVersionsDesc(a, b) ||
    (rule.variantRank?.(a) ?? 0) - (rule.variantRank?.(b) ?? 0) ||
    a.localeCompare(b)
  );
  return pool[0];
}

/**
 * Modèle recommandé par le fournisseur dans son message d'erreur, ex. Google :
 * « … is no longer available to new users. Please update your code to use models/gemini-3.8-flash … ».
 */
export function parseRecommendedModel(message: string | undefined | null, deadModel?: string): string | null {
  const text = String(message ?? '');
  const re = /(?:update your code to use|migrate to|switch to|use instead|replaced by|please use|instead use|use)\s+(?:the\s+)?(?:model\s+)?[`'"«]?\s*(?:models\/)?([a-z][a-z0-9]*(?:[-._/:][a-z0-9]+)+)/gi;
  for (const match of text.matchAll(re)) {
    const id = match[1].replace(/[.,;:]+$/, '');
    if (!/\d/.test(id) && !id.includes('/')) continue; // « use the API » etc. : pas un identifiant de modèle
    if (deadModel && id.toLowerCase() === deadModel.toLowerCase().replace(/^models\//, '')) continue;
    return id;
  }
  return null;
}

/** 404 / « no longer available » / « model not found » : le modèle n'existe plus (pas une panne passagère). */
export function isModelGoneError(status: number | undefined, message: string | undefined | null): boolean {
  const text = String(message ?? '');
  if (/no longer available|is not found|not found for api version|model_not_found|model_decommissioned|has been (?:deprecated|decommissioned|retired|shut down)/i.test(text)) return true;
  return status === 404 && /model/i.test(text);
}

function scopeKey(provider: string, uid: string | undefined, apiKey: string | undefined): string {
  return createHash('sha256').update(`${provider}\0${uid ?? ''}\0${apiKey ?? ''}`).digest('hex');
}

interface Replacement {
  to: string;
  at: number;
}

/**
 * Remplacements mémorisés par fournisseur + uid + clé (jamais partagés entre comptes ; la clé n'est stockée que
 * hachée). Borné et expirant (30 jours) : un modèle remis en service par le fournisseur finit par être réessayé.
 */
export class ModelReplacementStore {
  private readonly scopes = new Map<string, Map<string, Replacement>>();

  constructor(private readonly opts: { ttlMs?: number; maxScopes?: number; now?: () => number } = {}) {}

  private now(): number {
    return (this.opts.now ?? Date.now)();
  }
  private get ttl(): number {
    return this.opts.ttlMs ?? 30 * 24 * 3_600_000;
  }

  remember(provider: string, uid: string | undefined, apiKey: string | undefined, from: string, to: string): void {
    const f = from.trim().toLowerCase();
    if (!f || !to.trim() || f === to.trim().toLowerCase()) return;
    const key = scopeKey(provider, uid, apiKey);
    let scope = this.scopes.get(key);
    if (!scope) {
      const max = this.opts.maxScopes ?? 1000;
      while (this.scopes.size >= max) this.scopes.delete(this.scopes.keys().next().value as string);
      scope = new Map();
      this.scopes.set(key, scope);
    }
    scope.set(f, { to: to.trim(), at: this.now() });
  }

  /** Remplaçant mémorisé (suit la chaîne a→b→c, sans boucle) ; null si aucun. */
  lookup(provider: string, uid: string | undefined, apiKey: string | undefined, model: string): string | null {
    const scope = this.scopes.get(scopeKey(provider, uid, apiKey));
    if (!scope) return null;
    let current = model.trim();
    const seen = new Set<string>();
    let found: string | null = null;
    while (!seen.has(current.toLowerCase())) {
      seen.add(current.toLowerCase());
      const r = scope.get(current.toLowerCase());
      if (!r) break;
      if (this.now() - r.at > this.ttl) {
        scope.delete(current.toLowerCase());
        break;
      }
      found = r.to;
      current = r.to;
    }
    return found;
  }

  isReplaced(provider: string, uid: string | undefined, apiKey: string | undefined, model: string): boolean {
    return this.lookup(provider, uid, apiKey, model) !== null;
  }

  clear(): void {
    this.scopes.clear();
  }
}

interface DirectoryEntry {
  models: GeminiModelInfo[];
  at: number;
}

/**
 * Catalogue Gemini DÉTAILLÉ (méthodes incluses : bidiGenerateContent pour le Live, predictLongRunning pour Veo),
 * mis en cache par uid + clé. TTL 6 h, dernière liste connue gardée 24 h en cas d'échec, appels simultanés fusionnés.
 */
export class GeminiModelDirectory {
  private readonly entries = new Map<string, DirectoryEntry>();
  private readonly inflight = new Map<string, Promise<GeminiModelInfo[] | null>>();

  constructor(
    readonly replacements: ModelReplacementStore = new ModelReplacementStore(),
    private readonly opts: { ttlMs?: number; maxEntries?: number; now?: () => number } = {}
  ) {}

  private now(): number {
    return (this.opts.now ?? Date.now)();
  }

  async list(args: { apiKey: string; uid?: string; fetchImpl: typeof fetch; timeoutMs?: number }): Promise<GeminiModelInfo[] | null> {
    const key = scopeKey('gemini', args.uid, args.apiKey);
    const now = this.now();
    const hit = this.entries.get(key);
    const ttl = this.opts.ttlMs ?? 6 * 3_600_000;
    if (hit && now - hit.at < ttl) return hit.models;
    let p = this.inflight.get(key);
    if (!p) {
      p = this.fetchModels(args).finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    const models = await p;
    if (models?.length) {
      const max = this.opts.maxEntries ?? 500;
      this.entries.delete(key);
      while (this.entries.size >= max) this.entries.delete(this.entries.keys().next().value as string);
      this.entries.set(key, { models, at: this.now() });
      return models;
    }
    return hit && now - hit.at < 24 * 3_600_000 ? hit.models : null;
  }

  private async fetchModels(args: { apiKey: string; fetchImpl: typeof fetch; timeoutMs?: number }): Promise<GeminiModelInfo[] | null> {
    try {
      const res = await args.fetchImpl(`${providerApiBase('gemini')}/models?pageSize=1000`, {
        method: 'GET',
        headers: { 'x-goog-api-key': args.apiKey, Accept: 'application/json', 'Cache-Control': 'no-store' },
        cache: 'no-store',
        signal: AbortSignal.timeout(args.timeoutMs ?? 6000),
      });
      if (!res.ok) return null;
      return parseGeminiModelInfos(await res.json());
    } catch {
      return null;
    }
  }

  /** Alias → meilleur modèle actuel pour CETTE clé (repli statique vérifié si GET /models est injoignable). */
  async resolveAlias(
    alias: GeminiAlias,
    args: { apiKey: string; uid?: string; fetchImpl: typeof fetch }
  ): Promise<{ model: string; source: 'live-catalog' | 'static-fallback' }> {
    const models = await this.list(args);
    const isDead = (id: string) => this.replacements.isReplaced('gemini', args.uid, args.apiKey, id);
    const live = models ? pickGeminiAlias(alias, models, { isDead }) : null;
    if (live) return { model: live, source: 'live-catalog' };
    const fallback = GEMINI_ALIAS_FALLBACKS[alias];
    return { model: this.replacements.lookup('gemini', args.uid, args.apiKey, fallback) ?? fallback, source: 'static-fallback' };
  }

  /**
   * Remplaçant d'un modèle retiré : (1) modèle recommandé dans le message du fournisseur, (2) meilleur modèle
   * actuel du même alias dans la liste, en excluant le modèle mort et ceux déjà essayés.
   */
  async replacementFor(
    deadModel: string,
    errorMessage: string | undefined,
    args: { apiKey: string; uid?: string; fetchImpl: typeof fetch; exclude?: ReadonlySet<string> }
  ): Promise<{ model: string; source: 'provider-recommendation' | 'live-catalog' } | null> {
    const excluded = (id: string) => id.toLowerCase() === deadModel.toLowerCase() || Boolean(args.exclude?.has(id));
    const recommended = parseRecommendedModel(errorMessage, deadModel);
    if (recommended && !excluded(recommended)) return { model: recommended, source: 'provider-recommendation' };
    const alias = aliasOfGeminiModel(deadModel);
    if (!alias) return null;
    const models = await this.list(args);
    if (!models) return null;
    const isDead = (id: string) => excluded(id) || this.replacements.isReplaced('gemini', args.uid, args.apiKey, id);
    const next = pickGeminiAlias(alias, models, { isDead });
    return next ? { model: next, source: 'live-catalog' } : null;
  }
}

export const sharedModelReplacements = new ModelReplacementStore();
export const sharedGeminiDirectory = new GeminiModelDirectory(sharedModelReplacements);

/**
 * Appel direct (SDK ou fetch hors orchestrateur) protégé : remplacement mémorisé appliqué AVANT l'appel ;
 * sur « modèle retiré », remplaçant recommandé / suivant de la liste, UNE nouvelle tentative, puis mémorisation.
 */
export async function callGeminiWithModelReplacement<T>(
  args: {
    model: string;
    apiKey: string;
    uid?: string;
    fetchImpl?: typeof fetch;
    directory?: GeminiModelDirectory;
  },
  call: (model: string) => Promise<T>
): Promise<{ result: T; model: string; replacedFrom?: string }> {
  const directory = args.directory ?? sharedGeminiDirectory;
  const store = directory.replacements;
  const alias = parseGeminiAlias(args.model);
  const fetchImpl = args.fetchImpl ?? globalThis.fetch;
  let model = alias
    ? (await directory.resolveAlias(alias, { apiKey: args.apiKey, uid: args.uid, fetchImpl })).model
    : store.lookup('gemini', args.uid, args.apiKey, args.model) ?? args.model;
  try {
    return { result: await call(model), model, ...(model !== args.model ? { replacedFrom: args.model } : {}) };
  } catch (err) {
    const status = Number((err as any)?.status ?? (err as any)?.code) || undefined;
    const message = err instanceof Error ? err.message : String(err);
    if (!isModelGoneError(status, message)) throw err;
    const next = await directory.replacementFor(model, message, { apiKey: args.apiKey, uid: args.uid, fetchImpl });
    if (!next) throw err;
    const dead = model;
    model = next.model;
    const result = await call(model);
    store.remember('gemini', args.uid, args.apiKey, dead, model);
    return { result, model, replacedFrom: dead };
  }
}

type GenerateFn = (params: { model: string } & Record<string, unknown>) => Promise<unknown>;

/**
 * Branche le remplacement automatique sur un client SDK @google/genai : chaque `models.generateContent`
 * (et `generateContentStream`) passe par `callGeminiWithModelReplacement` (alias, remplacement mémorisé, 404).
 * Le client est modifié en place et renvoyé.
 */
export function withGeminiModelReplacement<T extends { models: any }>(ai: T, args: { apiKey: string; uid?: string; directory?: GeminiModelDirectory }): T {
  const models = ai.models as Record<string, unknown>;
  for (const name of ['generateContent', 'generateContentStream'] as const) {
    const original = models[name];
    if (typeof original !== 'function' || (original as any).__modelReplacement) continue;
    const bound = (original as GenerateFn).bind(ai.models);
    const wrapped: GenerateFn = async (params) => {
      if (!params || typeof params.model !== 'string') return bound(params);
      const { result } = await callGeminiWithModelReplacement(
        { model: params.model, apiKey: args.apiKey, uid: args.uid, directory: args.directory },
        (model) => bound({ ...params, model })
      );
      return result;
    };
    (wrapped as any).__modelReplacement = true;
    models[name] = wrapped;
  }
  return ai;
}
