import { SYSTEM_TOOLS_CATALOG } from './toolsCatalog';
import { pushRecentToolId } from './toolPreferences';

/** void = navigation acceptée par le gestionnaire, jamais une génération réussie. */
export type ToolActionResult = void | boolean;
export type ToolAction = () => ToolActionResult | Promise<ToolActionResult>;
export type ToolNavigation = (target: string) => ToolActionResult | Promise<ToolActionResult>;

export interface ToolLaunchHandlers {
  onNavigate?: ToolNavigation;
  onOpenJarvis?: ToolAction;
  onOpenTranscriber?: ToolAction;
}

export type ToolLaunchResult =
  | { ok: true; toolId: string; warning?: string }
  | { ok: false; error: string; cause?: unknown };

export function describeToolError(cause: unknown): string {
  if (cause instanceof Error) return cause.message || cause.name;
  if (typeof cause === 'string' && cause.trim()) return cause;
  return 'Erreur sans détail fourni par le gestionnaire.';
}

/**
 * Point d'entrée commun aux cinq surfaces. Résout exclusivement l'identifiant
 * canonique : aucune cible fournie par l'appelant ne peut détourner le routage.
 * Un callback manquant, un refus ou un rejet ne crée jamais de récent.
 */
export async function launchTool(
  toolId: string,
  handlers: ToolLaunchHandlers,
  recordUsage: (id: string) => unknown = pushRecentToolId,
): Promise<ToolLaunchResult> {
  const tool = SYSTEM_TOOLS_CATALOG.find((item) => item.id === toolId);
  if (!tool) return { ok: false, error: `Outil inconnu : ${String(toolId)}.` };
  const action = tool.actionType === 'tab'
    ? handlers.onNavigate && (() => handlers.onNavigate(tool.target))
    : tool.target === 'orb_voice' ? handlers.onOpenJarvis
    : tool.target === 'transcriber' ? handlers.onOpenTranscriber : undefined;
  if (typeof action !== 'function') {
    return { ok: false, error: `Impossible d’ouvrir « ${tool.name} » : gestionnaire absent pour ${tool.target}.` };
  }
  try {
    const accepted = await action();
    if (accepted === false) {
      return { ok: false, error: `Ouverture de « ${tool.name} » refusée par le gestionnaire.` };
    }
    if (accepted !== undefined && accepted !== true) {
      return { ok: false, error: `Impossible de confirmer l’ouverture de « ${tool.name} » : réponse invalide du gestionnaire.` };
    }
  } catch (cause) {
    return { ok: false, error: `Impossible d’ouvrir « ${tool.name} » : ${describeToolError(cause)}`, cause };
  }
  try {
    await recordUsage(tool.id);
  } catch (cause) {
    // La destination a bien été ouverte : distinguer cette panne de stockage.
    return { ok: true, toolId: tool.id, warning: `Outil ouvert, mais historique non enregistré : ${describeToolError(cause)}` };
  }
  return { ok: true, toolId: tool.id };
}
