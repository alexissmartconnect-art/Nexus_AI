/**
 * Outils exécutés DANS le navigateur (create_note, create_presentation).
 * Les arguments viennent du serveur (donc d'un modèle) : on les revalide ici, et on ne fait que
 * ce que l'outil annonce (aucune navigation, aucun envoi, aucun téléchargement automatique).
 */
import type { AgentDeliverable, ClientToolResult } from './types';

export interface ClientToolHandlers {
  /** Ajoute une note sans changer d'onglet. */
  createNote?: (title: string, content: string) => void;
  /** Génère la présentation (peut durer plus d'une minute) ; annulable par le signal. */
  createPresentation?: (input: { topic: string; slides?: number }, signal: AbortSignal, onProgress?: (m: string) => void) => Promise<AgentDeliverable>;
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export async function runClientTool(
  tool: string,
  args: Record<string, unknown>,
  handlers: ClientToolHandlers,
  signal: AbortSignal,
  onProgress?: (m: string) => void,
): Promise<ClientToolResult> {
  try {
    if (tool === 'create_note') {
      const title = text(args.title, 120);
      const content = text(args.content, 8000);
      if (!title || !content) return { ok: false, error: 'Titre et contenu sont requis.' };
      if (!handlers.createNote) return { ok: false, error: 'Les notes ne sont pas disponibles ici.' };
      handlers.createNote(title, content);
      return { ok: true, summary: `Note « ${title.slice(0, 60)} » créée dans vos Notes.` };
    }
    if (tool === 'create_presentation') {
      const topic = text(args.topic, 3000);
      if (!topic) return { ok: false, error: 'Le sujet est requis.' };
      if (!handlers.createPresentation) return { ok: false, error: 'Le Studio de présentations n’est pas disponible ici.' };
      const slides = typeof args.slides === 'number' && Number.isFinite(args.slides) ? Math.max(3, Math.min(15, Math.floor(args.slides))) : undefined;
      const deliverable = await handlers.createPresentation({ topic, slides }, signal, onProgress);
      return { ok: true, summary: `Présentation « ${deliverable.title.slice(0, 80)} » prête (${deliverable.slideCount} diapositives). Les téléchargements sont dans la carte de l’agent.`, deliverable };
    }
    return { ok: false, error: 'Outil client inconnu.' };
  } catch (e) {
    if (signal.aborted) return { ok: false, error: 'Annulé.' };
    return { ok: false, error: String((e as Error)?.message || e).slice(0, 400) };
  }
}
