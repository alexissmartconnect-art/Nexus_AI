/**
 * Gestion des navigateurs internes : un Chromium DÉDIÉ PAR COMPTE (profil temporaire isolé),
 * une session par compte par défaut, plafond global, fermeture automatique après inactivité.
 *
 * L'isolation par compte est volontaire : deux comptes ne partagent jamais le même profil
 * (donc jamais les mêmes cookies de site).
 */
import { randomBytes } from 'node:crypto';
import type { HostLookup } from '../security/ssrf';
import type { ChromiumProcess } from './chromium';
import { BrowserUnavailableError, detectBrowserAvailability, launchBrowser, type BrowserAvailability } from './chromium';
import { BrowserSession } from './session';

export interface BrowserManagerOptions {
  env?: NodeJS.ProcessEnv;
  lookup?: HostLookup;
  maxSessionsTotal?: number;
  maxSessionsPerUser?: number;
  idleMs?: number;
  sweepIntervalMs?: number;
  launch?: (env: NodeJS.ProcessEnv) => Promise<ChromiumProcess>;
  now?: () => number;
}

export interface ManagerStatus extends BrowserAvailability {
  sessions: number;
  accounts: number;
  maxSessionsPerUser: number;
  maxSessionsTotal: number;
  idleTimeoutMs: number;
  launchError?: string;
}

interface AccountRuntime {
  proc: ChromiumProcess;
  sessions: Map<string, BrowserSession>;
}

const newSessionId = () => `br_${randomBytes(9).toString('hex')}`;

/**
 * Une session déjà ouverte est réutilisée jusqu'au plafond par compte. Les sessions fermées
 * (navigateur tombé, inactivité en cours de balayage) ne doivent JAMAIS être renvoyées :
 * l'appelant se retrouverait avec une session morte au lieu d'un redémarrage propre.
 */
export function pickReusableSession<T extends { isClosed: boolean }>(sessions: T[], maxPerUser: number): T | null {
  const open = sessions.filter((session) => !session.isClosed);
  return open.length >= Math.max(1, maxPerUser) ? open[0] : null;
}

export class BrowserManager {
  private readonly env: NodeJS.ProcessEnv;
  private readonly lookup?: HostLookup;
  private readonly maxTotal: number;
  private readonly maxPerUser: number;
  private readonly idleMs: number;
  private readonly sweepIntervalMs: number;
  private readonly launchImpl: (env: NodeJS.ProcessEnv) => Promise<ChromiumProcess>;
  private readonly now: () => number;
  private readonly accounts = new Map<string, AccountRuntime>();
  private readonly pending = new Map<string, Promise<BrowserSession>>();
  private sweeper: ReturnType<typeof setInterval> | null = null;
  private launchError = '';
  private launchErrorAt = 0;
  private exitHook: (() => void) | null = null;
  private disposed = false;

  constructor(opts: BrowserManagerOptions = {}) {
    this.env = opts.env ?? process.env;
    this.lookup = opts.lookup;
    this.maxTotal = Math.max(1, Math.min(10, Math.floor(opts.maxSessionsTotal ?? (Number(this.env.BROWSER_MAX_SESSIONS) || 3))));
    this.maxPerUser = Math.max(1, Math.min(3, Math.floor(opts.maxSessionsPerUser ?? (Number(this.env.BROWSER_MAX_SESSIONS_PER_USER) || 1))));
    this.idleMs = Math.max(30_000, Math.floor(opts.idleMs ?? (Number(this.env.BROWSER_IDLE_TIMEOUT_MS) || 5 * 60_000)));
    this.sweepIntervalMs = Math.max(10_000, Math.floor(opts.sweepIntervalMs ?? 60_000));
    this.launchImpl = opts.launch ?? ((env) => launchBrowser({ env }));
    this.now = opts.now ?? Date.now;
    this.startSweeper();
  }

  status(): ManagerStatus {
    let sessions = 0;
    for (const account of this.accounts.values()) sessions += account.sessions.size;
    const availability = detectBrowserAvailability(this.env);
    return {
      ...availability,
      sessions,
      accounts: this.accounts.size,
      maxSessionsPerUser: this.maxPerUser,
      maxSessionsTotal: this.maxTotal,
      idleTimeoutMs: this.idleMs,
      ...(this.launchError ? { launchError: this.launchError } : {}),
    };
  }

  list(uid: string): BrowserSession[] {
    return [...(this.accounts.get(uid)?.sessions.values() ?? [])];
  }

  get(uid: string, sessionId: string): BrowserSession | undefined {
    return this.accounts.get(uid)?.sessions.get(sessionId);
  }

  private totalSessions(): number {
    let total = 0;
    for (const account of this.accounts.values()) total += account.sessions.size;
    return total;
  }

  private noteLaunchError(message: string): void {
    this.launchError = message.slice(0, 300);
    this.launchErrorAt = this.now();
  }

  /** Une session fraîche pour ce compte (réutilise la session existante si la limite est atteinte). */
  async create(uid: string): Promise<BrowserSession> {
    if (this.disposed) throw new Error('Le gestionnaire de navigateur est arrêté.');
    const existing = this.list(uid);
    for (const dead of existing) {
      if (!dead.isClosed) continue;
      this.accounts.get(uid)?.sessions.delete(dead.id);
    }
    const reusable = pickReusableSession(existing, this.maxPerUser);
    if (reusable) return reusable;
    if (this.totalSessions() >= this.maxTotal) {
      throw new Error(`Le navigateur interne est saturé (${this.maxTotal} sessions maximum sur ce serveur). Réessayez dans quelques minutes.`);
    }
    const inFlight = this.pending.get(uid);
    if (inFlight) return inFlight;

    const task = this.openSession(uid).finally(() => this.pending.delete(uid));
    this.pending.set(uid, task);
    return task;
  }

  private async openSession(uid: string): Promise<BrowserSession> {
    const runtime = await this.runtimeFor(uid);
    let session: BrowserSession;
    try {
      session = await BrowserSession.open({
        id: newSessionId(),
        uid,
        wsEndpoint: runtime.proc.wsEndpoint,
        engine: runtime.proc.engine,
        executable: runtime.proc.executable,
        lookup: this.lookup,
        now: this.now,
      });
    } catch (err) {
      // Le navigateur ne répond plus : on libère le profil pour permettre un vrai redémarrage.
      if (runtime.sessions.size === 0) {
        this.accounts.delete(uid);
        await runtime.proc.close().catch(() => undefined);
      }
      throw err;
    }
    runtime.sessions.set(session.id, session);
    return session;
  }

  private async runtimeFor(uid: string): Promise<AccountRuntime> {
    const current = this.accounts.get(uid);
    if (current) return current;

    // Une erreur de lancement récente est renvoyée telle quelle (pas de nouvelle tentative en rafale).
    if (this.launchError && this.now() - this.launchErrorAt < 15_000) {
      throw new BrowserUnavailableError(this.launchError, 'Installez Chrome/Chromium sur le serveur ou renseignez BROWSER_CDP_URL.');
    }

    let proc: ChromiumProcess;
    try {
      proc = await this.launchImpl(this.env);
    } catch (err: any) {
      const message = String(err?.message || err);
      this.noteLaunchError(message);
      if (err instanceof BrowserUnavailableError) throw err;
      throw new BrowserUnavailableError(message, 'Installez Chrome/Chromium sur le serveur ou renseignez BROWSER_CDP_URL.');
    }

    const runtime: AccountRuntime = { proc, sessions: new Map() };
    this.accounts.set(uid, runtime);
    this.installExitHook();
    return runtime;
  }

  async closeSession(uid: string, sessionId: string): Promise<boolean> {
    const runtime = this.accounts.get(uid);
    const session = runtime?.sessions.get(sessionId);
    if (!runtime || !session) return false;
    runtime.sessions.delete(sessionId);
    await session.close().catch(() => undefined);
    await this.closeAccountIfIdle(uid);
    return true;
  }

  private async closeAccountIfIdle(uid: string): Promise<void> {
    const runtime = this.accounts.get(uid);
    if (!runtime || runtime.sessions.size > 0) return;
    this.accounts.delete(uid);
    await runtime.proc.close().catch(() => undefined);
  }

  /** Ferme les sessions inactives (appelé par le balayeur et à l'arrêt du serveur). */
  async sweep(): Promise<number> {
    const now = this.now();
    let closed = 0;
    for (const [uid, runtime] of [...this.accounts.entries()]) {
      for (const [id, session] of [...runtime.sessions.entries()]) {
        const idle = now - session.info().lastUsedAt;
        if (idle < this.idleMs && !session.isClosed) continue;
        runtime.sessions.delete(id);
        await session.close().catch(() => undefined);
        closed += 1;
      }
      if (runtime.sessions.size === 0) {
        this.accounts.delete(uid);
        await runtime.proc.close().catch(() => undefined);
      }
    }
    return closed;
  }

  private startSweeper(): void {
    if (this.sweeper) return;
    this.sweeper = setInterval(() => { void this.sweep(); }, this.sweepIntervalMs);
    this.sweeper.unref?.();
  }

  private installExitHook(): void {
    if (this.exitHook) return;
    this.exitHook = () => {
      for (const runtime of this.accounts.values()) {
        if (typeof runtime.proc.pid === 'number') {
          try { process.kill(runtime.proc.pid, 'SIGKILL'); } catch { /* déjà terminé */ }
        }
      }
    };
    process.once('exit', this.exitHook);
  }

  async disposeAll(): Promise<void> {
    this.disposed = true;
    if (this.sweeper) { clearInterval(this.sweeper); this.sweeper = null; }
    for (const [uid, runtime] of [...this.accounts.entries()]) {
      for (const session of runtime.sessions.values()) await session.close().catch(() => undefined);
      runtime.sessions.clear();
      await runtime.proc.close().catch(() => undefined);
      this.accounts.delete(uid);
    }
    if (this.exitHook) {
      process.removeListener('exit', this.exitHook);
      this.exitHook = null;
    }
  }
}
