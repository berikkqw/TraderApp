import { ProtectionMonitor } from './features/riskDesk/ProtectionMonitor';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { Button, Skeleton } from './components/ui';
import { WorkspaceHeading } from './components/WorkspaceHeading';
import { SettingsPage } from './features/SettingsPage';
import { useAppStore } from './store/app';
import { AssistantCompanion } from './features/assistant/AssistantCompanion';

const TradeEntryPage = lazy(() => import('./features/accounts/TradeEntryPage').then(m => ({ default: m.TradeEntryPage })));
const RiskDeskPage=lazy(()=>import('./features/riskDesk/RiskDeskPage').then(m=>({default:m.RiskDeskPage})));
const MarketsPage = lazy(() => import('./features/markets/MarketsPage').then(module => ({ default: module.MarketsPage })));
const AccountsPage = lazy(() => import('./features/accounts/AccountHub').then(module => ({ default: module.AccountHub })));
const LotCalculatorPage = lazy(() => import('./features/lotCalculator/LotCalculatorPage').then(module => ({ default: module.LotCalculatorPage })));
const StrategiesPage = lazy(() => import('./features/strategies/StrategiesPage').then(module => ({ default: module.StrategiesPage })));
const DailyPlanPage = lazy(() => import('./features/dailyPlan/DailyPlanPage').then(module => ({ default: module.DailyPlanPage })));
const ArchivePage = lazy(() => import('./features/archive/ArchivePage').then(module => ({ default: module.ArchivePage })));
const JournalPage = lazy(() => import('./features/journal/JournalPage').then(module => ({ default: module.JournalPage })));
const CalendarPage = lazy(() => import('./features/calendar/CalendarPage').then(module => ({ default: module.CalendarPage })));
const ChartPage = lazy(() => import('./features/chart/ChartPage').then(module => ({ default: module.ChartPage })));
const AnalysisPage = lazy(() => import('./features/analysis/AnalysisPage').then(module => ({ default: module.AnalysisPage })));
const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage').then(module => ({ default: module.DashboardPage })));
const DesignPage = import.meta.env.DEV ? lazy(() => import('./features/design/DesignPage').then(module => ({ default: module.DesignPage }))) : null;
function isDesignPath() { return import.meta.env.DEV && (window.location.pathname === '/design' || window.location.hash === '#/design'); }

export default function App() {
  const { t } = useTranslation();
  const { t: shell } = useTranslation('designShell');
  const [design, setDesign] = useState(isDesignPath);
  const page = useAppStore(state => state.page);
  const FeaturePage = page === 'tradeEntry' ? TradeEntryPage : page === 'riskDesk' ? RiskDeskPage : page === 'markets' ? MarketsPage : page === 'dashboard' ? DashboardPage : page === 'accounts' ? AccountsPage : page === 'lotCalculator' ? LotCalculatorPage : page === 'strategies' ? StrategiesPage : page === 'dailyPlan' ? DailyPlanPage : page === 'archive' ? ArchivePage : page === 'journal' ? JournalPage : page === 'calendar' ? CalendarPage : page === 'chart' ? ChartPage : page === 'analysis' ? AnalysisPage : null;
  const loadStatus = useAppStore(state => state.loadStatus);
  const saveError = useAppStore(state => state.saveError);
  const loadSettings = useAppStore(state => state.loadSettings);
  useEffect(() => { void loadSettings(); }, [loadSettings]);
  useEffect(() => window.desktop.onDesktopEvent(event => {
    if (event === 'open-analysis') useAppStore.getState().setPage('analysis');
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
        <Topbar /><ProtectionMonitor/>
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
          <div hidden={page !== 'analysis' || design}><Suspense fallback={<Skeleton className="h-56" />}><AnalysisPage /></Suspense></div>
          {page === 'settings' && !design ? <SettingsPage /> : <Suspense fallback={<div role="status" aria-label={shell('loading')} className="mt-6 grid grid-cols-2 gap-4"><Skeleton className="h-56" /><Skeleton className="h-56" /></div>}>{design && DesignPage ? <DesignPage /> : page !== 'analysis' && FeaturePage && <FeaturePage />}</Suspense>}
        </div>
      </main>
      </div>
      <Sidebar />
      <AssistantCompanion />
    </div>
  );
}

