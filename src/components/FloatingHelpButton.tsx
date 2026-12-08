import React, { useEffect } from 'react';
import { HelpCircle } from 'lucide-react';
import { FOOTER_VISIBLE_VAR, helpButtonBottomCss, setFloatingHeight, visibleHeightInViewport } from '../lib/floatingStack';
import { isHelpButtonHiddenOnTab } from '../lib/orbVoiceUi';

interface FloatingHelpButtonProps {
  activeTab: string;
  onOpen: () => void;
}

/**
 * Bouton d'aide flottant. Il se pose au-dessus de la barre de navigation du bas (hauteur réelle, qui inclut la
 * barre d'activité et la zone de sécurité) et de la bannière PWA. Masqué sur l'Orbe (plein écran, l'aide est dans
 * « Réglages ») et sur le chat mobile (zone de saisie).
 */
export const FloatingHelpButton: React.FC<FloatingHelpButtonProps> = ({ activeTab, onOpen }) => {
  const hidden = isHelpButtonHiddenOnTab(activeTab);
  // Pied de page de l'ordinateur : publie la hauteur de sa partie visible (0 s'il est hors écran ou masqué).
  useEffect(() => {
    if (hidden) return;
    const footer = document.querySelector('footer');
    if (!footer) return;
    const publish = () => {
      const shown = getComputedStyle(footer).display !== 'none';
      setFloatingHeight(FOOTER_VISIBLE_VAR, shown ? visibleHeightInViewport(footer.getBoundingClientRect(), window.innerHeight) : 0);
    };
    publish();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(publish) : null;
    ro?.observe(footer);
    ro?.observe(document.body);
    window.addEventListener('scroll', publish, { passive: true, capture: true });
    window.addEventListener('resize', publish);
    return () => {
      ro?.disconnect();
      window.removeEventListener('scroll', publish, { capture: true } as EventListenerOptions);
      window.removeEventListener('resize', publish);
      setFloatingHeight(FOOTER_VISIBLE_VAR, 0);
    };
  }, [hidden, activeTab]);

  if (hidden) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      style={{ bottom: helpButtonBottomCss() }}
      className={`fixed right-4 z-40 min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-cyan-500/40 bg-[#0d101d]/95 px-3 py-2.5 text-xs font-bold text-cyan-200 shadow-xl backdrop-blur-md transition-all hover:scale-105 hover:border-cyan-400 hover:bg-cyan-600/20 active:scale-95 group ${
        activeTab === 'orchestrator' ? 'hidden md:flex' : 'flex'
      }`}
      title="Ouvrir le Guide Pas à Pas & Chat d'Assistance Dédié"
      aria-label="Aide : guide et chat d'assistance"
      id="floatingUsageGuideBtn"
    >
      <HelpCircle className="h-4 w-4 text-cyan-400 transition-transform group-hover:rotate-12" />
      <span className="hidden sm:inline">Guide & Chat Support</span>
    </button>
  );
};
