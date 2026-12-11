import { PAPER_RULES as R, type PaperState, type PaperTrade } from '../../shared/paperBot.js';
export interface PaperFilters {step:number;min:number;max:number;notional:number;tick:number}
export function initialPaperState():PaperState{return {enabled:false,balance:20,day:'',dayStart:20,dailyTrades:0,position:null,history:[],seen:[],status:'Ready',updated:0};}
export function sizePaper(balance:number,entry:number,stop:number,target:number,side:'buy'|'sell',f:PaperFilters,remaining:number):Omit<PaperTrade,'id'|'symbol'|'opened'|'checked'>|null {
 if(![balance,entry,stop,target,f.step,f.min,f.max,f.notional,f.tick,remaining].every(Number.isFinite)||Math.min(balance,entry,stop,target,f.step,f.min,f.max,f.tick,remaining)<=0)return null;
 const buy=side==='buy';
 stop=(buy?Math.floor(stop/f.tick):Math.ceil(stop/f.tick))*f.tick;
 target=(buy?Math.floor(target/f.tick):Math.ceil(target/f.tick))*f.tick;
 if(!(buy?stop<entry&&target>entry:stop>entry&&target<entry))return null;
 const unitRisk=Math.abs(entry-stop)+(entry+stop)*R.fee+stop*R.slippage+entry*R.fundingReserve;
 const unitGain=Math.abs(target-entry)-(entry+target)*R.fee-target*R.slippage-entry*R.fundingReserve;
 if(unitGain/unitRisk<R.minNetRR)return null;
 const budget=Math.min(balance*R.riskPercent/100,remaining);
 const raw=Math.min(budget/unitRisk,balance*.5*R.leverage/entry,f.max);
 const quantity=Number((Math.floor(raw/f.step)*f.step).toFixed(10));
 if(quantity<f.min||quantity*entry<f.notional||quantity*unitRisk>budget+1e-10)return null;
 return {side,entry,stop,target,quantity,margin:quantity*entry/R.leverage,risk:quantity*unitRisk};
}
export function paperExit(p:PaperTrade,bar:{open:number;high:number;low:number}):{price:number;reason:string}|null {
 const buy=p.side==='buy';
 // If both barriers occur in one candle, pessimistically book the stop first.
 if(buy?bar.low<=p.stop:bar.high>=p.stop)return {price:buy?Math.min(bar.open,p.stop):Math.max(bar.open,p.stop),reason:'SL'};
 if(buy?bar.high>=p.target:bar.low<=p.target)return {price:p.target,reason:'TP'};
 return null;
}
export function closePaper(s:PaperState,price:number,now:number,reason:string):void {
 const p=s.position;if(!p)return;
 const exit=price*(p.side==='buy'?1-R.slippage:1+R.slippage);
 const costs=(p.entry+exit)*p.quantity*R.fee+p.entry*p.quantity*R.fundingReserve;
 const pnl=(exit-p.entry)*p.quantity*(p.side==='buy'?1:-1)-costs;
 s.balance+=pnl;s.history.unshift({...p,exit,closed:now,pnl,reason});s.position=null;
}
