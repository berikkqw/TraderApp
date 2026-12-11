import type Database from 'better-sqlite3';
import type { ExchangeAssetStats, ExchangeOverview, PortfolioOverview } from '../shared/portfolioOverview.js';
import type { ExchangeCategory, ExchangeExecution, ExchangeIncome, ExchangeSnapshot } from '../shared/exchanges.js';
import type { DashboardRange } from '../shared/dashboard.js';
import { object } from './broker-security.js';
import { addDecimal } from './exchange-client.js';
import { dashboardBounds } from '../src/domain/dashboard.js';
import { getSessionSettings } from './session-settings.js';
import { getDashboardSnapshot } from './dashboard.js';
import { listAccounts } from './accounts.js';
import { safeStatsNumber } from '../src/domain/archivePerformance.js';
const negate = (v:string) => v.startsWith('-') ? v.slice(1) : `-${v}`;
function multiply(a:string,b:string):string {
  const parts=(s:string)=>{if(!/^-?\d+(\.\d+)?$/.test(s))throw new Error('STATS_OVERFLOW');const [whole,fraction='']=s.split('.');return {n:BigInt(whole+fraction),scale:fraction.length};};
  const x=parts(a),y=parts(b),n=x.n*y.n,scale=x.scale+y.scale,digits=(n<0n?-n:n).toString().padStart(scale+1,'0');
  return `${n<0n?'-':''}${scale?digits.slice(0,-scale)+'.'+digits.slice(-scale):digits}`;
}
// Unknown quote assets stay unvalued instead of being silently called USD.
function quoteAsset(symbol:string):string|null { return ['FDUSD','USDT','USDC','TUSD','BUSD','DAI','BTC','ETH','BNB','EUR','GBP','TRY','BRL','AUD','JPY'].find(q=>symbol.length>q.length&&symbol.endsWith(q))??null; }
export function aggregateExchange(connection: Omit<ExchangeOverview,'markets'> & {categories:ExchangeCategory[];hasFutures:boolean}, executions: ExchangeExecution[], income: ExchangeIncome[], offset:number): ExchangeOverview {
  const date=(at:string)=>new Date(Date.parse(at)+offset*60000).toISOString().slice(0,10);
  const categories=[...new Set([...connection.categories,...executions.map(e=>e.category),...(income.length?['linear' as const]:[])])];
  const markets=categories.map(category=>{
    const supported=connection.provider==='binance'&&category==='linear'&&connection.hasFutures;
    const groups=new Map<string,ExchangeAssetStats>();
    const get=(asset:string)=>{let g=groups.get(asset);if(!g){g={asset,turnover:'0',fees:'0',realized:supported?'0':null,funding:supported?'0':null,net:supported?'0':null,inflow:'0',outflow:'0',other:'0',wins:0,losses:0,breakeven:0,fills:0,days:[]};groups.set(asset,g);}return g;};
    const day=(g:ExchangeAssetStats,at:string)=>{const key=date(at);let d=g.days.find(d=>d.date===key);if(!d){d={date:key,net:'0',turnover:'0'};g.days.push(d);}return d;};
    let fills=0,unknownTurnover=0;
    for(const e of executions.filter(e=>e.category===category)){
      fills++;
      const asset=category==='inverse'?null:quoteAsset(e.symbol);
      if(asset){const g=get(asset),value=(e.value??multiply(e.price,e.quantity)).replace(/^-/,'');g.turnover=addDecimal(g.turnover,value);g.fills++;const d=day(g,e.occurredAt);d.turnover=addDecimal(d.turnover,value);}else unknownTurnover++;
      // USD-M commission comes from the income ledger, once only.
      if(!supported&&e.feeAsset){const g=get(e.feeAsset);g.fees=addDecimal(g.fees,e.fee);}
    }
    if(supported){
      for(const balance of connection.futuresBalances)get(balance.asset);
      for(const i of income){
        const g=get(i.asset),d=day(g,i.occurredAt);
        if(i.type==='REALIZED_PNL'){g.realized=addDecimal(g.realized!,i.amount);g.net=addDecimal(g.net!,i.amount);d.net=addDecimal(d.net,i.amount);const n=Number(i.amount);if(n>0)g.wins++;else if(n<0)g.losses++;else g.breakeven++;}
        else if(i.type==='COMMISSION'){g.fees=addDecimal(g.fees,negate(i.amount));g.net=addDecimal(g.net!,i.amount);d.net=addDecimal(d.net,i.amount);}
        else if(i.type==='FUNDING_FEE'){g.funding=addDecimal(g.funding!,i.amount);g.net=addDecimal(g.net!,i.amount);d.net=addDecimal(d.net,i.amount);}
        else if(i.type==='TRANSFER'){if(i.amount.startsWith('-'))g.outflow=addDecimal(g.outflow,i.amount.slice(1));else g.inflow=addDecimal(g.inflow,i.amount);}
        else g.other=addDecimal(g.other,i.amount);
      }
    }
    for(const g of groups.values())g.days.sort((a,b)=>a.date.localeCompare(b.date));
    return {category,fills,unknownTurnover,assets:[...groups.values()].sort((a,b)=>a.asset.localeCompare(b.asset))};
  });
  const {categories:_categories,hasFutures:_hasFutures,...publicConnection}=connection;
  return {...publicConnection,markets};
}
/** Local data only, one transaction. No API keys, credentials or network access. */
export function getPortfolioOverview(db:Database.Database,input:unknown,now=new Date()):PortfolioOverview {
  const request=object(input,['range']);
  if(!['today','7d','30d','all'].includes(String(request.range)))throw new Error('VALIDATION_ERROR');
  const range=request.range as DashboardRange;
  const {utcOffsetMinutes}=getSessionSettings(db),bounds=dashboardBounds({accountId:null,range},now.getTime(),utcOffsetMinutes);
  const from=bounds.from===null?null:new Date(bounds.from).toISOString(),to=now.toISOString();
  return db.transaction(()=>{
    const manual=listAccounts(db).accounts.map(a=>{
      const stats=getDashboardSnapshot(db,{accountId:a.id,range},now);
      const cash=db.prepare('SELECT type,amount_minor AS amount FROM transactions WHERE account_id=? AND occurred_at<=? AND (? IS NULL OR occurred_at>=?)').all(a.id,to,from,from) as {type:string;amount:number}[];
      const total=(type:string)=>safeStatsNumber(cash.filter(c=>c.type===type).reduce((n,c)=>n+BigInt(c.amount),0n));
      return {id:a.id,currency:a.currency,pnlMinor:stats.currencies.find(c=>c.currency===a.currency)?.totalPnlMinor??0,tradeCount:stats.tradeCount,depositsMinor:total('deposit'),withdrawalsMinor:total('withdrawal')};
    });
    const rows=db.prepare('SELECT id,name,provider,categories_json AS categories,snapshot_json AS snapshot,last_synced_at AS lastSyncedAt,sync_error AS syncError FROM exchange_connections ORDER BY created_at,id').all() as {id:string;name:string;provider:ExchangeOverview['provider'];categories:string;snapshot:string;lastSyncedAt:string|null;syncError:string|null}[];
    const exchanges=rows.map(r=>{
      const s=JSON.parse(r.snapshot) as ExchangeSnapshot;
      const read=(table:'exchange_executions'|'exchange_income')=>(db.prepare(`SELECT payload_json AS payload FROM ${table} WHERE connection_id=? AND occurred_at<=? AND (? IS NULL OR occurred_at>=?) ORDER BY occurred_at,external_id`).all(r.id,to,from,from) as {payload:string}[]).map(r=>JSON.parse(r.payload));
      return aggregateExchange({id:r.id,name:r.name,provider:r.provider,categories:JSON.parse(r.categories),hasFutures:Boolean(s.futures),lastSyncedAt:r.lastSyncedAt,syncError:r.syncError,balances:s.balances,futuresBalances:s.futures?.balances??[],positions:s.positions??null,historyFrom:s.historyFrom,historyTo:s.historyTo,truncated:Boolean(s.futures?.truncated||s.warnings.includes('HISTORY_TRUNCATED'))},read('exchange_executions'),read('exchange_income'),utcOffsetMinutes);
    });
    return {range,from,to,generatedAt:to,manual,exchanges};
  })();
}
