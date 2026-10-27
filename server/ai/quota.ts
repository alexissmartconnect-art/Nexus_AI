/**
 * Quotas IA : compteurs par sujet (uid ou ip anonyme), par fournisseur et par jour (Europe/Paris).
 *
 * - Persistance : collection Firestore `ai_quotas`, document `{sujet}/{fournisseur}/{yyyy-mm-dd}`
 *   (l'identifiant est encodé en un seul segment). Accès par l'API REST avec un jeton
 *   (FIRESTORE_ACCESS_TOKEN) : sans jeton ou en cas d'échec, repli MÉMOIRE annoncé
 *   `quotaSource: 'memory'` — jamais un faux « OK » persistant.
 * - Alimentation : l'usage RÉEL renvoyé par le fournisseur (usageMetadata, usage.*).
 *   Sans usage mesuré, seul le nombre d'appels est compté (aucun length/4).
 * - Retry-After / x-ratelimit-remaining : sur 429/402, la fenêtre d'attente bloque le fournisseur.
 * - Budget EUR/jour par utilisateur, uniquement sur le coût des modèles payants.
 * - peek() est SYNCHRONE (routage) ; commit() est appelé après réception du résultat.
 */

import { sharedFileQuotaStore, defaultQuotaDir } from './fileQuotaStore';

export type QuotaSource = 'firestore' | 'memory';

export interface Counter {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  costEur: number;
  blockedUntilMs: number;
  remaining?: number;
}

export interface QuotaStore {
  readonly kind: QuotaSource;
  load(docId: string): Promise<Counter | null>;
  save(docId: string, counter: Counter): Promise<void>;
}

export const EMPTY_COUNTER: Counter = {
  calls: 0,
  promptTokens: 0,
  completionTokens: 0,
  costEur: 0,
  blockedUntilMs: 0,
};

/** Jour civil en Europe/Paris, au format yyyy-mm-dd. */
export function parisDay(nowMs: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs));
}

export function docIdFor(subject: string, provider: string, day: string): string {
  return encodeURIComponent(`${subject}/${provider}/${day}`);
}

export class MemoryQuotaStore implements QuotaStore {
  readonly kind = 'memory' as const;
  private readonly data = new Map<string, Counter>();
  async load(docId: string): Promise<Counter | null> {
    const c = this.data.get(docId);
    return c ? { ...c } : null;
  }
  async save(docId: string, counter: Counter): Promise<void> {
    this.data.set(docId, { ...counter });
  }
}

/** Store Firestore via REST. Lève une erreur explicite en cas d'échec (le gestionnaire bascule en mémoire). */
export class FirestoreRestQuotaStore implements QuotaStore {
  readonly kind = 'firestore' as const;
  constructor(
    private readonly projectId: string,
    private readonly accessToken: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly collection = 'ai_quotas'
  ) {}

  private url(docId: string): string {
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(this.projectId)}/databases/(default)/documents/${this.collection}/${docId}`;
  }

  async load(docId: string): Promise<Counter | null> {
    const res = await this.fetchImpl(this.url(docId), { headers: { Authorization: `Bearer ${this.accessToken}` } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Firestore lecture HTTP ${res.status}`);
    const doc: any = await res.json();
    return fromFields(doc.fields);
  }

  async save(docId: string, counter: Counter): Promise<void> {
    const body = { fields: toFields(counter) };
    const res = await this.fetchImpl(this.url(docId), {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${this.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Firestore écriture HTTP ${res.status}`);
  }
}

function toFields(c: Counter): Record<string, unknown> {
  return {
    calls: { integerValue: String(c.calls) },
    promptTokens: { integerValue: String(c.promptTokens) },
    completionTokens: { integerValue: String(c.completionTokens) },
    costEur: { doubleValue: c.costEur },
    blockedUntilMs: { integerValue: String(c.blockedUntilMs) },
  };
}

function fromFields(f: any): Counter {
  const int = (x: any) => Number(x?.integerValue ?? 0) || 0;
  return {
    calls: int(f?.calls),
    promptTokens: int(f?.promptTokens),
    completionTokens: int(f?.completionTokens),
    costEur: Number(f?.costEur?.doubleValue ?? 0) || 0,
    blockedUntilMs: int(f?.blockedUntilMs),
  };
}

export interface QuotaOptions {
  store: QuotaStore;
  budgetEurPerDay: number;
  /** Limite d'appels par jour et par fournisseur (absente = pas de limite côté serveur). */
  callLimits?: Partial<Record<string, number>>;
  now?: () => number;
}

export type PeekDecision =
  | { allowed: true; quotaSource: QuotaSource; remaining?: number }
  | { allowed: false; reason: 'retry_after' | 'calls' | 'budget'; message: string; retryAfterSec?: number; quotaSource: QuotaSource };

export class AiQuota {
  private readonly mirror = new Map<string, Counter>();
  /** Source réellement utilisée par sujet (passe à 'memory' si Firestore échoue). */
  private readonly sourceBySubject = new Map<string, QuotaSource>();
  private readonly now: () => number;

  constructor(private readonly opts: QuotaOptions) {
    this.now = opts.now ?? (() => Date.now());
  }

  get storeKind(): QuotaSource {
    return this.opts.store.kind;
  }

  private key(subject: string, provider: string): string {
    return docIdFor(subject, provider, parisDay(this.now()));
  }

  private budgetKey(subject: string): string {
    return docIdFor(subject, '_budget_eur', parisDay(this.now()));
  }

  /** Charge les compteurs du sujet depuis le store (async), avant un routage synchrone. */
  async prime(subject: string, providers: string[]): Promise<void> {
    const ids = [...providers.map((p) => this.key(subject, p)), this.budgetKey(subject)];
    for (const id of ids) {
      if (this.mirror.has(id)) continue;
      try {
        const loaded = await this.opts.store.load(id);
        this.mirror.set(id, loaded ?? { ...EMPTY_COUNTER });
        this.sourceBySubject.set(subject, this.opts.store.kind);
      } catch {
        this.mirror.set(id, this.mirror.get(id) ?? { ...EMPTY_COUNTER });
        this.sourceBySubject.set(subject, 'memory');
      }
    }
  }

  quotaSourceFor(subject: string): QuotaSource {
    return this.sourceBySubject.get(subject) ?? 'memory';
  }

  /** Décision SYNCHRONE pour le routage. */
  peek(subject: string, provider: string): PeekDecision {
    const quotaSource = this.quotaSourceFor(subject);
    const c = this.mirror.get(this.key(subject, provider)) ?? EMPTY_COUNTER;
    const now = this.now();
    if (c.blockedUntilMs > now) {
      const retryAfterSec = Math.ceil((c.blockedUntilMs - now) / 1000);
      return {
        allowed: false,
        reason: 'retry_after',
        retryAfterSec,
        quotaSource,
        message: `${provider} est en pause (limite du fournisseur). Réessayez dans ${retryAfterSec} s.`,
      };
    }
    const limit = this.opts.callLimits?.[provider];
    if (limit !== undefined && c.calls >= limit) {
      return { allowed: false, reason: 'calls', quotaSource, message: `Quota journalier serveur atteint pour ${provider} (${limit} appels).` };
    }
    const budget = this.mirror.get(this.budgetKey(subject)) ?? EMPTY_COUNTER;
    if (this.opts.budgetEurPerDay > 0 && budget.costEur >= this.opts.budgetEurPerDay) {
      return {
        allowed: false,
        reason: 'budget',
        quotaSource,
        message: `Budget IA journalier atteint (${this.opts.budgetEurPerDay.toFixed(2)} € par utilisateur).`,
      };
    }
    return { allowed: true, quotaSource, remaining: c.remaining };
  }

  /** Enregistre l'usage RÉEL après une réponse. costEur = 0 pour les modèles gratuits. */
  async commit(
    subject: string,
    provider: string,
    usage: { promptTokens: number; completionTokens: number; measured: boolean; costEur: number },
    rateLimit?: { remaining?: number }
  ): Promise<QuotaSource> {
    const k = this.key(subject, provider);
    const c = { ...(this.mirror.get(k) ?? EMPTY_COUNTER) };
    c.calls += 1;
    if (usage.measured) {
      c.promptTokens += usage.promptTokens;
      c.completionTokens += usage.completionTokens;
    }
    if (rateLimit?.remaining !== undefined) c.remaining = rateLimit.remaining;
    this.mirror.set(k, c);

    if (usage.costEur > 0) {
      const bk = this.budgetKey(subject);
      const b = { ...(this.mirror.get(bk) ?? EMPTY_COUNTER) };
      b.costEur = roundEur(b.costEur + usage.costEur);
      this.mirror.set(bk, b);
      await this.persist(bk, b, subject);
    }
    return this.persist(k, c, subject);
  }

  /** Après 429/402 : bloque le fournisseur pendant Retry-After (défaut 60 s). */
  async recordRateLimit(subject: string, provider: string, retryAfterSec?: number, remaining?: number): Promise<void> {
    const k = this.key(subject, provider);
    const c = { ...(this.mirror.get(k) ?? EMPTY_COUNTER) };
    const waitSec = retryAfterSec !== undefined && retryAfterSec > 0 ? retryAfterSec : 60;
    c.blockedUntilMs = this.now() + waitSec * 1000;
    if (remaining !== undefined) c.remaining = remaining;
    this.mirror.set(k, c);
    await this.persist(k, c, subject);
  }

  private async persist(id: string, c: Counter, subject: string): Promise<QuotaSource> {
    try {
      await this.opts.store.save(id, c);
      this.sourceBySubject.set(subject, this.opts.store.kind);
      return this.opts.store.kind;
    } catch {
      // Message sans contenu utilisateur : seul l'échec est signalé.
      console.warn('[ai-quota] écriture Firestore impossible : compteur conservé en mémoire.');
      this.sourceBySubject.set(subject, 'memory');
      return 'memory';
    }
  }
}

function roundEur(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

/**
 * Store des compteurs : Firestore si FIRESTORE_PROJECT_ID + FIRESTORE_ACCESS_TOKEN, sinon fichier persistant dans
 * `.data/quotas` (survit aux redémarrages), sinon mémoire (tests, ou QUOTA_PERSISTENCE=memory).
 */
export function createQuotaStoreFromEnv(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): QuotaStore {
  const projectId = (env.FIRESTORE_PROJECT_ID || '').trim();
  const token = (env.FIRESTORE_ACCESS_TOKEN || '').trim();
  if (projectId && token) return new FirestoreRestQuotaStore(projectId, token, fetchImpl);
  const hermetic = env.NEXUS_TEST === '1' || process.env.NEXUS_TEST === '1' || (env.QUOTA_PERSISTENCE || '').trim().toLowerCase() === 'memory';
  if (hermetic) return new MemoryQuotaStore();
  return sharedFileQuotaStore(defaultQuotaDir(env));
}

/**
 * Construit le gestionnaire à partir de l'environnement.
 * Firestore seulement si FIRESTORE_PROJECT_ID et FIRESTORE_ACCESS_TOKEN sont présents.
 */
export function createAiQuotaFromEnv(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): AiQuota {
  const store = createQuotaStoreFromEnv(env, fetchImpl);
  const budget = Number(env.AI_BUDGET_EUR_PER_DAY ?? 2);
  const callLimits: Record<string, number> = {};
  for (const p of ['OPENROUTER', 'GEMINI', 'GROQ', 'MISTRAL', 'CLOUDFLARE', 'FAL']) {
    const raw = env[`AI_QUOTA_${p}_CALLS_PER_DAY`];
    if (raw !== undefined && raw !== '') {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0) callLimits[p.toLowerCase()] = n;
    }
  }
  return new AiQuota({ store, budgetEurPerDay: Number.isFinite(budget) ? budget : 2, callLimits });
}
