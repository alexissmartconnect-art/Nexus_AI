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
