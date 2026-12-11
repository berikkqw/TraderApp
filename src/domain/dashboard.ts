import { currencies, type AccountCurrency } from '../../shared/accounts.js';
import type { DashboardAggregation, DashboardCurrency, DashboardQuery, DashboardTrade } from '../../shared/dashboard.js';
import { calculateArchivePerformance, safeStatsNumber } from './archivePerformance.js';
import { calculateStrategyStats } from './stats.js';
import { parseTradeTimestamp } from './tradeSessions.js';

const dayMs = 86_400_000;
const sum = (values: readonly number[]) => safeStatsNumber(values.reduce((total, value) => total + BigInt(value), 0n));
function bounded<T>(values: T[], maximum: number): T[] {
  if (values.length <= maximum) return values;
  return Array.from({ length: maximum }, (_, index) => values[Math.floor(index * (values.length - 1) / (maximum - 1))]);
}
/** Calendar boundaries use the same explicit session UTC offset as Archive/Calendar. */
export function dashboardBounds(query: DashboardQuery, now: number, utcOffsetMinutes: number) {
  if (!Number.isFinite(now) || !Number.isInteger(utcOffsetMinutes) || Math.abs(utcOffsetMinutes) > 840
    || !['today', '7d', '30d', 'all'].includes(query.range)) throw new Error('VALIDATION_ERROR');
  const shift = utcOffsetMinutes * 60_000;
  const startOfDay = Math.floor((now + shift) / dayMs) * dayMs - shift;
  const from = query.range === 'all' ? null : startOfDay - (query.range === 'today' ? 0 : query.range === '7d' ? 6 : 29) * dayMs;
  // Equal-duration preceding period, including the same elapsed fraction of today.
  return { from, to: now, previousFrom: from === null ? null : from - (now - from), previousTo: from };
}

/** Presentation aggregation only: existing performance calculations remain authoritative. */
export function aggregateDashboard(trades: readonly DashboardTrade[], query: DashboardQuery, now: number, utcOffsetMinutes: number,
  accountCurrencies: readonly AccountCurrency[] = []): DashboardAggregation {
  const bounds = dashboardBounds(query, now, utcOffsetMinutes);
  const selected = trades.filter(trade => query.accountId === null || trade.accountId === query.accountId);
  const seen = new Set<string>();
  for (const row of selected) {
    if (seen.has(row.id) || !currencies.includes(row.currency) || !Number.isSafeInteger(row.pnlMinor)
      || !Number.isSafeInteger(row.requiredRulesMissed) || row.requiredRulesMissed < 0
      || !Array.isArray(row.complianceFlags) || !Array.isArray(row.mistakeIds)) throw new Error('VALIDATION_ERROR');
    seen.add(row.id); parseTradeTimestamp(row.openedAt);
    if (row.closedAt !== null) parseTradeTimestamp(row.closedAt);
    if ((row.status === 'closed') !== (row.closedAt !== null)) throw new Error('VALIDATION_ERROR');
  }
  const inRange = (time: number) => time <= now && (bounds.from === null || time >= bounds.from);
  const current = selected.filter(row => inRange(parseTradeTimestamp(row.closedAt ?? row.openedAt)));
  const closed = current.filter((row): row is DashboardTrade & { closedAt: string } => row.status === 'closed' && row.closedAt !== null);
  const previous = bounds.previousFrom === null || bounds.previousTo === null ? [] : selected.filter((row): row is DashboardTrade & { closedAt: string } =>
    row.status === 'closed' && row.closedAt !== null && parseTradeTimestamp(row.closedAt) >= bounds.previousFrom! && parseTradeTimestamp(row.closedAt) < bounds.previousTo!);
  const performance = calculateArchivePerformance(closed);
  const executed = current.filter(row => row.status === 'open' || row.status === 'closed');
  const date = (value: string) => new Date(parseTradeTimestamp(value) + utcOffsetMinutes * 60_000).toISOString().slice(0, 10);
  const outputCurrencies = currencies.filter(currency => accountCurrencies.includes(currency) || closed.some(row => row.currency === currency) || previous.some(row => row.currency === currency));
  const currencyResults = outputCurrencies.map((currency): DashboardCurrency => {
    const rows = closed.filter(row => row.currency === currency).sort((a, b) => parseTradeTimestamp(a.closedAt) - parseTradeTimestamp(b.closedAt) || a.id.localeCompare(b.id));
    const currencyPerformance = calculateArchivePerformance(rows);
    const totalPnlMinor = currencyPerformance.currencies[0]?.totalPnlMinor ?? 0;
    const previousPnlMinor = bounds.previousFrom === null ? null : sum(previous.filter(row => row.currency === currency).map(row => row.pnlMinor));
    const deltaMinor = previousPnlMinor === null ? null : sum([totalPnlMinor, -previousPnlMinor]);
    const days = new Map<string, number[]>(), months = new Map<string, number[]>(), weekdays = Array.from({ length: 7 }, () => [] as number[]);
    for (const row of rows) {
      const key = date(row.closedAt), month = key.slice(0, 7), weekday = (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;
      if (!days.has(key)) days.set(key, []);
      if (!months.has(month)) months.set(month, []);
      days.get(key)!.push(row.pnlMinor); months.get(month)!.push(row.pnlMinor); weekdays[weekday].push(row.pnlMinor);
    }
    let running = 0n;
    const curve = bounded([...days].map(([label, values]) => { running += BigInt(sum(values)); return { label, value: safeStatsNumber(running) / 100 }; }), 120);
    const strategyGroups = new Map<string | null, typeof rows>();
    const mistakeGroups = new Map<string, typeof rows>();
    for (const row of rows) {
      if (!strategyGroups.has(row.strategyId)) strategyGroups.set(row.strategyId, []);
      strategyGroups.get(row.strategyId)!.push(row);
      for (const id of new Set(row.mistakeIds)) {
        if (!mistakeGroups.has(id)) mistakeGroups.set(id, []);
        mistakeGroups.get(id)!.push(row);
      }
    }
    const strategies = [...strategyGroups].sort(([a, av], [b, bv]) => bv.length - av.length || (a ?? '').localeCompare(b ?? '')).slice(0, 8).map(([id, group]) => {
      const stats = calculateArchivePerformance(group);
      return { id, name: group[0]?.strategyName ?? null, tradeCount: stats.tradeCount, winRate: stats.winRate, avgR: stats.avgR, pnlMinor: stats.currencies[0]?.totalPnlMinor ?? 0 };
    });
    const mistakes = [...mistakeGroups].map(([id, tagged]) => {
      return { id, tradeCount: tagged.length, lossMinor: sum(tagged.filter(row => row.pnlMinor < 0).map(row => -row.pnlMinor)) };
    }).sort((a, b) => b.lossMinor - a.lossMinor || b.tradeCount - a.tradeCount || a.id.localeCompare(b.id)).slice(0, 8);
    const trends: DashboardCurrency['trends'] = { trades: [], winRate: [], profitFactor: [], avgR: [] };
    // At most 24 cumulative samples; no invented points or interpolation.
    for (const end of bounded(rows.map((_, index) => index + 1), 24)) {
      const stats = calculateStrategyStats(rows.slice(0, end).map(row => ({ ...row, status: 'closed', session: null })));
      trends.trades.push(end);
      if (stats.winRate !== null) trends.winRate.push(stats.winRate);
      if (stats.avgR !== null) trends.avgR.push(stats.avgR);
      const pf = stats.profitFactors[0]?.profitFactor;
      if (pf !== null && pf !== undefined) trends.profitFactor.push(pf);
    }
    return { currency, performance: currencyPerformance, totalPnlMinor, previousPnlMinor, deltaMinor,
      deltaPercent: deltaMinor === null || previousPnlMinor === null || previousPnlMinor === 0 ? null : deltaMinor / Math.abs(previousPnlMinor) * 100,
      curve, days: [...days].slice(-31).map(([label,values])=>({label,value:sum(values)/100})), weekdays: weekdays.map((values, index) => ({ label: String(index), value: sum(values) / 100 })),
      months: [...months].slice(-24).map(([label, values]) => ({ label, value: sum(values) / 100 })), strategies, mistakes, trends };
  });
  const plannedCount = executed.filter(row => row.isPlanned).length;
  const compliant = executed.filter(row => row.isPlanned && !row.complianceFlags.length).length;
  return { from: bounds.from === null ? null : new Date(bounds.from).toISOString(), to: new Date(now).toISOString(),
    previousFrom: bounds.previousFrom === null ? null : new Date(bounds.previousFrom).toISOString(), previousTo: bounds.previousTo === null ? null : new Date(bounds.previousTo).toISOString(),
    tradeCount: performance.tradeCount, wins: performance.wins, losses: performance.losses, breakeven: performance.breakeven, winRate: performance.winRate,
    executedCount: executed.length, plannedCount, unplannedCount: executed.length - plannedCount, complianceRate: executed.length ? compliant / executed.length * 100 : null,
    ruleBreakCount: executed.reduce((count, row) => count + row.requiredRulesMissed + row.complianceFlags.filter(flag => flag !== 'UNPLANNED_TRADE').length, 0),
    currencies: currencyResults, recent: current.sort((a, b) => parseTradeTimestamp(b.closedAt ?? b.openedAt) - parseTradeTimestamp(a.closedAt ?? a.openedAt) || a.id.localeCompare(b.id)).slice(0, 8) };
}
