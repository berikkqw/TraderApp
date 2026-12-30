import { Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/app';

/** One icon button: night ↔ day. "System" is still available in Settings. */
export function ThemeToggle() {
  const { t } = useTranslation('designShell');
  const settings = useAppStore(state => state.settings);
  const saving = useAppStore(state => state.saving);
  const setTheme = useAppStore(state => state.setTheme);
  const dark = (settings?.theme ?? 'night') !== 'day';
  const next = dark ? 'day' : 'night';
  return <button type="button" data-testid="topbar-theme" className="v4-icon-btn" disabled={!settings || saving}
    aria-label={`${t('theme')}: ${t(`themes.${next}`)}`} title={t(`themes.${next}`)} onClick={() => void setTheme(next)}>
    {dark ? <Moon className="size-4" /> : <Sun className="size-4" />}
  </button>;
}
