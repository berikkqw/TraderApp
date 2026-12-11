import type { Instrument } from '../../shared/instruments';

/** Closed-trade journal sizing, using recorded account limits, not broker execution. */
export function quickTradeSize(input: { instrument: Instrument; currency: string; entry: number; stop: number; side: 'buy' | 'sell'; balanceMinor: number; riskPercent: number; dailyRemainingMinor?: number; overallRemainingMinor?: number; reservedMarginMinor?: number; commissionPerLotMinor?: number }) {
  const { instrument: i, entry, stop } = input;
  if (![entry, stop, input.balanceMinor, input.riskPercent].every(Number.isFinite) || entry <= 0 || stop <= 0 || input.balanceMinor <= 0 || input.riskPercent <= 0 || input.riskPercent > 100) return null;
  if (input.side === 'buy' ? stop >= entry : stop <= entry) return null;
  if (!i.contractSize || !i.minLot || !i.lotStep || i.specificationStatus === 'unavailable') return null;
  const quote = i.quoteCurrency === input.currency;
  const base = i.assetClass === 'forex' && i.symbol.startsWith(input.currency);
  if (!quote && !base) return null; // Never invent a cross-currency conversion.
  const riskBudget = Math.min(input.balanceMinor * input.riskPercent / 100,
    input.dailyRemainingMinor == null ? Infinity : input.dailyRemainingMinor - 1,
    input.overallRemainingMinor == null ? Infinity : input.overallRemainingMinor - 1) / 100;
  const available = (input.balanceMinor - (input.reservedMarginMinor ?? 0)) / 100;
  const commissionPerLot = Math.max(0, Number.isFinite(input.commissionPerLotMinor) ? input.commissionPerLotMinor! : 0) / 100;
  // Commission is a certain cost: it is part of the loss if the stop is hit, so the lot is sized with it.
  const riskPerLot = Math.abs(entry - stop) * i.contractSize / (quote ? 1 : stop) + commissionPerLot;
  const marginPerLot = i.contractSize * (quote ? entry : 1) / 100;
  const raw = Math.min(riskBudget / riskPerLot, available / marginPerLot);
  const lots = Number((Math.floor((raw + 1e-10) / i.lotStep) * i.lotStep).toFixed(8));
  if (!Number.isFinite(lots) || lots < i.minLot || lots <= 0) return null;
  if (lots * riskPerLot > riskBudget + 1e-8 || lots * marginPerLot > available + 1e-8) return null;
  return { lots, riskMinor: Math.round(lots * riskPerLot * 100), marginMinor: Math.round(lots * marginPerLot * 100), commissionMinor: Math.round(lots * commissionPerLot * 100) };
}
