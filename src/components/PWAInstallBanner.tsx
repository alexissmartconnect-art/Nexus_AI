import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Download,
  Smartphone,
  Share,
  PlusSquare,
  CheckCircle2,
  X,
  Sparkles,
  WifiOff,
  Layers,
  ArrowRight,
  Info,
} from 'lucide-react';
import { usePWAInstall, useOnlineStatus } from '../hooks/usePWAInstall';
import { NAV_HEIGHT_VAR, PWA_BANNER_HEIGHT_VAR, setFloatingHeight } from '../lib/floatingStack';

export const PWAInstallBanner: React.FC = () => {
  const { isInstallable, isInstalled, isStandalone, isIOS, isMobile, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [showIOSModal, setShowIOSModal] = useState(false);
  const [isBannerDismissed, setIsBannerDismissed] = useState(() => {
    try {
      return localStorage.getItem('multi_ia_pwa_dismissed') === 'true';
    } catch {
      return false;
    }
  });

  // Publie la hauteur réelle de la bannière : le bouton d'aide flottant se pose au-dessus au lieu de la recouvrir.
  const [bannerEl, setBannerEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!bannerEl) {
      setFloatingHeight(PWA_BANNER_HEIGHT_VAR, 0);
      return;
    }
    const publish = () => setFloatingHeight(PWA_BANNER_HEIGHT_VAR, getComputedStyle(bannerEl).display === 'none' ? 0 : bannerEl.getBoundingClientRect().height + 12);
    publish();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(publish) : null;
    ro?.observe(bannerEl);
    window.addEventListener('resize', publish);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', publish);
      setFloatingHeight(PWA_BANNER_HEIGHT_VAR, 0);
    };
  }, [bannerEl]);

  const handleDismissBanner = () => {
    setIsBannerDismissed(true);
    try {
      localStorage.setItem('multi_ia_pwa_dismissed', 'true');
    } catch {}
  };

  // If already running standalone mode, don't show prompt banner
  if (isStandalone || isInstalled) {
    return (
      <AnimatePresence>
        {!isOnline && <OfflineToast />}
      </AnimatePresence>
    );
  }

  return (
    <>
      <AnimatePresence>
        {!isOnline && <OfflineToast />}

        {/* Floating Mobile/Desktop Banner (if not dismissed) */}
        {!isBannerDismissed && (isInstallable || isIOS || isMobile) && (
          <motion.div
            ref={setBannerEl}
            initial={{ y: 50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 50, opacity: 0 }}
            style={{ bottom: `calc(var(${NAV_HEIGHT_VAR}, 0px) + 0.75rem)` }}
            className="pwa-install-banner fixed left-3 right-3 z-40 mx-auto max-w-lg rounded-2xl border border-cyan-500/40 bg-[#0c0e18]/95 p-3 sm:p-4 shadow-2xl backdrop-blur-xl sm:left-auto sm:right-6 sm:max-w-md"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 via-indigo-600 to-cyan-500 p-0.5 shadow-md shadow-violet-600/30">
                  <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-[#090a12]">
                    <Smartphone className="h-5 w-5 text-cyan-400" />
                  </div>
                  <span className="absolute -top-1 -right-1 flex h-3 w-3">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75"></span>
                    <span className="relative inline-flex h-3 w-3 rounded-full bg-cyan-500"></span>
                  </span>
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-sm font-bold text-white">Application Native / PWA</h4>
                    <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300">Actif</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-300 leading-snug">
                    Installez le Cockpit sur votre écran d'accueil pour un usage plein écran fluide et hors-ligne.
                  </p>
                </div>
              </div>

              <button
                onClick={handleDismissBanner}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
                title="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex items-center justify-end gap-2 border-t border-white/[0.08] pt-2.5">
              <button
                onClick={handleDismissBanner}
                className="min-h-11 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:text-slate-200"
              >
                Plus tard
              </button>

              {isInstallable ? (
                <button
                  onClick={install}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-cyan-600/30 hover:scale-105 active:scale-95 transition-all"
                >
                  <Download className="h-4 w-4" />
                  <span>Installer l'App (1-Clic)</span>
                </button>
              ) : isIOS ? (
                <button
                  onClick={() => setShowIOSModal(true)}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:scale-105 transition-all"
                >
                  <Share className="h-4 w-4 text-cyan-300" />
                  <span>Installer sur iPhone / iPad</span>
                </button>
              ) : (
                <button
                  onClick={() => setShowIOSModal(true)}
                  className="flex min-h-11 items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-cyan-600/30"
                >
                  <Smartphone className="h-4 w-4" />
                  <span>Guide d'Installation</span>
                </button>
              )}
            </div>
          </motion.div>
        )}

        {/* iOS / General Installation Modal */}
        {showIOSModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-md rounded-3xl border border-cyan-500/30 bg-[#0c0e18] p-6 shadow-2xl text-white"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-400">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-white">Installer sur votre Appareil</h3>
                    <p className="text-xs text-slate-400">Accès rapide & Mode application native</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowIOSModal(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="my-5 space-y-4">
                <div className="flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-black/40 p-3.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 text-xs font-bold text-cyan-300">
                    1
                  </div>
                  <div className="text-xs text-slate-200">
                    {isIOS ? (
                      <span>
                        Appuyez sur le bouton de <strong>Partage</strong>{' '}
                        <Share className="inline h-3.5 w-3.5 text-cyan-400 mx-1 align-text-bottom" /> dans la barre de votre navigateur (Safari).
                      </span>
                    ) : (
                      <span>
                        Ouvrez le menu du navigateur (les 3 points en haut ou en bas à droite).
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-black/40 p-3.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 text-xs font-bold text-cyan-300">
                    2
                  </div>
                  <div className="text-xs text-slate-200">
                    {isIOS ? (
                      <span>
                        Faites défiler la liste vers le bas et sélectionnez{' '}
                        <strong className="text-cyan-300">"Sur l'écran d'accueil"</strong>{' '}
                        <PlusSquare className="inline h-3.5 w-3.5 text-cyan-400 mx-1 align-text-bottom" />.
                      </span>
                    ) : (
                      <span>
                        Sélectionnez <strong className="text-cyan-300">"Installer l'application"</strong> ou <strong className="text-cyan-300">"Ajouter à l'écran d'accueil"</strong>.
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-black/40 p-3.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-xs font-bold text-emerald-300">
                    3
                  </div>
                  <div className="text-xs text-slate-200">
                    Confirmez avec <strong>Ajouter</strong> en haut à droite. L'icône de l'application s'ajoutera instantanément à votre smartphone ou tablette !
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-cyan-500/10 border border-cyan-500/20 p-3 text-[11px] text-cyan-200">
                ✨ <strong>Avantages :</strong> Lancement instantané, absence de barre d'URL du navigateur, ergonomie fluide et consommation de batterie optimisée.
              </div>

              <button
                onClick={() => setShowIOSModal(false)}
                className="mt-5 w-full rounded-xl bg-white/10 py-2.5 text-xs font-bold text-white hover:bg-white/20 transition-all"
              >
                Compris, Fermer
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};

// Compact Navbar Install Button
export const PWAInstallNavbarButton: React.FC = () => {
  const { isInstallable, isInstalled, isStandalone, isIOS, install } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);

  if (isStandalone || isInstalled) {
    return (
      <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
        <CheckCircle2 className="h-3 w-3 text-emerald-400" />
        <span>Mode App Installée</span>
      </div>
    );
  }

  return (
    <>
      {isInstallable ? (
        <button
          onClick={install}
          className="flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 hover:text-white transition-all"
          title="Installer sur votre ordinateur ou mobile"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Installer l'App</span>
        </button>
      ) : (
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white transition-all"
          title="Installer sur mobile / bureau"
        >
          <Smartphone className="h-3.5 w-3.5 text-cyan-400" />
          <span className="hidden md:inline">Installer</span>
        </button>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-md rounded-3xl border border-cyan-500/30 bg-[#0c0e18] p-6 shadow-2xl text-white"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-400">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">Installer Cockpit Multi-IA</h3>
                  <p className="text-xs text-slate-400">Mode natif pour mobile et bureau</p>
                </div>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="my-5 space-y-3 text-xs text-slate-300">
              <p>
                Sur iPhone / iPad : Cliquez sur <Share className="inline h-3.5 w-3.5 text-cyan-400 mx-1" /> <strong>Partager</strong> dans Safari puis <strong className="text-cyan-300">"Sur l'écran d'accueil"</strong>.
              </p>
              <p>
                Sur Android / Chrome : Cliquez sur les 3 points du navigateur puis <strong className="text-cyan-300">"Installer l'application"</strong>.
              </p>
              <p>
                Sur Ordinateur (Chrome/Edge) : Cliquez sur l'icône d'installation dans la barre d'adresse à droite.
              </p>
            </div>

            <button
              onClick={() => setShowModal(false)}
              className="w-full rounded-xl bg-cyan-600 py-2.5 text-xs font-bold text-white hover:bg-cyan-500"
            >
              Fermer
            </button>
          </motion.div>
        </div>
      )}
    </>
  );
};

const OfflineToast: React.FC = () => (
  <motion.div
    initial={{ y: -20, opacity: 0 }}
    animate={{ y: 0, opacity: 1 }}
    exit={{ y: -20, opacity: 0 }}
    className="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/20 px-4 py-1.5 text-xs font-semibold text-amber-200 shadow-xl backdrop-blur-md"
  >
    <WifiOff className="h-3.5 w-3.5 animate-pulse text-amber-400" />
    <span>Mode Hors-Ligne — Le cache local reste accessible</span>
  </motion.div>
);
