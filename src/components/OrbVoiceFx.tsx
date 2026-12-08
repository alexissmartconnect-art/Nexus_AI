import React from 'react';
import { Mic, Square } from 'lucide-react';
import type { OrbUiMode } from '../lib/orbVoiceUi';

/**
 * Pastilles de l'orbe-bouton : icône micro à l'arrêt, carré « stop » quand ça tourne, et couleur du libellé d'état.
 * L'animation de l'orbe elle-même est dans NexusPlasmaOrb.
 */
export const ORB_FX_COLORS: Record<OrbUiMode, string> = {
  stopped: '#7dd3fc',
  listening: '#00e5ff',
  thinking: '#9aa8ff',
  speaking: '#c4f8ff',
  error: '#f87171',
};

/** Icône au centre du bouton : micro quand c'est arrêté, carré « stop » quand ça tourne. */
export const OrbToggleGlyph: React.FC<{ mode: OrbUiMode }> = ({ mode }) => {
  const active = mode === 'listening' || mode === 'thinking' || mode === 'speaking';
  if (!active) {
    return (
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
        <span className="flex h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-black/40 shadow-lg shadow-black/40 backdrop-blur-sm">
          <Mic className="h-8 w-8 text-white" />
        </span>
      </span>
    );
  }
  return (
    <span className="pointer-events-none absolute bottom-[7%] left-1/2 -translate-x-1/2" aria-hidden="true">
      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-black/50 shadow-lg shadow-black/40 backdrop-blur-sm">
        <Square className="h-4 w-4 fill-white text-white" />
      </span>
    </span>
  );
};
