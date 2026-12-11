import { describe, expect, it } from 'vitest';
import { calculateFuturesRisk, type FuturesRiskInput } from './futuresRisk';
const base:FuturesRiskInput={deposit:'20',riskPercent:'1',leverage:'20',available:'',entry:'100',stopLoss:'99.5',takeProfit:'101.3',direction:'buy',entryFee:'0.05',exitFee:'0.05',slippage:'0',funding:'0',quantityStep:'0.01',minQuantity:'0.01',minNotional:'5'};
function calc(overrides:Partial<FuturesRiskInput>={}){const r=calculateFuturesRisk({...base,...overrides});if(!r.ok)throw new Error(r.error);return r.value;}
describe('linear USDT futures risk sizing',()=>{
  it('includes entry and actual exit notional fees in the risk budget and net target',()=>{
    const r=calc();expect(r.quantity).toBe(.33);expect(r.notional).toBe(33);expect(r.margin).toBe(1.65);
    expect(r.loss).toBeCloseTo(.1979175,10);expect(r.profit).toBeCloseTo(.3957855,10);
    expect(r.stopFees).toBeCloseTo(.0329175,10);expect(r.targetFees).toBeCloseTo(.0332145,10);
    expect(r.rr).toBeCloseTo(r.profit/r.loss,10);expect(r.filtersKnown).toBe(true);
  });
  it('uses short direction and a larger stop exit notional',()=>{
    const r=calc({direction:'sell',stopLoss:'100.5',takeProfit:'98.7'});
    expect(r.quantity).toBe(.33);expect(r.loss).toBeCloseTo(.1980825,10);expect(r.profit).toBeCloseTo(.3962145,10);
  });
  it('changing leverage does not multiply P&L at the same quantity',()=>{
    const a=calc(),b=calc({leverage:'5'});expect(a.quantity).toBe(b.quantity);expect(a.profit).toBe(b.profit);expect(b.margin).toBe(a.margin*4);
  });
  it('flags a stop beyond initial margin without claiming a liquidation price',()=>{
    expect(calc().stopBeyondMargin).toBe(false);
    expect(calc({stopLoss:'90',quantityStep:'.001',minNotional:'0'}).stopBeyondMargin).toBe(true);
    expect(calculateFuturesRisk({...base,leverage:'20.5'}).ok).toBe(false);
  });
  it('caps quantity to free margin including opening fee and funding reserve',()=>{
    const r=calc({available:'0.52',funding:'0.1'});expect(r.marginLimited).toBe(true);expect(r.quantity).toBe(.1);
    expect(r.margin+r.notional*.0005+r.fundingCost).toBeLessThanOrEqual(.52);
  });
  it('reduces size for adverse slippage and funding rather than adding these beyond the budget',()=>{
    const r=calc({slippage:'0.05',funding:'0.1'});expect(r.quantity).toBeLessThan(calc().quantity);expect(r.loss).toBeLessThanOrEqual(.2);expect(r.fundingCost).toBeGreaterThan(0);
  });
  it('never rounds up to meet an exchange minimum',()=>{
    for(const overrides of [{minQuantity:'.34'},{minNotional:'34'},{quantityStep:'1'}])expect(calculateFuturesRisk({...base,...overrides})).toEqual({ok:false,error:'MINIMUM'});
  });
  it('validates direction, nonfinite/empty inputs, zero distance and leverage',()=>{
    for(const overrides of [{deposit:''},{deposit:'Infinity'},{riskPercent:'0'},{leverage:'126'},{exitFee:'-1'},{quantityStep:'0'},{available:'0'}])expect(calculateFuturesRisk({...base,...overrides}).ok).toBe(false);
    for(const overrides of [{stopLoss:'100'},{stopLoss:'101'},{takeProfit:'99'},{direction:'sell' as const}])expect(calculateFuturesRisk({...base,...overrides})).toEqual({ok:false,error:'LEVELS'});
  });
  it('displays a losing target when fees exceed the target move',()=>{expect(calc({takeProfit:'100.01'}).profit).toBeLessThan(0);});
  it('handles tiny coin prices with exact downward steps and flags unverified filters',()=>{
    const r=calc({entry:'0.00001',stopLoss:'0.00000995',takeProfit:'0.00001013',quantityStep:'',minQuantity:'',minNotional:''});
    expect(r.loss).toBeLessThanOrEqual(.2);expect(r.quantity).toBeGreaterThan(1e6);expect(r.filtersKnown).toBe(false);
  });
  it('preserves risk budget across long/short prices, fees and quantity steps',()=>{
    for(const direction of ['buy','sell'] as const)for(const entry of [0.001,1,100,60000])for(const slip of ['0','0.05','0.2']){
      const r=calc({direction,entry:String(entry),stopLoss:String(entry*(direction==='buy'?.995:1.005)),takeProfit:String(entry*(direction==='buy'?1.013:.987)),slippage:slip,quantityStep:'0.00000001',minQuantity:'0',minNotional:'0'});
      expect(r.loss).toBeLessThanOrEqual(.2);expect(r.margin+r.notional*.0005+r.fundingCost).toBeLessThanOrEqual(20);
    }
  });
});
