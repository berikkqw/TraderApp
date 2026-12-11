import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { openDatabase, runMigrations } from './db.js';
import { migrations } from './migrations/index.js';
import { createAccount, createTransaction } from './accounts.js';
import { getPortfolioOverview } from './portfolio-overview.js';
import { ExchangeService } from './exchange-service.js';
import type { ExchangeFetchResult } from './exchange-client.js';
import type { ExchangeIncome } from '../shared/exchanges.js';
const now=new Date('2026-10-24T12:00:00Z'),at='2026-10-24T00:00:00Z';
let db:Database.Database;
beforeEach(()=>{vi.spyOn(Date,'now').mockReturnValue(now.getTime());db=openDatabase(':memory:');});afterEach(()=>{if(db.open)db.close();vi.restoreAllMocks();});
function income(type:string,amount:string,id=type,asset='USDT',occurredAt=at):ExchangeIncome{return {type,amount,externalId:id,asset,occurredAt,symbol:'BTCUSDT'};}
const snapshot=(items:ExchangeIncome[]):ExchangeFetchResult=>({accountIdentity:'42',balances:[],positions:[],futures:{balances:[{asset:'USDT',walletBalance:'100',available:'90',equity:'105',usdValue:null,borrowed:null,locked:null}],income:items,truncated:false},totalEquityUsd:null,totalWalletBalanceUsd:null,warnings:[],historyFrom:'2026-10-01T00:00:00Z',historyTo:now.toISOString(),executions:[{category:'linear',externalId:'1',orderId:'1',symbol:'BTCUSDT',side:'sell',quantity:'0.01',price:'60000',value:'600',realizedPnl:'10',fee:'1',feeAsset:'USDT',occurredAt:at}]});
function insert(id:string,data:ExchangeFetchResult,categories=['spot','linear']){
 db.prepare("INSERT INTO exchange_connections VALUES(?,?,?,'global',?,NULL,'[\"BTCUSDT\"]',?,30,?,'connected',NULL,?,?,?)").run(id,id,'binance',id,JSON.stringify(categories),JSON.stringify(data),now.toISOString(),at,at);
 for(const e of data.executions)db.prepare('INSERT INTO exchange_executions VALUES(?,?,?,?,?,?)').run(id,e.category,e.symbol,e.externalId,e.occurredAt,JSON.stringify(e));
 for(const i of data.futures?.income??[])db.prepare('INSERT INTO exchange_income VALUES(?,?,?,?,?)').run(id,i.type,i.externalId,i.occurredAt,JSON.stringify(i));
}
describe('separate account overview accounting',()=>{
 it('keeps each manual and exchange account separate; excludes transfers and double-counted fill P&L/fees',()=>{
  const manual=createAccount(db,{name:'Prop',broker:'',currency:'USD',type:'real',startingBalanceMinor:500000}).account;
  db.prepare("INSERT INTO trades(id,account_id,symbol,side,volume,entry_price,status,pnl_minor,opened_at,closed_at,created_at,updated_at) VALUES('manual',?,'EURUSD','buy',1,1.1,'closed',2500,?,?,?,?)").run(manual.id,at,at,at,at);
  createTransaction(db,{accountId:manual.id,type:'deposit',amountMinor:10000,occurredAt:at,note:''});
  insert('one',snapshot([income('REALIZED_PNL','10'),income('COMMISSION','-1'),income('FUNDING_FEE','-0.2'),income('TRANSFER','1000'),income('TRANSFER','-20','out'),income('BONUS','3')]));
  insert('two',snapshot([income('REALIZED_PNL','-2')]));
  const r=getPortfolioOverview(db,{range:'today'},now);
  expect(r.manual[0]).toMatchObject({pnlMinor:2500,currency:'USD',depositsMinor:10000});
  expect(r.exchanges[0].markets.find(m=>m.category==='linear')?.assets[0]).toMatchObject({asset:'USDT',realized:'10',fees:'1',funding:'-0.2',net:'8.8',turnover:'600',inflow:'1000',outflow:'20',other:'3',wins:1,losses:0});
  expect(r.exchanges[1].markets.find(m=>m.category==='linear')?.assets[0].net).toBe('-2');
  expect(JSON.stringify(r)).not.toMatch(/credentials|identity_hash|apiKey|apiSecret/);
 });
 it('uses session day boundaries and separates USDT, USDC and fees paid in BNB',()=>{
  insert('a',snapshot([income('REALIZED_PNL','1','old','USDT','2026-10-23T18:59:59Z'),income('REALIZED_PNL','2','today','USDT','2026-10-23T19:00:00Z'),income('REALIZED_PNL','3','usdc','USDC'),income('COMMISSION','-0.000000001','fee','BNB')]));
  const r=getPortfolioOverview(db,{range:'today'},now).exchanges[0].markets.find(m=>m.category==='linear')!;
  expect(r.assets.find(a=>a.asset==='USDT')?.realized).toBe('2');expect(r.assets.find(a=>a.asset==='USDC')?.net).toBe('3');expect(r.assets.find(a=>a.asset==='BNB')?.net).toBe('-0.000000001');
  expect(getPortfolioOverview(db,{range:'all'},now).exchanges[0].markets.find(m=>m.category==='linear')?.assets.find(a=>a.asset==='USDT')?.realized).toBe('3');
 });
 it('shows Spot turnover and fees without inventing P&L or win rate',()=>{
  const data=snapshot([]);delete data.futures;data.executions=[{...data.executions[0],category:'spot',value:null,price:'0.00000001',quantity:'0.00000001',fee:'0.000000001',feeAsset:'BNB'}];
  insert('a',data,['spot']);const r=getPortfolioOverview(db,{range:'all'},now).exchanges[0].markets[0];
  expect(r.assets.find(a=>a.asset==='USDT')).toMatchObject({turnover:'0.0000000000000001',net:null,realized:null});
  expect(r.assets.find(a=>a.asset==='BNB')?.fees).toBe('0.000000001');
 });
 it('retains income across rolling imports, deduplicates by type/id, and deletes only with its connection',async()=>{
  const client={test:vi.fn(),snapshot:vi.fn().mockResolvedValue(snapshot([income('REALIZED_PNL','10','same'),income('COMMISSION','-1','same')]))};
  const service=new ExchangeService(db,{available:()=>true,encrypt:s=>Buffer.from(s),decrypt:b=>b.toString()},client,()=>now.getTime());
  const first=await service.connect({provider:'binance',region:'global',apiKey:'test-only-key',apiSecret:'test-only-secret',name:'test',symbols:['BTCUSDT'],categories:['spot','linear'],historyDays:1});
  await service.sync({id:first.connection.id});
  client.snapshot.mockResolvedValue(snapshot([]));await service.sync({id:first.connection.id});
  expect(db.prepare('SELECT count(*) AS n FROM exchange_income').get()).toEqual({n:2});
  expect(getPortfolioOverview(db,{range:'all'},now).exchanges[0].markets.find(m=>m.category==='linear')?.assets[0].net).toBe('9');
  service.delete({id:first.connection.id});expect(db.prepare('SELECT count(*) AS n FROM exchange_income').get()).toEqual({n:0});
 });
 it('migrates already-saved futures income without changing balances',()=>{
  db.close();db=openDatabase(':memory:',migrations.filter(m=>m.version<22));const data=snapshot([income('REALIZED_PNL','7')]);
  db.prepare("INSERT INTO exchange_connections VALUES('a','Binance','binance','global','a',NULL,'[]','[\"linear\"]',30,?,'connected',NULL,?,?,?)").run(JSON.stringify(data),at,at,at);
  runMigrations(db);runMigrations(db);
  expect(db.prepare('SELECT count(*) AS n FROM exchange_income').get()).toEqual({n:1});
  expect(getPortfolioOverview(db,{range:'all'},now).exchanges[0].markets[0].assets[0]).toMatchObject({net:'7'});
  expect(JSON.parse((db.prepare("SELECT snapshot_json AS s FROM exchange_connections").get() as {s:string}).s)).toEqual(data);
 });
 it.each([null,{}, {range:'all',id:'other'},{range:'bad'}])('rejects malformed portfolio requests',request=>expect(()=>getPortfolioOverview(db,request,now)).toThrow('VALIDATION_ERROR'));
});
