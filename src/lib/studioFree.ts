/**
 * Studio Visuel : menu simplifié, préférences « gratuit » et libellés du badge.
 * Logique pure (testée) : l'interface ne fait qu'afficher ces données.
 */

export type StudioTab = 'factory' | 'image' | 'video' | 'nova' | 'toon' | 'document' | 'capacities';

export interface StudioChoice {
  id: StudioTab;
  label: string;
  hint: string;
  /** Fournisseur(s) gratuit(s) utilisé(s), affiché sous forme de badge. */
  free: string;
}

/** Choix principaux, toujours visibles : peu de boutons, des mots simples. */
export const STUDIO_MAIN_CHOICES: StudioChoice[] = [
  { id: 'image', label: 'Image', hint: 'Créer ou retoucher une image', free: 'Gratuit d’abord' },
  { id: 'document', label: 'Document & présentation', hint: 'Rédiger un document ou des diapositives', free: 'Gratuit d’abord' },
  { id: 'video', label: 'Vidéo', hint: 'Créer un court clip vidéo (clé Agnes)', free: '' },
];

/** Outils secondaires, rangés dans « Plus d'outils » (repliés par défaut). */
export const STUDIO_MORE_CHOICES: StudioChoice[] = [
  { id: 'toon', label: 'Histoire virale 60 s', hint: 'Scénario en français et montage vertical avec son', free: '' },
  { id: 'factory', label: 'Création guidée', hint: 'Choisir un type de contenu, ou un pack complet', free: 'Gratuit d’abord' },
  { id: 'nova', label: 'Animation Python', hint: 'Animation générée par du code', free: 'Gratuit d’abord' },
  { id: 'capacities', label: 'Aide & limites', hint: 'Ce que chaque service sait faire', free: '' },
];

export const DEFAULT_STUDIO_TAB: StudioTab = 'image';

export function isMoreTab(tab: StudioTab): boolean {
  return STUDIO_MORE_CHOICES.some((c) => c.id === tab);
}

// ---------------------------------------------------------------------------
// Préférences image (côté navigateur)
// ---------------------------------------------------------------------------

export interface ImagePrefs {
  /** Autorise le service public gratuit Pollinations (filigrane) si les clés gratuites sont indisponibles. */
  allowPublicFree: boolean;
  /** Autorise le dernier secours payant (plafonné côté serveur). Désactivé par défaut. */
  allowPaid: boolean;
}

export const IMAGE_PREFS_KEY = 'nexus_image_free_prefs_v1';
export const DEFAULT_IMAGE_PREFS: ImagePrefs = { allowPublicFree: true, allowPaid: false };

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function storage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadImagePrefs(store: StorageLike | null = storage()): ImagePrefs {
  try {
    const raw = store?.getItem(IMAGE_PREFS_KEY);
    if (!raw) return { ...DEFAULT_IMAGE_PREFS };
    const p = JSON.parse(raw);
    return {
      allowPublicFree: typeof p?.allowPublicFree === 'boolean' ? p.allowPublicFree : DEFAULT_IMAGE_PREFS.allowPublicFree,
      allowPaid: p?.allowPaid === true,
    };
  } catch {
    return { ...DEFAULT_IMAGE_PREFS };
  }
}

export function saveImagePrefs(prefs: ImagePrefs, store: StorageLike | null = storage()): void {
  try {
    store?.setItem(IMAGE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* quota / navigation privée : la préférence reste valable pour la session */
  }
}

/** Champs à ajouter au corps de POST /api/media/generate-image (et /api/ai/image). */
export function imageRequestExtras(prefs: ImagePrefs = loadImagePrefs()): { allowPublicFree: boolean; allowPaid: boolean } {
  return { allowPublicFree: prefs.allowPublicFree, allowPaid: prefs.allowPaid };
}

// ---------------------------------------------------------------------------
// Badge « Gratuit » affiché sous chaque image
// ---------------------------------------------------------------------------

export interface ImageResultMeta {
  label?: string;
  model?: string;
  tier?: 'free' | 'paid' | string;
  watermark?: boolean;
  costEur?: number;
}

export interface ImageBadge {
  tone: 'free' | 'paid';
  text: string;
  detail: string;
}

export function imageBadge(meta: ImageResultMeta): ImageBadge | null {
  if (!meta || !meta.tier) return null;
  const who = meta.label || meta.model || 'Modèle inconnu';
  if (meta.tier === 'free') {
    return {
      tone: 'free',
      text: `Gratuit · ${who}`,
      detail: meta.watermark ? 'Service public gratuit : l’image porte un filigrane.' : 'Aucun frais.',
    };
  }
  const cost = typeof meta.costEur === 'number' && meta.costEur > 0 ? ` (≈ ${meta.costEur.toFixed(3).replace('.', ',')} €)` : '';
  return { tone: 'paid', text: `Payant · ${who}${cost}`, detail: 'Dernier secours payant, plafonné par jour.' };
}
