import { smcAnalyzer } from './smc.js';
import type { AnalysisZone, StrategyAnalyzer } from '../strategyAnalyzer.js';
import { emptyAnalysis, findConfirmedSwings, makeSignal, resolveAnalyzerOptions, validateCandles } from '../analysisPrimitives.js';
import { getActiveSessions } from '../sessions.js';

/** ICT 2 is an explicit candle model, not an inference about participant identity.
 * Eight-bar compression -> wick/reclaim -> later displacement -> later retest.
 * All thresholds use only the supplied closed prefix. No historical fills. */
export const ict2Analyzer: StrategyAnalyzer = {
  id: 'ict2', name: 'ICT 2 — Power of Three / IFVG',
  analyze(candles, input) {
    validateCandles(candles); const o=resolveAnalyzerOptions(input), result=emptyAnalysis(candles);
    const gaps: Array<{zone:AnalysisZone; side:'buy'|'sell'; inverted:boolean}>=[];
    let setup: {side:'buy'|'sell'; index:number; low:number; high:number; stop:number; distributed:boolean; zone?:AnalysisZone}|undefined;
    const swings=findConfirmedSwings(candles,o.swingLeft,o.swingRight);
    const zone=(kind:string,index:number,anchor:number,low:number,high:number):AnalysisZone=>({id:`ict2:${kind}:${candles[index].time}:${anchor}`,type:'zone',kind,label:kind,low,high,fromTime:candles[anchor].time,toTime:candles[index].time,active:true,detectedIndex:index,detectedAt:candles[index].time});
    const mark=(kind:string,index:number,price:number,side:'buy'|'sell')=>result.overlays.push({id:`ict2:${kind}:${candles[index].time}:${result.overlays.length}`,type:'marker',kind,label:kind,time:candles[index].time,price,direction:side==='buy'?'bullish':'bearish',detectedIndex:index,detectedAt:candles[index].time});
    for(let i=0;i<candles.length;i++) {
      const c=candles[i];
      for(const gap of gaps) {
        if(!gap.zone.active)continue;
        gap.zone.toTime=c.time;
        const crossed=gap.side==='buy'?c.close<gap.zone.low:c.close>gap.zone.high;
        if(crossed) {
          gap.zone.active=false;
          if(!gap.inverted) {
            const side=gap.side==='buy'?'sell':'buy';
            const inverted=zone(`ifvg_${side==='buy'?'bullish':'bearish'}`,i,gap.zone.detectedIndex,gap.zone.low,gap.zone.high);
            result.overlays.push(inverted);gaps.push({zone:inverted,side,inverted:true});
            mark('ifvg_inversion',i,c.close,side);
          }
        }
      }
      if(setup && (i-setup.index>=24 || (setup.side==='buy'?c.low<setup.stop:c.high>setup.stop))) {if(setup.zone)setup.zone.active=false;setup=undefined;}
      if(setup) {
        const buy=setup.side==='buy';
        if(!setup.distributed && i>setup.index) {
          const prior=candles.slice(Math.max(0,i-8),i);
          const average=prior.reduce((sum,b)=>sum+b.high-b.low,0)/prior.length;
          if(Math.abs(c.close-c.open)>=average && (buy?c.close>setup.high+o.breakoutBuffer:c.close<setup.low-o.breakoutBuffer)) {
            setup.distributed=true;mark('po3_distribution',i,c.close,setup.side);
            for(let j=i-1;j>=Math.max(setup.index-1,i-o.orderBlockLookback,0);j--) {
              const b=candles[j];if(buy?b.close<b.open:b.close>b.open) {
                setup.zone=zone(`order_block_${buy?'bullish':'bearish'}`,i,j,b.low,b.high);result.overlays.push(setup.zone);break;
              }
            }
          }
        } else if(setup.distributed) {
          const candidates=[...(setup.zone?[setup.zone]:[]),...gaps.filter(g=>g.inverted&&g.side===setup!.side).map(g=>g.zone)];
          const hit=candidates.find(z=>z.active&&i>z.detectedIndex&&c.low<=z.high&&c.high>=z.low&&(buy?c.close>z.high&&c.close>c.open:c.close<z.low&&c.close<c.open));
          const inSession=getActiveSessions(c.time,o.sessions).length>0;
          if(hit && (!(input?.requireKillzone??true)||inSession)) {
            if(i===candles.length-1) {
              const signal=makeSignal({analyzerId:'ict2',kind:'po3_retest',direction:setup.side,barIndex:i,candles,stopLoss:setup.stop+(buy?-o.stopBuffer:o.stopBuffer),rr:o.rr,score:hit.kind.startsWith('ifvg')?90:80,reason:'Compression, sweep/reclaim, displacement and a later OB/IFVG rejection confirmed.',id:`ict2:po3:${c.time}:${setup.side}`});
              if(signal)result.signals.push(signal);
            }
            mark('po3_retest',i,c.close,setup.side);setup=undefined;
          }
        }
      }
      if(!setup && i>=8) {
        const prior=candles.slice(i-8,i), high=Math.max(...prior.map(b=>b.high)),low=Math.min(...prior.map(b=>b.low));
        const average=prior.reduce((sum,b)=>sum+b.high-b.low,0)/8;
        const compressed=high>low && high-low<=average*3;
        const buy=c.low<low-o.breakoutBuffer&&c.close>low&&c.close<high;
        const sell=c.high>high+o.breakoutBuffer&&c.close<high&&c.close>low;
        // A candle sweeping both sides has unknown event order: reject it.
        if(compressed&&buy!==sell) {
          setup={side:buy?'buy':'sell',index:i,low,high,stop:buy?c.low:c.high,distributed:false};
          const range=zone('po3_accumulation',i,i-8,low,high);range.active=false;result.overlays.push(range);
          mark('po3_manipulation',i,buy?low:high,setup.side);
        }
      }
      if(i>=2) {
        const first=candles[i-2];
        const add=(side:'buy'|'sell',low:number,high:number)=>{const z=zone(`fvg_${side==='buy'?'bullish':'bearish'}`,i,i-2,low,high);gaps.push({zone:z,side,inverted:false});result.overlays.push(z);};
        if(c.low-first.high>o.minGap)add('buy',first.high,c.low);
        if(first.low-c.high>o.minGap)add('sell',c.high,first.low);
      }
    }
    const last=candles.at(-1);
    if(last) {
      const range=candles.slice(-o.rangeLookback),high=Math.max(...range.map(c=>c.high)),low=Math.min(...range.map(c=>c.low));
      for(const s of swings.filter(s=>s.confirmedIndex<candles.length-1&&s.price>low&&s.price<high).slice(-12)) {
        const consumed=candles.slice(s.confirmedIndex+1).some(c=>s.kind==='high'?c.high>s.price:c.low<s.price);
        result.overlays.push({id:`ict2:internal:${s.kind}:${s.time}`,type:'level',kind:`internal_liquidity_${s.kind}`,label:`Internal ${s.kind}`,price:s.price,fromTime:s.time,toTime:last.time,touches:1,active:!consumed,detectedIndex:s.confirmedIndex,detectedAt:s.confirmedAt});
      }
      for(const session of getActiveSessions(last.time,o.sessions))mark(`killzone_${session.name}`,candles.length-1,last.close,setup?.side??'buy');
    }
    result.direction=result.signals[0]?.direction==='buy'?'bullish':result.signals[0]?.direction==='sell'?'bearish':setup?.side==='buy'?'bullish':setup?.side==='sell'?'bearish':'neutral';
    result.score=result.signals[0]?.score??(setup?.distributed?60:setup?30:0);
    const context=smcAnalyzer.analyze(candles,{...input,requireKillzone:false});
    result.overlays.push(...context.overlays.filter(o=>['bos','choch','equal_highs','equal_lows','buy_side_liquidity','sell_side_liquidity','liquidity_sweep_high','liquidity_sweep_low'].includes(o.kind)).map(o=>({...o,id:'ict2:context:'+o.id})));
    return result;
  },
};
