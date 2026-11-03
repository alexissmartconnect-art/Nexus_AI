/**
 * Mini-agent V1 (navigateur) : types des évènements reçus du serveur.
 * Miroir volontairement minimal de server/agent/types.ts (le front ne dépend pas du code serveur).
 */
export type AgentRunStatus = 'done' | 'step_limit' | 'time_limit' | 'repeat' | 'cancelled' | 'error' | 'invalid_decision';

import type { WeatherArtifact } from '../weather';
export type AgentArtifact = ImageArtifact | WeatherArtifact;
export interface ImageArtifact {
  kind: 'image';
  src: string;
  alt: string;
  provider: string;
  model: string;
  tier: 'free' | 'paid';
  watermark?: boolean;
}

export type AgentStreamEvent =
  | { type: 'run_started'; runId: string; goal: string; maxSteps: number; tools: string[] }
  | { type: 'strategy'; level: 1 | 2 | 3; mode: 'simple' | 'duo' | 'trio'; label: string; roles: Record<string, string>; paid: boolean; degradedFrom?: 'simple' | 'duo' | 'trio' }
  | { type: 'thinking'; step: number; message: string }
  | { type: 'step_started'; step: number; tool: string; label: string; spoken: string; args: Record<string, unknown>; clientSide: boolean }
  | { type: 'needs_confirmation'; step: number; confirmId: string; tool: string; summary: string; details: string[]; costEur?: number; expiresAt: number }
  | { type: 'confirmation_result'; step: number; confirmId: string; outcome: 'approved' | 'denied' | 'expired' | 'cancelled' }
  | { type: 'client_action'; step: number; actionId: string; tool: string; args: Record<string, unknown>; expiresAt: number }
  | { type: 'step_result'; step: number; tool: string; ok: boolean; summary: string; artifact?: AgentArtifact; ms: number }
  | { type: 'final'; status: AgentRunStatus; text: string; steps: number }
  | { type: 'error'; code: string; message: string };

export interface ClientToolResult {
  ok: boolean;
  summary?: string;
  error?: string;
  /** Livrable local (jamais renvoyé au serveur). */
  deliverable?: AgentDeliverable;
}

export type AgentDeliverable = { kind: 'deck'; title: string; deck: unknown; slideCount: number };
