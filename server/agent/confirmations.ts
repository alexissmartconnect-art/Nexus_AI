/**
 * Attentes externes d'une exécution : confirmations utilisateur et résultats d'outils navigateur.
 * Chaque entrée est liée à (uid, runId), à usage unique, avec expiration. Un autre utilisateur ne peut
 * ni la voir ni la résoudre (réponse identique à « introuvable »).
 */
import { randomBytes } from 'node:crypto';

export type SettleCode = 'ok' | 'not_found' | 'expired' | 'replay';

interface Entry<R> {
  uid: string;
  runId: string;
  expiresAt: number;
  frozen: unknown;
  settle: (r: R | { __timeout: true } | { __cancelled: true }) => void;
}

export class PendingStore<R> {
  private readonly open = new Map<string, Entry<R>>();
  /** Identifiants déjà résolus (anti-rejeu) jusqu'à leur expiration. */
  private readonly used = new Map<string, { until: number; timedOut: boolean }>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
    private readonly newId: () => string = () => randomBytes(18).toString('base64url'), // 144 bits
  ) {}

  create(input: { uid: string; runId: string; frozen?: unknown; ttlMs?: number }): {
    id: string;
    expiresAt: number;
    frozen: unknown;
    wait: Promise<R | { __timeout: true } | { __cancelled: true }>;
  } {
    this.gc();
    const id = this.newId();
    const expiresAt = this.now() + (input.ttlMs ?? this.ttlMs);
    const frozen = Object.freeze(input.frozen === undefined ? undefined : JSON.parse(JSON.stringify(input.frozen)));
    let timer: NodeJS.Timeout | undefined;
    const wait = new Promise<R | { __timeout: true } | { __cancelled: true }>((resolve) => {
      const settle = (r: R | { __timeout: true } | { __cancelled: true }) => {
        if (timer) clearTimeout(timer);
        this.open.delete(id);
        const timedOut = typeof r === 'object' && r !== null && '__timeout' in r;
        this.used.set(id, { until: Math.max(expiresAt, this.now()) + 10 * 60_000, timedOut });
        resolve(r);
      };
      this.open.set(id, { uid: input.uid, runId: input.runId, expiresAt, frozen, settle });
      timer = setTimeout(() => settle({ __timeout: true }), Math.max(1, expiresAt - this.now()));
      timer.unref?.();
    });
    return { id, expiresAt, frozen, wait };
  }

  /** Résout une entrée. uid ou runId différents => not_found (pas de fuite d'existence). */
  resolve(uid: string, runId: string, id: string, result: R): SettleCode {
    const e = this.open.get(id);
    if (!e) {
      const u = this.used.get(id);
      if (!u || u.until <= this.now()) return 'not_found';
      return u.timedOut ? 'expired' : 'replay';
    }
    if (e.uid !== uid || e.runId !== runId) return 'not_found';
    if (this.now() >= e.expiresAt) {
      e.settle({ __timeout: true });
      return 'expired';
    }
    e.settle(result);
    return 'ok';
  }

  /** Annule toutes les attentes d'une exécution (annulation, déconnexion, fin). */
  cancelRun(runId: string): void {
    for (const e of [...this.open.values()]) if (e.runId === runId) e.settle({ __cancelled: true });
  }

  pendingCount(): number {
    return this.open.size;
  }

  private gc(): void {
    const t = this.now();
    for (const [id, u] of this.used) if (u.until <= t) this.used.delete(id);
  }
}

export type ConfirmDecision = { approve: boolean };
export type ClientResult = { ok: boolean; summary: string; error?: string };
