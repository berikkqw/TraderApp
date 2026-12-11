import type Database from 'better-sqlite3';
import type { Candle } from '../shared/charts.js';
import type { StrategyAnalysisResult } from '../shared/analysisEngine.js';
import { PAPER_RULES as R,PAPER_SYMBOLS,type PaperState } from '../shared/paperBot.js';
import { initialPaperState,sizePaper,paperExit,closePaper,type PaperFilters } from '../src/domain/paperBot.js';
import { EntrySequenceTracker } from '../src/domain/entrySequence.js';
import { isConfirmedEntry } from '../src/domain/confirmedEntry.js';
import { ictAnalyzer } from '../src/domain/analyzers/smc.js';
import { H1_M5_STRATEGY_ID } from '../shared/strategyPresets.js';
import { getSessionSettings } from './session-settings.js';

// Public GET endpoints only. No credentials and no exchange-order transport.
export class PaperBot {
 private state:PaperState; private busy=false;private disposed=false;
 private trackers=new Map<string,EntrySequenceTracker>();private timer:ReturnType<typeof setInterval>;
 private filters=new Map<string,PaperFilters>();private filterTime=0;
 constructor(private db:Database.Database,private allowed:()=>boolean=()=>true){
  db.exec('CREATE TABLE IF NOT EXISTS paper_bot_state(id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)');
  const saved=db.prepare('SELECT payload FROM paper_bot_state WHERE id=1').get() as {payload:string}|undefined;
  this.state=saved?JSON.parse(saved.payload):initialPaperState();
  this.state.enabled=false;this.state.status='Paused after restart; resume to continue';this.save();
  this.timer=setInterval(()=>void this.tick(),30_000);this.timer.unref();
 }
 snapshot(){return structuredClone(this.state);}
 control(enabled:unknown){if(typeof enabled!=='boolean')throw new Error('VALIDATION_ERROR');this.state.enabled=enabled;this.state.status=enabled?'Connecting to Binance USD-M':'Entries paused; open position remains monitored';this.save();void this.tick();return this.snapshot();}
 dispose(){this.disposed=true;clearInterval(this.timer);}
 private save(){if(!this.disposed)this.db.prepare('INSERT INTO paper_bot_state VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(JSON.stringify(this.state));}
 private async get(path:string):Promise<unknown>{
  const response=await fetch('https://fapi.binance.com'+path,{signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!response.ok)throw new Error(`USD-M HTTP ${response.status}`);
  return response.json();
 }
 private async candles(symbol:string,interval:string,limit:number,start?:number):Promise<Candle[]>{
  const value=await this.get(`/fapi/v1/klines?symbol=${symbol}&interval=${interval}&limit=${limit}${start===undefined?'':`&startTime=${start*1000}`}`);
  if(!Array.isArray(value))throw new Error('Invalid candles');
  const now=Date.now();
  return value.filter(r=>Array.isArray(r)&&Number(r[6])<now).map(r=>{
   const c={time:Number(r[0])/1000,open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])};
   if(!Object.values(c).every(Number.isFinite)||c.low<=0||c.high<c.low)throw new Error('Invalid candles');return c;
  });
 }
 private async loadFilters(){
  if(Date.now()-this.filterTime<3600000&&this.filters.size)return;
  const value=await this.get('/fapi/v1/exchangeInfo') as {symbols?:{symbol:string;status:string;contractType:string;quoteAsset:string;filters:Record<string,string>[] }[]};
  if(!Array.isArray(value.symbols))throw new Error('Invalid exchange info');
  this.filters.clear();
  for(const row of value.symbols){if(!PAPER_SYMBOLS.includes(row.symbol)||row.status!=='TRADING'||row.contractType!=='PERPETUAL'||row.quoteAsset!=='USDT')continue;
   const lot=row.filters.find(f=>f.filterType==='MARKET_LOT_SIZE'),price=row.filters.find(f=>f.filterType==='PRICE_FILTER'),notional=row.filters.find(f=>f.filterType==='MIN_NOTIONAL');
   if(lot&&price&&notional)this.filters.set(row.symbol,{step:Number(lot.stepSize),min:Number(lot.minQty),max:Number(lot.maxQty),tick:Number(price.tickSize),notional:Number(notional.notional)});
  }this.filterTime=Date.now();
 }
 async tick(){
  if(this.busy||this.disposed||!this.allowed()||(!this.state.enabled&&!this.state.position))return;
  this.busy=true;
  try{
   const now=Math.floor(Date.now()/1000),day=new Date().toISOString().slice(0,10);
   if(this.state.day!==day){this.state.day=day;this.state.dayStart=this.state.balance;this.state.dailyTrades=0;}
   if(this.state.position){
    const p=this.state.position;
    const bars=await this.candles(p.symbol,'1m',1000,Math.floor(p.checked/60)*60);
    if(this.disposed)return;
    if(!bars.length)throw new Error('Waiting for fresh USD-M candle');
    if(bars[0].time>Math.floor(p.checked/60)*60)throw new Error('History gap: position unresolved, entries blocked');
    for(const bar of bars){if(bar.time+60<=p.checked)continue;
     if(bar.time>p.checked)throw new Error('History gap: position unresolved, entries blocked');
     let exit=paperExit(p,bar);
     // Entry-minute highs/lows may predate the fill. Never award a pre-fill TP.
     if(bar.time<p.opened&&exit?.reason==='TP')exit=null;
     p.checked=bar.time+60;
     if(exit){closePaper(this.state,exit.price,bar.time+60,exit.reason);break;}
    }
    this.state.status=this.state.position?'Position monitored · 1m SL/TP simulation':'Position closed';
    this.state.updated=now;this.save();return;
   }
   if(!this.state.enabled)return;
   const remaining=this.state.dayStart*R.dailyLossPercent/100+this.state.balance-this.state.dayStart;
   if(remaining<=0||this.state.balance<=0||this.state.dailyTrades>=R.maxTrades){this.state.status='Daily risk limit';this.save();return;}
   await this.loadFilters();
   const sessions=getSessionSettings(this.db);
   this.state.status='Waiting for H1 zone → M5 sweep → structure 3/3';
   for(const symbol of PAPER_SYMBOLS){
    const f=this.filters.get(symbol);if(!f)continue;
    const [higher,lower]=await Promise.all([this.candles(symbol,'1h',500),this.candles(symbol,'5m',500)]);
    if(this.disposed||!this.state.enabled)return;
    if(higher.length<100||lower.length<100||now-(lower.at(-1)!.time+300)>330)throw new Error('Stale or incomplete USD-M data');
    let tracker=this.trackers.get(symbol);if(!tracker){tracker=new EntrySequenceTracker('H1','M5',3);this.trackers.set(symbol,tracker);}
    const row:StrategyAnalysisResult={strategyId:H1_M5_STRATEGY_ID,analyzerId:'ict',currentAnalysis:ictAnalyzer.analyze(higher,{sessions}),selectedSignal:null,stats:null,overallStats:null,estimate:null,cacheHit:false,error:null};
    const result=tracker.update([row],lower,now,sessions);
    for(const e of result.events){
     if(!isConfirmedEntry(e)||this.state.seen.includes(symbol+e.id))continue;
     this.state.seen.push(symbol+e.id);this.state.seen=this.state.seen.slice(-2000);
     const quote=await this.get(`/fapi/v1/ticker/bookTicker?symbol=${symbol}`) as {bidPrice:string;askPrice:string;time:number};
     if(this.disposed||!this.state.enabled)return;
     const bid=Number(quote.bidPrice),ask=Number(quote.askPrice);
     if(!Number.isFinite(bid)||!Number.isFinite(ask)||bid<=0||ask<bid||!Number.isFinite(quote.time)||Math.abs(Date.now()-quote.time)>15000)throw new Error('Stale USD-M quote');
     const side=e.zone!.direction,entry=(side==='buy'?ask:bid)*(side==='buy'?1+R.slippage:1-R.slippage);
     const distance=Math.abs(e.entry!-e.stopLoss!);
     if(Math.abs(entry-e.entry!)>distance*.2||ask-bid>distance*.15){this.state.status='Skipped: spread or entry drift';continue;}
     const sized=sizePaper(this.state.balance,entry,e.stopLoss!,e.takeProfit!,side,f,remaining);
     if(!sized){this.state.status='Skipped: minimum order, risk or net R:R < 2';continue;}
     const opened=Math.floor(Date.now()/1000);
     this.state.position={...sized,id:symbol+e.id,symbol,opened,checked:opened};this.state.dailyTrades++;
     this.state.status='Demo position opened';break;
    }
    if(this.state.position)break;
   }this.state.updated=now;this.save();
  }catch(error){if(!this.disposed){this.trackers.clear();this.state.status=error instanceof Error?error.message:'USD-M unavailable';this.save();}}
  finally{this.busy=false;}
 }
}
