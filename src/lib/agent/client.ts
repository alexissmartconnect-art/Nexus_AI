/**
 * Client HTTP du mini-agent. L'identité (x-id-token) est ajoutée par le wrapper fetch global
 * (installServerIdentityFetch) : aucune clé ni jeton n'est manipulé ici.
 */
import { createSseParser } from './sse';
import type { AgentStreamEvent } from './types';

export class AgentHttpError extends Error {
  status: number;
  code: string;
  retryAfterSec?: number;
  constructor(status: number, code: string, message: string, retryAfterSec?: number) {
    super(message);
    this.name = 'AgentHttpError';
    this.status = status;
    this.code = code;
    this.retryAfterSec = retryAfterSec;
  }
}

export interface StartRunBody {
  goal: string;
  tools?: string[];
  maxSteps?: number;
  options?: { paidFallback?: boolean; allowPublicImages?: boolean };
  /** BYOK : carte fournisseur → clé (mêmes fournisseurs gratuits que le Chat). Jamais de clé serveur. */
  apiKeys?: Record<string, string>;
}

async function toHttpError(res: Response): Promise<AgentHttpError> {
  let code = 'HTTP_' + res.status;
  let message = `Erreur ${res.status}.`;
  let retry: number | undefined;
  try {
    const j = (await res.json()) as { code?: string; error?: string; retryAfterSec?: number };
    if (j.code) code = j.code;
    if (j.error) message = j.error;
    if (typeof j.retryAfterSec === 'number') retry = j.retryAfterSec;
  } catch {
    /* corps non JSON */
  }
  return new AgentHttpError(res.status, code, message, retry);
}

/** Lance une exécution et appelle onEvent pour chaque évènement ; résout à la fin du flux. */
export async function startAgentRun(body: StartRunBody, onEvent: (e: AgentStreamEvent) => void, signal: AbortSignal, fetchImpl: typeof fetch = fetch): Promise<void> {
  const res = await fetchImpl('/api/agent/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw await toHttpError(res);
  if (!res.body) throw new AgentHttpError(502, 'NO_STREAM', 'Le serveur n’a pas renvoyé de flux.');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const ev of parser.push(decoder.decode(value, { stream: true }))) onEvent(ev as AgentStreamEvent);
  }
}

async function postJson(path: string, payload: unknown, fetchImpl: typeof fetch): Promise<void> {
  const res = await fetchImpl(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  if (!res.ok) throw await toHttpError(res);
}

export const confirmAgentAction = (runId: string, confirmId: string, approve: boolean, fetchImpl: typeof fetch = fetch) =>
  postJson(`/api/agent/runs/${encodeURIComponent(runId)}/confirm`, { confirmId, approve }, fetchImpl);

export const sendClientResult = (runId: string, actionId: string, r: { ok: boolean; summary?: string; error?: string }, fetchImpl: typeof fetch = fetch) =>
  postJson(`/api/agent/runs/${encodeURIComponent(runId)}/client-result`, { actionId, ...r }, fetchImpl);

export const cancelAgentRun = (runId: string, fetchImpl: typeof fetch = fetch) =>
  postJson(`/api/agent/runs/${encodeURIComponent(runId)}/cancel`, {}, fetchImpl);

export async function listAgentRuns(fetchImpl: typeof fetch = fetch): Promise<{ active: boolean; runs: unknown[] }> {
  const res = await fetchImpl('/api/agent/runs');
  if (!res.ok) throw await toHttpError(res);
  const j = (await res.json()) as { active?: boolean; runs?: unknown[] };
  return { active: !!j.active, runs: Array.isArray(j.runs) ? j.runs : [] };
}
