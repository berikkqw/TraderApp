export interface SignalCostInput {
  entry: number; stopLoss: number; takeProfit: number; direction: 'buy' | 'sell';
  entryFee: string; exitFee: string; slippage: string; funding: string;
}
/** Per-unit linear USD-M estimate; independent of size and leverage. Rates are
 * user assumptions, not an account-specific Binance fee schedule. */
export function estimateSignalCosts(i: SignalCostInput) {
  const rates = [i.entryFee, i.exitFee, i.slippage, i.funding];
  if (rates.some(v => !v.trim() || !Number.isFinite(Number(v)) || Number(v) < 0 || Number(v) >= 100)) return null;
  const [feeIn, feeOut, slip, funding] = rates.map(v => Number(v) / 100);
  const {entry, stopLoss, takeProfit} = i, buy = i.direction === 'buy';
  if (![entry, stopLoss, takeProfit].every(v => Number.isFinite(v) && v > 0)
    || (buy ? stopLoss >= entry || takeProfit <= entry : stopLoss <= entry || takeProfit >= entry)) return null;
  const targetFill = takeProfit + (buy ? -1 : 1) * entry * slip;
  const stopFill = stopLoss + (buy ? -1 : 1) * entry * slip;
  if (targetFill <= 0 || stopFill <= 0) return null;
  const targetFees = entry * feeIn + targetFill * feeOut;
  const grossProfit = Math.abs(takeProfit - entry);
  const profit = (buy ? targetFill - entry : entry - targetFill) - targetFees - entry * funding;
  const loss = Math.abs(stopFill - entry) + entry * feeIn + stopFill * feeOut + entry * funding;
  return {rr: profit / loss, profitPercent: profit / entry * 100,
    costSharePercent: (grossProfit - profit) / grossProfit * 100};
}
