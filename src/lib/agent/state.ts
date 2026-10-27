/** Réducteur pur de l'état d'une exécution d'agent (testable sans navigateur). */
import type { AgentArtifact, AgentDeliverable, AgentRunStatus, AgentStreamEvent } from './types';

export interface StepView {
  step: number;
  tool: string;
  label: string;
  clientSide: boolean;
  status: 'running' | 'ok' | 'error';
  summary?: string;
  artifact?: AgentArtifact;
  ms?: number;
}

export interface PendingConfirm {
  confirmId: string;
  step: number;
  tool: string;
  summary: string;
  details: string[];
  costEur?: number;
  expiresAt: number;
}

export interface AgentRunState {
  phase: 'idle' | 'running' | 'done' | 'error';
  runId?: string;
  goal: string;
  maxSteps: number;
  steps: StepView[];
  thinking?: string;
  /** Stratégie choisie (discrète) : « Mode simple gratuit », « Duo de modèles », « Trio de modèles ». */
  strategy?: { label: string; mode: 'simple' | 'duo' | 'trio'; paid: boolean; degradedFrom?: string };
  pending: PendingConfirm | null;
  final?: { status: AgentRunStatus; text: string };
  error?: { code: string; message: string };
  deliverables: AgentDeliverable[];
  /** Avancement d'un outil long exécuté dans le navigateur (ex. génération d'une présentation). */
  note?: string;
}

export const INITIAL_AGENT_STATE: AgentRunState = { phase: 'idle', goal: '', maxSteps: 0, steps: [], pending: null, deliverables: [] };

export type AgentAction =
  | { kind: 'start'; goal: string }
  | { kind: 'event'; event: AgentStreamEvent }
  | { kind: 'fail'; code: string; message: string }
  | { kind: 'cancelled' }
  | { kind: 'deliverable'; deliverable: AgentDeliverable }
  | { kind: 'note'; message: string }
  | { kind: 'clear_pending' }
  | { kind: 'reset' };

export function agentReducer(s: AgentRunState, a: AgentAction): AgentRunState {
  switch (a.kind) {
    case 'reset':
      return INITIAL_AGENT_STATE;
    case 'start':
      return { ...INITIAL_AGENT_STATE, phase: 'running', goal: a.goal };
    case 'fail':
      return { ...s, phase: 'error', pending: null, thinking: undefined, note: undefined, error: { code: a.code, message: a.message } };
    case 'cancelled':
      return { ...s, phase: 'done', pending: null, thinking: undefined, note: undefined, final: s.final ?? { status: 'cancelled', text: 'Exécution annulée.' } };
    case 'deliverable':
      return { ...s, deliverables: [...s.deliverables, a.deliverable] };
    case 'note':
      return { ...s, note: a.message };
    case 'clear_pending':
      return { ...s, pending: null };
    case 'event':
      return applyEvent(s, a.event);
  }
}

function applyEvent(s: AgentRunState, e: AgentStreamEvent): AgentRunState {
  switch (e.type) {
    case 'run_started':
      return { ...s, runId: e.runId, maxSteps: e.maxSteps };
    case 'strategy':
      return { ...s, strategy: { label: e.label, mode: e.mode, paid: e.paid, degradedFrom: e.degradedFrom } };
    case 'thinking':
      return { ...s, thinking: e.message };
    case 'step_started':
      return {
        ...s,
        thinking: undefined,
        steps: [...s.steps.filter((x) => x.step !== e.step), { step: e.step, tool: e.tool, label: e.label, clientSide: e.clientSide, status: 'running' }],
      };
    case 'needs_confirmation':
      return { ...s, pending: { confirmId: e.confirmId, step: e.step, tool: e.tool, summary: e.summary, details: e.details ?? [], costEur: e.costEur, expiresAt: e.expiresAt } };
    case 'confirmation_result':
      return s.pending && s.pending.confirmId === e.confirmId ? { ...s, pending: null } : s;
    case 'client_action':
      return s;
    case 'step_result':
      return {
        ...s,
        note: undefined,
        steps: s.steps.map((x) => (x.step === e.step ? { ...x, status: e.ok ? 'ok' : 'error', summary: e.summary, artifact: e.artifact, ms: e.ms } : x)),
      };
    case 'final':
      return { ...s, phase: 'done', pending: null, thinking: undefined, note: undefined, final: { status: e.status, text: e.text } };
    case 'error':
      return { ...s, phase: 'error', pending: null, thinking: undefined, note: undefined, error: { code: e.code, message: e.message } };
    default:
      return s;
  }
}
