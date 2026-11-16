/**
 * Client Chrome DevTools Protocol minimal, sans dépendance supplémentaire : `ws` est déjà utilisé
 * par la passerelle temps réel du projet.
 *
 * Un seul WebSocket est ouvert vers le NAVIGATEUR ; chaque page est une « session » CDP
 * (`Target.attachToTarget` avec `flatten: true`) identifiée par un `sessionId`. Les commandes et
 * les événements portent donc ce `sessionId`, ce qui permet plusieurs onglets sur une connexion.
 */
import { WebSocket } from 'ws';

export interface CdpErrorPayload {
  code: number;
  message: string;
  data?: string;
}

export class CdpError extends Error {
  code: number;
  constructor(method: string, payload: CdpErrorPayload) {
    super(`${method} : ${payload.message}${payload.data ? ` (${String(payload.data).slice(0, 200)})` : ''}`);
    this.name = 'CdpError';
    this.code = payload.code;
  }
}

export class CdpClosedError extends Error {
  constructor(reason = 'connexion CDP fermée') {
    super(reason);
    this.name = 'CdpClosedError';
  }
}

type EventHandler = (params: Record<string, unknown>, sessionId?: string) => void;

export interface CdpConnectOptions {
  timeoutMs?: number;
  maxPayloadBytes?: number;
}

export interface WaitForOptions {
  timeoutMs?: number;
  sessionId?: string;
  predicate?: (params: Record<string, unknown>, sessionId?: string) => boolean;
}

interface PendingCommand {
  method: string;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class CdpConnection {
  private readonly ws: WebSocket;
  private readonly defaultTimeoutMs: number;
  private nextId = 1;
  private readonly pending = new Map<number, PendingCommand>();
  private readonly handlers = new Map<string, Set<EventHandler>>();
  private closeReason = '';
  private closeListeners = new Set<(reason: string) => void>();

  private constructor(ws: WebSocket, timeoutMs: number) {
    this.ws = ws;
    this.defaultTimeoutMs = timeoutMs;
    ws.on('message', (raw: unknown) => this.onMessage(raw));
    ws.on('close', () => this.handleClose('connexion fermée par le navigateur'));
    ws.on('error', (err: Error) => this.handleClose(`erreur de connexion : ${err.message}`));
  }

  static connect(wsEndpoint: string, opts: CdpConnectOptions = {}): Promise<CdpConnection> {
    const timeoutMs = Math.max(1000, opts.timeoutMs ?? 15_000);
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(wsEndpoint, {
        perMessageDeflate: false,
        maxPayload: Math.max(1_000_000, opts.maxPayloadBytes ?? 64 * 1024 * 1024),
        handshakeTimeout: timeoutMs,
      });
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { ws.terminate(); } catch { /* déjà fermé */ }
        reject(new Error('Délai dépassé : le navigateur n’a pas ouvert sa connexion de pilotage.'));
      }, timeoutMs);
      timer.unref?.();
      ws.once('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(new CdpConnection(ws, timeoutMs));
      });
      ws.once('error', (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Connexion au navigateur impossible : ${err.message}`));
      });
    });
  }

  get closed(): boolean {
    return this.closeReason !== '';
  }

  onClose(listener: (reason: string) => void): () => void {
    this.closeListeners.add(listener);
    return () => this.closeListeners.delete(listener);
  }

  private handleClose(reason: string): void {
    if (this.closeReason) return;
    this.closeReason = reason;
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      this.pending.delete(id);
      p.reject(new CdpClosedError(`${reason} (${p.method})`));
    }
    for (const listener of this.closeListeners) {
      try { listener(reason); } catch { /* observateur en erreur : ignoré */ }
    }
  }

  private onMessage(raw: unknown): void {
    let text: string;
    if (typeof raw === 'string') text = raw;
    else if (Buffer.isBuffer(raw)) text = raw.toString('utf8');
    else if (Array.isArray(raw)) text = Buffer.concat(raw as Buffer[]).toString('utf8');
    else text = String(raw);

    let msg: Record<string, unknown>;
    try { msg = JSON.parse(text) as Record<string, unknown>; } catch { return; }

    if (typeof msg.id === 'number') {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error && typeof msg.error === 'object') p.reject(new CdpError(p.method, msg.error as CdpErrorPayload));
      else p.resolve(msg.result);
      return;
    }

    const method = typeof msg.method === 'string' ? msg.method : '';
    if (!method) return;
    const params = (msg.params && typeof msg.params === 'object' ? msg.params : {}) as Record<string, unknown>;
    const sessionId = typeof msg.sessionId === 'string' ? msg.sessionId : undefined;
    const set = this.handlers.get(method);
    if (set) {
      for (const handler of [...set]) {
        try { handler(params, sessionId); } catch { /* un observateur ne casse pas le flux */ }
      }
    }
    // Un événement peut aussi être attendu ponctuellement via waitFor : même registre.
  }

  /** Abonnement à un événement CDP. Renvoie la fonction de désabonnement. */
  on(method: string, handler: EventHandler): () => void {
    let set = this.handlers.get(method);
    if (!set) { set = new Set(); this.handlers.set(method, set); }
    set.add(handler);
    return () => { set!.delete(handler); if (set!.size === 0) this.handlers.delete(method); };
  }

  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, sessionId?: string, timeoutMs?: number): Promise<T> {
    if (this.closed) return Promise.reject(new CdpClosedError(`${this.closeReason} (${method})`));
    const id = this.nextId++;
    const payload: Record<string, unknown> = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} : délai dépassé`));
      }, Math.max(500, timeoutMs ?? this.defaultTimeoutMs));
      timer.unref?.();
      this.pending.set(id, { method, resolve: resolve as (v: unknown) => void, reject, timer });
      try {
        this.ws.send(JSON.stringify(payload), (err?: Error | null) => {
          if (!err) return;
          const p = this.pending.get(id);
          if (!p) return;
          this.pending.delete(id);
          clearTimeout(p.timer);
          reject(new Error(`${method} : envoi impossible (${err.message})`));
        });
      } catch (err) {
        const p = this.pending.get(id);
        if (!p) return;
        this.pending.delete(id);
        clearTimeout(p.timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  /** Attend un événement (une seule fois) avec délai. */
  waitFor(method: string, opts: WaitForOptions = {}): Promise<{ params: Record<string, unknown>; sessionId?: string }> {
    return new Promise((resolve, reject) => {
      let done = false;
      const off = this.on(method, (params, sessionId) => {
        if (done) return;
        if (opts.sessionId && sessionId !== opts.sessionId) return;
        if (opts.predicate && !opts.predicate(params, sessionId)) return;
        done = true;
        clearTimeout(timer);
        off();
        resolve({ params, sessionId });
      });
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        off();
        reject(new Error(`${method} : délai dépassé`));
      }, Math.max(100, opts.timeoutMs ?? this.defaultTimeoutMs));
      timer.unref?.();
      // Connexion déjà fermée : ne pas rester suspendu.
      if (this.closed) {
        done = true;
        clearTimeout(timer);
        off();
        reject(new CdpClosedError(`${this.closeReason} (${method})`));
      }
    });
  }

  close(): void {
    if (this.closed) return;
    this.handleClose('fermeture demandée');
    try { this.ws.close(); } catch { /* déjà fermé */ }
    try { this.ws.terminate(); } catch { /* déjà fermé */ }
  }
}
