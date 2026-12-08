/**
 * CHEMIN UNIQUE vers les fonctions de l'outil.
 *
 * Chat, orbe, chat vocal, blocs de code et boutons émettent une `RouteRequest` ; App (toujours monté)
 * l'écoute une seule fois et l'exécute. Plus d'événement perdu quand l'onglet cible n'est pas encore
 * chargé, plus de second envoi dans le chat quand on ouvre un outil.
 *
 * Construire un site ou une appli → `web_studio` → Usine Web (onglet `project_auditor`), seul studio.
 */
import type { WebProjectFile } from '../components/webStudio/webStudioTypes';
import type { AssistantIntentResult, WebProjectKindIntent, WebStudioMode } from './assistantIntentRouter';
import type { StudioTab } from './studioFree';

export const NEXUS_ROUTE_EVENT = 'nexus_route_request';

export interface WebStudioRoute {
  type: 'web_studio';
  kind: WebProjectKindIntent;
  mode?: WebStudioMode;
  /** Demande pré-remplie (« Créer » ou « Modifier »), jamais envoyée automatiquement. */
  prompt?: string;
  /** Code à ouvrir dans le studio (bloc de code du chat, ancienne version) — remplacement confirmé. */
  files?: WebProjectFile[];
  name?: string;
}
export interface ChatRoute {
  type: 'chat';
  prompt: string;
  modelId?: string;
  autoSend: boolean;
  /** Reste dans la conversation en cours au lieu d'en ouvrir une nouvelle (skill lancé depuis le chat). */
  keepConversation?: boolean;
}
export interface TabRoute { type: 'tab'; tab: string; studioTab?: StudioTab }
export type RouteRequest = WebStudioRoute | ChatRoute | TabRoute;

/** Demande du studio web prête à être consommée UNE fois (identifiant unique). */
export type WebStudioRequest = Omit<WebStudioRoute, 'type'> & { id: string };

let seq = 0;
export function newRequestId(): string {
  seq += 1;
  return `req_${Date.now().toString(36)}_${seq}`;
}

/** Traduit une intention détectée en demande de navigation (null = conversation, rien à ouvrir). */
export function routeForIntent(intent: AssistantIntentResult, prompt: string, modelId?: string): RouteRequest | null {
  if (!intent.isDispatchable) return null;
  if (intent.webStudio) return { type: 'web_studio', kind: intent.webStudio.kind, mode: intent.webStudio.mode, prompt };
  if (intent.autoExecuteInChat) return { type: 'chat', prompt, modelId, autoSend: true };
  return { type: 'tab', tab: intent.routeTab, studioTab: intent.studioTab };
}

/** Émet une demande vers App. Renvoie false si aucun écouteur n'est possible (hors navigateur). */
export function requestRoute(req: RouteRequest, target: EventTarget | undefined = typeof window !== 'undefined' ? window : undefined): boolean {
  if (!target) return false;
  target.dispatchEvent(new CustomEvent<RouteRequest>(NEXUS_ROUTE_EVENT, { detail: req }));
  return true;
}

export function isRouteRequest(value: unknown): value is RouteRequest {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (v.type === 'web_studio') return v.kind === 'site' || v.kind === 'app';
  if (v.type === 'chat') return typeof v.prompt === 'string' && typeof v.autoSend === 'boolean';
  if (v.type === 'tab') return typeof v.tab === 'string' && v.tab.length > 0;
  return false;
}

export function toWebStudioRequest(route: WebStudioRoute, id: string = newRequestId()): WebStudioRequest {
  const { type: _type, ...rest } = route;
  return { ...rest, id };
}
