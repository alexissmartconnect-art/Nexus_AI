/**
 * Interrupteurs d'outils masqués (le code reste en place). Passer à `true` pour réafficher.
 */
export const FEATURE_FLAGS = {
  /** « Base de Données & Optimiseur Wan2GP » : masquée (jugée inutile par l'utilisateur). */
  wangpDatabase: false,
} as const;

/** Catégories de la bibliothèque visibles selon les interrupteurs. */
export function visiblePromptCategories<T extends { id: string }>(cats: T[], flags: { wangpDatabase: boolean } = FEATURE_FLAGS): T[] {
  return cats.filter((c) => c.id !== 'wangp' || flags.wangpDatabase);
}

/** Catégorie demandée (lien ou état enregistré) → catégorie affichable ; un outil masqué renvoie vers « Tous ». */
export function resolvePromptCategory(id: string | null | undefined, flags: { wangpDatabase: boolean } = FEATURE_FLAGS): string {
  if (!id) return 'all';
  if (id === 'wangp' && !flags.wangpDatabase) return 'all';
  return id;
}

/** Générateurs vidéo de la bibliothèque : un seul point d'entrée (« Générateur vidéo »). Les doublons restent restaurables. */
export const VIDEO_TOOL_FLAGS = {
  /** « LTX · TikTok 15 s » (export WanGP) : masqué avec WanGP ; passer à true pour le réafficher comme onglet. */
  ltxTikTok: false,
} as const;

export type VideoToolTab = 'simple' | 'sketch' | 'h3' | 'ltx';

/** Onglets du générateur vidéo unifié, dans l'ordre d'affichage. Le mode simple est toujours le premier (défaut). */
export function visibleVideoTabs(flags: { ltxTikTok: boolean } = VIDEO_TOOL_FLAGS): VideoToolTab[] {
  return flags.ltxTikTok ? ['simple', 'sketch', 'h3', 'ltx'] : ['simple', 'sketch', 'h3'];
}

/** Créateur de site : un seul chemin. Les réponses « Plan d'Action Agent » (JSON) passent par le créateur agent. */
export const SITE_BUILDER_FLAGS = {
  /** Ancien scan texte des blocs JSON agent (affichait les « \\n » en clair dans l'Aperçu LIVE) : retiré, true pour le rétablir. */
  legacyScanAgentJson: false,
} as const;
