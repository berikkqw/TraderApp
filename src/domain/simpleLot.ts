/** Simple USD-account position sizing. USD-base pairs convert quote P&L at the entry price. */
export function lotSize(input: { balance: number; risk: number; entry: number; stop: number; contract: number; quoteIsUsd: boolean; commission: number }) {
  const { balance, risk, entry, stop, contract, quoteIsUsd, commission } = input;
  if (![balance, risk, entry, stop, contract, commission].every(Number.isFinite) || balance <= 0 || risk <= 0 || risk > 100 || entry <= 0 || stop <= 0 || entry === stop || contract <= 0 || commission < 0) return null;
  const riskMoney = balance * risk / 100, distance = Math.abs(entry - stop);
  const perLot = distance * contract / (quoteIsUsd ? 1 : entry) + commission;
  const lots = Math.floor(riskMoney / perLot / 0.01 + 1e-9) * 0.01;
  return { lots: Number(lots.toFixed(2)), riskMoney, actualRisk: Math.min(riskMoney, lots * perLot), distance };
}
