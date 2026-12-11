import { currencies, type AccountCurrency } from '../../shared/accounts.js';
import {
  tradeSessions,
  type CurrencyProfitFactor,
  type StatsTrade,
  type StrategyStats,
  type TradeSession,
} from '../../shared/strategies.js';

const maximumSafe = BigInt(Number.MAX_SAFE_INTEGER);

function safeInteger(value: number): bigint {
  if (!Number.isSafeInteger(value)) throw new Error('VALIDATION_ERROR');
  return BigInt(value);
}

function safeNumber(value: bigint): number {
  if (value > maximumSafe || value < -maximumSafe) throw new Error('STATS_OVERFLOW');
  return Number(value);
}

interface CurrencyTotals {
  tradeCount: number;
  grossProfit: bigint;
  grossLoss: bigint;
}

interface SessionTotals {
  session: TradeSession;
  wins: number;
  tradeCount: number;
}

/** Calculate performance for the supplied strategy's trades, using historical data only. */
export function calculateStrategyStats(trades: readonly StatsTrade[]): StrategyStats {
  if (!Array.isArray(trades)) throw new Error('VALIDATION_ERROR');

  const byCurrency = new Map<AccountCurrency, CurrencyTotals>();
  const bySession = new Map<TradeSession, SessionTotals>();
  let tradeCount = 0;
  let openTradeCount = 0;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let missingSessionCount = 0;
  let rSampleCount = 0;
  let rSum = 0;
  let rCorrection = 0;

  for (const trade of trades) {
    if (
      !trade || typeof trade !== 'object'
      || (trade.status !== 'open' && trade.status !== 'closed')
      || !currencies.includes(trade.currency)
      || (trade.session !== null && !tradeSessions.includes(trade.session))
      || (trade.initialRiskMinor !== null
        && (!Number.isSafeInteger(trade.initialRiskMinor) || trade.initialRiskMinor <= 0))
    ) throw new Error('VALIDATION_ERROR');

    const pnl = safeInteger(trade.pnlMinor);
    if (trade.status === 'open') {
      openTradeCount += 1;
      continue;
    }

    tradeCount += 1;
    if (pnl > 0n) wins += 1;
    else if (pnl < 0n) losses += 1;
    else breakeven += 1;

    const currency = byCurrency.get(trade.currency)
      ?? { tradeCount: 0, grossProfit: 0n, grossLoss: 0n };
    currency.tradeCount += 1;
    if (pnl > 0n) currency.grossProfit += pnl;
    else currency.grossLoss -= pnl;
    byCurrency.set(trade.currency, currency);

    if (trade.initialRiskMinor !== null) {
      const r = trade.pnlMinor / trade.initialRiskMinor;
      // Compensated summation preserves small R values between large gains and losses.
      const next = rSum + r;
      rCorrection += Math.abs(rSum) >= Math.abs(r)
        ? (rSum - next) + r
        : (r - next) + rSum;
      rSum = next;
      rSampleCount += 1;
    }

    if (trade.session === null) {
      missingSessionCount += 1;
    } else {
      const session = bySession.get(trade.session)
        ?? { session: trade.session, wins: 0, tradeCount: 0 };
      session.tradeCount += 1;
      if (pnl > 0n) session.wins += 1;
      bySession.set(trade.session, session);
    }
  }

  const profitFactors: CurrencyProfitFactor[] = [];
  for (const currency of currencies) {
    const totals = byCurrency.get(currency);
    if (!totals) continue;
    const grossProfitMinor = safeNumber(totals.grossProfit);
    const grossLossMinor = safeNumber(totals.grossLoss);
    profitFactors.push({
      currency,
      tradeCount: totals.tradeCount,
      grossProfitMinor,
      grossLossMinor,
      profitFactor: grossLossMinor > 0 ? grossProfitMinor / grossLossMinor : null,
      state: grossLossMinor > 0 ? 'finite' : grossProfitMinor > 0 ? 'noLosses' : 'noMovement',
    });
  }

  let best: SessionTotals | null = null;
  for (const session of tradeSessions) {
    const candidate = bySession.get(session);
    if (!candidate) continue;
    // Compare fractions exactly. Iteration order settles equally sized ties.
    const comparison = best === null ? 1n
      : BigInt(candidate.wins) * BigInt(best.tradeCount)
        - BigInt(best.wins) * BigInt(candidate.tradeCount);
    if (comparison > 0n || (comparison === 0n && best !== null && candidate.tradeCount > best.tradeCount)) {
      best = candidate;
    }
  }

  const avgR = rSampleCount > 0 ? (rSum + rCorrection) / rSampleCount : null;
  if (avgR !== null && !Number.isFinite(avgR)) throw new Error('STATS_OVERFLOW');

  return {
    tradeCount,
    openTradeCount,
    wins,
    losses,
    breakeven,
    winRate: tradeCount > 0 ? wins / tradeCount * 100 : null,
    avgR,
    rSampleCount,
    profitFactors,
    bestSession: best === null ? null : {
      session: best.session,
      winRate: best.wins / best.tradeCount * 100,
      tradeCount: best.tradeCount,
    },
    missingSessionCount,
  };
}
