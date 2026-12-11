import { describe, expect, it } from 'vitest';
import { estimateSignalCosts } from './signalCosts';
import { calculateFuturesRisk } from './futuresRisk';
const rates = {entryFee:'0.05',exitFee:'0.05',slippage:'0',funding:'0'};
describe('signal cost estimate', () => {
  it('shows that the reported XRP sell is below 1:1 net despite 1:2 gross', () => {
    const result = estimateSignalCosts({...rates,entry:1.285,stopLoss:1.287,takeProfit:1.281,direction:'sell'})!;
    expect(result.rr).toBeCloseTo(0.8268411442,5);
    expect(result.costSharePercent).toBeCloseTo(32.075,5);
  });
  it.each(['buy','sell'] as const)('matches the sizing calculator including costs for %s', direction => {
    const levels = {entry:100,stopLoss:direction==='buy'?99:101,takeProfit:direction==='buy'?102:98,direction};
    const costs = {...rates,slippage:'0.05',funding:'0.01'};
    const result = estimateSignalCosts({...levels,...costs})!;
    const sized = calculateFuturesRisk({...costs,direction,entry:'100',stopLoss:String(levels.stopLoss),takeProfit:String(levels.takeProfit),
      deposit:'20',riskPercent:'1',leverage:'20',available:'',quantityStep:'0.001',minQuantity:'',minNotional:''});
    expect(sized.ok).toBe(true);
    if(sized.ok) expect(result.rr).toBeCloseTo(sized.value.rr,10);
  });
  it('shows a negative net target when costs exceed the move', () => {
    const result = estimateSignalCosts({...rates,entry:100,stopLoss:99.98,takeProfit:100.04,direction:'buy'})!;
    expect(result.rr).toBeLessThan(0);expect(result.costSharePercent).toBeGreaterThan(100);
  });
  it('does not present invalid fee assumptions as zero cost', () => {
    expect(estimateSignalCosts({...rates,entryFee:'',entry:100,stopLoss:99,takeProfit:102,direction:'buy'})).toBeNull();
  });
});
