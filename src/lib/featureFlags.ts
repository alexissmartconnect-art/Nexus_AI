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
  /** « Histoire virale 60 s » (ToonViral) : masquée (doublon de la Roue à buzz). Passer à true pour la réafficher. */
  toonViral: false,
  /** Option de moteur Sora 2 : masquée (API arrêtée). Passer à true pour la réafficher. */
  sora2: false,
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

/** Formats du calibreur visibles : Sora 2 est masqué par défaut (code conservé). */
export function visibleVideoPromptFormats<T extends { id: string }>(
  formats: readonly T[],
  flags: { sora2: boolean } = VIDEO_TOOL_FLAGS,
): T[] {
  return formats.filter((f) => f.id !== 'sora-2' || flags.sora2);
}

/** Outils secondaires du studio créatif : ToonViral masqué par défaut (code conservé). */
export function visibleStudioMoreChoices<T extends { id: string }>(
  choices: readonly T[],
  flags: { toonViral: boolean } = VIDEO_TOOL_FLAGS,
): T[] {
  return choices.filter((c) => c.id !== 'toon' || flags.toonViral);
}
