import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';

import { initialStudioTheme, localThemeChoice, saveLocalThemeChoice, isStudioTheme, type StudioTheme } from '../lib/studioTheme';
export type { StudioTheme } from '../lib/studioTheme';

interface LaptekThemeContextType {
  theme: StudioTheme;
  toggleTheme: () => void;
  setTheme: (theme: StudioTheme) => void;
  isDark: boolean;
}

const LaptekThemeContext = createContext<LaptekThemeContextType>({
  theme: 'dark',
  toggleTheme: () => {},
  setTheme: () => {},
  isDark: true,
});

export const LaptekThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<StudioTheme>(initialStudioTheme);
  const currentTheme = useRef(theme);
  const manualChoice = useRef<StudioTheme | null>(localThemeChoice());

  useEffect(() => {
    try {
      localStorage.setItem('laptek_studio_theme', theme);
      localStorage.setItem('nexus_theme_mode', theme);
    } catch {}

    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
      root.setAttribute('data-theme', 'dark');
      root.style.colorScheme = 'dark';
      document.body.style.backgroundColor = '#0a0d14';
      document.body.style.color = '#f1f5f9';
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', '#0a0d14');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
      root.setAttribute('data-theme', 'light');
      root.style.colorScheme = 'light';
      document.body.style.backgroundColor = '#f8fafc';
      document.body.style.color = '#0f172a';
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', '#f8fafc');
    }
  }, [theme]);

  // Thème restauré depuis les réglages du compte (autre appareil) : on l'applique sans le renvoyer.
  useEffect(() => {
    const onRestored = (e: Event) => {
      const t = (e as CustomEvent<{ theme?: StudioTheme }>).detail?.theme;
      const next = manualChoice.current ?? localThemeChoice() ?? t;
      if (isStudioTheme(next)) { currentTheme.current = next; setThemeState(next); }
    };
    window.addEventListener('nexus_theme_restored', onRestored);
    return () => window.removeEventListener('nexus_theme_restored', onRestored);
  }, []);

  const setTheme = useCallback((t: StudioTheme) => {
    if (!isStudioTheme(t)) return;
    // Persist before dispatch: synchronous/late account restores cannot undo this choice.
    manualChoice.current = t;
    currentTheme.current = t;
    saveLocalThemeChoice(t);
    setThemeState(t);
    try {
      window.dispatchEvent(new CustomEvent('cockpit_account_settings_changed', { detail: { theme: t } }));
    } catch {}
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(currentTheme.current === 'dark' ? 'light' : 'dark');
  }, [setTheme]);

  return (
    <LaptekThemeContext.Provider value={{ theme, toggleTheme, setTheme, isDark: theme === 'dark' }}>
      {children}
    </LaptekThemeContext.Provider>
  );
};

export const useLaptekTheme = () => useContext(LaptekThemeContext);
