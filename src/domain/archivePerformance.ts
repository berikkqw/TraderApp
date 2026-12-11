import { currencies } from '../../shared/accounts.js';
import type { AnalyticsTrade, ArchivePerformance, WinRateGroup } from '../../shared/archive.js';
import { calculateStrategyStats } from './stats.js';
import { parseTradeTimestamp } from './tradeSessions.js';

export function safeStatsNumber(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) throw new Error('STATS_OVERFLOW');
  return Number(value);
}

/** Analytics input contains distinct, already-filtered closed trades. */
export function validateAnalyticsTrades(trades: readonly AnalyticsTrade[]): void {
  if (!Array.isArray(trades)) throw new Error('VALIDATION_ERROR');
  const seen = new Set<string>();
  const identifier = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
  for (const trade of trades) {
    if (!trade || typeof trade !== 'object' || !identifier(trade.id) || !identifier(trade.accountId) || seen.has(trade.id)
      || !currencies.includes(trade.currency) || !Number.isSafeInteger(trade.pnlMinor)
      || (trade.initialRiskMinor !== null && (!Number.isSafeInteger(trade.initialRiskMinor) || trade.initialRiskMinor <= 0))
      || !Array.isArray(trade.mistakeIds)) throw new Error('VALIDATION_ERROR');
    // Iterate values so sparse arrays cannot silently introduce an undefined tag.
    for (const id of trade.mistakeIds) if (!identifier(id)) throw new Error('VALIDATION_ERROR');
    parseTradeTimestamp(trade.closedAt);
    seen.add(trade.id);
  }
}

export function winRateGroup(trades: readonly Pick<AnalyticsTrade, 'pnlMinor'>[]): WinRateGroup {
  const wins = trades.filter(trade => trade.pnlMinor > 0).length;
  const losses = trades.filter(trade => trade.pnlMinor < 0).length;
  return { tradeCount: trades.length, wins, losses, breakeven: trades.length - wins - losses, winRate: trades.length ? wins / trades.length * 100 : null };
}

/** Realized closed-trade P&L from zero; cash flows and other currencies never enter drawdown. */
export function calculateArchivePerformance(trades: readonly AnalyticsTrade[]): ArchivePerformance {
  validateAnalyticsTrades(trades);
  const stats = calculateStrategyStats(trades.map(trade => ({ ...trade, status: 'closed', session: null })));
  const curves = new Map<string, { pnl: bigint; peak: bigint; drawdown: bigint }>();
  const ordered = [...trades].sort((a, b) => parseTradeTimestamp(a.closedAt) - parseTradeTimestamp(b.closedAt)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const trade of ordered) {
    const curve = curves.get(trade.currency) ?? { pnl: 0n, peak: 0n, drawdown: 0n };
    curve.pnl += BigInt(trade.pnlMinor);
    safeStatsNumber(curve.pnl);
    if (curve.pnl > curve.peak) curve.peak = curve.pnl;
    if (curve.peak - curve.pnl > curve.drawdown) curve.drawdown = curve.peak - curve.pnl;
    curves.set(trade.currency, curve);
  }
  return {
    tradeCount: stats.tradeCount, wins: stats.wins, losses: stats.losses, breakeven: stats.breakeven,
    winRate: stats.winRate, avgR: stats.avgR, rSampleCount: stats.rSampleCount,
    currencies: stats.profitFactors.map(row => ({
      currency: row.currency, tradeCount: row.tradeCount, totalPnlMinor: safeStatsNumber(curves.get(row.currency)!.pnl),
      grossProfitMinor: row.grossProfitMinor, grossLossMinor: row.grossLossMinor,
      profitFactor: row.profitFactor, profitFactorState: row.state,
      maxDrawdownMinor: safeStatsNumber(curves.get(row.currency)!.drawdown),
    })),
  };
}
