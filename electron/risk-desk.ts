import type Database from 'better-sqlite3';
import { randomUUID, createHash } from 'node:crypto';
import type { ArchivedSignal } from '../shared/signalArchive.js';
import type { ExchangeConnection, ExchangeIncome } from '../shared/exchanges.js';
import type { ComparedTrade, ComparisonChoices, LinkExecutions, ProtectedAccount, ProtectionRule, RiskDeskSnapshot, RiskGate, SignalObservation, TrackedSignal, Validity } from '../shared/riskDesk.js';
import { chartTimeframes, timeframeSeconds, type ChartTimeframe } from '../shared/charts.js';
import { positionRisk } from '../src/domain/positionProtection.js';
import { strategyPerformance } from '../src/domain/riskPerformance.js';
import { signalValidity } from '../src/domain/signalValidity.js';
import { dayDateRange, calendarDateAt } from '../src/domain/calendar.js';
import { isConfirmedEntry } from '../src/domain/confirmedEntry.js';
import { add, subtract, fraction, decimal, compare, numeric } from '../src/domain/decimalFractions.js';
import { listAccounts } from './accounts.js';
import { listManualLedger } from './manual-ledger.js';
import { getSessionSettings } from './session-settings.js';
import { object, text } from './broker-security.js';
import type { ExchangeService } from './exchange-service.js';
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
function fail(code='INVALID_REQUEST'):never {throw new Error(code);}
type SignalRow={id:string;provider:ArchivedSignal['provider'];symbol:string;timeframe:ArchivedSignal['timeframe'];confirmation:ArchivedSignal['confirmation'];event_json:string;recorded_at:string};
const archived=(r:SignalRow):ArchivedSignal=>({id:r.id,provider:r.provider,symbol:r.symbol,timeframe:r.timeframe,confirmation:r.confirmation,event:JSON.parse(r.event_json),recordedAt:r.recorded_at});
export class RiskDesk {
  private timer:ReturnType<typeof setInterval>|null=null;
  private disposed=false;
  private syncing=false;
  private nextSync=new Map<string,number>();
  constructor(private db:Database.Database,private exchanges:Pick<ExchangeService,'list'|'sync'>,private now=Date.now){}
  private day(){const offset=getSessionSettings(this.db).utcOffsetMinutes;const day=calendarDateAt(new Date(this.now()).toISOString(),offset);return {day,...dayDateRange(day,offset)};}
  private rule(account:string):ProtectionRule {
    const row=this.db.prepare('SELECT * FROM protection_rules WHERE account=?').get(account) as {enabled:number;limit_amount:number;fee_percent:number;slippage_percent:number}|undefined;
    return {account,enabled:!!row?.enabled,limit:row?.limit_amount??.4,feePercent:row?.fee_percent??.05,slippagePercent:row?.slippage_percent??.05};
  }
  configure(raw:unknown){
    const r=object(raw,['account','enabled','limit','feePercent','slippagePercent']);const account=text(r.account,150);
    if(typeof r.enabled!=='boolean'||!finite(r.limit)||r.limit<=0||r.limit>1e9||!finite(r.feePercent)||r.feePercent<0||r.feePercent>5||!finite(r.slippagePercent)||r.slippagePercent<0||r.slippagePercent>20)fail();
    if(!this.accounts().some(a=>a.id===account))fail();
    this.db.prepare('INSERT INTO protection_rules VALUES(?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET enabled=excluded.enabled,limit_amount=excluded.limit_amount,fee_percent=excluded.fee_percent,slippage_percent=excluded.slippage_percent').run(account,Number(r.enabled),r.limit,r.feePercent,r.slippagePercent);
    return this.gate();
  }
  accounts():ProtectedAccount[]{
    const {day,start,end}=this.day();const result:ProtectedAccount[]=[];
    const finish=(a:Omit<ProtectedAccount,'latched'|'remaining'>)=>{
      if(a.rule.enabled&&a.netToday!==null&&a.netToday<=-a.rule.limit)this.db.prepare('INSERT OR IGNORE INTO protection_latches VALUES(?,?)').run(a.id,day);
      const latched=!!this.db.prepare('SELECT 1 FROM protection_latches WHERE account=? AND day=?').get(a.id,day);
      result.push({...a,latched,remaining:a.netToday===null?null:latched?0:Math.max(0,a.rule.limit+a.netToday)});
    };
    for(const c of this.exchanges.list().filter(c=>c.provider==='binance'&&c.categories.includes('linear'))){
      const incomes=(this.db.prepare("SELECT payload_json FROM exchange_income WHERE connection_id=? AND occurred_at>=? AND occurred_at<? AND income_type IN ('REALIZED_PNL','COMMISSION','FUNDING_FEE')").all(c.id,start,end) as {payload_json:string}[]).map(r=>JSON.parse(r.payload_json) as ExchangeIncome);
      const assets=new Set(['USDT',...(c.futures?.balances.filter(b=>Number(b.walletBalance)!==0).map(b=>b.asset)??[]),...(c.positions??[]).map(p=>p.pnlAsset??'?'),...incomes.map(i=>i.asset)]);
      for(const asset of assets){
        const id=`exchange:${c.id}:${asset}`,rule=this.rule(id);
        const fresh=(c.syncStatus==='connected'||c.syncStatus==='syncing')&&!!c.lastSyncedAt&&this.now()-Date.parse(c.lastSyncedAt)<180000&&!c.futuresError&&!!c.futures;
        const covered=!!c.historyFrom&&c.historyFrom<=start&&!c.futures?.truncated;
        const amounts=incomes.filter(i=>i.asset===asset).map(i=>decimal(i.amount));
        const net=amounts.some(v=>v===null)?null:numeric(amounts.reduce((sum,v)=>add(sum!,v!),fraction(0n))!);
        const positions=(c.positions??[]).filter(p=>(p.pnlAsset??'?')===asset).map(p=>positionRisk(p,rule.feePercent,rule.slippagePercent));
        finish({id,name:c.name,asset,rule,netToday:fresh&&covered?net:null,stale:!fresh||!covered||net===null,positions,totalRisk:fresh&&c.positions!==null&&positions.every(p=>p.loss!==null)?positions.reduce((s,p)=>s+p.loss!,0):null,asOf:c.lastSyncedAt});
      }
    }
    for(const a of listAccounts(this.db).accounts.filter(a=>a.source==='manual')){
      const id=`manual:${a.id}`,rule=this.rule(id),ledger=listManualLedger(this.db,{accountId:a.id});
      const positions:import('../shared/riskDesk.js').PositionRisk[]=ledger.rows.filter(r=>r.trade.status==='open').map(r=>{
        const p=r.trade,v=r.input,stop=p.stopLoss,unit=v.method==='contract'?v.contractSize:v.tickValue/v.tickSize;
        const raw=stop===null?null:Math.max(0,(p.side==='buy'?p.entry-stop:stop-p.entry)*p.lots*unit*v.conversionRate+(v.commissionMinor+v.feesMinor-Math.min(0,v.swapMinor))/100);
        return {symbol:p.symbol,side:p.side,quantity:p.lots,entry:p.entry,mark:v.price,stop,coverage:stop===null?'none' as const:'full' as const,loss:raw!==null&&Number.isFinite(raw)?raw:null,fromMark:null,asset:a.currency};
      });
      const missing=this.db.prepare("SELECT symbol,side,volume,entry_price,stop_loss FROM trades WHERE account_id=? AND status='open' AND manual_ledger_json IS NULL").all(a.id) as {symbol:string;side:string;volume:number;entry_price:number;stop_loss:number|null}[];
      positions.push(...missing.map(p=>({symbol:p.symbol,side:p.side,quantity:p.volume,entry:p.entry_price,mark:p.entry_price,stop:p.stop_loss,coverage:'unknown' as const,loss:null,fromMark:null,asset:a.currency})));
      const net=(this.db.prepare("SELECT COALESCE(sum(pnl_minor),0) AS total FROM trades WHERE account_id=? AND status='closed' AND closed_at>=? AND closed_at<?").get(a.id,start,end) as {total:number}).total/100;
      finish({id,name:a.name,asset:a.currency,rule,netToday:net,stale:false,positions,totalRisk:positions.every(p=>p.loss!==null)?positions.reduce((s,p)=>s+p.loss!,0):null,asOf:null});
    }
    return result;
  }
  gate():RiskGate{const accounts=this.accounts().filter(a=>a.rule.enabled&&(a.latched||a.stale)).map(a=>a.id);return {blocked:accounts.length>0,accounts,day:this.day().day};}
  recorded(input:import('../shared/signalArchive.js').SignalArchiveInput){for(const event of input.events){
    if(!isConfirmedEntry(event))continue;
    const id=createHash('sha256').update(JSON.stringify([input.provider,input.symbol,input.timeframe,input.confirmation,event.id])).digest('hex');
    this.db.prepare("INSERT OR IGNORE INTO signal_validity(signal_id,status,price,checked_at) VALUES(?,'active',?,?)").run(id,event.entry,this.now());
  }}
  private readSignal(id:string){const row=this.db.prepare("SELECT * FROM signal_archive WHERE id=? AND stage='entry'").get(id) as SignalRow|undefined;if(!row)fail();return archived(row);}
  signals():TrackedSignal[]{
    const rows=this.db.prepare("SELECT a.*,v.status,v.price,v.checked_at FROM signal_archive a LEFT JOIN signal_validity v ON v.signal_id=a.id WHERE a.stage='entry' ORDER BY a.event_time DESC,a.id LIMIT 300").all() as (SignalRow&{status:Validity|null;price:number|null;checked_at:number|null})[];
    return rows.map(row=>{const signal=archived(row);let validity=row.status??'stale';
      if(!['late','invalid','expired','target'].includes(validity)){
        if(this.now()/1000>signal.event.time+timeframeSeconds[signal.confirmation]*3)validity='expired';
        else if(!row.checked_at||this.now()-row.checked_at>120000)validity='stale';
      }
      if(row.status!==validity)this.db.prepare('INSERT INTO signal_validity(signal_id,status) VALUES(?,?) ON CONFLICT(signal_id) DO UPDATE SET status=excluded.status').run(signal.id,validity);
      return {...signal,validity,price:row.price??null,checkedAt:row.checked_at??null};});
  }
  observe(raw:unknown){
    const r=object(raw,['provider','symbol','timeframe','price','barTime','closed']);
    if(!['binance','forex'].includes(String(r.provider))||typeof r.symbol!=='string'||!/^[A-Z0-9/._-]{1,32}$/.test(r.symbol)||!chartTimeframes.includes(r.timeframe as ChartTimeframe)||!finite(r.price)||r.price<=0||!finite(r.barTime)||r.barTime>this.now()/1000+60||!Array.isArray(r.closed)||r.closed.length>30)fail();
    const step=timeframeSeconds[r.timeframe as ChartTimeframe];
    for(const c of r.closed){if(!c||!finite(c.time)||c.time+step>this.now()/1000+1||!finite(c.close)||c.close<=0)fail();}
    const observation=r as unknown as SignalObservation;
    for(const s of this.signals().filter(s=>s.provider===r.provider&&s.symbol===r.symbol&&s.confirmation===r.timeframe&&['active','stale'].includes(s.validity))){
      const validity=signalValidity(s,s.validity,observation,this.now());
      this.db.prepare('UPDATE signal_validity SET status=?,price=?,checked_at=?,last_bar=? WHERE signal_id=?').run(validity,r.price,this.now(),r.barTime,s.id);
    }
    return true;
  }
  choices(raw:unknown):ComparisonChoices {
    const account=text(object(raw,['account']).account,150);this.connection(account);
    const fills=this.db.prepare('SELECT payload_json FROM exchange_executions WHERE connection_id=? AND category=\'linear\' ORDER BY occurred_at DESC LIMIT 501').all(account) as {payload_json:string}[];
    const funding=this.db.prepare("SELECT payload_json FROM exchange_income WHERE connection_id=? AND income_type='FUNDING_FEE' ORDER BY occurred_at DESC LIMIT 501").all(account) as {payload_json:string}[];
    return {executions:fills.slice(0,500).map(r=>{const fill=JSON.parse(r.payload_json);const key=`${fill.category}:${fill.symbol}:${fill.externalId}`;return {key,fill,linked:!!this.db.prepare('SELECT 1 FROM comparison_fills WHERE account=? AND fill_key=?').get(account,key)};}),
      funding:funding.slice(0,500).map(r=>{const income=JSON.parse(r.payload_json);const key=`${income.type}:${income.externalId}`;return {key,income,linked:!!this.db.prepare('SELECT 1 FROM comparison_funding WHERE account=? AND income_key=?').get(account,key)};}),truncated:fills.length>500||funding.length>500};
  }
  private connection(id:string):ExchangeConnection {return this.exchanges.list().find(c=>c.id===id&&c.provider==='binance')??fail();}
  link(raw:unknown):ComparedTrade {
    const r=object(raw,['account','signalId','executionKeys','fundingKeys','fundingReviewed']);
    if(!Array.isArray(r.executionKeys)||r.executionKeys.length<2||r.executionKeys.length>500||!Array.isArray(r.fundingKeys)||r.fundingKeys.length>500||r.fundingReviewed!==true)fail('REVIEW_REQUIRED');
    const input=r as unknown as LinkExecutions,account=text(input.account),signal=this.readSignal(text(input.signalId,100));
    if(signal.provider!=='binance'||!isConfirmedEntry(signal.event)||!signal.symbol.endsWith('USDT'))fail('SIGNAL_MISMATCH');
    const c=this.connection(account),choices=this.choices({account});
    const selected=input.executionKeys.map(k=>choices.executions.find(e=>e.key===k)??fail());
    const funding=input.fundingKeys.map(k=>choices.funding.find(e=>e.key===k)??fail());
    if(new Set(input.executionKeys).size!==selected.length||new Set(input.fundingKeys).size!==funding.length||[...selected,...funding].some(e=>e.linked))fail('ALREADY_LINKED');
    const fills=selected.map(e=>e.fill).sort((a,b)=>a.occurredAt.localeCompare(b.occurredAt)||a.externalId.localeCompare(b.externalId,undefined,{numeric:true}));
    const side=signal.event.zone!.direction;let open=fraction(0n),buyQty=0,sellQty=0,buyValue=0,sellValue=0,gross=0,fees=0;
    const hedgeSides=new Set(fills.map(f=>f.positionSide??'unknown'));if(hedgeSides.size>1)fail('INCOMPLETE_TRADE');
    for(let n=0;n<fills.length;n++){
      const f=fills[n],q=Number(f.quantity),price=Number(f.price);
      if(f.symbol!==signal.symbol||f.category!=='linear'||f.feeAsset!=='USDT'||f.realizedPnl===undefined||![q,price,Number(f.realizedPnl),Number(f.fee)].every(Number.isFinite)||q<=0||price<=0)fail('CURRENCY_OR_SYMBOL');
      if(n===0&&(f.side!==side||Date.parse(f.occurredAt)<signal.event.time*1000))fail('SIGNAL_MISMATCH');
      const exact=decimal(f.quantity);if(!exact)fail();
      if(f.side===side&&Number(f.realizedPnl)!==0)fail('INCOMPLETE_TRADE');
      open=f.side===side?add(open,exact):subtract(open,exact);
      if(compare(open,fraction(0n))<0||(n<fills.length-1&&open.numerator===0n))fail('INCOMPLETE_TRADE');
      if(f.side==='buy'){buyQty+=q;buyValue+=q*price;}else{sellQty+=q;sellValue+=q*price;}
      gross+=Number(f.realizedPnl);fees+=Number(f.fee);
    }
    if(open.numerator!==0n||buyQty<=0||sellQty<=0)fail('INCOMPLETE_TRADE');
    const openedAt=fills[0].occurredAt,closedAt=fills.at(-1)!.occurredAt;
    if(!c.futures||c.futures.truncated||!c.historyFrom||!c.historyTo||openedAt<c.historyFrom||closedAt>c.historyTo)fail('INCOMPLETE_TRADE');
    if(funding.some(f=>f.income.asset!=='USDT'||f.income.symbol!==signal.symbol||f.income.occurredAt<openedAt||f.income.occurredAt>closedAt))fail('FUNDING_MISMATCH');
    const fundingNet=funding.reduce((s,f)=>s+Number(f.income.amount),0);
    const trade:ComparedTrade={id:randomUUID(),account:`exchange:${account}:USDT`,accountName:c.name,asset:'USDT',signal,entry:side==='buy'?buyValue/buyQty:sellValue/sellQty,exit:side==='buy'?sellValue/sellQty:buyValue/buyQty,quantity:buyQty,gross,fees,funding:fundingNet,net:gross-fees+fundingNet,openedAt,closedAt,source:'exchange'};
    if(![trade.entry,trade.exit,trade.quantity,trade.net].every(n=>typeof n==='number'&&Number.isFinite(n)))fail();
    this.db.transaction(()=>{this.db.prepare('INSERT INTO execution_comparisons VALUES(?,?,?,?)').run(trade.id,account,signal.id,JSON.stringify(trade));for(const key of input.executionKeys)this.db.prepare('INSERT INTO comparison_fills VALUES(?,?,?)').run(account,key,trade.id);for(const key of input.fundingKeys)this.db.prepare('INSERT INTO comparison_funding VALUES(?,?,?)').run(account,key,trade.id);})();return trade;
  }
  unlink(raw:unknown){const id=text(object(raw,['id']).id);this.db.prepare('DELETE FROM execution_comparisons WHERE id=?').run(id);return true;}
  comparisons():ComparedTrade[]{
    const results=(this.db.prepare('SELECT payload_json FROM execution_comparisons').all() as {payload_json:string}[]).map(r=>JSON.parse(r.payload_json) as ComparedTrade);
    for(const account of listAccounts(this.db).accounts.filter(a=>a.source==='manual'))for(const r of listManualLedger(this.db,{accountId:account.id}).rows){
      if(r.trade.status!=='closed'||!r.signal||!r.trade.closedAt||!isConfirmedEntry(r.signal.event))continue;
      results.push({id:r.trade.id,account:`manual:${account.id}`,accountName:account.name,asset:account.currency,signal:r.signal,entry:r.trade.entry,exit:r.trade.exitPrice,quantity:r.trade.lots,gross:r.grossMinor/100,fees:(r.input.commissionMinor+r.input.feesMinor)/100,funding:r.input.swapMinor/100,net:r.netMinor/100,openedAt:r.trade.openedAt,closedAt:r.trade.closedAt,source:'manual'});
    }
    return results.sort((a,b)=>b.closedAt.localeCompare(a.closedAt));
  }
  snapshot():RiskDeskSnapshot{const comparisons=this.comparisons();return {accounts:this.accounts(),gate:this.gate(),signals:this.signals(),comparisons,statistics:strategyPerformance(comparisons)};}
  start(){if(this.timer)return;const tick=async()=>{if(this.syncing||this.disposed)return;this.syncing=true;try{
    this.gate();this.signals();
    // A full sync is bounded by the existing exchange client's quotas. No parallel
    // per-account burst, no orders, and no attempts to bypass API rate limits.
    for(const c of this.exchanges.list())if(c.hasCredentials&&c.provider==='binance'&&c.categories.includes('linear')&&(this.nextSync.get(c.id)??0)<=this.now()&&(!c.lastSyncedAt||this.now()-Date.parse(c.lastSyncedAt)>120000)){
      if(this.disposed)break;this.nextSync.set(c.id,this.now()+120000);try{await this.exchanges.sync({id:c.id});}catch(e){if(e instanceof Error&&e.message==='EXCHANGE_RATE_LIMIT')this.nextSync.set(c.id,this.now()+900000);}
    }
  }finally{this.syncing=false;}};this.timer=setInterval(()=>void tick().catch(()=>{}),30000);}
  dispose(){this.disposed=true;if(this.timer)clearInterval(this.timer);this.timer=null;}
}
