/** Theme is a device preference: cloud restores must not undo an explicit local choice. */
export type StudioTheme = 'dark' | 'light';
export const LOCAL_THEME_CHOICE_KEY = 'nexus_theme_local_choice';
export function isStudioTheme(value: unknown): value is StudioTheme {
  return value === 'dark' || value === 'light';
}
export function localThemeChoice(): StudioTheme | null {
  try {
    const value = localStorage.getItem(LOCAL_THEME_CHOICE_KEY);
    return isStudioTheme(value) ? value : null;
  } catch { return null; }
}
export function saveLocalThemeChoice(theme: StudioTheme): void {
  try { localStorage.setItem(LOCAL_THEME_CHOICE_KEY, theme); } catch {}
}
export function initialStudioTheme(): StudioTheme {
  const choice = localThemeChoice();
  if (choice) return choice;
  try {
    for (const key of ['laptek_studio_theme', 'nexus_theme_mode']) {
      const value = localStorage.getItem(key);
      if (isStudioTheme(value)) {
        // Preserve the preference already present before upgrading the application.
        saveLocalThemeChoice(value);
        return value;
      }
    }
  } catch {}
  return 'dark';
}
