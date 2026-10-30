/** Explicit local commands only: ordinary chat and other tools are not intercepted. */
export interface AtlasCommand { action: string; value?: string }
export const ATLAS_HELP = `**AI Atlas — commandes locales**
- /atlas ouvrir
- /atlas rechercher vidéo
- /atlas catégories
- /atlas catégorie Image
- /atlas fiche ChatGPT
- /atlas favoris
- /atlas favori ChatGPT
- /atlas retirer favori ChatGPT
- /atlas note titre : Mon projet
- /atlas note : Texte à conserver
- /atlas lire note
- /atlas prompt : Texte du prompt
- /atlas lire prompt
- /atlas modèles
- /atlas modèle ChatGPT

Les notes sont sauvegardées dans ce navigateur, séparément des notes Nexus. Remplir une note ou un prompt remplace son contenu. Aucune commande ne supprime vos données ni n’ouvre un site externe.`;

export function parseAtlasCommand(text: string): AtlasCommand | null {
  const match = text.trim().match(/^(?:\/atlas\b|(?:ouvre|ouvrir|affiche)\s+(?:la page\s+)?ai\s+atlas\b|ai\s+atlas\s*:)\s*([\s\S]*)$/i);
  if (!match) return null;
  const raw = match[1].trim();
  const norm = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!raw || /^(ouvrir|ouvre|accueil)$/.test(norm)) return { action: 'open' };
  const exact: Record<string, string> = { aide: 'help', categories: 'categories', favoris: 'favorites', 'lire note': 'readNote', 'lire prompt': 'readPrompt', modeles: 'models' };
  if (exact[norm]) return { action: exact[norm] };
  const patterns: [RegExp, string][] = [
    [/^note\s+titre\s*:\s*([\s\S]*)$/i, 'noteTitle'],
    [/^note\s*:\s*([\s\S]*)$/i, 'note'],
    [/^prompt\s*:\s*([\s\S]*)$/i, 'prompt'],
    [/^recherch(?:er|e)\s+([\s\S]+)$/i, 'search'],
    [/^cat[ée]gorie\s+(.+)$/i, 'category'],
    [/^fiche\s+(.+)$/i, 'info'],
    [/^retirer\s+favori\s+(.+)$/i, 'unfavorite'],
    [/^favori\s+(.+)$/i, 'favorite'],
    [/^mod[èe]le\s+(.+)$/i, 'model'],
  ];
  for (const [pattern, action] of patterns) {
    const found = raw.match(pattern);
    if (found) return { action, value: found[1] };
  }
  return { action: 'help' };
}

export function executeAtlasCommand(command: AtlasCommand): Promise<string> {
  if (command.action === 'help') return Promise.resolve(ATLAS_HELP);
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('AI Atlas ne répond pas. Réessayez en ouvrant la page depuis le hub des outils.')), 12000);
    window.dispatchEvent(new CustomEvent('nexus_atlas_command', { detail: {
      command, expiresAt: Date.now() + 12000,
      resolve: (result: string) => { clearTimeout(timer); resolve(result); },
      reject: (error: Error) => { clearTimeout(timer); reject(error); },
    } }));
  });
}
