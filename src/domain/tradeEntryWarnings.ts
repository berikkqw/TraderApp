export type EntryWarning = 'NO_STRATEGY' | 'NO_STOP' | 'WRONG_STOP' | 'RISK_LIMIT' | 'NO_BALANCE';
export function tradeEntryWarnings(input: { strategyId: string | null; stopLoss: number | null; entry: number; side: 'buy'|'sell'; riskMinor: number | null; balanceMinor: number; maxRiskPercent: number }): EntryWarning[] {
  const warnings: EntryWarning[]=[];
  if (!input.strategyId) warnings.push('NO_STRATEGY');
  if (input.stopLoss === null) warnings.push('NO_STOP');
  else if (!Number.isFinite(input.stopLoss) || input.stopLoss <= 0 || (input.side==='buy' ? input.stopLoss >= input.entry : input.stopLoss <= input.entry)) warnings.push('WRONG_STOP');
  if(input.balanceMinor<=0) warnings.push('NO_BALANCE');
  else if(input.riskMinor!==null && input.riskMinor / input.balanceMinor * 100 > input.maxRiskPercent) warnings.push('RISK_LIMIT');
  return warnings;
}
export function signedPips(entry:number, price:number, pipSize:number, side:'buy'|'sell'):number|null {
  if (![entry,price,pipSize].every(Number.isFinite)||pipSize<=0)return null;
  return (price-entry)*(side==='buy'?1:-1)/pipSize;
}
