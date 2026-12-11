import { describe, expect, it } from 'vitest';
import { ict2Analyzer } from './ict2';
import { createAnalyzerRegistry } from '../analyzerRegistry';
import type { Candle } from '../strategyAnalyzer';
import { defaultSessionSettings } from '../../../shared/archive';
const candles=(rows:number[][],step=300):Candle[]=>rows.map(([open,high,low,close],i)=>({time:1700000000+i*step,open,high,low,close,volume:10}));
const base=Array.from({length:8},(_,i)=>i%2?[101,102,98,100]:[100,102,98,101]);
const rows=[...base,[100,101,97,99],[99,106,98,105],[100,104,99,103]];
describe('ICT 2 causal model',()=>{
  it.each([300,900,3600,14400])('confirms compression, sweep, displacement and later retest at %is',step=>{
    const result=createAnalyzerRegistry().analyze('ict2',candles(rows,step),{requireKillzone:false});
    expect(result.signals).toHaveLength(1);
    expect(result.signals[0]).toMatchObject({kind:'po3_retest',direction:'buy',entry:103,stopLoss:97,takeProfit:115});
    expect(result.overlays.map(o=>o.kind)).toEqual(expect.arrayContaining(['po3_accumulation','po3_manipulation','po3_distribution','order_block_bullish']));
  });
  it('does not signal before a separate retest bar',()=>{
    for(let n=0;n<rows.length;n++)expect(ict2Analyzer.analyze(candles(rows).slice(0,n),{requireKillzone:false}).signals).toEqual([]);
  });
  it('mirrors bearish entries',()=>{
    const mirrored=rows.map(([o,h,l,c])=>[300-o,300-l,300-h,300-c]);
    expect(ict2Analyzer.analyze(candles(mirrored),{requireKillzone:false}).signals[0]).toMatchObject({direction:'sell',entry:197,stopLoss:203,takeProfit:185});
  });
  it('rejects double-sided sweeps and invalidation before entry',()=>{
    const both=[...base,[100,103,97,99],...rows.slice(9)];
    expect(ict2Analyzer.analyze(candles(both),{requireKillzone:false}).signals).toEqual([]);
    expect(ict2Analyzer.analyze(candles([...rows.slice(0,10),[100,104,96,103]]),{requireKillzone:false}).signals).toEqual([]);
  });
  it('requires a close, not a wick, for IFVG and never uses gap creation as entry',()=>{
    const data=candles([[102,104,100,101],[101,102,96,97],[97,98,95,96],[97,101,96,99],[99,104,98,103]]);
    expect(ict2Analyzer.analyze(data.slice(0,4),{requireKillzone:false}).overlays.some(o=>o.kind==='ifvg_bullish')).toBe(false);
    const result=createAnalyzerRegistry().analyze('ict2',data,{requireKillzone:false});
    expect(result.overlays.some(o=>o.kind==='ifvg_bullish'&&o.detectedIndex===4)).toBe(true);
    expect(result.signals).toEqual([]);
  });
  it('is deterministic and keeps supplied candles unchanged',()=>{
    const data=candles(rows),original=JSON.stringify(data);
    expect(ict2Analyzer.analyze(data,{requireKillzone:false})).toEqual(ict2Analyzer.analyze(data,{requireKillzone:false}));
    expect(JSON.stringify(data)).toBe(original);
  });
  it('blocks an otherwise valid retest outside enabled killzones',()=>{
    const sessions={...defaultSessionSettings,asia:{...defaultSessionSettings.asia,enabled:false},london:{...defaultSessionSettings.london,enabled:false},newYork:{...defaultSessionSettings.newYork,enabled:false}};
    expect(ict2Analyzer.analyze(candles(rows),{sessions}).signals).toEqual([]);
  });
});

