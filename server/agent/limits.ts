/** Plafonds du mini-agent : par exécution (boucle bornée) et par utilisateur (quotas). */

export interface RunLimits {
  maxSteps: number;
  hardMaxSteps: number;
  /** Durée ACTIVE max (les attentes de confirmation / d'outil navigateur sont exclues). */
  maxActiveMs: number;
  /** L'appel (outil+arguments) identique est refusé dès la 2e occurrence. */
  maxRepeatSameCall: number;
  observationMaxChars: number;
  confirmTtlMs: number;
  clientActionTtlMs: number;
}

export const DEFAULT_RUN_LIMITS: RunLimits = {
  maxSteps: 6,
  hardMaxSteps: 10,
  maxActiveMs: 120_000,
  maxRepeatSameCall: 2,
  observationMaxChars: 6000,
  confirmTtlMs: 5 * 60_000,
  clientActionTtlMs: 3 * 60_000,
};

export interface UserQuota {
  runsPerHour: number;
  toolCallsPerDay: number;
}
export const DEFAULT_USER_QUOTA: UserQuota = { runsPerHour: 20, toolCallsPerDay: 200 };

/** Plafonds de dépense des modèles payants très bon marché (duo/trio). 0 = jamais de payant. */
export interface PaidCaps {
  perRunEur: number;
  perDayEur: number;
}
export const DEFAULT_PAID_CAPS: PaidCaps = { perRunEur: 0.03, perDayEur: 0.25 };

export function paidCapsFromEnv(env: NodeJS.ProcessEnv): PaidCaps {
  const num = (v: string | undefined, d: number) => {
    const n = Number(v);
    return v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? n : d;
  };
  return { perRunEur: num(env.AGENT_PAID_EUR_PER_RUN, DEFAULT_PAID_CAPS.perRunEur), perDayEur: num(env.AGENT_PAID_EUR_PER_DAY, DEFAULT_PAID_CAPS.perDayEur) };
}

const HOUR = 3_600_000;
const DAY = 86_400_000;

export type StartRefusal =
  | { ok: false; code: 'ACTIVE_RUN'; retryAfterSec: number }
  | { ok: false; code: 'HOURLY_CAP'; retryAfterSec: number }
  | { ok: false; code: 'DAILY_CAP'; retryAfterSec: number };

/**
 * Compteurs par uid, en mémoire. Les fenêtres sont glissantes ; au 1er usage d'un uid, elles sont
 * réhydratées depuis son fichier d'audit (un redémarrage du serveur ne remet pas les compteurs à zéro).
 */
export class UserLimiter {
  private readonly runStarts = new Map<string, number[]>();
  private readonly toolCalls = new Map<string, number[]>();
  private readonly active = new Set<string>();
  private readonly hydrated = new Set<string>();
  private readonly paid = new Map<string, Array<{ t: number; eur: number }>>();

  constructor(
    private readonly quota: UserQuota = DEFAULT_USER_QUOTA,
    private readonly now: () => number = Date.now,
  ) {}

  isHydrated(uid: string): boolean {
    return this.hydrated.has(uid);
  }

  seed(uid: string, usage: { runStarts: number[]; toolCalls: number[]; paid?: Array<{ t: number; eur: number }> }): void {
    if (this.hydrated.has(uid)) return;
    this.hydrated.add(uid);
    const t = this.now();
    const merge = (map: Map<string, number[]>, add: number[], win: number) => {
      const cur = map.get(uid) ?? [];
      map.set(uid, [...add.filter((x) => t - x < win), ...cur].sort((a, b) => a - b));
    };
    merge(this.runStarts, usage.runStarts, HOUR);
    merge(this.toolCalls, usage.toolCalls, DAY);
    const cur = this.paid.get(uid) ?? [];
    this.paid.set(uid, [...(usage.paid ?? []).filter((x) => t - x.t < DAY), ...cur]);
  }

  /** Dépense payante des dernières 24 h (€). */
  paidSpentToday(uid: string): number {
    const t = this.now();
    const live = (this.paid.get(uid) ?? []).filter((x) => t - x.t < DAY);
    this.paid.set(uid, live);
    return live.reduce((a, x) => a + x.eur, 0);
  }

  recordPaid(uid: string, eur: number): void {
    if (!(eur > 0)) return;
    this.paid.set(uid, [...(this.paid.get(uid) ?? []), { t: this.now(), eur }]);
  }

  private prune(uid: string): void {
    const t = this.now();
    const rs = (this.runStarts.get(uid) ?? []).filter((x) => t - x < HOUR);
    const tc = (this.toolCalls.get(uid) ?? []).filter((x) => t - x < DAY);
    if (rs.length) this.runStarts.set(uid, rs); else this.runStarts.delete(uid);
    if (tc.length) this.toolCalls.set(uid, tc); else this.toolCalls.delete(uid);
  }

  hasActiveRun(uid: string): boolean {
    return this.active.has(uid);
  }

  /** Réserve l'unique exécution active de l'utilisateur. Appeler release() à la fin, quoi qu'il arrive. */
  tryStart(uid: string): { ok: true; release: () => void } | StartRefusal {
    this.prune(uid);
    if (this.active.has(uid)) return { ok: false, code: 'ACTIVE_RUN', retryAfterSec: 5 };
    const t = this.now();
    const rs = this.runStarts.get(uid) ?? [];
    if (rs.length >= this.quota.runsPerHour) {
      return { ok: false, code: 'HOURLY_CAP', retryAfterSec: Math.max(1, Math.ceil((rs[0] + HOUR - t) / 1000)) };
    }
    const tc = this.toolCalls.get(uid) ?? [];
    if (tc.length >= this.quota.toolCallsPerDay) {
      return { ok: false, code: 'DAILY_CAP', retryAfterSec: Math.max(1, Math.ceil((tc[0] + DAY - t) / 1000)) };
    }
    this.active.add(uid);
    this.runStarts.set(uid, [...rs, t]);
    let released = false;
    return {
      ok: true,
      release: () => {
        if (released) return;
        released = true;
        this.active.delete(uid);
      },
    };
  }

  /** Décompte un appel d'outil ; false = plafond quotidien atteint. */
  consumeToolCall(uid: string): { ok: true } | { ok: false; retryAfterSec: number } {
    this.prune(uid);
    const tc = this.toolCalls.get(uid) ?? [];
    if (tc.length >= this.quota.toolCallsPerDay) {
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((tc[0] + DAY - this.now()) / 1000)) };
    }
    this.toolCalls.set(uid, [...tc, this.now()]);
    return { ok: true };
  }
}
