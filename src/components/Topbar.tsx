import { useEffect, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Language } from '../../shared/settings';
import { getActiveSessions, sessionClock } from '../domain/sessions';
import { useSessionStore } from '../store/sessions';
import { useAppStore } from '../store/app';
import { Button, LiveIndicator, Select } from './ui';
import { ThemeToggle } from './ThemeToggle';
import { BrandMark } from './BrandMark';

/** 2.0 top bar: brand, session clock, theme, language and settings. */
export function Topbar() {
  const { t } = useTranslation();
  const { t: shell } = useTranslation('designShell');
  const settings = useAppStore(state => state.settings);
  const saving = useAppStore(state => state.saving);
  const setLanguage = useAppStore(state => state.setLanguage);
  const setPage = useAppStore(state => state.setPage);
  const sessions = useSessionStore(state => state.settings);
  const loadSessions = useSessionStore(state => state.load);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    void loadSessions();
    const refresh = () => void loadSessions();
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 30_000);
    return () => { window.removeEventListener('focus', refresh); window.clearInterval(timer); };
  }, [loadSessions]);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  const active = sessions ? getActiveSessions(Math.floor(now / 1000), sessions) : [];
  const clock = sessions ? sessionClock(Math.floor(now / 1000), sessions.utcOffsetMinutes) : null;

  return <header data-testid="app-topbar" className="workspace-topbar v4-topbar flex shrink-0 items-center justify-between gap-3 border-b border-line bg-sidebar px-4 xl:px-6">
    <button type="button" onClick={() => setPage('dashboard')} className="v2-brand" aria-label="TraderApp">
      <BrandMark className="size-7" />
      <span>Trader<b>App</b></span>
    </button>
    <div className="workspace-topbar-controls flex items-center gap-2">
      <button type="button" className="v4-clock" onClick={() => setPage('settings')} title={shell('session')} data-testid="session-clock" aria-label={t('archive.sessionSettings')}>
        <LiveIndicator><time aria-label={shell('clock')}>{clock?.time ?? '—'}</time></LiveIndicator>
        <span className="v4-clock-session">{active.length ? active.map(session => `${t(`archive.sessionValues.${session.name}`)} ${Math.floor(session.remainingSeconds / 3600)}:${String(Math.floor(session.remainingSeconds % 3600 / 60)).padStart(2, '0')}`).join(' · ') : shell(sessions ? 'sessionClosed' : 'sessionUnavailable')}</span>
      </button>
      <ThemeToggle />
      <Select aria-label={shell('language')} data-testid="topbar-language" value={settings?.language ?? 'ru'} disabled={!settings || saving} onChange={event => void setLanguage(event.target.value as Language)} className="topbar-language v4-lang"><option value="kk">ҚАЗ</option><option value="ru">РУС</option><option value="en">ENG</option></Select>
      <Button type="button" aria-label={shell('settings')} title={shell('settings')} onClick={() => setPage('settings')} className="topbar-settings v4-icon-btn"><Settings2 className="size-4" /></Button>
    </div>
  </header>;
}
