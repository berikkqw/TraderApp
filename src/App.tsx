import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { Button, Skeleton } from './components/ui';
import { WorkspaceHeading } from './components/WorkspaceHeading';
import { SettingsPage } from './features/SettingsPage';
import { useAppStore } from './store/app';
import { AiPanel } from './features/v2/AiPanel';

const OverviewPage = lazy(() => import('./features/v2/OverviewPage').then(m => ({ default: m.OverviewPage })));
const Mt5AccountsPage = lazy(() => import('./features/v2/Mt5AccountsPage').then(m => ({ default: m.Mt5AccountsPage })));
const PlanCalendarPage = lazy(() => import('./features/v2/PlanCalendarPage').then(m => ({ default: m.PlanCalendarPage })));
const StrategyCardsPage = lazy(() => import('./features/v2/StrategyCardsPage').then(m => ({ default: m.StrategyCardsPage })));
const LotPage = lazy(() => import('./features/v2/LotPage').then(m => ({ default: m.LotPage })));
const ShotJournalPage = lazy(() => import('./features/v2/ShotJournalPage').then(m => ({ default: m.ShotJournalPage })));
const Mt5ChartPage = lazy(() => import('./features/v2/Mt5ChartPage').then(m => ({ default: m.Mt5ChartPage })));
const NewsPage = lazy(() => import('./features/v2/NewsPage').then(m => ({ default: m.NewsPage })));
const ArchivePage = lazy(() => import('./features/archive/ArchivePage').then(module => ({ default: module.ArchivePage })));
const DesignPage = import.meta.env.DEV ? lazy(() => import('./features/design/DesignPage').then(module => ({ default: module.DesignPage }))) : null;
function isDesignPath() { return import.meta.env.DEV && (window.location.pathname === '/design' || window.location.hash === '#/design'); }

export default function App() {
  const { t } = useTranslation();
  const { t: shell } = useTranslation('designShell');
  const [design, setDesign] = useState(isDesignPath);
  const page = useAppStore(state => state.page);
  const FeaturePage = page === 'dashboard' ? OverviewPage : page === 'accounts' ? Mt5AccountsPage : page === 'dailyPlan' ? PlanCalendarPage : page === 'strategies' ? StrategyCardsPage : page === 'lotCalculator' ? LotPage : page === 'journal' ? ShotJournalPage : page === 'archive' ? ArchivePage : page === 'chart' ? Mt5ChartPage : page === 'news' ? NewsPage : null;
  const loadStatus = useAppStore(state => state.loadStatus);
  const saveError = useAppStore(state => state.saveError);
  const loadSettings = useAppStore(state => state.loadSettings);
  useEffect(() => { void loadSettings(); }, [loadSettings]);
  useEffect(() => window.desktop.onDesktopEvent(event => {
    if (event === 'open-analysis') useAppStore.getState().setPage('dashboard');
  }), []);
  useEffect(() => {
    const update = () => setDesign(isDesignPath());
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', update);
    return () => { window.removeEventListener('hashchange', update); window.removeEventListener('popstate', update); };
  }, []);

  return (
    <div className="workspace-shell flex h-screen overflow-hidden bg-canvas text-foreground">
      <a href="#main-content" className="sr-only z-50 rounded bg-accent p-3 text-accent-contrast focus:not-sr-only focus:absolute focus:left-4 focus:top-4">{t('shell.skipNavigation')}</a>
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
      <main id="main-content" data-page={page} tabIndex={-1} className="min-h-0 min-w-0 flex-1 overflow-y-auto outline-none">
        <div className="workspace-content mx-auto max-w-[1680px] px-5 py-6 xl:px-8 xl:py-7">
          {loadStatus === 'loading' && <p role="status" className="mb-6 text-sm text-muted">{t('settings.loading')}</p>}
          {saveError && page !== 'settings' && <p role="alert" className="mb-4 rounded-[10px] border border-loss/20 bg-loss/5 px-4 py-3 text-sm text-loss">{t('settings.saveError')}</p>}
          {loadStatus === 'error' && (
            <div role="alert" className="mb-6 flex items-center justify-between gap-4 rounded-lg border border-loss/20 bg-loss/5 px-4 py-3 text-sm text-loss">
              <span>{t('settings.loadError')}</span>
              <Button type="button" onClick={() => void loadSettings()} className="shrink-0 rounded border border-loss/30 px-3 py-1.5 hover:bg-loss/10">{t('settings.retry')}</Button>
            </div>
          )}
          <WorkspaceHeading design={design} />
          {page === 'settings' && !design ? <SettingsPage /> : <Suspense fallback={<div role="status" aria-label={shell('loading')} className="mt-6 grid grid-cols-2 gap-4"><Skeleton className="h-56" /><Skeleton className="h-56" /></div>}>{design && DesignPage ? <DesignPage /> : FeaturePage && <FeaturePage />}</Suspense>}
        </div>
      </main>
      </div>
      <Sidebar />
      <AiPanel />
    </div>
  );
}

