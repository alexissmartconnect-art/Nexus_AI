import React, { createContext, useContext, useState, useEffect } from 'react';

export type StudioTheme = 'dark' | 'light';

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
  const [theme, setThemeState] = useState<StudioTheme>(() => {
    try {
      const saved = localStorage.getItem('laptek_studio_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });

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
      if (t === 'dark' || t === 'light') setThemeState(t);
    };
    window.addEventListener('nexus_theme_restored', onRestored);
    return () => window.removeEventListener('nexus_theme_restored', onRestored);
  }, []);

  const toggleTheme = () => {
    setThemeState((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        window.dispatchEvent(new CustomEvent('cockpit_account_settings_changed', { detail: { theme: next } }));
      } catch {}
      return next;
    });
  };

  const setTheme = (t: StudioTheme) => {
    setThemeState(t);
    try {
      window.dispatchEvent(new CustomEvent('cockpit_account_settings_changed', { detail: { theme: t } }));
    } catch {}
  };

  return (
    <LaptekThemeContext.Provider value={{ theme, toggleTheme, setTheme, isDark: theme === 'dark' }}>
      {children}
    </LaptekThemeContext.Provider>
  );
};

export const useLaptekTheme = () => useContext(LaptekThemeContext);
