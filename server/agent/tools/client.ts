/** Outils exécutés dans le navigateur de l'utilisateur (le serveur n'écrit ni notes ni présentations). */
import type { AgentTool } from '../types';

export const createNoteTool: AgentTool = {
  name: 'create_note',
  description: "Crée une note dans les Notes de l'utilisateur (exécuté dans son navigateur). Donne le titre et le contenu final.",
  args: {
    title: { type: 'string', required: true, max: 120, description: 'Titre de la note.' },
    content: { type: 'string', required: true, max: 8000, description: 'Contenu de la note (texte ou markdown).' },
  },
  kind: 'client',
  confirm: 'never',
  timeoutMs: 15_000,
  label: (a) => ({ label: `Création de la note « ${String(a.title ?? '').slice(0, 60)} »`, spoken: 'Je crée la note.' }),
};

export const createPresentationTool: AgentTool = {
  name: 'create_presentation',
  description: "Crée une présentation dans le Studio de présentations de l'utilisateur (exécuté dans son navigateur, peut prendre une minute). Donne le sujet et le plan souhaité.",
  args: {
    topic: { type: 'string', required: true, max: 3000, description: 'Sujet et contenu à présenter.' },
    slides: { type: 'number', integer: true, min: 3, max: 15, description: 'Nombre de diapositives souhaité.' },
  },
  kind: 'client',
  confirm: 'never',
  timeoutMs: 150_000,
  label: () => ({ label: 'Création de la présentation', spoken: 'Je prépare la présentation, cela peut prendre une minute.' }),
};
