import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import type { ResolvedTheme } from '../../shared/settings';
import { useAppStore } from '../store/app';
import { applyTheme, initialThemePreference, resolveTheme } from './theme';

const ThemeContext = createContext<ResolvedTheme>('night');
export const useResolvedTheme = () => useContext(ThemeContext);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const preference = useAppStore(state => state.settings?.theme) ?? initialThemePreference();
  const [theme, setTheme] = useState<ResolvedTheme>(() => resolveTheme(preference, window.matchMedia('(prefers-color-scheme: dark)').matches));
  useLayoutEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setTheme(applyTheme(preference, media.matches));
    update();
    const frame = window.requestAnimationFrame(() => document.documentElement.classList.add('theme-ready'));
    media.addEventListener('change', update);
    return () => { window.cancelAnimationFrame(frame); media.removeEventListener('change', update); };
  }, [preference]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}
