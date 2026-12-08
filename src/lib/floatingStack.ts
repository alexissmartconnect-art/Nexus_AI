/**
 * Pile flottante du bas d'écran : la barre de navigation mobile (avec sa barre d'activité), la bannière PWA
 * et le bouton d'aide se superposent. Chacun publie sa hauteur RÉELLE dans une variable CSS, et le bouton
 * d'aide se pose juste au-dessus : plus rien ne se recouvre, quelle que soit la combinaison affichée.
 */
export const NAV_HEIGHT_VAR = '--app-bottom-live-h';
export const PWA_BANNER_HEIGHT_VAR = '--pwa-banner-h';
/** Partie du pied de page (ordinateur) réellement visible dans la fenêtre : le bouton d'aide se pose au-dessus. */
export const FOOTER_VISIBLE_VAR = '--app-footer-visible-h';

/** Espace entre deux éléments flottants empilés. */
export const FLOAT_GAP_REM = 0.75;

export function setFloatingHeight(name: string, px: number): void {
  if (typeof document === 'undefined') return;
  document.documentElement.style.setProperty(name, `${Math.max(0, Math.round(px))}px`);
}

/** Bas du bouton d'aide : au-dessus de la barre du bas, puis de la bannière PWA si elle est affichée. */
export function helpButtonBottomCss(): string {
  return `calc(var(${NAV_HEIGHT_VAR}, 0px) + var(${PWA_BANNER_HEIGHT_VAR}, 0px) + var(${FOOTER_VISIBLE_VAR}, 0px) + ${FLOAT_GAP_REM}rem)`;
}

/** Hauteur (px) de la partie d'un élément visible dans la fenêtre. */
export function visibleHeightInViewport(rect: { top: number; bottom: number }, viewportHeight: number): number {
  return Math.max(0, Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0));
}
