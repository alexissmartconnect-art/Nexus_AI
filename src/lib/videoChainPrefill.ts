/**
 * Préremplissage de la chaîne Histoire → Fenêtres → Maestro/Hailuo → Studio.
 * Lu une fois à l’ouverture de l’onglet, puis effacé (comme Recréer → studio).
 */
import type { H3Sections } from './h3StoryPrefill';
import { emptyH3Sections } from './h3StoryPrefill';
import type { RemakeResult } from './videoRemake';

export const VIDEO_CHAIN_PREFILL_KEY = 'nexus.videoChain.prefill';
export const VIDEO_CHAIN_OPEN_TAB_KEY = 'nexus.videoChain.openTab';

export interface VideoChainCharacter {
  name: string;
  appearance?: string;
}

export interface VideoChainPrefill {
  idea?: string;
  story?: string;
  characters?: VideoChainCharacter[];
  hailuoSections?: H3Sections;
  maestroPrompt?: string;
  source?: 'recreate' | 'manual' | 'windows';
}

export function stashVideoChainPrefill(data: VideoChainPrefill): void {
  try {
    localStorage.setItem(VIDEO_CHAIN_PREFILL_KEY, JSON.stringify(data));
    localStorage.setItem(VIDEO_CHAIN_OPEN_TAB_KEY, 'h3');
  } catch { /* stockage indisponible */ }
}

export function hasVideoChainPrefill(): boolean {
  try {
    const raw = localStorage.getItem(VIDEO_CHAIN_PREFILL_KEY);
    return !!raw && raw !== '{}' && raw !== 'null';
  } catch { return false; }
}

export function peekVideoChainOpenTab(): string | null {
  try { return localStorage.getItem(VIDEO_CHAIN_OPEN_TAB_KEY); } catch { return null; }
}

export function takeVideoChainPrefill(): VideoChainPrefill | null {
  try {
    const raw = localStorage.getItem(VIDEO_CHAIN_PREFILL_KEY);
    localStorage.removeItem(VIDEO_CHAIN_PREFILL_KEY);
    localStorage.removeItem(VIDEO_CHAIN_OPEN_TAB_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as VideoChainPrefill;
    if (!v || typeof v !== 'object') return null;
    return v;
  } catch { return null; }
}

/** Construit un préremplissage à partir des seuls faits d’une analyse « Recréer ». */
export function remakeToChainPrefill(result: RemakeResult): VideoChainPrefill | null {
  if (!result || !('ok' in result) || !result.ok) return null;
  const story = [result.fr, result.scenes.map((s) => s.fr).join('\n')].filter(Boolean).join('\n\n').trim();
  if (!story) return null;
  const sections = emptyH3Sections();
  sections.detailed_description = result.scenes.map((s, i) => {
    const body = s.fr.replace(/^\[[^\]]+\]\s*/, '');
    return i === 0 ? `[Shot 1] ${body}` : `[Shot ${i + 1}] ${body}`;
  }).join(' ');
  const first = story.split('\n')[0]?.slice(0, 280) || '';
  if (first) sections.summary = first.startsWith('[') ? first : `[reference generation] ${first}`;
  return { story, hailuoSections: sections, source: 'recreate' };
}
