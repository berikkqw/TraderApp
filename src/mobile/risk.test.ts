import {describe,it,expect} from 'vitest';
import {calculateRisk, type RiskInput} from './risk';
const base:RiskInput={balance:20,risk:1,entry:100,stop:99,target:104,leverage:3,fee:.05,slippage:.02,side:'buy'};
describe('mobile sizing',()=>{
 it('caps loss including both commissions and slippage',()=>{const r=calculateRisk(base)!;expect(r.loss).toBeCloseTo(.2);expect(r.rr).toBeLessThan(4);expect(r.profit).toBeGreaterThan(0);});
 it('caps margin with entry costs',()=>{const r=calculateRisk({...base,risk:100,stop:99.999})!;expect(r.margin+r.notional*.0007).toBeLessThanOrEqual(20.0000001);});
 it('rejects wrong direction and invalid input',()=>{expect(calculateRisk({...base,side:'sell'})).toBeNull();expect(calculateRisk({...base,balance:NaN})).toBeNull();expect(calculateRisk({...base,fee:-1})).toBeNull();});
 it('accounts for short profits and unprofitable targets',()=>{expect(calculateRisk({...base,side:'sell',stop:101,target:96})!.profit).toBeGreaterThan(0);expect(calculateRisk({...base,target:100.01})!.profit).toBeLessThan(0);});
});
