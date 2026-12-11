import { describe, expect, it } from 'vitest';
import { defaultPropRules, propDay, propMetrics, validatePropRules } from './propAccounts';
import type { PropTrade } from '../../shared/propAccounts';
const rules={...defaultPropRules,company:'Example'};
const cycle={startedAt:'2026-01-01T00:00:00.000Z',openingBalanceMinor:500000};
const now='2026-01-15T00:00:00.000Z';
const trade=(pnlMinor:number,closedAt='2026-01-02T10:00:00.000Z'):PropTrade=>({pnlMinor,openedAt:closedAt,closedAt,status:'closed',floatingMinor:null});
describe('prop account conditions and payout calculation',()=>{
  it('splits $1000 profit as $800/$200, leaving $5000',()=>{
    const m=propMetrics(rules,cycle,[trade(100000)],[],now);
    expect(m).toMatchObject({balanceMinor:600000,cycleProfitMinor:100000,distributableMinor:100000,traderMinor:80000,companyMinor:20000,payoutEligible:true});
    expect(m.balanceMinor-m.distributableMinor).toBe(500000);
  });
  it('requires 14 days and handles exact payout boundary',()=>{
    expect(propMetrics(rules,cycle,[trade(10000)],[],'2026-01-14T23:59:59.999Z').payoutEligible).toBe(false);
    expect(propMetrics(rules,cycle,[trade(10000)],[],now).payoutEligible).toBe(true);
  });
  it('does not count deposits as profit or distribute money below initial capital',()=>{
    expect(propMetrics(rules,cycle,[],[{at:now,amountMinor:100000}],now).distributableMinor).toBe(0);
    const m=propMetrics(rules,cycle,[trade(10000)],[{at:now,amountMinor:-15000}],now);
    expect(m.balanceMinor).toBe(495000);expect(m.distributableMinor).toBe(0);
  });
  it('does not enlarge the start-of-day allowance with a same-day deposit',()=>{
    const m=propMetrics({...rules,dailyBasis:'dayStart'},cycle,[trade(-26000,'2026-01-02T10:00:00.000Z')],[{at:'2026-01-02T09:00:00.000Z',amountMinor:100000}],'2026-01-02T11:00:00.000Z');
    expect(m.dailyRemainingMinor).toBe(-1000);expect(m.warnings).toContain('historicalBreach');
  });
  it('includes open net P&L in limits but never pays it out',()=>{
    const m=propMetrics(rules,cycle,[{...trade(0),status:'open',closedAt:null,floatingMinor:-26000}],[],now);
    expect(m).toMatchObject({balanceMinor:500000,equityMinor:474000,dailyRemainingMinor:-1000,payoutEligible:false});
    expect(m.warnings).toContain('dailyBreached');
  });
  it('retains a recorded breach even after balance recovers',()=>{
    const m=propMetrics(rules,cycle,[trade(-25000),trade(125000,'2026-01-03T10:00:00.000Z')],[],now);
    expect(m.warnings).toContain('historicalBreach');expect(m.payoutEligible).toBe(false);
  });
  it('uses closing balance high-water mark for trailing drawdown',()=>{
    const m=propMetrics({...rules,drawdownMode:'trailing'},cycle,[trade(100000),trade(-20000,'2026-01-03T10:00:00.000Z')],[],now);
    expect(m.overallRemainingMinor).toBe(30000);
    expect(propMetrics(rules,cycle,[trade(100000),trade(-20000,'2026-01-03T10:00:00.000Z')],[],now).overallRemainingMinor).toBe(130000);
  });
  it('checks loss against previous peak before a new high and treats exact limit as breach',()=>{
    const m=propMetrics({...rules,drawdownMode:'trailing',dailyLossPercent:100},cycle,[trade(100000),trade(-50000,'2026-01-03T10:00:00.000Z'),trade(60000,'2026-01-04T10:00:00.000Z')],[],now);
    expect(m.warnings).toContain('historicalBreach');
  });
  it('handles broker day boundary rather than local calendar day',()=>{
    const r={...rules,utcOffsetMinutes:120,resetHour:2};
    expect(propDay('2026-01-01T23:59:00Z',r)).toBe('2026-01-01');
    expect(propDay('2026-01-02T00:00:00Z',r)).toBe('2026-01-02');
    expect(propMetrics(r,cycle,[trade(-10000,'2026-01-14T23:59:00.000Z')],[],now).dailyRemainingMinor).toBe(25000);
  });
  it('day-start basis follows preceding balance and counts unique trading days',()=>{
    const m=propMetrics({...rules,dailyBasis:'dayStart',minTradingDays:3},cycle,[trade(100000),trade(10000,now),trade(10000,now)],[],now);
    expect(m.dailyRemainingMinor).toBe(50000);expect(m.tradingDays).toBe(2);expect(m.payoutEligible).toBe(false);
  });
  it('does not import last period profit and ignores future closes',()=>{
    const m=propMetrics(rules,{...cycle,startedAt:now},[trade(100000),trade(90000,'2026-01-16T00:00:00.000Z')],[],now);
    expect(m.cycleProfitMinor).toBe(0);expect(m.distributableMinor).toBe(0);
  });
  it('rounds share down and preserves every cent',()=>{
    const m=propMetrics({...rules,traderSharePercent:80},cycle,[trade(101)],[],now);
    expect(m.traderMinor).toBe(80);expect(m.companyMinor).toBe(21);
  });
  it('profit target and unknown open valuations cannot authorize payout',()=>{
    expect(propMetrics({...rules,profitTargetPercent:10},cycle,[trade(10000)],[],now).payoutEligible).toBe(false);
    const m=propMetrics(rules,cycle,[trade(10000),{...trade(0),status:'open',closedAt:null}],[],now);
    expect(m.warnings).toContain('unknownEquity');expect(m.payoutEligible).toBe(false);
  });
  it('validates strict finite conditions',()=>{
    expect(validatePropRules(rules)).toEqual(rules);
    for(const patch of [{traderSharePercent:101},{dailyLossPercent:0},{maxRiskPercent:NaN},{payoutDays:0},{minTradingDays:1.5},{resetHour:24},{company:''},{initialCapitalMinor:0},{drawdownMode:'equity'},{extra:1}]) expect(()=>validatePropRules({...rules,...patch})).toThrow('VALIDATION_ERROR');
  });
});
