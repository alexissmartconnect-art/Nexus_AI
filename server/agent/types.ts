/**
 * Mini-agent V1 : types partagés (serveur). Aucune clé n'apparaît ici.
 *
 * Protocole de décision (sans appel d'outils natif, donc compatible modèles gratuits) :
 *   {"thought":"…","action":{"tool":"web_search","args":{"query":"…"}}}   ou   {"final":"…"}
 */
import type { ChatMessage } from '../ai/types';

export type Tier = 'free' | 'paid';

export interface ArgSpec {
  type: 'string' | 'number' | 'boolean' | 'enum';
  description: string;
  required?: boolean;
  /** string : longueur max ; number : valeur max. */
  max?: number;
  min?: number;
  integer?: boolean;
  values?: readonly string[];
}

export interface ToolKeys {
  agnesKey?: string;
  geminiKey?: string;
  cloudflareToken?: string;
  cloudflareAccountId?: string;
  openrouterKey?: string;
  /** Jeton GitHub du compte (connecteur), jamais exposé au modèle. */
  githubToken?: string;
}

export interface ConfirmRequest {
  /** Phrase courte, lisible et dite à voix haute. */
  summary: string;
  details?: string[];
  costEur?: number;
}

export interface LlmRequest {
  system: string;
  messages: ChatMessage[];
  maxOutputTokens?: number;
  temperature?: number;
  signal: AbortSignal;
  /** Candidats à ne pas réessayer (tentative de réparation après une réponse invalide). */
  exclude?: Array<{ provider: string; model: string }>;
  /**
   * Modèle imposé pour un rôle (duo/trio). Gratuit : le fournisseur passe en premier, les autres modèles gratuits
   * restent en secours. Payant (`paid:true`) : SEUL ce modèle est tenté, jamais de cascade payante.
   */
  pin?: { provider: string; model?: string; paid?: boolean };
}
export interface LlmResult {
  text: string;
  provider: string;
  model: string;
  tier: Tier;
  /** Coût réel mesuré en € (null/absent si non mesuré). */
  costEur?: number | null;
}
export type AgentLlm = (req: LlmRequest) => Promise<LlmResult>;

export type WeatherIcon = 'sun' | 'partly' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm';
export interface WeatherDay { date: string; min: number | null; max: number | null; code: number; icon: WeatherIcon; label: string; rain: number | null }
export interface WeatherArtifact {
  kind: 'weather';
  place: string;
  name: string;
  source: 'Open-Meteo';
  current: { time: string; temp: number | null; code: number; icon: WeatherIcon; label: string; wind: number | null } | null;
  daily: WeatherDay[];
}
export type ToolArtifact = ImageArtifact | WeatherArtifact;
export interface ImageArtifact {
  kind: 'image';
  /** URL (proxy) ou data URL affichable par le navigateur. */
  src: string;
  alt: string;
  provider: string;
  model: string;
  tier: Tier;
  watermark?: boolean;
}

export interface ToolOutcome {
  ok: boolean;
  /** Une ligne pour l'interface et l'audit (jamais de contenu intégral de page). */
  summary: string;
  /** Observation renvoyée au modèle (donnée non fiable, tronquée par le runner). */
  data: string;
  artifact?: ToolArtifact;
}

/** Source réellement consultée pendant la run (page lue ou résultat de recherche). */
export interface AgentSource {
  url: string;
  title?: string;
  /** Date de publication (ISO ou texte) si connue. */
  date?: string;
  kind: 'page' | 'search';
  /** Nom du média quand l'adresse n'est qu'une redirection. */
  site?: string;
  readable?: boolean;
}

export interface RunMemory {
  /** URLs que read_url a le droit d'ouvrir : celles de la demande + celles des résultats de recherche. */
  allowedUrls: Set<string>;
  /** Sources consultées avec succès (alimente la preuve de fraîcheur et le pied de réponse). */
  sources?: AgentSource[];
}

export type StrategyMode = 'simple' | 'duo' | 'trio';

export interface ToolContext {
  uid: string;
  signal: AbortSignal;
  fetchImpl?: typeof fetch;
  lookup?: (hostname: string) => Promise<string[]>;
  keys: ToolKeys;
  llm: AgentLlm;
  env: NodeJS.ProcessEnv;
  memory: RunMemory;
  options: { paidFallback: boolean; allowPublicImages: boolean };
  /** Demande une confirmation explicite à l'utilisateur ; renvoie true s'il accepte. */
  confirm: (req: ConfirmRequest) => Promise<boolean>;
  now: () => number;
}

export interface ToolLabel {
  /** Texte affiché dans les étapes. */
  label: string;
  /** Phrase courte prononcée en mode vocal. */
  spoken: string;
}

export interface AgentTool {
  name: string;
  description: string;
  args: Record<string, ArgSpec>;
  /** server : exécuté ici ; client : exécuté dans le navigateur de l'utilisateur. */
  kind: 'server' | 'client';
  /** always : confirmation explicite avant chaque appel. */
  confirm: 'never' | 'always';
  timeoutMs: number;
  label(args: Record<string, unknown>): ToolLabel;
  run?(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutcome>;
}
export type ToolRegistry = Record<string, AgentTool>;

export type Decision =
  | { kind: 'action'; thought: string; tool: string; args: Record<string, unknown> }
  | { kind: 'final'; text: string };

export type RunStatus = 'done' | 'step_limit' | 'time_limit' | 'repeat' | 'cancelled' | 'error' | 'invalid_decision';

export type AgentEvent =
  | { type: 'run_started'; runId: string; goal: string; maxSteps: number; tools: string[] }
  | { type: 'strategy'; level: 1 | 2 | 3; mode: StrategyMode; label: string; roles: Record<string, string>; paid: boolean; degradedFrom?: StrategyMode }
  | { type: 'thinking'; step: number; message: string }
  | { type: 'step_started'; step: number; tool: string; label: string; spoken: string; args: Record<string, unknown>; clientSide: boolean }
  | { type: 'needs_confirmation'; step: number; confirmId: string; tool: string; summary: string; details: string[]; costEur?: number; expiresAt: number }
  | { type: 'confirmation_result'; step: number; confirmId: string; outcome: 'approved' | 'denied' | 'expired' | 'cancelled' }
  | { type: 'client_action'; step: number; actionId: string; tool: string; args: Record<string, unknown>; expiresAt: number }
  | { type: 'step_result'; step: number; tool: string; ok: boolean; summary: string; artifact?: ToolArtifact; ms: number }
  | { type: 'final'; status: RunStatus; text: string; steps: number }
  | { type: 'error'; code: string; message: string };

export type EmittedEvent = AgentEvent & { seq: number; ts: number };
