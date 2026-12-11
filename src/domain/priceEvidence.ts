import type { AnalysisOverlay, AnalysisZone, Candle, ConfirmedSwing } from './strategyAnalyzer.js';

/** A wick may fill a gap but only a later CLOSE through its far edge inverts it.
 * Expired/consumed inversions cannot be offered as fresh entry zones. */
export function invertedGaps(candles:readonly Candle[],id:string,minGap:number,maxAge:number):AnalysisOverlay[] {
  const output:AnalysisOverlay[]=[];
  let gaps:Array<{index:number;low:number;high:number;bull:boolean}>=[];
  let inversions:Array<{zone:AnalysisZone;bull:boolean}>=[];
  for(let i=0;i<candles.length;i++) {
    const c=candles[i];
    inversions=inversions.filter(item=>{
      item.zone.toTime=c.time;
      const invalid=i-item.zone.detectedIndex>=maxAge||(item.bull?c.close<item.zone.low:c.close>item.zone.high);
      if(invalid)item.zone.active=false;
      return !invalid;
    });
    gaps=gaps.filter(g=>{
      if(i-g.index>=maxAge)return false;
      if(!(g.bull?c.close<g.low:c.close>g.high))return true;
      const bull=!g.bull;
      const zone:AnalysisZone={id:`${id}:ifvg:${candles[g.index].time}:${c.time}`,type:'zone',kind:`ifvg_${bull?'bullish':'bearish'}`,label:bull?'Bullish IFVG':'Bearish IFVG',low:g.low,high:g.high,fromTime:candles[g.index].time,toTime:c.time,active:true,detectedIndex:i,detectedAt:c.time};
      output.push(zone,{id:`${zone.id}:close`,type:'marker',kind:'ifvg_inversion',label:'IFVG close confirmation',time:c.time,price:c.close,direction:bull?'bullish':'bearish',detectedIndex:i,detectedAt:c.time});
      inversions.push({zone,bull});return false;
    });
    if(i>=2) {
      const first=candles[i-2];
      if(c.low-first.high>minGap)gaps.push({index:i,low:first.high,high:c.low,bull:true});
      if(first.low-c.high>minGap)gaps.push({index:i,low:c.high,high:first.low,bull:false});
    }
  }
  return output;
}

/** Confirmed swing levels are liquidity proxies, not observed stop orders. */
export function liquidityLevels(candles:readonly Candle[],swings:readonly ConfirmedSwing[],id:string):AnalysisOverlay[] {
  const last=candles.at(-1);if(!last)return [];
  return swings.slice(-40).map(s=>({id:`${id}:pool:${s.kind}:${s.time}`,type:'level',kind:s.kind==='high'?'buy_side_liquidity':'sell_side_liquidity',label:s.kind==='high'?'BSL':'SSL',price:s.price,fromTime:s.time,toTime:last.time,touches:1,
    active:!candles.slice(s.confirmedIndex+1).some(c=>s.kind==='high'?c.high>s.price:c.low<s.price),detectedIndex:s.confirmedIndex,detectedAt:s.confirmedAt}));
}
