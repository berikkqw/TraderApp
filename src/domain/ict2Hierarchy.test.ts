import { describe, expect, it } from 'vitest';
import { Ict2HierarchyTracker, ict2HierarchyGate } from './ict2Hierarchy';
import type { StrategyAnalysisResult } from '../../shared/analysisEngine';
import type { Candle } from '../../shared/charts';
import { isConfirmedEntry } from './confirmedEntry';

function row(asOf:number, direction:'bullish'|'bearish'|'neutral'='bullish'):StrategyAnalysisResult {
  return {strategyId:'ict2',analyzerId:'ict2',error:null,cacheHit:false,stats:null,overallStats:null,estimate:null,selectedSignal:null,
    currentAnalysis:{asOf,direction,score:60,signals:[],overlays:[
      {id:'k',type:'marker',kind:'killzone_london',label:'London',time:asOf,price:100,direction,detectedAt:asOf,detectedIndex:0},
      {id:'z',type:'zone',kind:direction==='bearish'?'order_block_bearish':'order_block_bullish',label:'OB',low:96,high:100,active:true,fromTime:0,toTime:asOf,detectedAt:0,detectedIndex:0},
    ]}};
}
const window={enabled:true,startMinute:0,endMinute:1439};
const sessions={utcOffsetMinutes:0,asia:window,london:window,newYork:window};
const prices=[[102,105,99,102],[103,106,100,103],[105,110,101,105],[102,107,99,102],[100,106,95,100],[103,108,98,103],[104,107,99,104],[103,106,100,103],[102,105,99,102],[100,104,94,100],[101,112,100,110]];
const bars:Candle[]=prices.map(([open,high,low,close],i)=>({time:14400+i*300,open,high,low,close,volume:1}));
describe('ICT 2 fixed H4/H1 → M15 → M5',()=>{
  it('confirms the mirrored SELL sequence',()=>{
    const tracker=new Ict2HierarchyTracker();
    const sellBars=bars.map(c=>({...c,open:200-c.open,high:200-c.low,low:200-c.high,close:200-c.close}));
    const update=(n:number)=>{
      const zone=row(Math.floor((bars[n-1].time+300)/900)*900-900,'bearish');
      const overlay=zone.currentAnalysis!.overlays[1];
      if(overlay.type==='zone'){overlay.low=100;overlay.high=104;}
      return tracker.update(row(0,'bearish'),row(10800,'bearish'),[zone],sellBars.slice(0,n),bars[n-1].time+300,sessions,true);
    };
    update(8);update(9);update(10);
    const event=update(11).events[0];
    expect(event.zone?.direction).toBe('sell');expect(isConfirmedEntry(event)).toBe(true);
  });
  it('does not signal with aligned bias alone but no M15 PO3',()=>{
    const tracker=new Ict2HierarchyTracker();
    for(let n=8;n<=11;n++){
      const zone=row(Math.floor((bars[n-1].time+300)/900)*900-900);zone.currentAnalysis!.score=30;
      expect(tracker.update(row(0),row(10800),[zone],bars.slice(0,n),bars[n-1].time+300,sessions,true).events).toEqual([]);
    }
  });
  it('only sounds after aligned higher bias and three separate M5 steps',()=>{
    const tracker=new Ict2HierarchyTracker();
    const update=(n:number)=>tracker.update(row(0),row(10800),[row(Math.floor((bars[n-1].time+300)/900)*900-900)],bars.slice(0,n),bars[n-1].time+300,sessions,true);
    expect(update(8).events).toEqual([]);
    expect(update(9).events.map(e=>e.stage)).toEqual(['zone']);
    expect(update(10).events.map(e=>e.stage)).toEqual(['sweep']);
    const result=update(11);
    expect(result.events).toHaveLength(1);
    expect(isConfirmedEntry(result.events[0])).toBe(true);
    expect(update(11).events).toEqual([]);
  });
  it.each(['neutral','bearish'] as const)('blocks disagreeing or neutral H1: %s',direction=>{
    expect(ict2HierarchyGate(row(0),row(10800,direction),[row(16200)],bars,17700,true).status).toBe('direction');
  });
  it('removes M15 zones opposing aligned higher direction',()=>{
    expect(ict2HierarchyGate(row(0),row(10800),[row(16200,'bearish')],bars,17700,true).rows[0].currentAnalysis?.overlays).toEqual([]);
  });
  it.each(['missing','stale','forming','offline'] as const)('fails closed on %s data',mode=>{
    const h4=mode==='missing'?undefined:row(mode==='stale'?-30000:mode==='forming'?14400:0);
    expect(ict2HierarchyGate(h4,row(10800),[row(16200)],bars,17700,mode!=='offline').status).toBe('data');
  });
  it('does not apply an H1 close to an earlier M5 confirmation bar',()=>{
    expect(ict2HierarchyGate(row(0),row(14400),[row(17100)],[{...bars[10],time:17700}],18000,true).status).toBe('data');
  });
  it.each(['direction','offline'] as const)('resets pending confirmation after %s loss, no replay',mode=>{
    const tracker=new Ict2HierarchyTracker();
    const run=(n:number,live=true,direction:'bullish'|'bearish'='bullish')=>tracker.update(row(0),row(10800,direction),[row(Math.floor((bars[n-1].time+300)/900)*900-900)],bars.slice(0,n),bars[n-1].time+300,sessions,live);
    run(8);run(9);expect(run(10).events[0].stage).toBe('sweep');
    run(10,mode!=='offline',mode==='direction'?'bearish':'bullish');
    expect(run(11).events).toEqual([]);
  });
});

