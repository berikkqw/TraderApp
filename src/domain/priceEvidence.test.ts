import { describe,it,expect } from 'vitest';
import { invertedGaps } from './priceEvidence';
import { createAnalyzerRegistry } from './analyzerRegistry';
import type { Candle } from './strategyAnalyzer';
const bars=(rows:number[][]):Candle[]=>rows.map(([open,high,low,close],i)=>({time:1700000000+i*300,open,high,low,close,volume:1}));
const data=bars([[102,104,100,101],[101,102,96,97],[97,98,95,96],[97,101,96,99],[99,104,98,103]]);
describe('observable price evidence',()=>{
  it('requires a later close through the far boundary, not a fill wick',()=>{
    expect(invertedGaps(data.slice(0,4),'smc',0,100)).toEqual([]);
    expect(invertedGaps(data,'smc',0,100)[0]).toMatchObject({kind:'ifvg_bullish',low:98,high:100,detectedIndex:4,active:true});
  });
  it('invalidates inversion after an opposing close and expires old gaps',()=>{
    const extended=[...data,{time:data[4].time+300,open:103,high:104,low:96,close:97,volume:1}];
    expect(invertedGaps(extended,'smc',0,100)[0]).toMatchObject({active:false});
    expect(invertedGaps(data,'smc',0,2)).toEqual([]);
  });
  it.each(['smc','ict'])('exposes IFVG through the %s registry without emitting an entry for inversion alone',id=>{
    const r=createAnalyzerRegistry().analyze(id,data,{requireKillzone:false});
    expect(r.overlays.some(o=>o.kind==='ifvg_bullish')).toBe(true);
    expect(r.signals.some(s=>s.kind.includes('ifvg'))).toBe(false);
  });
  it('does not produce duplicate identifiers when multiple gaps invert together',()=>{
    const d=bars([[110,112,109,110],[108,109,107,108],[105,106,104,105],[103,104,102,103],[101,102,100,101],[102,115,101,114]]);
    const r=createAnalyzerRegistry().analyze('smc',d,{requireKillzone:false});
    expect(new Set(r.overlays.map(o=>o.id)).size).toBe(r.overlays.length);
  });
});
