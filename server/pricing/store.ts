/**
 * Cache serveur du catalogue de tarifs (.data/pricing/catalog.json), actualisation mensuelle fiable :
 *  - rattrapage au démarrage (cache absent ou plus vieux que 30 jours → actualisation immédiate, sans bloquer le boot) ;
 *  - actualisation paresseuse à la lecture si le cache a dépassé 30 jours ;
 *  - tâche planifiée dans le process (vérification toutes les 6 h, timer non bloquant) ;
 *  - verrou : un seul actualisateur à la fois (promesse en cours + fichier de verrou à création exclusive, expirant à 10 min) ;
 *  - après un échec total, nouvelle tentative au plus toutes les 6 h (pas de martèlement des sources) ;
 *  - écriture atomique (fichier temporaire puis renommage) ; journaux sans secret.
 */
import fs from 'node:fs';
import path from 'node:path';
import fallbackJson from '../../src/data/pricing-fallback.json';
import {
  REFRESH_EVERY_DAYS,
  daysBetween,
  isPricingCatalog,
  mergeCatalogs,
  type PricingCatalog,
} from '../../src/lib/pricingCatalog';
import { refreshCatalog, type RefreshDeps } from './refresher';

const HOUR_MS = 3_600_000;
const RETRY_AFTER_FAILURE_MS = 6 * HOUR_MS;
const LOCK_STALE_MS = 10 * 60_000;
const CHECK_EVERY_MS = 6 * HOUR_MS;

export const FALLBACK_CATALOG: PricingCatalog = fallbackJson as unknown as PricingCatalog;

export interface PricingStoreOptions {
  dir?: string;
  modelIds: () => string[];
  now?: () => Date;
  refreshDeps?: Partial<Omit<RefreshDeps, 'modelIds'>>;
  /** Remplace le catalogue de repli (tests). */
  fallback?: PricingCatalog;
  log?: (msg: string) => void;
  /** Appelé après chaque actualisation réussie ou lecture du cache au démarrage (ex. appliquer les prix au runtime). */
  onCatalog?: (catalog: PricingCatalog) => void;
}

export class PricingStore {
  private readonly dir: string;
  private readonly file: string;
  private readonly lockFile: string;
  private readonly now: () => Date;
  private readonly fallback: PricingCatalog;
  private readonly log: (msg: string) => void;
  private inflight: Promise<PricingCatalog> | null = null;
  private current: PricingCatalog | null = null;
  private timer: NodeJS.Timeout | null = null;
  /** Dernière tentative (même échouée) : évite de relancer en boucle. */
  private lastAttemptAt = 0;
  private lastAttemptOk = true;

  constructor(private readonly opts: PricingStoreOptions) {
    this.dir = opts.dir || process.env.PRICING_DATA_DIR || path.join(process.cwd(), '.data', 'pricing');
    this.file = path.join(this.dir, 'catalog.json');
    this.lockFile = path.join(this.dir, 'refresh.lock');
    this.now = opts.now ?? (() => new Date());
    this.fallback = opts.fallback ?? FALLBACK_CATALOG;
    this.log = opts.log ?? ((m) => console.log(`[pricing] ${m}`));
  }

  private readCache(): PricingCatalog | null {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return isPricingCatalog(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  /** Catalogue courant : cache fusionné avec le fichier de repli (la ligne la plus récemment vérifiée gagne). */
  get(): PricingCatalog {
    if (!this.current) this.current = mergeCatalogs(this.readCache(), this.fallback);
    return this.current;
  }

  /** Date ISO de la dernière actualisation réussie des sources (ou celle du catalogue de repli). */
  lastRefreshAt(): Date {
    const at = this.get().lastRefresh?.at;
    const t = at ? Date.parse(at) : NaN;
    return Number.isFinite(t) ? new Date(t) : new Date(Date.parse(`${this.get().catalogVersion}T00:00:00Z`));
  }

  isDue(): boolean {
    const now = this.now();
    if (this.lastAttemptAt && !this.lastAttemptOk && now.getTime() - this.lastAttemptAt < RETRY_AFTER_FAILURE_MS) return false;
    const sources = Object.values(this.get().lastRefresh?.sources ?? {});
    // Lecture partielle (une source en échec) : on retente chaque jour plutôt que d'attendre un mois.
    const dueAfterDays = sources.some((s) => !s.ok) ? 1 : REFRESH_EVERY_DAYS;
    return daysBetween(this.lastRefreshAt().toISOString(), now) >= dueAfterDays;
  }

  private acquireLock(): boolean {
    fs.mkdirSync(this.dir, { recursive: true });
    const tryCreate = (): boolean => {
      try {
        const fd = fs.openSync(this.lockFile, 'wx');
        fs.writeSync(fd, String(this.now().getTime()));
        fs.closeSync(fd);
        return true;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
        return false;
      }
    };
    if (tryCreate()) return true;
    try {
      const age = this.now().getTime() - Number(fs.readFileSync(this.lockFile, 'utf8'));
      if (!Number.isFinite(age) || age > LOCK_STALE_MS) {
        fs.rmSync(this.lockFile, { force: true });
        return tryCreate();
      }
    } catch { /* verrou disparu entre-temps : un autre process a fini */ }
    return false;
  }

  private releaseLock(): void {
    try { fs.rmSync(this.lockFile, { force: true }); } catch { /* déjà supprimé */ }
  }

  private write(catalog: PricingCatalog): void {
    fs.mkdirSync(this.dir, { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(catalog, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  /** Actualise maintenant (un seul actualisateur : promesse partagée + verrou fichier). Ne lève jamais. */
  refreshNow(): Promise<PricingCatalog> {
    if (this.inflight) return this.inflight;
    this.inflight = (async () => {
      this.lastAttemptAt = this.now().getTime();
      if (!this.acquireLock()) {
        this.log('actualisation déjà en cours dans un autre process : ignorée');
        this.lastAttemptOk = true;
        return this.get();
      }
      try {
        const base = this.get();
        const next = await refreshCatalog(base, { modelIds: this.opts.modelIds(), now: this.now, ...this.opts.refreshDeps });
        const sources = next.lastRefresh?.sources ?? {};
        const okCount = Object.values(sources).filter((s) => s.ok).length;
        const total = Object.keys(sources).length;
        this.lastAttemptOk = okCount === total;
        if (okCount > 0) {
          this.write(next);
          this.current = next;
          this.opts.onCatalog?.(next);
        } else {
          // Rien n'a répondu : on ne réécrit pas le cache ; l'ancien reste valable, nouvelle tentative dans 6 h.
          // (lastRefresh inchangé : l'échéance reste due, relancée au plus tôt dans 6 h.)
          this.current = base;
        }
        this.log(`actualisation terminée : ${okCount}/${total} sources lues`);
        return this.get();
      } catch (e) {
        this.lastAttemptOk = false;
        this.log(`actualisation échouée : ${(e instanceof Error ? e.message : String(e)).slice(0, 160)}`);
        return this.get();
      } finally {
        this.releaseLock();
        this.inflight = null;
      }
    })();
    return this.inflight;
  }

  isRefreshing(): boolean {
    return this.inflight !== null;
  }

  /** Lecture paresseuse : renvoie tout de suite le catalogue courant et lance l'actualisation en arrière-plan si elle est due. */
  getAndRefreshIfDue(): PricingCatalog {
    if (this.isDue() && !this.inflight) void this.refreshNow();
    return this.get();
  }

  /** Rattrapage au démarrage + vérification périodique. Le timer ne retient pas le process (unref). */
  start(): void {
    const first = this.get();
    this.opts.onCatalog?.(first);
    if (this.isDue()) void this.refreshNow();
    if (this.timer) return;
    this.timer = setInterval(() => { if (this.isDue()) void this.refreshNow(); }, CHECK_EVERY_MS);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
