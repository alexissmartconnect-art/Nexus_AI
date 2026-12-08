import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  MessageSquare,
  KeyRound,
  Coins,
  Loader2,
  LayoutGrid,
} from 'lucide-react';
import { useLaptekTheme } from '../../context/LaptekThemeContext';
import { useTaskActivity } from '../../context/TaskActivityContext';
import { NAV_HEIGHT_VAR, setFloatingHeight } from '../../lib/floatingStack';

interface LaptekMobileBottomBarProps {
  activeTab: string;
  onNavigateTab: (tabId: string) => void;
  onOpenToolsHub: () => void;
}

export const LaptekMobileBottomBar: React.FC<LaptekMobileBottomBarProps> = ({
  activeTab,
  onNavigateTab,
  onOpenToolsHub,
}) => {
  const { isDark } = useLaptekTheme();
  const { isProcessing, primaryTask, isTabBusy } = useTaskActivity();
  const navRef = useRef<HTMLElement | null>(null);

  // Publie la hauteur RÉELLE de la barre (avec la barre d'activité et la zone de sécurité) : le bouton d'aide et
  // la bannière PWA se posent juste au-dessus au lieu de la recouvrir. 0 quand la barre est masquée (ordinateur).
  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const publish = () => setFloatingHeight(NAV_HEIGHT_VAR, getComputedStyle(el).display === 'none' ? 0 : el.getBoundingClientRect().height);
    publish();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(publish) : null;
    ro?.observe(el);
    window.addEventListener('resize', publish);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', publish);
      setFloatingHeight(NAV_HEIGHT_VAR, 0);
    };
  }, []);

  // La barre d'activité renvoie vers l'onglet de la tâche : inutile (et ça recouvrait des boutons) quand on y est déjà.
  const aliasTab = (id?: string) => (id === 'orb' ? 'home' : id);
  const showActivityBar = isProcessing && aliasTab(primaryTask?.tabId) !== aliasTab(activeTab);

  const navItems = [
    {
      id: 'home',
      label: 'Orbe',
      icon: Sparkles,
      activeColor: 'text-cyan-400',
    },
    {
      id: 'orchestrator',
      label: 'Chat',
      icon: MessageSquare,
      activeColor: 'text-violet-400',
    },
    {
      id: 'tools_hub',
      label: 'Outils',
      icon: LayoutGrid,
      activeColor: 'text-cyan-400',
      action: onOpenToolsHub,
    },
    {
      id: 'api_vault',
      label: 'Clés API',
      icon: KeyRound,
      activeColor: 'text-amber-400',
    },
    {
      id: 'budget',
      label: 'Coûts',
      icon: Coins,
      activeColor: 'text-emerald-400',
    },
  ];

  return (
    <nav
      ref={navRef}
      aria-label="Navigation mobile principale"
      style={{ bottom: 'var(--keyboard-inset, 0px)' }}
      className={`fixed bottom-0 left-0 right-0 z-30 lg:hidden border-t backdrop-blur-xl transition-colors select-none safe-area-pb ${
        isDark
          ? 'bg-[#090b11]/95 border-white/10 text-slate-300'
          : 'bg-white/95 border-slate-200 text-slate-700 shadow-lg'
      }`}
    >
      {/* Mobile Top Processing Bar Indicator */}
      <AnimatePresence>
        {showActivityBar && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            onClick={() => {
              if (primaryTask?.tabId) onNavigateTab(primaryTask.tabId);
            }}
            className="w-full bg-gradient-to-r from-cyan-600/30 via-indigo-600/30 to-violet-600/30 border-b border-cyan-500/30 py-1 px-3 flex items-center justify-between cursor-pointer"
          >
            <div className="flex items-center gap-2 overflow-hidden">
              <span className="relative flex h-2 w-2 flex-shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-80" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-400" />
              </span>
              <Loader2 className="h-3 w-3 animate-spin text-cyan-300 flex-shrink-0" />
              <span className="text-[11px] font-mono text-cyan-200 truncate font-medium">
                {primaryTask?.label || 'Traitement actif...'}
              </span>
            </div>
            <span className="text-[10px] text-cyan-300/80 font-mono underline ml-2 flex-shrink-0">
              Voir
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex h-14 items-center justify-around px-1 max-w-lg mx-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.id === 'tools_hub'
              ? !['home', 'orb', 'orchestrator', 'api_vault', 'budget'].includes(activeTab)
              : activeTab === item.id ||
                (item.id === 'home' && (activeTab === 'home' || activeTab === 'orb'));
          const hasActiveTask = isTabBusy(item.id);
          return (
            <motion.button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.action) {
                  item.action();
                } else {
                  onNavigateTab(item.id);
                }
              }}
              whileTap={{ scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 400, damping: 22 }}
              className={`relative flex flex-col items-center justify-center flex-1 h-full py-1 px-0.5 rounded-xl transition-colors cursor-pointer ${
                isActive
                  ? isDark
                    ? `${item.activeColor} font-bold`
                    : 'text-slate-900 font-bold'
                  : isDark
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId="activeMobileTabIndicator"
                  className={`absolute inset-x-1 inset-y-1 rounded-xl -z-10 ${
                    isDark ? 'bg-white/10 border border-white/10' : 'bg-slate-100 border border-slate-200'
                  }`}
                  transition={{ type: 'spring', bounce: 0.2, duration: 0.3 }}
                />
              )}
              <div className="relative">
                {hasActiveTask ? (
                  <div className="relative flex items-center justify-center">
                    <Icon className="h-5 w-5 opacity-40 animate-pulse" />
                    <Loader2 className="absolute h-5 w-5 animate-spin text-cyan-400" />
                  </div>
                ) : (
                  <Icon className="h-5 w-5" />
                )}
                {hasActiveTask && (
                  <span className="absolute -top-1 -right-1 flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-400" />
                  </span>
                )}
              </div>
              <span className="text-[10px] tracking-tight mt-0.5">{item.label}</span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
};
