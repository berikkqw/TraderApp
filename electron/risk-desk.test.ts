import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from './db';
import { RiskDesk } from './risk-desk';
import { createAccount } from './accounts';
import { saveSignalEvents } from './signal-archive';
import { saveManualLedger } from './manual-ledger';
import type { ExchangeConnection, ExchangeExecution } from '../shared/exchanges';
import type { SignalArchiveInput } from '../shared/signalArchive';
let db:ReturnType<typeof openDatabase>,desk:RiskDesk,now:number,c:ExchangeConnection;
function income(type:string,amount:string,id=type,asset='USDT') {const at=new Date(now-1000).toISOString(),item={externalId:id,type,amount,asset,symbol:'BTCUSDT',occurredAt:at};db.prepare('INSERT INTO exchange_income VALUES(?,?,?,?,?)').run('a',type,id,at,JSON.stringify(item));}
function signal(){const time=now/1000-100;const input:SignalArchiveInput={provider:'binance',symbol:'BTCUSDT',timeframe:'M15',confirmation:'M1',events:[{id:'entry',strategyId:'ict',analyzerId:'ict',stage:'entry',time,zone:{id:'zone',low:100,high:105,direction:'buy',knownAt:time-300},touchedAt:time-240,sweptAt:time-180,completedAt:time-60,entry:110,stopLoss:94,takeProfit:142,liquidity:95,structure:108}]};saveSignalEvents(db,input,now,b=>desk.recorded(b));return desk.signals()[0];}
function fill(id:string,side:'buy'|'sell',quantity:string,realizedPnl:string,offset:number,patch:Partial<ExchangeExecution>={}){const f:ExchangeExecution={externalId:id,orderId:id,category:'linear',symbol:'BTCUSDT',side,quantity,price:side==='buy'?'110':'120',value:null,fee:'.01',feeAsset:'USDT',realizedPnl,positionSide:'BOTH',occurredAt:new Date(now+offset).toISOString(),...patch};db.prepare('INSERT INTO exchange_executions VALUES(?,?,?,?,?,?)').run('a','linear',f.symbol,id,f.occurredAt,JSON.stringify(f));return `linear:${f.symbol}:${id}`;}
beforeEach(()=>{
 db=openDatabase(':memory:');now=Date.parse('2026-10-24T10:00:00Z');vi.spyOn(Date,'now').mockImplementation(()=>now);const at=new Date(now).toISOString();
 c={id:'a',name:'Binance A',provider:'binance',region:'global',symbols:['BTCUSDT'],categories:['spot','linear'],historyDays:30,hasCredentials:false,syncStatus:'connected',syncError:null,lastSyncedAt:at,executionCount:0,createdAt:at,balances:[],positions:[],totalEquityUsd:null,totalWalletBalanceUsd:null,warnings:[],historyFrom:'2026-10-01T00:00:00.000Z',historyTo:at,futures:{balances:[],income:[],truncated:false}};
 db.prepare("INSERT INTO exchange_connections VALUES(?,?,?,'global',?,NULL,?,?,30,?,'connected',NULL,?,?,?)").run('a','Binance A','binance','a','["BTCUSDT"]','["spot","linear"]',JSON.stringify(c),at,at,at);
 desk=new RiskDesk(db,{list:()=>[c],sync:async()=>{throw new Error('No network in tests');}},()=>now);
});
afterEach(()=>{desk.dispose();db.close();vi.restoreAllMocks();});
const enable=()=>desk.configure({account:'exchange:a:USDT',enabled:true,limit:.4,feePercent:.05,slippagePercent:.05});
describe('account protection persistence',()=>{
 it('counts realized P&L, signed fees and funding, excludes transfers, and latches until next local day',()=>{
  income('REALIZED_PNL','-.3');income('COMMISSION','-.1');income('FUNDING_FEE','-.05');income('TRANSFER','100');expect(enable().blocked).toBe(true);expect(desk.accounts()[0].netToday).toBeCloseTo(-.45);
  income('REALIZED_PNL','5','recovery');expect(desk.gate().blocked).toBe(true);expect(desk.accounts()[0].remaining).toBe(0);
  desk=new RiskDesk(db,{list:()=>[c],sync:async()=>{throw new Error();}},()=>now);expect(desk.gate().blocked).toBe(true);
  now+=86400000;c.lastSyncedAt=new Date(now).toISOString();expect(desk.gate().blocked).toBe(false);
 });
 it('shows distance to the net daily loss threshold after a profitable trade',()=>{income('REALIZED_PNL','2');enable();expect(desk.accounts()[0].remaining).toBe(2.4);});
 it('fails closed only for enabled protection with stale or incomplete history',()=>{
  c.lastSyncedAt=new Date(now-181000).toISOString();expect(desk.gate().blocked).toBe(false);expect(enable().blocked).toBe(true);expect(desk.accounts()[0].netToday).toBeNull();
  c.lastSyncedAt=new Date(now).toISOString();c.historyFrom=new Date(now-60000).toISOString();expect(desk.gate().blocked).toBe(true);
  c.historyFrom='2026-10-01T00:00:00Z';c.futures!.truncated=true;expect(desk.gate().blocked).toBe(true);
 });
 it('keeps currencies separate and unknown stop risk unknown',()=>{
  income('REALIZED_PNL','-100','other','USDC');c.positions=[{symbol:'BTCUSDT',category:'linear',positionIndex:0,side:'buy',quantity:'1',entryPrice:'110',markPrice:'111',unrealizedPnl:'1',pnlAsset:'USDT',stopLoss:null,takeProfit:null,stopCoverage:'unknown'}];
  expect(enable().blocked).toBe(false);expect(desk.accounts()[0]).toMatchObject({netToday:0,totalRisk:null});
 });
 it('includes closed manual results and respects that account currency independently',()=>{
  const a=createAccount(db,{name:'Manual',broker:'XM',currency:'USD',type:'real',startingBalanceMinor:10000}).account;
  saveManualLedger(db,{id:'manual1',expectedUpdatedAt:null,accountId:a.id,instrumentId:'instrument:EURUSD',side:'buy',status:'closed',entry:1.1,price:1.099,lots:.01,openedAt:new Date(now-30000).toISOString(),valuedAt:new Date(now-1000).toISOString(),notes:'',method:'contract',contractSize:100000,tickSize:1,tickValue:1,profitCurrency:'USD',conversionRate:1,commissionMinor:10,feesMinor:5,swapMinor:-5,grossOverrideMinor:null});
  expect(desk.accounts().find(r=>r.id===`manual:${a.id}`)?.netToday).toBe(-1.2);expect(desk.accounts()[0].netToday).toBe(0);
  expect(desk.configure({account:`manual:${a.id}`,enabled:true,limit:1,feePercent:0,slippagePercent:0}).blocked).toBe(true);
 });
 it('validates configuration without accepting unknown accounts or NaN',()=>{expect(()=>desk.configure({account:'missing',enabled:true,limit:1,feePercent:0,slippagePercent:0})).toThrow();expect(()=>desk.configure({account:'exchange:a:USDT',enabled:true,limit:NaN,feePercent:0,slippagePercent:0})).toThrow();});
});
describe('actual signal execution comparison',()=>{
 it('links a full decimal-quantity trade, includes selected signed funding once and supports unlinking',()=>{
  const s=signal();const keys=[fill('1','buy','.1','0',-90000),fill('2','buy','.2','0',-80000),fill('3','sell','.3','3',-500)];income('FUNDING_FEE','-.02');
  const request={account:'a',signalId:s.id,executionKeys:keys,fundingKeys:['FUNDING_FEE:FUNDING_FEE'],fundingReviewed:true};const trade=desk.link(request);
  expect(trade.net).toBeCloseTo(2.95);expect(trade.entry).toBeCloseTo(110);expect(desk.snapshot().statistics[0]).toMatchObject({count:1,wins:1});expect(()=>desk.link(request)).toThrow('ALREADY_LINKED');
  desk.unlink({id:trade.id});expect(desk.comparisons()).toHaveLength(0);expect(desk.choices({account:'a'}).executions.every(e=>!e.linked)).toBe(true);expect(desk.link(request).net).toBeCloseTo(2.95);
 });
 it('rejects incomplete import coverage even when selected quantities balance',()=>{
  const s=signal(),keys=[fill('1','buy','.3','0',-90000),fill('2','sell','.3','3',-500)],r={account:'a',signalId:s.id,executionKeys:keys,fundingKeys:[],fundingReviewed:true};
  c.futures!.truncated=true;expect(()=>desk.link(r)).toThrow('INCOMPLETE_TRADE');c.futures!.truncated=false;c.historyFrom=new Date(now-60000).toISOString();expect(()=>desk.link(r)).toThrow('INCOMPLETE_TRADE');
 });
 it('rejects partial/reversal trades, missing funding review, and currency mismatches',()=>{
  const s=signal(),a=fill('1','buy','.3','0',-90000),b=fill('2','sell','.2','2',-500);const req={account:'a',signalId:s.id,executionKeys:[a,b],fundingKeys:[],fundingReviewed:true};
  expect(()=>desk.link(req)).toThrow('INCOMPLETE_TRADE');expect(()=>desk.link({...req,fundingReviewed:false})).toThrow('REVIEW_REQUIRED');
  const rev=fill('3','sell','.4','4',-500);expect(()=>desk.link({...req,executionKeys:[a,rev]})).toThrow('INCOMPLETE_TRADE');
  const other=fill('4','sell','.3','3',-500,{feeAsset:'BNB'});expect(()=>desk.link({...req,executionKeys:[a,other]})).toThrow('CURRENCY_OR_SYMBOL');expect(desk.comparisons()).toHaveLength(0);
 });
 it('rejects mixed hedge sides or an opening fill that actually closes a previous position',()=>{
  const s=signal(),a=fill('1','buy','.3','0',-90000),b=fill('2','sell','.3','3',-500,{positionSide:'LONG'});const req={account:'a',signalId:s.id,executionKeys:[a,b],fundingKeys:[],fundingReviewed:true};expect(()=>desk.link(req)).toThrow('INCOMPLETE_TRADE');
  const x=fill('3','buy','.3','1',-90000),y=fill('4','sell','.3','3',-500);expect(()=>desk.link({...req,executionKeys:[x,y]})).toThrow('INCOMPLETE_TRADE');
 });
});
it('persists signal invalidation, rejects malformed observations, and expires unobserved entries',()=>{
 const s=signal();desk.observe({provider:'binance',symbol:'BTCUSDT',timeframe:'M1',price:93,barTime:now/1000-60,closed:[]});expect(desk.signals()[0].validity).toBe('invalid');
 desk.observe({provider:'binance',symbol:'BTCUSDT',timeframe:'M1',price:110,barTime:now/1000-60,closed:[]});expect(desk.signals()[0].validity).toBe('invalid');
 expect(()=>desk.observe({provider:'binance',symbol:'BTCUSDT',timeframe:'M1',price:0,barTime:now/1000,closed:[]})).toThrow();
 db.prepare("UPDATE signal_validity SET status='active' WHERE signal_id=?").run(s.id);now+=181000;expect(desk.signals()[0].validity).toBe('expired');
});
