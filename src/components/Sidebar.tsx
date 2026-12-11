import { useTranslation } from 'react-i18next';
import { useAppStore, type Page } from '../store/app';
import { Icon } from './Icon';
import { workspaceGroups } from './workspaceNavigation';

/** Primary destinations only; child pages live in section tabs. */
export function Sidebar() {
  const { t } = useTranslation();
  const { t: groupLabel } = useTranslation('shellRefresh');
  const page = useAppStore(s => s.page), setPage = useAppStore(s => s.setPage);
  const destinations = workspaceGroups.map(group => ({ page: group.pages[0], pages: group.pages, label: groupLabel(`groups.${group.name}`) }));
  destinations.push({ page: 'settings', pages: ['settings'], label: t('navigation.settings') });
  return <nav className="workspace-dock" data-testid="app-dock" aria-label={t('shell.navigation')}>
    {destinations.map(item => <button key={item.page} type="button" aria-label={item.label} title={item.label}
      aria-current={item.pages.includes(page) ? 'page' : undefined} data-destination={item.page}
      onClick={() => setPage(item.page as Page)}>
      <Icon name={item.page} className="size-5" /><span className="dock-tooltip" aria-hidden="true">{item.label}</span>
    </button>)}
  </nav>;
}
