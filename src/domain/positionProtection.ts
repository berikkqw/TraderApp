import type { ExchangePosition } from '../../shared/exchanges.js';
import type { PositionRisk } from '../../shared/riskDesk.js';
import { decimal, subtract, compare } from './decimalFractions.js';
/** Only full-size STOP_MARKET exit orders count as full protection. Limit and
 * partial stops are reported separately, never treated as guaranteed coverage. */
export function attachBinanceStops(positions:ExchangePosition[],orders:Record<string,unknown>[],complete:boolean):ExchangePosition[] {
  const yes=(v:unknown)=>v===true||v==='true';
  return positions.map(p=>{
    if(!complete)return {...p,stopCoverage:'unknown',stopLoss:null};
    const candidates=orders.filter(o=>o.symbol===p.symbol&&o.side===(p.side==='buy'?'SELL':'BUY')
      &&(o.positionSide??'BOTH')===(p.positionIndex===1?'LONG':p.positionIndex===2?'SHORT':'BOTH')
      &&['STOP','STOP_MARKET'].includes(String(o.orderType??o.type))
      &&['NEW','PARTIALLY_FILLED'].includes(String(o.algoStatus??o.status??'NEW'))
      &&(yes(o.closePosition)||yes(o.reduceOnly)||p.positionIndex!==0));
    const covers=(o:Record<string,unknown>)=>{const q=decimal(o.quantity??o.origQty),done=decimal(o.executedQty??'0'),size=decimal(p.quantity);return yes(o.closePosition)||!!q&&!!done&&!!size&&compare(subtract(q,done),size)>=0;};
    const full=candidates.filter(o=>(o.orderType??o.type)==='STOP_MARKET'&&covers(o)
      &&Number(o.triggerPrice??o.stopPrice)>0&&(p.side==='buy'?Number(o.triggerPrice??o.stopPrice)<Number(p.markPrice):Number(o.triggerPrice??o.stopPrice)>Number(p.markPrice)));
    const stops=full.map(o=>Number(o.triggerPrice??o.stopPrice));
    const stop=stops.length?(p.side==='buy'?Math.max(...stops):Math.min(...stops)):null;
    return {...p,stopLoss:stop===null?null:String(stop),stopCoverage:stop!==null?'full':candidates.length?'partial':'none'};
  });
}
export function positionRisk(p:ExchangePosition,feePercent:number,slippagePercent:number):PositionRisk {
  const quantity=Number(p.quantity),entry=Number(p.entryPrice),mark=Number(p.markPrice),stop=p.stopLoss===null?null:Number(p.stopLoss);
  const coverage=p.stopCoverage??(stop&&p.stopLoss!=='0'?'full':'unknown');
  const known=coverage==='full'&&stop!==null&&[quantity,entry,mark,stop].every(n=>Number.isFinite(n)&&n>0);
  const exit=known?stop!+(p.side==='buy'?-1:1)*mark*slippagePercent/100:0;
  const change=(from:number)=>(p.side==='buy'?from-exit:exit-from)*quantity;
  return {symbol:p.symbol,side:p.side,quantity,entry,mark,stop,coverage,asset:p.pnlAsset??'?',
    loss:known&&exit>0?Math.max(0,change(entry)+(entry+exit)*quantity*feePercent/100):null,
    fromMark:known&&exit>0?Math.max(0,change(mark)+exit*quantity*feePercent/100):null};
}
