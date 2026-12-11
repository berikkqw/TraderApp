import type { ResolvedTheme, ThemePreference } from '../../shared/settings';

export function resolveTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  return preference === 'system' ? (systemDark ? 'night' : 'day') : preference;
}

export function initialThemePreference(): ThemePreference {
  if (typeof document === 'undefined') return 'night';
  const saved = document.documentElement.dataset.themePreference;
  return saved === 'day' || saved === 'system' ? saved : 'night';
}

export function applyTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  const theme = resolveTheme(preference, systemDark);
  document.documentElement.dataset.themePreference = preference;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme === 'night' ? 'dark' : 'light';
  return theme;
}
