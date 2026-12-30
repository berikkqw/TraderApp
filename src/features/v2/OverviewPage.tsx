import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, RefreshCw } from 'lucide-react';
import type { AccountDetails, AccountSummary } from '../../../shared/accounts';
import { emptyArchiveFilters, type ArchiveSnapshot } from '../../../shared/archive';
import { Button } from '../../components/ui';
import { useAccountsStore } from '../../store/accounts';
import { useAppStore } from '../../store/app';
import { money, monthOf, todayIso } from './common';
import { MistakesBoard } from './MistakesBoard';
import { QuickLot } from './QuickLot';

type Stats = {
  net: number; trades: number; wins: number; losses: number; winRate: number | null; pf: number | null; maxDd: number;
  avgWin: number | null; avgLoss: number | null; best: number | null; worst: number | null;
  symbols: { symbol: string; pnl: number; count: number }[]; days: { date: string; total: number }[]; curve: number[];
};

function computeStats(snapshot: ArchiveSnapshot, currency: string): Stats {
  const perf = snapshot.performance, cur = perf.currencies.find(c => c.currency === currency) ?? perf.currencies[0];
  const trades = snapshot.trades, wins = trades.filter(t => t.pnlMinor > 0).map(t => t.pnlMinor), losses = trades.filter(t => t.pnlMinor < 0).map(t => t.pnlMinor);
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const bySymbol = new Map<string, { pnl: number; count: number }>();
  for (const t of trades) { const row = bySymbol.get(t.symbol) ?? { pnl: 0, count: 0 }; row.pnl += t.pnlMinor; row.count += 1; bySymbol.set(t.symbol, row); }
  return {
    net: cur?.totalPnlMinor ?? 0, trades: perf.tradeCount, wins: perf.wins, losses: perf.losses,
    winRate: perf.tradeCount ? perf.wins / perf.tradeCount : null,
    pf: cur?.profitFactorState === 'finite' ? cur.profitFactor : null, maxDd: cur?.maxDrawdownMinor ?? 0,
    avgWin: avg(wins), avgLoss: avg(losses),
    best: trades.length ? Math.max(...trades.map(t => t.pnlMinor)) : null, worst: trades.length ? Math.min(...trades.map(t => t.pnlMinor)) : null,
    symbols: [...bySymbol].map(([symbol, v]) => ({ symbol, ...v })).sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl)).slice(0, 5),
    days: snapshot.calendar?.days.map(d => ({ date: d.date, total: d.total })) ?? [],
    curve: [...trades].sort((a, b) => a.closedAt.localeCompare(b.closedAt)).map(t => t.pnlMinor),
  };
}

/** Balance path rebuilt from closed-trade P&L so it ends at today's balance; flat when there is no history yet. */
function EquityCurve({ balance, pnls }: { balance: number | null; pnls: number[] }) {
  const w = 520, h = 150, pad = 8;
  const pts: number[] = [];
  if (balance != null && pnls.length) {
    let start = balance - pnls.reduce((a, b) => a + b, 0);
    pts.push(start);
    for (const p of pnls) { start += p; pts.push(start); }
  }
  if (pts.length < 2) return <svg viewBox={`0 0 ${w} ${h}`} className="v3-curve" aria-hidden="true"><line x1={pad} x2={w - pad} y1={h / 2} y2={h / 2} className="v3-curve-line" /></svg>;
  const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const xy = pts.map((v, i) => [pad + (i / (pts.length - 1)) * (w - pad * 2), h - pad - ((v - min) / span) * (h - pad * 2)] as const);
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const last = xy[xy.length - 1];
  return <svg viewBox={`0 0 ${w} ${h}`} className="v3-curve" aria-hidden="true">
    <path d={`${line} L${w - pad} ${h} L${pad} ${h} Z`} className="v3-curve-area" />
    <path d={line} className="v3-curve-line" />
    <rect x={last[0] - 5} y={last[1] - 5} width="10" height="10" transform={`rotate(45 ${last[0]} ${last[1]})`} className="v3-curve-dot" />
  </svg>;
}

export function OverviewPage() {
  const { t, i18n } = useTranslation();
  const snapshot = useAccountsStore(s => s.snapshot), status = useAccountsStore(s => s.status);
  const accounts: AccountSummary[] = useMemo(() => snapshot?.accounts.filter(a => a.source === 'mt5') ?? [], [snapshot]);
  const [selected, setSelected] = useState<string | null>(null);
  const [details, setDetails] = useState<AccountDetails | null>(null), [stats, setStats] = useState<Stats | null>(null);
  const [syncing, setSyncing] = useState(false);
  const account = accounts.find(a => a.id === selected) ?? accounts[0];
  const m = (v: number | null | undefined) => (account ? money(v, account.currency, i18n.language) : '—');
  const sm = (v: number | null | undefined) => (v != null && v > 0 ? `+${m(v)}` : m(v));

  useEffect(() => { void useAccountsStore.getState().load(); const timer = window.setInterval(() => void useAccountsStore.getState().refresh(), 60_000); return () => window.clearInterval(timer); }, []);
  const load = useCallback(async (id: string, currency: string) => {
    const [d, a] = await Promise.all([
      window.desktop.invoke('accounts:get', { id }).catch(() => null),
      window.desktop.invoke('archive:list', { filters: { ...emptyArchiveFilters, accountId: id }, sortBy: 'date', sortDirection: 'desc', page: 1, pageSize: 100, trendPeriod: 'month', calendarMonth: monthOf(todayIso()) }).catch(() => null),
    ]);
    setDetails(d); setStats(a?.ok ? computeStats(a.value, currency) : null);
  }, []);
  useEffect(() => { if (account) void load(account.id, account.currency); }, [account?.id, account?.lastSyncedAt, load]);

  async function sync() {
    if (!account || syncing) return;
    setSyncing(true);
    try { await window.desktop.invoke('broker:sync', { id: account.id }); await useAccountsStore.getState().refresh(); await load(account.id, account.currency); }
    catch { /* The status dot shows the sync error. */ } finally { setSyncing(false); }
  }

  if (status === 'loading' && !snapshot) return <p role="status" className="mt-6 text-sm text-muted">{t('v2.common.loading')}</p>;
  if (!account) return <section className="v3-overview mt-5"><div className="v3-duo"><MistakesBoard /><QuickLot balance={null} /></div><div className="v2-empty"><p>{t('v2.overview.none')}</p>
    <Button variant="primary" onClick={() => useAppStore.getState().setPage('accounts')}><Plus size={16} />{t('v2.overview.add')}</Button></div></section>;

  const floating = (account.brokerEquityMinor ?? account.brokerBalanceMinor ?? 0) - (account.brokerBalanceMinor ?? 0);
  const maxDay = Math.max(1, ...(stats?.days.map(d => Math.abs(d.total)) ?? [1]));
  const tone = (v: number | null | undefined) => (v == null || v === 0 ? '' : v > 0 ? 'is-up' : 'is-down');
  const cells: [string, string, string][] = stats ? [
    [t('v2.overview.net'), sm(stats.net), tone(stats.net)],
    [t('v2.overview.winRate'), stats.winRate == null ? '—' : `${Math.round(stats.winRate * 100)}%`, ''],
    [t('v2.overview.pf'), stats.pf == null ? '—' : stats.pf.toFixed(2), ''],
    [t('v2.overview.trades'), `${stats.trades}`, ''],
    [t('v2.overview.avgWin'), sm(stats.avgWin), 'is-up'],
    [t('v2.overview.avgLoss'), m(stats.avgLoss), 'is-down'],
    [t('v2.overview.maxDd'), m(stats.maxDd ? -stats.maxDd : 0), stats.maxDd ? 'is-down' : ''],
    [t('v2.overview.best'), sm(stats.best), tone(stats.best)],
  ] : [];

  return <section className="v3-overview mt-5" data-testid="v2-overview">
    {accounts.length > 1 && <div className="v3-switch">{accounts.map(a => <button key={a.id} type="button" aria-pressed={a.id === account.id} onClick={() => setSelected(a.id)}>{a.name}</button>)}</div>}
    <div className="v3-hero">
      <div className="v3-hero-text">
        <p className="v3-hero-meta"><span className="v2-dot" data-state={account.syncStatus} />{account.brokerServer ?? account.name} · {account.brokerLogin ?? '—'}</p>
        <p className="v3-hero-balance">{m(account.brokerBalanceMinor)}</p>
        <div className="v3-hero-sub">
          <span>{t('v2.accounts.equity')} <b>{m(account.brokerEquityMinor)}</b></span>
          <span>{t('v2.overview.floating')} <b>{sm(floating)}</b></span>
        </div>
      </div>
      <EquityCurve balance={account.brokerBalanceMinor ?? null} pnls={stats?.curve ?? []} />
      <button type="button" className="v3-hero-sync" onClick={() => void sync()} disabled={syncing} aria-label={t('v2.accounts.sync')} title={account.lastSyncedAt ? `${t('v2.overview.updated')}: ${new Date(account.lastSyncedAt).toLocaleString(i18n.language)}` : t('v2.accounts.sync')}>
        <RefreshCw size={16} className={syncing ? 'animate-spin' : ''} />
      </button>
    </div>

    <div className="v3-duo"><MistakesBoard /><QuickLot balance={account.brokerBalanceMinor ?? null} /></div>

    {stats ? <div className="v3-ledger">{cells.map(([label, value, cls]) => <div key={label} className="v3-cell"><span>{label}</span><strong className={cls}>{value}</strong></div>)}</div>
      : <p className="text-sm text-muted">{t('v2.overview.noTrades')}</p>}

    <div className="v3-panels">
      <div className="v3-panel">
        <h3>{t('v2.overview.daily')}</h3>
        {stats?.days.some(d => d.total) ? <div className="v3-bars">{stats.days.map(d => <span key={d.date} title={`${d.date}: ${m(d.total)}`} className={d.total >= 0 ? 'is-up' : 'is-down'} style={{ height: `${Math.max(3, Math.abs(d.total) / maxDay * 100)}%` }} />)}</div>
          : <p className="v3-quiet">{t('v2.overview.noTrades')}</p>}
      </div>
      <div className="v3-panel">
        <h3>{t('v2.overview.symbols')}</h3>
        {stats?.symbols.length ? <ul className="v3-list">{stats.symbols.map(s => <li key={s.symbol}><span>{s.symbol}</span><small>{s.count}</small><b className={tone(s.pnl)}>{sm(s.pnl)}</b></li>)}</ul>
          : <p className="v3-quiet">{t('v2.overview.noTrades')}</p>}
      </div>
      <div className="v3-panel">
        <h3>{t('v2.overview.positions')}</h3>
        {details?.positions.length ? <ul className="v3-list">{details.positions.map(p => <li key={p.ticket}><span>{p.symbol}</span><small>{p.type === 0 ? 'BUY' : 'SELL'} {p.volume}</small><b className={tone(p.profit)}>{sm(Math.round(p.profit * 100))}</b></li>)}</ul>
          : <p className="v3-quiet">{t('v2.overview.noPositions')}</p>}
      </div>
    </div>
  </section>;
}
