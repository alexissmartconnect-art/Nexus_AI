/**
 * État de progression d'une équipe (projet lourd), construit UNIQUEMENT à partir des événements réels de
 * runTeam : tâches terminées / total connu, étape en cours, temps écoulé mesuré. Aucun pourcentage inventé.
 */
import type { TeamProgressEvent } from './heavyTeamEngine';

export type TeamPhaseId = 'plan' | 'work' | 'review' | 'assemble';
export type TeamRunState = 'running' | 'done' | 'stopped' | 'failed';
export type ProgressTaskStatus = 'waiting' | 'running' | 'done' | 'relay' | 'error' | 'cancelled';

export interface ProgressTask {
  id: string;
  title: string;
  status: ProgressTaskStatus;
  /** Fournisseur RÉELLEMENT en train de répondre (ou qui a répondu). */
  provider?: string;
  model?: string;
  /** Fournisseur abandonné après un quota (429) : la tâche a été relayée. */
  relayFrom?: string;
  /** Horodatage du début de la tentative en cours (pour un chrono réel). */
  startedAt?: number;
  /** Durée réelle mesurée quand la tâche est finie. */
  elapsedMs?: number;
  error?: string;
}

export interface TeamProgressSnapshot {
  phase: TeamPhaseId;
  state: TeamRunState;
  startedAt: number;
  endedAt?: number;
  tasks: ProgressTask[];
}

export const TEAM_PHASES: { id: TeamPhaseId; label: string }[] = [
  { id: 'plan', label: 'Plan' },
  { id: 'work', label: 'Travail en parallèle' },
  { id: 'review', label: 'Relecture' },
  { id: 'assemble', label: 'Assemblage' },
];

const PHASE_TASK_IDS: Record<string, TeamPhaseId> = { plan: 'plan', review: 'review', assemble: 'assemble' };

export function createTeamProgress(now = Date.now()): TeamProgressSnapshot {
  return { phase: 'plan', state: 'running', startedAt: now, tasks: [] };
}

/** Applique un événement réel de runTeam (immuable). */
export function applyTeamEvent(snap: TeamProgressSnapshot, event: TeamProgressEvent, now = Date.now()): TeamProgressSnapshot {
  const phaseOfEvent = PHASE_TASK_IDS[event.taskId];
  if (phaseOfEvent) {
    // Les étapes Plan / Relecture / Assemblage avancent la phase ; elles ne comptent pas comme des tâches.
    const order = TEAM_PHASES.findIndex((p) => p.id === phaseOfEvent);
    const current = TEAM_PHASES.findIndex((p) => p.id === snap.phase);
    return order >= current ? { ...snap, phase: phaseOfEvent } : snap;
  }
  const tasks = [...snap.tasks];
  const idx = tasks.findIndex((t) => t.id === event.taskId);
  const prev: ProgressTask = idx >= 0 ? tasks[idx] : { id: event.taskId, title: event.title || 'Tâche', status: 'waiting' };
  const next: ProgressTask = { ...prev, title: event.title || prev.title };
  switch (event.status) {
    case 'waiting':
      next.status = 'waiting';
      break;
    case 'running':
      next.status = 'running';
      if (prev.status === 'relay' || (prev.provider && event.provider && prev.provider !== event.provider && prev.status !== 'waiting')) {
        next.relayFrom = prev.relayFrom ?? prev.provider;
      }
      if (event.provider) next.provider = event.provider;
      if (event.model) next.model = event.model;
      if (prev.status !== 'running' || prev.provider !== event.provider) next.startedAt = now - Math.max(0, event.elapsedMs || 0);
      break;
    case 'reassigned':
      next.status = 'relay';
      next.relayFrom = event.provider || prev.provider;
      break;
    case 'done':
      next.status = 'done';
      if (event.provider) next.provider = event.provider;
      if (event.model) next.model = event.model;
      next.elapsedMs = next.startedAt ? now - next.startedAt : event.elapsedMs;
      next.error = undefined;
      break;
    case 'error':
      next.status = 'error';
      next.error = event.error;
      next.elapsedMs = next.startedAt ? now - next.startedAt : event.elapsedMs;
      break;
    case 'cancelled':
      next.status = 'cancelled';
      break;
  }
  if (idx >= 0) tasks[idx] = next;
  else tasks.push(next);
  const phase = snap.phase === 'plan' ? 'work' : snap.phase;
  return { ...snap, phase, tasks };
}

export function finishTeamProgress(snap: TeamProgressSnapshot, state: Exclude<TeamRunState, 'running'>, now = Date.now()): TeamProgressSnapshot {
  const tasks = state === 'stopped'
    ? snap.tasks.map((t) => (t.status === 'running' || t.status === 'waiting' || t.status === 'relay' ? { ...t, status: 'cancelled' as const } : t))
    : snap.tasks;
  return { ...snap, state, endedAt: now, tasks };
}

/** Résumé chiffré : n'expose un total que s'il est réellement connu (au moins une tâche planifiée). */
export function summarizeTeamProgress(snap: Pick<TeamProgressSnapshot, 'tasks'>): { done: number; total: number | null } {
  const total = snap.tasks.length;
  if (total === 0) return { done: 0, total: null };
  return { done: snap.tasks.filter((t) => t.status === 'done').length, total };
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${String(s % 60).padStart(2, '0')} s`;
}

/**
 * Progression restée « en cours » sans exécution active (rechargement de la page pendant le travail) :
 * affichée « Arrêté », avec la dernière durée réellement connue (jamais un chrono qui tourne dans le vide).
 */
export function settleStaleTeamProgress(snap: TeamProgressSnapshot): TeamProgressSnapshot {
  if (snap.state !== 'running') return snap;
  const lastKnown = snap.tasks.reduce((max, t) => Math.max(max, (t.startedAt ?? 0) + (t.elapsedMs ?? 0)), snap.startedAt);
  return finishTeamProgress(snap, 'stopped', lastKnown);
}
