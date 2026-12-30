import { emptyArchiveFilters } from '../../../shared/archive';

/** Compact, read-only snapshot of the user's own data for the assistant. */
export async function buildAiContext(today: string): Promise<string> {
  const safe = async <T,>(p: Promise<T>): Promise<T | null> => { try { return await p; } catch { return null; } };
  const snapshot = await safe(window.desktop.invoke('accounts:list', undefined));
  const accounts = (snapshot?.accounts ?? []).filter(a => a.source === 'mt5').map(a => ({
    id: a.id, name: a.name, server: a.brokerServer, currency: a.currency,
    balance: a.brokerBalanceMinor == null ? null : a.brokerBalanceMinor / 100,
    equity: a.brokerEquityMinor == null ? null : a.brokerEquityMinor / 100, lastSync: a.lastSyncedAt,
  }));
  const first = accounts[0];
  const archive = first ? await safe(window.desktop.invoke('archive:list', { filters: { ...emptyArchiveFilters, accountId: first.id }, sortBy: 'date', sortDirection: 'desc', page: 1, pageSize: 25, trendPeriod: 'month' })) : null;
  const perf = archive?.ok ? archive.value.performance : null, cur = perf?.currencies[0];
  const month = today.slice(0, 7);
  const [notes, mistakes, cards] = await Promise.all([
    safe(window.desktop.invoke('workspace:notes', { month })), safe(window.desktop.invoke('workspace:mistakes', undefined)), safe(window.desktop.invoke('workspace:cards', undefined)),
  ]);
  const context = {
    accounts,
    stats: perf ? { trades: perf.tradeCount, wins: perf.wins, losses: perf.losses, netPnl: cur ? cur.totalPnlMinor / 100 : null, profitFactor: cur?.profitFactor ?? null, maxDrawdown: cur ? cur.maxDrawdownMinor / 100 : null } : null,
    recentTrades: archive?.ok ? archive.value.trades.map(t => ({ closed: t.closedAt.slice(0, 16), symbol: t.symbol, side: t.side, lots: t.lots, pnl: t.pnlMinor / 100 })) : [],
    dayPlans: notes?.ok ? notes.value.slice(-6).map(n => ({ date: n.date, text: n.text.slice(0, 800) })) : [],
    mistakesToAvoid: mistakes?.ok ? mistakes.value.map(m => m.text) : [],
    strategies: cards?.ok ? cards.value.slice(0, 12).map(c => ({ title: c.title, rules: c.body.slice(0, 400) })) : [],
  };
  return JSON.stringify(context).slice(0, 28000);
}
