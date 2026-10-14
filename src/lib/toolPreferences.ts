import { useCallback, useEffect, useState } from 'react';
import { SYSTEM_TOOLS_CATALOG, SystemToolRecord } from './toolsCatalog';

/**
 * Préférences d'affichage du Hub des Outils :
 * - favoris épinglés par l'utilisateur,
 * - outils récemment lancés,
 * - mode de regroupement / tri / densité mémorisés.
 *
 * Tout est persisté en localStorage (aucune donnée sensible, aucun quota
 * serveur consommé) et synchronisé entre les onglets via l'événement `storage`.
 */

const FAVORITES_KEY = 'nexus_tools_favorites_v1';
const RECENTS_KEY = 'nexus_tools_recents_v1';
const LAYOUT_KEY = 'nexus_tools_layout_v1';

export const MAX_RECENT_TOOLS = 6;

export type ToolGroupModePref = 'theme' | 'function';
export type ToolSortModePref = 'catalog' | 'alpha' | 'shortcut';
export type ToolDensityPref = 'confortable' | 'compact';

export interface ToolsLayoutPreferences {
  groupMode: ToolGroupModePref;
  sortMode: ToolSortModePref;
  density: ToolDensityPref;
  showShortcutsPanel: boolean;
}

export const DEFAULT_LAYOUT_PREFERENCES: ToolsLayoutPreferences = {
  groupMode: 'theme',
  sortMode: 'catalog',
  density: 'confortable',
  showShortcutsPanel: false,
};

/** Événement interne permettant de synchroniser tous les composants ouverts. */
export const TOOL_PREFERENCES_EVENT = 'nexus:tool-preferences-changed';

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    return safeParse<T>(window.localStorage.getItem(key), fallback);
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent(TOOL_PREFERENCES_EVENT, { detail: { key } }));
  } catch {
    // Quota atteint ou stockage indisponible : on dégrade silencieusement
    // sans jamais casser l'interface.
  }
}

const knownToolIds = new Set(SYSTEM_TOOLS_CATALOG.map((tool) => tool.id));

function sanitizeIds(ids: string[]): string[] {
  return Array.from(new Set(ids.filter((id) => knownToolIds.has(id))));
}

/* ------------------------------ Favoris ------------------------------ */

export function getFavoriteToolIds(): string[] {
  return sanitizeIds(readStorage<string[]>(FAVORITES_KEY, []));
}

export function toggleFavoriteToolId(toolId: string): string[] {
  const current = getFavoriteToolIds();
  const next = current.includes(toolId) ? current.filter((id) => id !== toolId) : [...current, toolId];
  writeStorage(FAVORITES_KEY, next);
  return next;
}

/* --------------------------- Récents outils --------------------------- */

export function getRecentToolIds(): string[] {
  return sanitizeIds(readStorage<string[]>(RECENTS_KEY, []));
}

export function pushRecentToolId(toolId: string): string[] {
  if (!knownToolIds.has(toolId)) return getRecentToolIds();
  const next = [toolId, ...getRecentToolIds().filter((id) => id !== toolId)].slice(0, MAX_RECENT_TOOLS);
  writeStorage(RECENTS_KEY, next);
  return next;
}

export function clearRecentToolIds(): void {
  writeStorage(RECENTS_KEY, []);
}

/* ------------------------ Préférences de layout ------------------------ */

export function getToolsLayoutPreferences(): ToolsLayoutPreferences {
  return { ...DEFAULT_LAYOUT_PREFERENCES, ...readStorage<Partial<ToolsLayoutPreferences>>(LAYOUT_KEY, {}) };
}

export function saveToolsLayoutPreferences(prefs: Partial<ToolsLayoutPreferences>): ToolsLayoutPreferences {
  const next = { ...getToolsLayoutPreferences(), ...prefs };
  writeStorage(LAYOUT_KEY, next);
  return next;
}

/* --------------------------------- Hook --------------------------------- */

export interface ToolPreferencesState {
  favoriteIds: string[];
  recentIds: string[];
  favorites: SystemToolRecord[];
  recents: SystemToolRecord[];
  layout: ToolsLayoutPreferences;
  isFavorite: (toolId: string) => boolean;
  toggleFavorite: (toolId: string) => void;
  registerUsage: (toolId: string) => void;
  clearRecents: () => void;
  updateLayout: (prefs: Partial<ToolsLayoutPreferences>) => void;
}

function orderByIds(ids: string[]): SystemToolRecord[] {
  const byId = new Map(SYSTEM_TOOLS_CATALOG.map((tool) => [tool.id, tool]));
  return ids.map((id) => byId.get(id)).filter((tool): tool is SystemToolRecord => Boolean(tool));
}

/**
 * Hook reactif : garde favoris / récents / layout synchronisés entre tous les
 * composants montés (Hub, TopBar, Palette) et entre les onglets du navigateur.
 */
export function useToolPreferences(): ToolPreferencesState {
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => getFavoriteToolIds());
  const [recentIds, setRecentIds] = useState<string[]>(() => getRecentToolIds());
  const [layout, setLayout] = useState<ToolsLayoutPreferences>(() => getToolsLayoutPreferences());

  const refresh = useCallback(() => {
    setFavoriteIds(getFavoriteToolIds());
    setRecentIds(getRecentToolIds());
    setLayout(getToolsLayoutPreferences());
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (!event.key || [FAVORITES_KEY, RECENTS_KEY, LAYOUT_KEY].includes(event.key)) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(TOOL_PREFERENCES_EVENT, refresh as EventListener);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(TOOL_PREFERENCES_EVENT, refresh as EventListener);
    };
  }, [refresh]);

  const toggleFavorite = useCallback((toolId: string) => {
    setFavoriteIds(toggleFavoriteToolId(toolId));
  }, []);

  const registerUsage = useCallback((toolId: string) => {
    setRecentIds(pushRecentToolId(toolId));
  }, []);

  const clearRecents = useCallback(() => {
    clearRecentToolIds();
    setRecentIds([]);
  }, []);

  const updateLayout = useCallback((prefs: Partial<ToolsLayoutPreferences>) => {
    setLayout(saveToolsLayoutPreferences(prefs));
  }, []);

  const isFavorite = useCallback((toolId: string) => favoriteIds.includes(toolId), [favoriteIds]);

  return {
    favoriteIds,
    recentIds,
    favorites: orderByIds(favoriteIds),
    recents: orderByIds(recentIds),
    layout,
    isFavorite,
    toggleFavorite,
    registerUsage,
    clearRecents,
    updateLayout,
  };
}
