import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ThemePreference } from '../../shared/settings';
import { useAppStore } from '../store/app';
import { Select } from './ui';

export function ThemeSelect({ id = 'topbar-theme', compact = false }: { id?: string; compact?: boolean }) {
  const { t } = useTranslation('designShell');
  const settings = useAppStore(state => state.settings);
  const saving = useAppStore(state => state.saving);
  const setTheme = useAppStore(state => state.setTheme);
  const theme = settings?.theme ?? 'night';
  const Glyph = theme === 'system' ? Monitor : theme === 'day' ? Sun : Moon;
  return <div className="theme-select-wrap relative flex items-center gap-2">
    {compact && <Glyph aria-hidden="true" className="pointer-events-none absolute left-2.5 z-10 size-4 text-secondary" />}
    <Select id={id} data-testid={id} aria-label={t('theme')} value={theme} disabled={!settings || saving} onChange={event => void setTheme(event.target.value as ThemePreference)} className={`theme-select rounded-[10px] border border-line bg-panel py-2 text-xs text-foreground ${compact ? 'w-[105px] pl-8 pr-2' : 'min-w-36 px-3'}`}>
      <option value="night">{t('themes.night')}</option><option value="day">{t('themes.day')}</option><option value="system">{t('themes.system')}</option>
    </Select>
  </div>;
}
