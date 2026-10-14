import React from 'react';
import { Star } from 'lucide-react';
import {
  SystemToolRecord,
  TOOL_FUNCTIONS,
  TOOL_THEMES,
  formatToolShortcut,
} from '../../lib/toolsCatalog';

/**
 * Atomes d'affichage partagés par le Hub des Outils, la barre supérieure,
 * la palette ⌘K et la roue radiale : un seul endroit où le visuel des
 * raccourcis, badges et accents est défini (aucune duplication de style).
 */

export interface ToolSurfaceTokens {
  /** Surface principale d'une carte / d'un panneau. */
  card: string;
  cardHover: string;
  border: string;
  borderStrong: string;
  title: string;
  text: string;
  muted: string;
  faint: string;
  chip: string;
  chipActive: string;
  input: string;
  divider: string;
  overlay: string;
}

export function getToolSurface(isDark: boolean): ToolSurfaceTokens {
  return isDark
    ? {
        card: 'bg-[#111422]/90',
        cardHover: 'hover:bg-[#161a2c] hover:border-cyan-400/50',
        border: 'border-white/10',
        borderStrong: 'border-white/20',
        title: 'text-white',
        text: 'text-zinc-200',
        muted: 'text-zinc-400',
        faint: 'text-zinc-500',
        chip: 'bg-white/5 border-white/10 text-zinc-300',
        chipActive: 'bg-cyan-500 border-cyan-400 text-black',
        input: 'bg-black/50 border-white/15 text-white placeholder-zinc-500',
        divider: 'border-white/10',
        overlay: 'bg-black/85',
      }
    : {
        card: 'bg-white',
        cardHover: 'hover:bg-slate-50 hover:border-cyan-500/50',
        border: 'border-slate-200',
        borderStrong: 'border-slate-300',
        title: 'text-slate-900',
        text: 'text-slate-700',
        muted: 'text-slate-500',
        faint: 'text-slate-400',
        chip: 'bg-slate-100 border-slate-200 text-slate-600',
        chipActive: 'bg-cyan-600 border-cyan-600 text-white',
        input: 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400',
        divider: 'border-slate-200',
        overlay: 'bg-slate-900/50',
      };
}

/** Accent d'un outil adapté au thème clair / sombre courant. */
export function getToolAccent(tool: SystemToolRecord, isDark: boolean) {
  const theme = TOOL_THEMES[tool.theme];
  const fn = TOOL_FUNCTIONS[tool.function];
  return {
    iconWrap: isDark ? tool.accentColor : `${theme.lightAccentColor} ${theme.lightBorderClass} ${theme.lightBgClass.split(' ')[0]}`,
    themeText: isDark ? theme.accentColor : theme.lightAccentColor,
    themeBg: isDark ? theme.bgClass.split(' ')[0] : theme.lightBgClass.split(' ')[0],
    themeBorder: isDark ? theme.borderClass : theme.lightBorderClass,
    functionText: isDark ? fn.accentColor : fn.lightAccentColor,
    functionBg: isDark ? fn.bgClass : fn.lightBgClass,
    hex: theme.hex,
  };
}

export interface ShortcutKeyProps {
  /** Touche brute (« W ») ou libellé complet déjà formaté (« Alt + W »). */
  shortcut?: string;
  isDark?: boolean;
  size?: 'xs' | 'sm';
  /** Affiche le modificateur Alt devant la touche. */
  withModifier?: boolean;
  className?: string;
  title?: string;
}

/**
 * Touche de raccourci stylisée façon « keycap ».
 * Affichage compact et lisible, identique partout dans l'application.
 */
export const ShortcutKey: React.FC<ShortcutKeyProps> = ({
  shortcut,
  isDark = true,
  size = 'xs',
  withModifier = true,
  className = '',
  title,
}) => {
  if (!shortcut) return null;
  const label = withModifier && !shortcut.includes('+') ? formatToolShortcut({ shortcut }) : shortcut;
  const parts = (label || '').split('+').map((part) => part.trim());

  return (
    <span
      className={`inline-flex items-center gap-0.5 font-mono font-semibold leading-none select-none ${
        size === 'xs' ? 'text-[10px]' : 'text-[11px]'
      } ${className}`}
      title={title || `Raccourci clavier : ${label}`}
      aria-label={`Raccourci clavier ${label}`}
    >
      {parts.map((part, index) => (
        <React.Fragment key={`${part}-${index}`}>
          {index > 0 && <span className={`${isDark ? 'text-zinc-600' : 'text-slate-400'} text-[9px]`}>+</span>}
          <kbd
            className={`rounded border px-1.5 py-0.5 ${
              size === 'xs' ? 'min-w-[20px]' : 'min-w-[24px]'
            } text-center ${
              isDark
                ? 'border-white/15 bg-white/[0.07] text-zinc-200 shadow-[0_1px_0_rgba(0,0,0,0.6)]'
                : 'border-slate-300 bg-slate-100 text-slate-700 shadow-[0_1px_0_rgba(15,23,42,0.08)]'
            }`}
          >
            {part}
          </kbd>
        </React.Fragment>
      ))}
    </span>
  );
};

export interface FavoriteToggleProps {
  active: boolean;
  onClick: (event: React.MouseEvent) => void;
  isDark?: boolean;
  size?: 'xs' | 'sm';
}

/** Étoile d'épinglage des outils favoris. */
export const FavoriteToggle: React.FC<FavoriteToggleProps> = ({ active, onClick, isDark = true, size = 'sm' }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    aria-label={active ? 'Retirer des favoris' : 'Épingler en favori'}
    title={active ? 'Retirer des favoris' : 'Épingler en favori (accès prioritaire)'}
    className={`shrink-0 rounded-lg border p-1 transition-all cursor-pointer ${
      size === 'sm' ? 'h-6 w-6' : 'h-5 w-5'
    } ${
      active
        ? 'border-amber-400/60 bg-amber-400/15 text-amber-400'
        : isDark
        ? 'border-white/10 bg-white/5 text-zinc-500 hover:text-amber-300 hover:border-amber-400/40'
        : 'border-slate-200 bg-slate-50 text-slate-400 hover:text-amber-500 hover:border-amber-400/50'
    }`}
  >
    <Star className={`${size === 'sm' ? 'h-3.5 w-3.5' : 'h-3 w-3'} ${active ? 'fill-amber-400' : ''}`} />
  </button>
);

export interface ToolBadgeProps {
  label: string;
  isDark?: boolean;
  className?: string;
}

/** Petit badge monochrome (capacité, fonction, statut). */
export const ToolBadge: React.FC<ToolBadgeProps> = ({ label, isDark = true, className = '' }) => (
  <span
    className={`inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] leading-none ${
      isDark ? 'border-white/10 bg-black/40 text-zinc-300' : 'border-slate-200 bg-slate-50 text-slate-600'
    } ${className}`}
  >
    {label}
  </span>
);
