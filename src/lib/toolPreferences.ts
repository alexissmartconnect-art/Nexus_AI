import { useCallback, useEffect, useMemo, useState } from 'react';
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

export const FAVORITES_KEY = 'nexus_tools_favorites_v1';
export const RECENTS_KEY = 'nexus_tools_recents_v1';
export const LAYOUT_KEY = 'nexus_tools_layout_v1';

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
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`Préférences non enregistrées (${key}) : ${detail}`, { cause });
  }
  window.dispatchEvent(new CustomEvent(TOOL_PREFERENCES_EVENT, { detail: { key } }));
}

const knownToolIds = new Set(SYSTEM_TOOLS_CATALOG.map((tool) => tool.id));

function sanitizeIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(new Set(ids.filter((id): id is string => typeof id === 'string' && knownToolIds.has(id))));
}

function sanitizeLayout(value: unknown): ToolsLayoutPreferences {
  const prefs = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
  return {
    groupMode: prefs.groupMode === 'function' ? 'function' : 'theme',
    sortMode: prefs.sortMode === 'alpha' || prefs.sortMode === 'shortcut' ? prefs.sortMode : 'catalog',
    density: prefs.density === 'compact' ? 'compact' : 'confortable',
    showShortcutsPanel: typeof prefs.showShortcutsPanel === 'boolean' ? prefs.showShortcutsPanel : false,
  };
}

/* ------------------------------ Favoris ------------------------------ */

export function getFavoriteToolIds(): string[] {
  return sanitizeIds(readStorage<string[]>(FAVORITES_KEY, []));
}

export function toggleFavoriteToolId(toolId: string): string[] {
  const current = getFavoriteToolIds();
  if (!knownToolIds.has(toolId)) return current;
  const next = current.includes(toolId) ? current.filter((id) => id !== toolId) : [...current, toolId];
  writeStorage(FAVORITES_KEY, next);
  return next;
}

/* --------------------------- Récents outils --------------------------- */

export function getRecentToolIds(): string[] {
  return sanitizeIds(readStorage<unknown>(RECENTS_KEY, [])).slice(0, MAX_RECENT_TOOLS);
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
  return sanitizeLayout(readStorage<unknown>(LAYOUT_KEY, {}));
}

export function saveToolsLayoutPreferences(prefs: Partial<ToolsLayoutPreferences>): ToolsLayoutPreferences {
  const next = sanitizeLayout({ ...getToolsLayoutPreferences(), ...prefs });
  writeStorage(LAYOUT_KEY, next);
  return next;
}

/* --------------------------------- Hook --------------------------------- */

export interface ToolPreferencesState {
  error: string | null;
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
  const [error, setError] = useState<string | null>(null);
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
      try {
        if (event.storageArea && event.storageArea !== window.localStorage) return;
      } catch { return; }
      if (!event.key || [FAVORITES_KEY, RECENTS_KEY, LAYOUT_KEY].includes(event.key)) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(TOOL_PREFERENCES_EVENT, refresh as EventListener);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(TOOL_PREFERENCES_EVENT, refresh as EventListener);
    };
  }, [refresh]);

  const persist = useCallback((operation: () => unknown) => {
    try {
      operation();
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
    // Relire le stockage réel, jamais un état optimiste non persisté.
    refresh();
  }, [refresh]);

  const toggleFavorite = useCallback((toolId: string) => {
    persist(() => toggleFavoriteToolId(toolId));
  }, [persist]);

  const registerUsage = useCallback((toolId: string) => {
    persist(() => pushRecentToolId(toolId));
  }, [persist]);

  const clearRecents = useCallback(() => {
    persist(clearRecentToolIds);
  }, [persist]);

  const updateLayout = useCallback((prefs: Partial<ToolsLayoutPreferences>) => {
    persist(() => saveToolsLayoutPreferences(prefs));
  }, [persist]);

  const favorites = useMemo(() => orderByIds(favoriteIds), [favoriteIds]);
  const recents = useMemo(() => orderByIds(recentIds), [recentIds]);

  const isFavorite = useCallback((toolId: string) => favoriteIds.includes(toolId), [favoriteIds]);

  return {
    error,
    favoriteIds,
    recentIds,
    favorites,
    recents,
    layout,
    isFavorite,
    toggleFavorite,
    registerUsage,
    clearRecents,
    updateLayout,
  };
}
