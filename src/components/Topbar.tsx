import type { ExchangeConnection } from '../../shared/exchanges';
import { useEffect, useRef, useState } from 'react';
import { Settings2, WalletCards } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AccountSummary } from '../../shared/accounts';
import type { Language } from '../../shared/settings';
import { getActiveSessions, sessionClock } from '../domain/sessions';
import { useSessionStore } from '../store/sessions';
import { useAppStore, type DashboardRange } from '../store/app';
import { useAccountsStore } from '../store/accounts';
import { Button, LiveIndicator, SegmentedControl, Select, StatusPill } from './ui';
import { ThemeSelect } from './ThemeSelect';

export function Topbar() {
  const { t, i18n } = useTranslation();
  const { t: shell } = useTranslation('designShell');
  const page = useAppStore(state => state.page);
  const accountSnapshot = useAccountsStore(state => state.snapshot);
  const selectedAccountId = useAppStore(state => state.selectedAccountId);
  const setSelectedAccountId = useAppStore(state => state.setSelectedAccountId);
  const selectedExchangeId=useAppStore(state=>state.selectedExchangeId),setSelectedExchangeId=useAppStore(state=>state.setSelectedExchangeId);
  const [exchanges,setExchanges]=useState<ExchangeConnection[]>([]);
  const range = useAppStore(state => state.dashboardRange);
  const setRange = useAppStore(state => state.setDashboardRange);
  const settings = useAppStore(state => state.settings);
  const saving = useAppStore(state => state.saving);
  const setLanguage = useAppStore(state => state.setLanguage);
  const setPage = useAppStore(state => state.setPage);
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [accountsError, setAccountsError] = useState(false);
  const sessions = useSessionStore(state => state.settings);
  const loadSessions = useSessionStore(state => state.load);
  const [now, setNow] = useState(() => Date.now());
  const initializedAccount = useRef(false);
  useEffect(() => {
    let current = true;
    void window.desktop.invoke('accounts:list', undefined).then(value => {
      if (!current) return;
      setAccounts(value.accounts);
      setAccountsError(false);
      const selected = useAppStore.getState().selectedAccountId;
      if (selected && !value.accounts.some(account => account.id === selected)) {
        initializedAccount.current = true;
        setSelectedAccountId(value.accounts[0]?.id ?? null);
      }
    }).catch(() => { if (current) setAccountsError(true); });
    return () => { current = false; };
  }, [page, setSelectedAccountId, accountSnapshot]);
  useEffect(()=>{let active=true;const load=()=>{void window.desktop.invoke('exchange:list',undefined).then(r=>{if(active&&r.ok)setExchanges(r.data);}).catch(()=>{});};load();const timer=setInterval(load,30000);window.addEventListener('focus',load);return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',load);};},[page]);
  useEffect(() => {
    void loadSessions();
    const refresh = () => void loadSessions();
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 30_000);
    return () => { window.removeEventListener('focus', refresh); window.clearInterval(timer); };
  }, [loadSessions]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const exchange=page==='dashboard'?exchanges.find(e=>e.id===selectedExchangeId):undefined;
  const account = accounts.find(item => item.id === selectedAccountId);
  const active = sessions ? getActiveSessions(Math.floor(now / 1000), sessions) : [];
  const clock = sessions ? sessionClock(Math.floor(now / 1000), sessions.utcOffsetMinutes) : null;
  const currency = account ? new Intl.NumberFormat(i18n.language === 'en' ? 'en-US' : i18n.language === 'kk' ? 'kk-KZ' : 'ru-RU', { style: 'currency', currency: account.currency, maximumFractionDigits: 2 }).format((account.brokerBalanceMinor ?? account.currentBalanceMinor) / 100) : null;

  return <header data-testid="app-topbar" className="workspace-topbar flex min-h-[78px] shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line bg-sidebar px-5 py-3 xl:px-8">
    <div className="flex min-w-0 items-center gap-3">
      <div className="workspace-topbar-account flex min-w-0 items-center gap-2 rounded-xl border border-line bg-panel px-3 py-1.5">
        <WalletCards className="size-4 shrink-0 text-accent" aria-hidden="true" />
        <Select aria-label={shell('account')} data-testid="topbar-account" value={page==='dashboard'&&selectedExchangeId?'exchange:'+selectedExchangeId:selectedAccountId ?? ''} disabled={accountsError || (accounts.length === 0 && !(page==='dashboard'&&exchanges.length))}
          onChange={event => { initializedAccount.current = true; const value=event.target.value;if(value.startsWith('exchange:'))setSelectedExchangeId(value.slice(9));else setSelectedAccountId(value || null); }} className="max-w-[155px] border-0 bg-transparent py-1 pl-1 text-xs">
          <option value="">{accountsError ? shell('accountUnavailable') : accounts.length || (page==='dashboard'&&exchanges.length) ? (page==='dashboard'?t('prop.allAccounts'):shell('allAccounts')) : shell('noAccounts')}</option>
          {accounts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          {page==='dashboard'&&exchanges.map(e=><option key={e.id} value={'exchange:'+e.id}>{e.name} · {e.provider}</option>)}
        </Select>
        {exchange&&<StatusPill>{exchange.provider==='binance'?'Binance':'Bybit'}</StatusPill>}
        {!exchange&&account && <><StatusPill tone={account.type === 'real' ? 'accent' : 'purple'}>{shell(account.type)}</StatusPill><span title={`${shell('balance')}: ${currency}`} className="max-w-[130px] truncate border-l border-line pl-2 font-mono text-xs tabular-nums text-foreground">{currency}</span></>}
      </div>
    </div>
    <div className="workspace-topbar-controls flex flex-wrap items-center gap-3">
      <div data-testid="topbar-range"><SegmentedControl aria-label={shell('range')} value={range} onChange={setRange} options={(['today', '7d', '30d', 'all'] as DashboardRange[]).map(value => ({ value, label: shell(`ranges.${value}`) }))} /></div>
      <div className="min-w-[116px] border-l border-line px-3" title={shell('session')} data-testid="session-clock">
        <LiveIndicator><time aria-label={shell('clock')}>{clock?.time ?? '—'}</time><span className="ml-2 text-[9px] text-muted">{clock?.zone}</span></LiveIndicator>
        <button type="button" onClick={() => setPage('settings')} aria-label={t('archive.sessionSettings')} className="mt-1 block text-left font-mono text-[9px] text-secondary hover:text-foreground">
          {active.length ? active.map(session => <span key={session.name} className="block" data-session={session.name}>{t(`archive.sessionValues.${session.name}`)} · {shell('remaining', { hours: Math.floor(session.remainingSeconds / 3600), minutes: Math.floor(session.remainingSeconds % 3600 / 60) })}</span>) : shell(sessions ? 'sessionClosed' : 'sessionUnavailable')}
        </button>
      </div>
      <ThemeSelect compact />
      <Select aria-label={shell('language')} data-testid="topbar-language" value={settings?.language ?? 'ru'} disabled={!settings || saving} onChange={event => void setLanguage(event.target.value as Language)} className="topbar-language w-[116px] rounded-[10px] border border-line bg-panel px-2 py-2 font-mono text-xs"><option value="ru">Русский</option><option value="en">English</option><option value="kk">Қазақша</option></Select>
      <Button type="button" aria-label={shell('settings')} title={shell('settings')} onClick={() => setPage('settings')} className="topbar-settings flex size-9 shrink-0 items-center justify-center rounded-[10px] border border-line !p-0 text-secondary hover:text-accent"><Settings2 className="size-4" /></Button>
    </div>
  </header>;
}
