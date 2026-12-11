import {EntrySequenceTracker,type EntryEvent,type EntryProgress} from '../domain/entrySequence.js';
import {ictAnalyzer} from '../domain/analyzers/smc.js';
import {isConfirmedEntry} from '../domain/confirmedEntry.js';
import {initialPaperState,sizePaper,paperExit,closePaper,type PaperFilters} from '../domain/paperBot.js';
import {PAPER_RULES as R,PAPER_SYMBOLS,type PaperState} from '../../shared/paperBot.js';
import {defaultSessionSettings} from '../../shared/archive.js';
import {H1_M5_STRATEGY_ID} from '../../shared/strategyPresets.js';
import type {Candle} from '../../shared/charts.js';
import type {StrategyAnalysisResult} from '../../shared/analysisEngine.js';
export interface Scan {symbol:string;direction:string;progress:EntryProgress|null;updated:number;error:string|null;levels:{kind:string;low:number;high:number}[];price:number}
export interface CloudState {version:1;paper:PaperState;trackers:Record<string,ReturnType<EntrySequenceTracker['checkpoint']>>;scans:Scan[];signals:(EntryEvent&{symbol:string;netRR:number})[];attempt:number;updated:number;error:string|null}
export function initialCloud():CloudState{return {version:1,paper:initialPaperState(),trackers:{},scans:[],signals:[],attempt:0,updated:0,error:null};}
export type GetMarket=(path:string)=>Promise<unknown>;
export function parseBars(value:unknown,now:number,step:number):Candle[]{
 if(!Array.isArray(value))throw new Error('INVALID_CANDLES');
 const bars=value.filter(r=>Array.isArray(r)&&Number(r[6])<now*1000).map(r=>({time:Number(r[0])/1000,open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])}));
 for(let i=0;i<bars.length;i++){const c=bars[i];if(!Object.values(c).every(Number.isFinite)||Math.min(c.open,c.high,c.low,c.close)<=0||c.low>Math.min(c.open,c.close)||c.high<Math.max(c.open,c.close)||c.time+step>now||(i>0&&c.time!==bars[i-1].time+step))throw new Error('INVALID_OR_GAPPED_CANDLES');}
 return bars;
}
export function filtersFrom(value:unknown):Record<string,PaperFilters>{
 const info=value as {symbols?:{symbol:string;status:string;contractType:string;quoteAsset:string;filters:Record<string,string>[]}[]};
 if(!Array.isArray(info?.symbols))throw new Error('INVALID_FILTERS');
 const out:Record<string,PaperFilters>={};
 for(const s of info.symbols){if(!PAPER_SYMBOLS.includes(s.symbol)||s.status!=='TRADING'||s.contractType!=='PERPETUAL'||s.quoteAsset!=='USDT')continue;
 const lot=s.filters.find(f=>f.filterType==='MARKET_LOT_SIZE'),price=s.filters.find(f=>f.filterType==='PRICE_FILTER'),min=s.filters.find(f=>f.filterType==='MIN_NOTIONAL');
 if(!lot||!price||!min)continue;const f={step:+lot.stepSize,min:+lot.minQty,max:+lot.maxQty,tick:+price.tickSize,notional:+min.notional};
 if(Object.values(f).every(v=>Number.isFinite(v)&&v>0))out[s.symbol]=f;
 }return out;
}
export async function cycle(state:CloudState,get:GetMarket,now:number):Promise<CloudState>{
 const s=structuredClone(state),p=s.paper;s.attempt=now;s.error=null;
 const bars=async(symbol:string,interval:string,step:number,limit=500,start?:number)=>parseBars(await get(`/fapi/v1/klines?symbol=${symbol}&interval=${interval}&limit=${limit}${start===undefined?'':`&startTime=${start*1000}`}`),now,step);
 try{
 const day=new Date(now*1000).toISOString().slice(0,10);if(day!==p.day){p.day=day;p.dayStart=p.balance;p.dailyTrades=0;}
 if(p.position){const trade=p.position;const history=await bars(trade.symbol,'1m',60,1000,Math.floor(trade.checked/60)*60);
 if(!history.length)throw new Error('WAITING_FOR_CLOSED_M1');
 if(history[0].time>Math.floor(trade.checked/60)*60)throw new Error('POSITION_HISTORY_GAP');
 for(const bar of history){if(bar.time+60<=trade.checked)continue;if(bar.time>trade.checked)throw new Error('POSITION_HISTORY_GAP');let exit=paperExit(trade,bar);if(bar.time<trade.opened&&exit?.reason==='TP')exit=null;trade.checked=bar.time+60;if(exit){closePaper(p,exit.price,bar.time+60,exit.reason);break;}}
 p.status=p.position?'POSITION_MONITORED':'POSITION_CLOSED';
 // Paginated history is consumed before accepting any new trade.
 }
 const filters=p.enabled&&!p.position?filtersFrom(await get('/fapi/v1/exchangeInfo')):{};
 for(const symbol of PAPER_SYMBOLS){
 try{
 const [h1,m5]=await Promise.all([bars(symbol,'1h',3600),bars(symbol,'5m',300)]);
 if(h1.length<100||m5.length<100||now-(m5.at(-1)!.time+300)>330||now-(h1.at(-1)!.time+3600)>3720)throw new Error('STALE_DATA');
 const analysis=ictAnalyzer.analyze(h1,{sessions:defaultSessionSettings});
 const row:StrategyAnalysisResult={strategyId:H1_M5_STRATEGY_ID,analyzerId:'ict',currentAnalysis:analysis,selectedSignal:null,stats:null,overallStats:null,estimate:null,cacheHit:false,error:null};
 const checkpoint=s.trackers[symbol];
 // Do not rebuild missed confirmations using an HTF snapshot from the future.
 const tracker=checkpoint&&checkpoint.lastTime!==null&&m5.at(-1)!.time-checkpoint.lastTime<=300?EntrySequenceTracker.restore(checkpoint):new EntrySequenceTracker('H1','M5',3);
 const result=tracker.update([row],m5,now,defaultSessionSettings);s.trackers[symbol]=tracker.checkpoint();
 const scan:Scan={symbol,direction:analysis.direction,progress:result.progress[0]??null,updated:now,error:null,price:m5.at(-1)!.close,levels:analysis.overlays.filter(o=>o.type==='zone'&&o.active).flatMap(o=>o.type==='zone'?[{kind:o.kind,low:o.low,high:o.high}]:[]).slice(-8)};
 s.scans=s.scans.filter(r=>r.symbol!==symbol).concat(scan);
 for(const event of result.events){if(!isConfirmedEntry(event)||s.signals.some(e=>e.symbol===symbol&&e.id===event.id))continue;
 const entry=event.entry!,stop=event.stopLoss!,target=event.takeProfit!;
 const unitLoss=Math.abs(entry-stop)+(entry+stop)*R.fee+stop*R.slippage+entry*R.fundingReserve;
 const netRR=(Math.abs(target-entry)-(entry+target)*R.fee-target*R.slippage-entry*R.fundingReserve)/unitLoss;
 if(netRR<R.minNetRR)continue;
 s.signals.unshift({...event,symbol,netRR});s.signals=s.signals.slice(0,200);
 if(!p.enabled||p.position||p.seen.includes(symbol+event.id))continue;
 p.seen=[...p.seen,symbol+event.id].slice(-2000);
 const remaining=p.dayStart*R.dailyLossPercent/100+p.balance-p.dayStart;
 if(remaining<=0||p.dailyTrades>=R.maxTrades){p.status='DAILY_LIMIT';continue;}
 const f=filters[symbol];if(!f){p.status='FILTERS_UNAVAILABLE';continue;}
 const quote=await get(`/fapi/v1/ticker/bookTicker?symbol=${symbol}`) as {bidPrice:string;askPrice:string;time:number};
 const bid=+quote.bidPrice,ask=+quote.askPrice;
 if(!Number.isFinite(bid)||!Number.isFinite(ask)||bid<=0||ask<bid||!Number.isFinite(quote.time)||Math.abs(Date.now()-quote.time)>15000)throw new Error('STALE_QUOTE');
 const side=event.zone!.direction,fill=(side==='buy'?ask:bid)*(side==='buy'?1+R.slippage:1-R.slippage),distance=Math.abs(entry-stop);
 if(Math.abs(fill-entry)>distance*.2||ask-bid>distance*.15){p.status='SPREAD_OR_DRIFT';continue;}
 const sized=sizePaper(p.balance,fill,stop,target,side,f,remaining);
 if(!sized){p.status='MINIMUM_ORDER_OR_NET_RR';continue;}
 const opened=Math.floor(Date.now()/1000);p.position={...sized,id:symbol+event.id,symbol,opened,checked:opened};p.dailyTrades++;p.status='DEMO_OPENED';
 }
 }catch(e){delete s.trackers[symbol];s.scans=s.scans.filter(r=>r.symbol!==symbol).concat({symbol,direction:'neutral',progress:null,updated:now,error:e instanceof Error?e.message:'DATA_ERROR',price:0,levels:[]});}
 }
 s.updated=now;p.updated=now;
 if(!p.position&&!p.enabled)p.status='PAUSED';else if(!p.position&&p.status==='Ready')p.status='WAITING_3_OF_3';
 }catch(e){s.error=e instanceof Error?e.message:'DATA_ERROR';s.trackers={};p.status=s.error;}
 return s;
}

