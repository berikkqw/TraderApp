import { describe, expect, it } from 'vitest';
import { isQuoteStale, observedDailyChange, parseFredCsv, percentChange } from './marketQuotes';
import type { MarketQuote } from '../../shared/markets';

describe('market quote semantics', () => {
  it.each([[100,110,10],[100,90,-10],[-10,10,200],[100,100,0],[0,10,null],[NaN,2,null],[1,Infinity,null]])('change from %s to %s', (a,b,result) => expect(percentChange(a,b)).toBe(result));
  it('does not label a short observation window as a 24h return', () => {
    expect(observedDailyChange([{time: 86000,value: 100}], {time: 90000,value: 110})).toBeNull();
    expect(observedDailyChange([{time: 3600,value: 100}], {time: 90000,value: 110})).toBe(10);
    expect(observedDailyChange([{time: 3299,value: 100}], {time: 90000,value: 110})).toBeNull();
  });
  it('parses independent observation dates and missing series values', () => {
    const result = parseFredCsv('observation_date,OIL,FX\n2026-10-01,80,.\n2026-10-02,,1.2\n2026-10-05,-2,1.3', ['OIL','FX'],Date.parse('2026-10-20'));
    expect(result.OIL.map(p=>p.value)).toEqual([80,-2]); expect(result.FX.map(p=>p.value)).toEqual([1.2,1.3]);
  });
  it.each(['wrong,OIL\n2026-10-01,80','DATE,OIL\n2026-02-30,80','DATE,OIL\n2026-10-01,bad','DATE,OIL\n2026-10-02,80\n2026-10-01,81','DATE,OIL\n2026-10-01,80\n2026-10-01,81','DATE,OTHER\n2026-10-01,80'])('rejects malformed daily input', csv => expect(()=>parseFredCsv(csv,['OIL'],Date.parse('2026-10-20'))).toThrow('INVALID_RESPONSE'));
  it('marks errors and old intraday prices stale without mislabelling daily releases live', () => {
    const now = Date.parse('2026-10-20T12:00:00Z');
    const quote = {asOf: new Date(now-181000).toISOString(),historyKind:'hourly',error:null} as MarketQuote;
    expect(isQuoteStale(quote,now)).toBe(true);
    expect(isQuoteStale({...quote,asOf:new Date(now).toISOString()},now)).toBe(false);
    expect(isQuoteStale({...quote,asOf:new Date(now).toISOString(),error:'NETWORK_ERROR'},now)).toBe(true);
    expect(isQuoteStale({...quote,historyKind:'daily'},now)).toBe(false);
  });
});
