/**
 * Pilote une exécution du mini-agent : flux SSE → état, confirmations, outils exécutés dans le navigateur.
 * Utilisé par le chat texte (AgentBox) et par l'Orbe vocal (même logique, seul `speak` change).
 */
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { AgentHttpError, cancelAgentRun, confirmAgentAction, sendClientResult, startAgentRun } from '../lib/agent/client';
import { buildProviderKeysMap } from '../lib/providerKeys';
import { runClientTool, type ClientToolHandlers } from '../lib/agent/clientTools';
import { agentReducer, INITIAL_AGENT_STATE, type AgentRunState } from '../lib/agent/state';
import type { AgentStreamEvent } from '../lib/agent/types';
import { confirmationSpeech, toSpokenSummary } from '../lib/agent/voice';

export type SpeakKind = 'progress' | 'confirm' | 'final';

export interface UseAgentRunOptions {
  handlers: ClientToolHandlers;
  /** Prononce un texte (mode vocal). Absent = aucune voix. */
  speak?: (text: string, kind: SpeakKind) => void;
  tools?: string[];
  /** Clés du Coffre UI (BYOK) : envoyées au serveur comme pour le Chat. */
  apiKeys?: Array<{ provider?: string; id?: string; key?: string }>;
}

export interface AgentRunController {
  state: AgentRunState;
  running: boolean;
  start: (goal: string) => Promise<void>;
  confirm: (approve: boolean) => Promise<void>;
  cancel: () => void;
  reset: () => void;
}


const AGENT_FREE_PROVIDERS = ['openrouter', 'gemini', 'groq', 'mistral', 'qwen', 'agnes'] as const;

/** Sous-ensemble gratuit envoyé au serveur (jamais anthropic/openai payants par défaut). */
export function pickFreeTextKeys(records: Array<{ provider?: string; id?: string; key?: string }> | undefined): Record<string, string> | undefined {
  const map = buildProviderKeysMap(records);
  const out: Record<string, string> = {};
  for (const p of AGENT_FREE_PROVIDERS) {
    const v = map[p];
    if (typeof v === 'string' && v.trim()) out[p] = v.trim();
  }
  return Object.keys(out).length ? out : undefined;
}

export function friendlyStartError(e: unknown): string {
  if (e instanceof AgentHttpError) {
    if (e.status === 401) return 'Connectez-vous pour utiliser l’agent.';
    if (e.status === 429 && e.retryAfterSec) return `${e.message} Réessayez dans ${Math.ceil(e.retryAfterSec / 60)} min environ.`;
    return e.message;
  }
  return 'Connexion à l’agent impossible. Vérifiez votre réseau puis réessayez.';
}

export function useAgentRun(options: UseAgentRunOptions): AgentRunController {
  const [state, dispatch] = useReducer(agentReducer, INITIAL_AGENT_STATE);
  const optRef = useRef(options);
  optRef.current = options;
  const stateRef = useRef(state);
  stateRef.current = state;
  const runIdRef = useRef<string | null>(null);
  const endedRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const actionAbortRef = useRef<AbortController | null>(null);

  const say = (text: string, kind: SpeakKind) => {
    try {
      optRef.current.speak?.(text, kind);
    } catch {
      /* la voix ne doit jamais casser l'exécution */
    }
  };

  const handleClientAction = useCallback(async (ev: Extract<AgentStreamEvent, { type: 'client_action' }>) => {
    const runId = runIdRef.current;
    if (!runId) return;
    const ac = new AbortController();
    actionAbortRef.current = ac;
    const res = await runClientTool(ev.tool, ev.args, optRef.current.handlers, ac.signal, (m) => dispatch({ kind: 'note', message: m }));
    if (res.deliverable) dispatch({ kind: 'deliverable', deliverable: res.deliverable });
    try {
      await sendClientResult(runId, ev.actionId, { ok: res.ok, summary: res.summary, error: res.error });
    } catch {
      /* action expirée ou exécution terminée : rien à faire */
    }
  }, []);

  const onEvent = useCallback(
    (e: AgentStreamEvent) => {
      if (e.type === 'run_started') runIdRef.current = e.runId;
      if (e.type === 'final' || e.type === 'error') endedRef.current = true;
      dispatch({ kind: 'event', event: e });
      if (e.type === 'step_started') say(e.spoken, 'progress');
      else if (e.type === 'needs_confirmation') say(confirmationSpeech(e.summary, e.costEur), 'confirm');
      else if (e.type === 'client_action') void handleClientAction(e);
      else if (e.type === 'final') say(toSpokenSummary(e.text), 'final');
      else if (e.type === 'error') say(e.message, 'final');
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handleClientAction],
  );

  const start = useCallback(
    async (goal: string) => {
      const g = goal.trim();
      if (!g || stateRef.current.phase === 'running') return;
      const ac = new AbortController();
      abortRef.current = ac;
      runIdRef.current = null;
      endedRef.current = false;
      dispatch({ kind: 'start', goal: g });
      try {
        await startAgentRun({ goal: g, tools: optRef.current.tools, apiKeys: pickFreeTextKeys(optRef.current.apiKeys) }, onEvent, ac.signal);
        // Flux fermé sans évènement final (coupure réseau) : on le dit clairement.
        if (!ac.signal.aborted && !endedRef.current) {
          dispatch({ kind: 'fail', code: 'STREAM_CLOSED', message: 'La connexion avec l’agent s’est interrompue avant la fin.' });
        }
      } catch (e) {
        if (ac.signal.aborted) return;
        const message = friendlyStartError(e);
        dispatch({ kind: 'fail', code: e instanceof AgentHttpError ? e.code : 'NETWORK', message });
        say(message, 'final');
      } finally {
        if (abortRef.current === ac) abortRef.current = null;
      }
    },
    [onEvent],
  );

  const confirm = useCallback(async (approve: boolean) => {
    const runId = runIdRef.current;
    const pending = stateRef.current.pending;
    if (!runId || !pending) return;
    dispatch({ kind: 'clear_pending' });
    try {
      await confirmAgentAction(runId, pending.confirmId, approve);
    } catch (e) {
      dispatch({ kind: 'note', message: friendlyStartError(e) });
    }
  }, []);

  const cancel = useCallback(() => {
    const runId = runIdRef.current;
    actionAbortRef.current?.abort();
    if (runId) void cancelAgentRun(runId).catch(() => undefined);
    abortRef.current?.abort();
    abortRef.current = null;
    if (stateRef.current.phase === 'running') dispatch({ kind: 'cancelled' });
  }, []);

  const reset = useCallback(() => {
    actionAbortRef.current?.abort();
    abortRef.current?.abort();
    abortRef.current = null;
    runIdRef.current = null;
    dispatch({ kind: 'reset' });
  }, []);

  useEffect(
    () => () => {
      actionAbortRef.current?.abort();
      abortRef.current?.abort();
    },
    [],
  );

  return { state, running: state.phase === 'running', start, confirm, cancel, reset };
}
