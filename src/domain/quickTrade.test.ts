import { describe, it, expect } from 'vitest';
import type { Instrument } from '../../shared/instruments';
import { quickTradeSize } from './quickTrade';
const instrument = { symbol:'EURUSD', assetClass:'forex', quoteCurrency:'USD', contractSize:100000, minLot:0.01, lotStep:0.01, specificationStatus:'reference' } as Instrument;
const input = { instrument, currency:'USD', entry:1.1, stop:1.099, side:'buy' as const, balanceMinor:500000, riskPercent:1 };
describe('automatic journal lot sizing', () => {
  it('sizes $5000 at 1% risk and 1:100 margin', () => { expect(quickTradeSize(input)).toEqual({lots:0.5,riskMinor:5000,marginMinor:55000,commissionMinor:0}); });
  it('rounds down and leaves headroom below remaining prop loss', () => { const r=quickTradeSize({...input,dailyRemainingMinor:2500})!; expect(r.lots).toBe(0.24); expect(r.riskMinor).toBeLessThan(2500); });
  it('caps by available margin for a very tight stop', () => { const r=quickTradeSize({...input,stop:1.09999})!; expect(r.lots).toBe(4.54); expect(r.marginMinor).toBeLessThanOrEqual(500000); });
  it('handles sell and USD base conversion at stop', () => { const r=quickTradeSize({...input,instrument:{...instrument,symbol:'USDJPY',quoteCurrency:'JPY'},entry:150,stop:151,side:'sell'})!; expect(r.lots).toBe(0.07); expect(r.riskMinor).toBeLessThanOrEqual(5000); expect(r.marginMinor).toBe(7000); });
  it.each([{stop:1.1},{stop:1.101},{entry:NaN},{dailyRemainingMinor:0},{overallRemainingMinor:-5},{balanceMinor:0},{riskPercent:0}])('blocks invalid or exhausted budgets %j',change=>expect(quickTradeSize({...input,...change})).toBeNull());
  it('includes commission per lot in the risk, so the lot gets smaller', () => { const r=quickTradeSize({...input,commissionPerLotMinor:700})!; expect(r.lots).toBe(0.46); expect(r.commissionMinor).toBe(322); expect(r.riskMinor).toBeLessThanOrEqual(5000); });
  it('does not round a below-minimum lot up',()=>expect(quickTradeSize({...input,balanceMinor:20})).toBeNull());
  it('rejects missing specifications and unknown currency conversions',()=>{expect(quickTradeSize({...input,instrument:{...instrument,contractSize:null}})).toBeNull();expect(quickTradeSize({...input,instrument:{...instrument,symbol:'EURJPY',quoteCurrency:'JPY'}})).toBeNull();});
});
