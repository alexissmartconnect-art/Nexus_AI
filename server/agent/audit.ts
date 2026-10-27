/**
 * Journal d'audit du mini-agent : un fichier JSONL par utilisateur, nommé HMAC(secret du coffre, uid).
 * Pas de clé, pas de page entière : seulement des résumés. Tout est masqué par redactDeep.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { redactDeep } from '../security/redact';
import { getVaultSecret } from '../account/store';

export type AuditEntry =
  | { t: 'run_start'; runId: string; goal: string; tools: string[]; maxSteps: number }
  | { t: 'step'; runId: string; step: number; tool: string; args: Record<string, unknown>; ok: boolean; summary: string; ms: number }
  | { t: 'confirm'; runId: string; step: number; tool: string; outcome: string }
  | { t: 'run_end'; runId: string; status: string; steps: number; final: string }
  | { t: 'strategy'; runId: string; uidHash: string; level: number; targetLevel: number; mode: string; roles: Record<string, string>; paid: boolean; score: number; fresh: boolean; reasons: string[]; degradedFrom?: string; why?: string }
  | { t: 'review'; runId: string; role: string; ok: boolean; problems: string[] }
  | { t: 'paid_spend'; runId: string; uidHash: string; role: string; model: string; eur: number; estimated: boolean };

export interface AuditRunSummary {
  runId: string;
  startedAt: number;
  goal: string;
  status: string;
  steps: number;
  final: string;
  tools: Array<{ step: number; tool: string; ok: boolean; summary: string }>;
}

const MAX_FILE_BYTES = 1_000_000;
const clip = (s: unknown, n: number) => (typeof s === 'string' ? s.slice(0, n) : s);

function clipArgs(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args || {})) out[k] = typeof v === 'string' ? v.slice(0, 200) : v;
  return out;
}

export interface AuditOptions {
  dir?: string;
  secret?: () => string;
  now?: () => number;
}

export class AgentAudit {
  private readonly dir: string;
  private readonly secret: () => string;
  private readonly now: () => number;

  constructor(opts: AuditOptions = {}) {
    this.dir = opts.dir || process.env.AGENT_AUDIT_DIR || path.join(process.cwd(), '.data', 'agent-audit');
    this.secret = opts.secret || getVaultSecret;
    this.now = opts.now || Date.now;
  }

  /** Nom de fichier non prédictible sans le secret ; toujours [0-9a-f]{64}.jsonl (aucune traversée de chemin). */
  fileFor(uid: string): string {
    const name = crypto.createHmac('sha256', this.secret()).update(`nexus-agent-audit:${uid}`).digest('hex');
    return path.join(this.dir, `${name}.jsonl`);
  }

  /** Identifiant d'utilisateur haché (HMAC, 12 hex) pour les entrées d'audit : jamais l'uid en clair dans un champ de contenu. */
  uidHash(uid: string): string {
    return crypto.createHmac('sha256', this.secret()).update(`nexus-agent-uid:${uid}`).digest('hex').slice(0, 12);
  }

  async append(uid: string, entry: AuditEntry, knownSecrets: readonly string[] = []): Promise<void> {
    try {
      const file = this.fileFor(uid);
      await fs.promises.mkdir(this.dir, { recursive: true, mode: 0o700 });
      let safe: AuditEntry = { ...entry } as AuditEntry;
      if (safe.t === 'run_start') safe = { ...safe, goal: String(clip(safe.goal, 300)) };
      if (safe.t === 'step') safe = { ...safe, args: clipArgs(safe.args), summary: String(clip(safe.summary, 300)) };
      if (safe.t === 'review') safe = { ...safe, problems: safe.problems.slice(0, 5).map((x) => String(clip(x, 200))) };
      if (safe.t === 'run_end') safe = { ...safe, final: String(clip(safe.final, 300)) };
      const line = JSON.stringify(redactDeep({ ts: this.now(), ...safe }, knownSecrets)) + '\n';
      try {
        const st = await fs.promises.stat(file);
        if (st.size > MAX_FILE_BYTES) await fs.promises.rename(file, `${file}.1`);
      } catch { /* pas encore de fichier */ }
      await fs.promises.appendFile(file, line, { mode: 0o600 });
    } catch (err) {
      console.warn('[agent-audit] écriture impossible :', (err as Error)?.message);
    }
  }

  private async readLines(uid: string): Promise<any[]> {
    let file: string;
    try { file = this.fileFor(uid); } catch { return []; }
    const rows: any[] = [];
    for (const f of [`${file}.1`, file]) {
      let raw = '';
      try { raw = await fs.promises.readFile(f, 'utf8'); } catch { continue; }
      for (const line of raw.split('\n')) {
        if (!line.trim()) continue;
        try { rows.push(JSON.parse(line)); } catch { /* ligne tronquée */ }
      }
    }
    return rows;
  }

  /** Compteurs réhydratés au premier usage d'un utilisateur (survivent au redémarrage). */
  async usageOf(uid: string): Promise<{ runStarts: number[]; toolCalls: number[]; paid: Array<{ t: number; eur: number }> }> {
    const rows = await this.readLines(uid);
    return {
      runStarts: rows.filter((r) => r.t === 'run_start').map((r) => Number(r.ts)).filter(Number.isFinite),
      toolCalls: rows.filter((r) => r.t === 'step').map((r) => Number(r.ts)).filter(Number.isFinite),
      paid: rows.filter((r) => r.t === 'paid_spend' && Number.isFinite(Number(r.ts)) && Number(r.eur) > 0).map((r) => ({ t: Number(r.ts), eur: Number(r.eur) })),
    };
  }

  async recentRuns(uid: string, limit = 20): Promise<AuditRunSummary[]> {
    const rows = await this.readLines(uid);
    const byRun = new Map<string, AuditRunSummary>();
    for (const r of rows) {
      if (!r.runId) continue;
      let s = byRun.get(r.runId);
      if (!s) {
        s = { runId: r.runId, startedAt: Number(r.ts) || 0, goal: '', status: 'unknown', steps: 0, final: '', tools: [] };
        byRun.set(r.runId, s);
      }
      if (r.t === 'run_start') { s.goal = r.goal; s.startedAt = Number(r.ts) || s.startedAt; }
      else if (r.t === 'step') s.tools.push({ step: r.step, tool: r.tool, ok: !!r.ok, summary: r.summary });
      else if (r.t === 'run_end') { s.status = r.status; s.steps = r.steps; s.final = r.final; }
    }
    return [...byRun.values()].sort((a, b) => b.startedAt - a.startedAt).slice(0, limit);
  }
}
