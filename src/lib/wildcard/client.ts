import type { ApiKeyRecord } from '../../types';
import { getZeroRetentionHeaders } from '../zeroRetention';
import type { CharacterCandidate, CharacterMode, WildCardProfile, WildCardStepId, WildCardStepState } from './types';

export function vaultKeysForRequest(apiKeys?: ApiKeyRecord[] | Record<string, string>): Record<string, string> {
  if (!apiKeys) return {};
  if (!Array.isArray(apiKeys)) {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(apiKeys)) {
      if (typeof v === 'string' && v.trim()) out[k] = v.trim();
    }
    return out;
  }
  const out: Record<string, string> = {};
  for (const rec of apiKeys) {
    const key = (rec.key || '').trim();
    if (!key) continue;
    if (key.includes('serveur') || key.includes('placeholder') || key.includes('Intégré')) continue;
    const provider = String(rec.provider || '').toLowerCase();
    const id = provider === 'google' ? 'gemini' : provider;
    if (id && !out[id]) out[id] = key;
  }
  return out;
}

import { WILD_CARD_STEPS } from './types';

export type WildcardEvent =
  | { type: 'step'; id: WildCardStepId; status: WildCardStepState['status']; detail?: string }
  | { type: 'candidates'; candidates: CharacterCandidate[] }
  | { type: 'profile'; profile: WildCardProfile }
  | { type: 'error'; message: string }
  | { type: 'paid'; message: string; paid?: { quote?: { totalEur?: number }; confirmToken?: string } };

export interface RunWildcardInput {
  mode: CharacterMode;
  query: string;
  candidateId?: string;
  confirmedName?: string;
  apiKeys?: ApiKeyRecord[] | Record<string, string>;
  paidConfirmToken?: string;
  timeZone?: string;
  signal?: AbortSignal;
  onEvent?: (event: WildcardEvent) => void;
}

async function readSse(res: Response, onEvent?: (event: WildcardEvent) => void): Promise<WildcardEvent> {
  if (!res.body) throw new Error('Réponse vide du serveur.');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let last: WildcardEvent | null = null;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';
    for (const part of parts) {
      const line = part.split('\n').find((l) => l.startsWith('data:'));
      if (!line) continue;
      try {
        const event = JSON.parse(line.slice(5).trim()) as WildcardEvent;
        last = event;
        onEvent?.(event);
      } catch {
        /* paquet incomplet ou non JSON : on ignore */
      }
    }
  }
  if (!last) throw new Error('Le serveur n’a renvoyé aucun résultat.');
  return last;
}

export async function runWildcard(input: RunWildcardInput): Promise<WildcardEvent> {
  const res = await fetch('/api/wildcard/run', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...getZeroRetentionHeaders(),
    },
    body: JSON.stringify({
      mode: input.mode,
      query: input.query,
      candidateId: input.candidateId,
      confirmedName: input.confirmedName,
      apiKeys: vaultKeysForRequest(input.apiKeys),
      paidConfirmToken: input.paidConfirmToken,
      timeZone: input.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      zeroRetention: true,
    }),
    signal: input.signal,
  });

  const ctype = res.headers.get('content-type') || '';
  if (res.status === 402) {
    const body = await res.json().catch(() => ({}));
    const event: WildcardEvent = {
      type: 'paid',
      message: typeof body.message === 'string' ? body.message : 'Un appel payant exige ton accord.',
      paid: body.paid,
    };
    input.onEvent?.(event);
    return event;
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message = typeof body.message === 'string' ? body.message : `Erreur ${res.status} pendant la création du dossier.`;
    const event: WildcardEvent = { type: 'error', message };
    input.onEvent?.(event);
    return event;
  }
  if (ctype.includes('text/event-stream')) {
    return readSse(res, input.onEvent);
  }
  const body = await res.json();
  const event = body as WildcardEvent;
  input.onEvent?.(event);
  return event;
}

export function initialSteps(): WildCardStepState[] {
  return WILD_CARD_STEPS.map((s) => ({ ...s, status: 'pending' as const }));
}

export function applyStepEvent(steps: WildCardStepState[], event: WildcardEvent): WildCardStepState[] {
  if (event.type !== 'step') return steps;
  return steps.map((s) => (s.id === event.id ? { ...s, status: event.status, detail: event.detail } : s));
}

export function stepProgress(steps: WildCardStepState[]): { done: number; total: number; percent: number } {
  const total = steps.length || 1;
  const done = steps.filter((s) => s.status === 'done' || s.status === 'skipped').length;
  return { done, total, percent: Math.round((done / total) * 100) };
}
