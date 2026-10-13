import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  MessageSquare,
  Layers,
  KeyRound,
  Coins,
  Loader2,
  LayoutGrid,
} from 'lucide-react';
import { useLaptekTheme } from '../../context/LaptekThemeContext';
import { useTaskActivity } from '../../context/TaskActivityContext';

interface LaptekMobileBottomBarProps {
  activeTab: string;
  onNavigateTab: (tabId: string) => void;
  onOpenParamsDrawer?: () => void;
  onOpenSidebar?: () => void;
  onOpenJarvis?: () => void;
  onOpenToolsHub?: () => void;
}

export const LaptekMobileBottomBar: React.FC<LaptekMobileBottomBarProps> = ({
  activeTab,
  onNavigateTab,
  onOpenToolsHub,
  onOpenSidebar,
}) => {
  const { isDark } = useLaptekTheme();
  const { isProcessing, primaryTask, isTabBusy } = useTaskActivity();

  const navItems = [
    {
      id: 'home',
      label: 'Accueil',
      icon: Sparkles,
      activeColor: 'text-cyan-400',
    },
    {
      id: 'orchestrator',
      label: 'Chat Studio',
      icon: MessageSquare,
      activeColor: 'text-violet-400',
    },
    {
      id: 'tools_hub',
      label: 'Outils',
      icon: LayoutGrid,
      activeColor: 'text-cyan-400',
      action: onOpenToolsHub || onOpenSidebar,
    },
    {
      id: 'api_vault',
      label: 'Coffre API',
      icon: KeyRound,
      activeColor: 'text-amber-400',
    },
    {
      id: 'budget',
      label: 'Tokens',
      icon: Coins,
      activeColor: 'text-emerald-400',
    },
  ];

  return (
    <nav
      aria-label="Navigation mobile principale"
      className={`fixed bottom-0 left-0 right-0 z-30 lg:hidden border-t backdrop-blur-xl transition-colors select-none safe-area-pb ${
        isDark
          ? 'bg-[#090b11]/95 border-white/10 text-slate-300'
          : 'bg-white/95 border-slate-200 text-slate-700 shadow-lg'
      }`}
    >
      {/* Mobile Top Processing Bar Indicator */}
      <AnimatePresence>
        {isProcessing && (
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
            activeTab === item.id ||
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
              whileHover={{ scale: 1.08, y: -2 }}
              whileTap={{ scale: 0.92 }}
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
                    <Icon className="h-4 w-4 opacity-40 animate-pulse" />
                    <Loader2 className="absolute h-4 w-4 animate-spin text-cyan-400" />
                  </div>
                ) : (
                  <Icon className="h-4 w-4" />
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
