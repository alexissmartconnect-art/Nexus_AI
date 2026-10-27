/**
 * Garde « coût avant appel » commune (vidéo d'abord, puis image, audio, texte).
 *
 * - Estime AVANT tout appel payant à partir de la table de tarifs (src/lib/mediaTariffs.ts).
 * - Un appel GRATUIT n'est jamais bloqué ni retardé.
 * - Un appel PAYANT exige : plafonds > 0 (0 = payant désactivé, défaut), montant ≤ plafond par génération,
 *   cumul du jour ≤ plafond par jour, ET un jeton de confirmation à usage unique, lié à l'utilisateur et à l'estimation exacte
 *   (modèle, durée, résolution, audio). Le client ne peut donc pas contourner l'alerte.
 * - La dépense est RÉSERVÉE au moment de l'autorisation (pas de course entre deux appels simultanés),
 *   puis ajustée avec le coût réel (settle) ou remboursée si l'envoi échoue (release).
 * - Audit : empreinte SHA-256 tronquée de l'utilisateur, jamais d'identifiant brut, de clé ni de prompt.
 * - Distinct des plafonds texte (server/agent/limits.ts : 0,03 €/run, 0,25 €/jour) qui restent inchangés.
 */
import { createHash, randomBytes } from 'node:crypto';
import {
  tariffs as defaultTariffs, estimateCost, formatEur, EstimateError,
  MEDIA_USD_TO_EUR, type CostEstimate, type EstimateQuery, type MediaKind, type ModelTariff, type TariffSource,
} from '../../src/lib/mediaTariffs';
import { MemoryQuotaStore, FirestoreRestQuotaStore, docIdFor, parisDay, EMPTY_COUNTER, type Counter, type QuotaStore } from '../ai/quota';

export type CostErrorCode =
  | 'UNKNOWN_MODEL' | 'BAD_OPTION' | 'PAID_DISABLED' | 'OVER_PER_GENERATION' | 'OVER_PER_DAY'
  | 'CONFIRMATION_REQUIRED' | 'CONFIRMATION_INVALID' | 'PRICE_CHANGED';

export class CostGuardError extends Error {
  /** Texte : jeton à usage unique, joint au refus CONFIRMATION_REQUIRED quand les plafonds autorisent l'appel. */
  confirmToken?: string;
  confirmExpiresAt?: number;
  constructor(readonly code: CostErrorCode, message: string, readonly status: number, readonly quote?: Quote) {
    super(message);
  }
}

export interface MediaCostRequest extends EstimateQuery {
  modelId: string;
}

export interface CostCaps { perGenerationEur: number; perDayEur: number }

export interface FreeAlternative { modelId: string; label: string; seconds?: number; resolution?: string }

export interface Quote {
  modelId: string;
  kind: MediaKind;
  label: string;
  free: boolean;
  estimate: CostEstimate;
  caps: CostCaps;
  spentTodayEur: number;
  remainingTodayEur: number;
  /** Faux si les plafonds interdisent cet appel payant (la raison est alors dans `blocked`). */
  allowed: boolean;
  blocked?: { code: 'PAID_DISABLED' | 'OVER_PER_GENERATION' | 'OVER_PER_DAY'; message: string };
  alternative?: FreeAlternative;
  /** Texte prêt à afficher (français). */
  message: string;
}

export interface Authorization {
  id: string;
  modelId: string;
  free: boolean;
  /** Montant réservé (0 si gratuit). */
  reservedEur: number;
  estimate: CostEstimate;
  settled: boolean;
}

export interface AuditEvent {
  t: string;
  evt: 'free' | 'quote_blocked' | 'confirm' | 'authorized' | 'refused' | 'settled' | 'released' | 'caps';
  u: string;
  kind?: MediaKind;
  model?: string;
  eur?: number;
  code?: string;
}

export interface CostGuardOptions {
  store?: QuotaStore;
  tariffs?: TariffSource;
  env?: NodeJS.ProcessEnv;
  now?: () => number;
  tokenTtlMs?: number;
  audit?: (e: AuditEvent) => void;
}

interface Priced { id: string; kind: MediaKind; label: string; estimate: CostEstimate; fp: string; seconds?: number; alternative: () => FreeAlternative | undefined }

/** Estimation déjà calculée par l'appelant (texte : coût prudent d'un appel). */
export interface TextCostItem { modelId: string; label: string; eur: number; kind?: MediaKind }

interface PendingToken { subject: string; fingerprint: string; eur: number; expiresAt: number }

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;
const num = (v: string | undefined, d: number) => { const n = Number(v); return v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? n : d; };

export class CostGuard {
  private readonly store: QuotaStore;
  private readonly tariffs: TariffSource;
  private readonly env: NodeJS.ProcessEnv;
  private readonly now: () => number;
  private readonly ttl: number;
  private readonly sink: (e: AuditEvent) => void;
  private readonly mirror = new Map<string, Counter>();
  private readonly tokens = new Map<string, PendingToken>();
  private readonly locks = new Map<string, Promise<unknown>>();
  private readonly trail: Array<AuditEvent & { subject: string }> = [];

  constructor(opts: CostGuardOptions = {}) {
    this.store = opts.store ?? new MemoryQuotaStore();
    this.tariffs = opts.tariffs ?? defaultTariffs;
    this.env = opts.env ?? process.env;
    this.now = opts.now ?? (() => Date.now());
    this.ttl = opts.tokenTtlMs ?? 5 * 60_000;
    this.sink = opts.audit ?? ((e) => { if (this.env.NEXUS_TEST !== '1') console.info('[media-cost]', JSON.stringify(e)); });
  }

  /** Empreinte stable et non réversible de l'utilisateur pour l'audit. */
  subjectHash(subject: string): string {
    return createHash('sha256').update(`${this.env.MEDIA_COST_AUDIT_SALT || 'nexus-media-cost'}|${subject}`).digest('hex').slice(0, 16);
  }

  private emit(subject: string, e: Omit<AuditEvent, 't' | 'u'>): void {
    const evt: AuditEvent = { t: new Date(this.now()).toISOString(), u: this.subjectHash(subject), ...e };
    this.trail.push({ ...evt, subject });
    if (this.trail.length > 500) this.trail.shift();
    this.sink(evt);
  }

  /** Dernières lignes d'audit de CET utilisateur (jamais celles des autres). */
  recent(subject: string, limit = 10): AuditEvent[] {
    return this.trail.filter((e) => e.subject === subject).slice(-limit).map(({ subject: _s, ...e }) => e);
  }

  // --- état persistant (miroir mémoire, repli annoncé si le store échoue) -----------------------------------------

  private async load(id: string): Promise<Counter> {
    const hit = this.mirror.get(id);
    if (hit) return hit;
    let c: Counter = { ...EMPTY_COUNTER };
    try { c = (await this.store.load(id)) ?? c; } catch { /* mémoire seule */ }
    const raced = this.mirror.get(id);
    if (raced) return raced;
    this.mirror.set(id, c);
    return c;
  }

  private async save(id: string, c: Counter): Promise<void> {
    this.mirror.set(id, c);
    try { await this.store.save(id, c); } catch { console.warn('[media-cost] persistance impossible : compteur conservé en mémoire.'); }
  }

  private async withLock<T>(subject: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(subject) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    const tail = run.catch(() => undefined);
    this.locks.set(subject, tail);
    try { return await run; } finally { if (this.locks.get(subject) === tail) this.locks.delete(subject); }
  }

  private dayId(subject: string): string { return docIdFor(subject, '_media_cost_eur', parisDay(this.now())); }
  private capsId(subject: string): string { return docIdFor(subject, '_media_cost_caps', 'settings'); }

  // --- plafonds ----------------------------------------------------------------------------------------------------

  hardMax(): CostCaps {
    return { perGenerationEur: num(this.env.MEDIA_PAID_HARD_MAX_PER_GENERATION_EUR, 10), perDayEur: num(this.env.MEDIA_PAID_HARD_MAX_PER_DAY_EUR, 20) };
  }

  /** Défaut : 0 = payant désactivé. Surchargeable par l'environnement, puis par l'utilisateur. */
  defaultCaps(): CostCaps {
    return { perGenerationEur: num(this.env.MEDIA_PAID_CAP_PER_GENERATION_EUR, 0), perDayEur: num(this.env.MEDIA_PAID_CAP_PER_DAY_EUR, 0) };
  }

  async getCaps(subject: string): Promise<CostCaps> {
    const doc = await this.load(this.capsId(subject));
    if (doc.calls === 0) return this.defaultCaps();
    return { perGenerationEur: doc.promptTokens / 1000, perDayEur: doc.completionTokens / 1000 };
  }

  async setCaps(subject: string, caps: Partial<CostCaps>): Promise<CostCaps> {
    const cur = await this.getCaps(subject);
    const max = this.hardMax();
    const clean = (v: unknown, fallback: number, hard: number) => {
      if (v === undefined) return fallback;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) throw new CostGuardError('BAD_OPTION', 'Plafond invalide : un montant en € supérieur ou égal à 0 est attendu.', 400);
      return Math.min(Math.round(n * 1000) / 1000, hard);
    };
    const next: CostCaps = {
      perGenerationEur: clean(caps.perGenerationEur, cur.perGenerationEur, max.perGenerationEur),
      perDayEur: clean(caps.perDayEur, cur.perDayEur, max.perDayEur),
    };
    await this.save(this.capsId(subject), { ...EMPTY_COUNTER, calls: 1, promptTokens: Math.round(next.perGenerationEur * 1000), completionTokens: Math.round(next.perDayEur * 1000) });
    this.emit(subject, { evt: 'caps', eur: next.perDayEur });
    return next;
  }

  async spentToday(subject: string): Promise<number> {
    return (await this.load(this.dayId(subject))).costEur;
  }

  // --- estimation et alerte ----------------------------------------------------------------------------------------

  /** Un appel à chiffrer : soit un modèle de la table de tarifs, soit une estimation déjà calculée (texte). */
  private price(req: MediaCostRequest): Priced {
    const tariff = this.tariffs.get(req.modelId);
    if (!tariff) throw new CostGuardError('UNKNOWN_MODEL', `Modèle inconnu : « ${String(req.modelId).slice(0, 80)} ». Aucun appel n'a été fait.`, 400);
    let estimate: CostEstimate;
    try {
      estimate = estimateCost(tariff, req);
    } catch (e) {
      if (e instanceof EstimateError) throw new CostGuardError('BAD_OPTION', e.message, 400);
      throw e;
    }
    const fp = createHash('sha256').update(JSON.stringify([tariff.id, tariff.kind, req.seconds ?? null, (req.resolution || '').toLowerCase(), !!req.audio, req.count ?? 1, req.tokensIn ?? null, req.tokensOut ?? null])).digest('hex');
    return { id: tariff.id, kind: tariff.kind, label: tariff.label, estimate, fp, seconds: req.seconds, alternative: () => this.findFreeAlternative(tariff.kind, req) };
  }

  private priceEstimate(item: TextCostItem): Priced {
    const eur = Math.max(0, Math.ceil(item.eur * 1000 - 1e-9) / 1000);
    const estimate: CostEstimate = { modelId: item.modelId, kind: item.kind ?? 'text', free: false, usd: eur / MEDIA_USD_TO_EUR, eur, listEur: eur, approx: true, detail: item.label };
    const fp = createHash('sha256').update(JSON.stringify([item.modelId, estimate.kind, eur])).digest('hex');
    return { id: item.modelId, kind: estimate.kind, label: item.label, estimate, fp, alternative: () => undefined };
  }

  private findFreeAlternative(kind: MediaKind, req: MediaCostRequest): FreeAlternative | undefined {
    for (const t of this.tariffs.list(kind)) {
      if (!t.free || t.id === req.modelId) continue;
      const attempts: EstimateQuery[] = [
        req,
        { ...req, resolution: t.resolutions?.[0], seconds: req.seconds === undefined ? undefined : Math.min(t.maxSeconds ?? req.seconds, Math.max(t.minSeconds ?? req.seconds, req.seconds)) },
      ];
      for (const q of attempts) {
        try {
          estimateCost(t, q);
          return { modelId: t.id, label: t.label, seconds: q.seconds, resolution: q.resolution };
        } catch { /* option incompatible : essai suivant */ }
      }
    }
    return undefined;
  }

  async quote(subject: string, req: MediaCostRequest): Promise<Quote> {
    return this.quotePriced(subject, this.price(req));
  }

  /** Devis pour une estimation déjà calculée (texte : coût prudent d'un appel de modèle). */
  async quoteEstimate(subject: string, item: TextCostItem): Promise<Quote> {
    return this.quotePriced(subject, this.priceEstimate(item));
  }

  private async quotePriced(subject: string, p: Priced): Promise<Quote> {
    const { estimate } = p;
    const [caps, spent] = await Promise.all([this.getCaps(subject), this.spentToday(subject)]);
    const remaining = Math.max(0, round6(caps.perDayEur - spent));
    const base = { modelId: p.id, kind: p.kind, label: p.label, free: estimate.free, estimate, caps, spentTodayEur: round6(spent), remainingTodayEur: remaining };
    if (estimate.free) {
      return { ...base, allowed: true, message: `Gratuit avec ${p.label}. Aucun coût.` };
    }
    const alternative = p.alternative();
    const dur = p.seconds !== undefined ? ` pour ${p.seconds} s` : '';
    const alt = alternative ? ` Gratuit disponible : ${alternative.label}.` : '';
    const head = `${p.kind === 'text' ? 'Cette réponse' : 'Cette génération'} est payante : ${formatEur(estimate.eur, true)}${dur} avec ${p.label}.${alt}`;
    let blocked: Quote['blocked'];
    if (caps.perGenerationEur <= 0 || caps.perDayEur <= 0) {
      blocked = { code: 'PAID_DISABLED', message: 'Le payant est désactivé (plafond à 0 €). Réglez un plafond dans « Personnaliser » pour l’autoriser.' };
    } else if (estimate.eur > caps.perGenerationEur + 1e-9) {
      blocked = { code: 'OVER_PER_GENERATION', message: `Dépasse votre plafond par génération (${formatEur(caps.perGenerationEur)}).` };
    } else if (spent + estimate.eur > caps.perDayEur + 1e-9) {
      blocked = { code: 'OVER_PER_DAY', message: `Dépasserait votre plafond du jour (${formatEur(spent)} déjà dépensés sur ${formatEur(caps.perDayEur)}).` };
    }
    if (blocked) this.emit(subject, { evt: 'quote_blocked', kind: p.kind, model: p.id, eur: estimate.eur, code: blocked.code });
    return {
      ...base, allowed: !blocked, blocked, alternative,
      message: blocked ? `${head} ${blocked.message}` : `${head} Continuer ?`,
    };
  }

  private tokenKey(token: string): string { return createHash('sha256').update(token).digest('hex'); }

  /** Appelé quand l'utilisateur clique « Continuer » : délivre un jeton à usage unique lié à CETTE estimation. */
  async confirm(subject: string, req: MediaCostRequest): Promise<{ token: string | null; expiresAt: number | null; quote: Quote }> {
    return this.confirmPriced(subject, this.price(req));
  }

  async confirmEstimate(subject: string, item: TextCostItem): Promise<{ token: string | null; expiresAt: number | null; quote: Quote }> {
    return this.confirmPriced(subject, this.priceEstimate(item));
  }

  private async confirmPriced(subject: string, p: Priced): Promise<{ token: string | null; expiresAt: number | null; quote: Quote }> {
    const quote = await this.quotePriced(subject, p);
    if (quote.free) return { token: null, expiresAt: null, quote };
    if (!quote.allowed && quote.blocked) throw new CostGuardError(quote.blocked.code, quote.blocked.message, 402, quote);
    const token = randomBytes(24).toString('base64url');
    const expiresAt = this.now() + this.ttl;
    this.tokens.set(this.tokenKey(token), { subject, fingerprint: p.fp, eur: p.estimate.eur, expiresAt });
    for (const [k, v] of this.tokens) if (v.expiresAt <= this.now()) this.tokens.delete(k);
    this.emit(subject, { evt: 'confirm', kind: p.kind, model: p.id, eur: p.estimate.eur });
    return { token, expiresAt, quote };
  }

  /**
   * Dernière barrière avant l'appel au fournisseur. Gratuit : passe toujours. Payant : plafonds + jeton à usage unique,
   * puis réservation de la dépense. Lève CostGuardError (402/409/400) sinon, sans aucun appel fournisseur.
   */
  async authorize(subject: string, req: MediaCostRequest, token?: string): Promise<Authorization> {
    return this.authorizePriced(subject, this.price(req), token);
  }

  /**
   * Texte : sans jeton valide, refuse (402 CONFIRMATION_REQUIRED) et, si les plafonds l'autorisent, joint à l'erreur un
   * jeton à usage unique que le client ne renvoie qu'après avoir montré le montant à l'utilisateur.
   */
  async authorizeEstimate(subject: string, item: TextCostItem, token?: string): Promise<Authorization> {
    const p = this.priceEstimate(item);
    try {
      return await this.authorizePriced(subject, p, token);
    } catch (e) {
      if (e instanceof CostGuardError && e.code === 'CONFIRMATION_REQUIRED' && e.quote?.allowed) {
        const c = await this.confirmPriced(subject, p);
        e.confirmToken = c.token ?? undefined;
        e.confirmExpiresAt = c.expiresAt ?? undefined;
      }
      throw e;
    }
  }

  private async authorizePriced(subject: string, p: Priced, token?: string): Promise<Authorization> {
    const { estimate } = p;
    if (estimate.free) {
      this.emit(subject, { evt: 'free', kind: p.kind, model: p.id, eur: 0 });
      return { id: randomBytes(6).toString('hex'), modelId: p.id, free: true, reservedEur: 0, estimate, settled: false };
    }
    const refuse = (code: CostErrorCode, message: string, status: number, quote?: Quote): never => {
      this.emit(subject, { evt: 'refused', kind: p.kind, model: p.id, eur: estimate.eur, code });
      throw new CostGuardError(code, message, status, quote);
    };
    // 1) Jeton : vérifié et consommé de façon synchrone (aucun await entre le test et la suppression).
    if (typeof token !== 'string' || !token) {
      const q = await this.quotePriced(subject, p);
      if (q.blocked) return refuse(q.blocked.code, q.message, 402, q);
      return refuse('CONFIRMATION_REQUIRED', 'Confirmation requise : cette génération est payante. Rien n’a été envoyé ni facturé.', 402, q);
    }
    const key = this.tokenKey(token);
    const pending = this.tokens.get(key);
    if (pending && pending.subject === subject) this.tokens.delete(key); // un tiers ne peut pas « brûler » le jeton d'autrui
    if (!pending || pending.subject !== subject || pending.expiresAt <= this.now() || pending.fingerprint !== p.fp) {
      return refuse('CONFIRMATION_INVALID', 'Confirmation invalide, expirée ou déjà utilisée. Relancez la génération pour revoir le montant.', 402, await this.quotePriced(subject, p));
    }
    if (estimate.eur > pending.eur + 1e-9) {
      return refuse('PRICE_CHANGED', `Le tarif a changé depuis votre confirmation (${formatEur(pending.eur, true)} → ${formatEur(estimate.eur, true)}). Confirmez à nouveau.`, 409, await this.quotePriced(subject, p));
    }
    // 2) Plafonds + réservation, sérialisés par utilisateur.
    return this.withLock(subject, async () => {
      const [caps, dayDoc] = await Promise.all([this.getCaps(subject), this.load(this.dayId(subject))]);
      if (caps.perGenerationEur <= 0 || caps.perDayEur <= 0) return refuse('PAID_DISABLED', 'Le payant est désactivé (plafond à 0 €).', 402);
      if (estimate.eur > caps.perGenerationEur + 1e-9) return refuse('OVER_PER_GENERATION', `Dépasse votre plafond par génération (${formatEur(caps.perGenerationEur)}).`, 402);
      if (dayDoc.costEur + estimate.eur > caps.perDayEur + 1e-9) return refuse('OVER_PER_DAY', `Dépasserait votre plafond du jour (${formatEur(dayDoc.costEur)} / ${formatEur(caps.perDayEur)}).`, 402);
      await this.save(this.dayId(subject), { ...dayDoc, calls: dayDoc.calls + 1, costEur: round6(dayDoc.costEur + estimate.eur) });
      this.emit(subject, { evt: 'authorized', kind: p.kind, model: p.id, eur: estimate.eur });
      return { id: randomBytes(6).toString('hex'), modelId: p.id, free: false, reservedEur: estimate.eur, estimate, settled: false };
    });
  }

  private async adjust(subject: string, delta: number): Promise<void> {
    await this.withLock(subject, async () => {
      const doc = await this.load(this.dayId(subject));
      await this.save(this.dayId(subject), { ...doc, costEur: Math.max(0, round6(doc.costEur + delta)) });
    });
  }

  /** Coût réel connu (ex. OpenRouter usage.cost, converti en €) : remplace l'estimation réservée. Idempotent. */
  async settle(subject: string, auth: Authorization, actualEur?: number): Promise<number> {
    if (auth.free || auth.settled) return auth.free ? 0 : auth.reservedEur;
    auth.settled = true;
    const final = actualEur !== undefined && Number.isFinite(actualEur) && actualEur >= 0 ? round6(actualEur) : auth.reservedEur;
    if (Math.abs(final - auth.reservedEur) > 1e-9) await this.adjust(subject, final - auth.reservedEur);
    this.emit(subject, { evt: 'settled', kind: auth.estimate.kind, model: auth.modelId, eur: final });
    return final;
  }

  /** L'appel fournisseur a échoué avant facturation : on rend la réservation. */
  async release(subject: string, auth: Authorization): Promise<void> {
    if (auth.free || auth.settled) return;
    auth.settled = true;
    await this.adjust(subject, -auth.reservedEur);
    this.emit(subject, { evt: 'released', kind: auth.estimate.kind, model: auth.modelId, eur: 0 });
  }
}

export function createCostGuardFromEnv(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): CostGuard {
  const projectId = (env.FIRESTORE_PROJECT_ID || '').trim();
  const accessToken = (env.FIRESTORE_ACCESS_TOKEN || '').trim();
  const store: QuotaStore = projectId && accessToken ? new FirestoreRestQuotaStore(projectId, accessToken, fetchImpl) : new MemoryQuotaStore();
  return new CostGuard({ store, env });
}

let shared: CostGuard | null = null;
export function sharedCostGuard(): CostGuard {
  return (shared ??= createCostGuardFromEnv());
}
