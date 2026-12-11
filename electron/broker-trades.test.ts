import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { openDatabase } from './db.js';
import { createAccount, getAccount } from './accounts.js';
import { createTradePlan, getPlanningSnapshot, getTradeRecord, saveDailyPlan, unlinkTrade } from './trade-plans.js';
import { markBrokerLimitWarnings, syncBrokerTrades } from './broker-trades.js';
import { filterImportedTrades } from './broker-ledger.js';
import { mapMt5Deals } from '../src/domain/mt5.js';
import type { Mt5Deal, Mt5Position } from '../shared/mt5.js';

const clock=Date.parse('2026-10-13T10:00:00.000Z');
let db:Database.Database, accountId:string, instrumentId:string;
function today() { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function deal(ticket:string, extra:Partial<Mt5Deal>={}):Mt5Deal { return {ticket,order:ticket,position_id:'500',time:(clock+1000)/1000,time_msc:clock+1000,type:0,entry:0,volume:1,price:1.1,profit:0,commission:0,swap:0,fee:0,symbol:'EURUSD',comment:'',...extra}; }
function position(extra:Partial<Mt5Position>={}):Mt5Position { return {ticket:'500',identifier:'500',time:(clock+1000)/1000,time_msc:clock+1000,type:0,volume:1,price_open:1.1,price_current:1.1005,sl:1.099,tp:1.102,profit:50,swap:0,symbol:'EURUSD',...extra}; }
function plan() {
  const strategyId='strategy:template:smc';
  const rules=db.prepare('SELECT id FROM strategy_rules WHERE strategy_id=?').all(strategyId) as {id:string}[];
  return createTradePlan(db,{accountId,instrumentId,strategyId,side:'buy',checkedRuleIds:rules.map(row=>row.id),setup:'Sweep and structure confirmation',screenshotId:'fixture.png',entry:1.1,stopLoss:1.099,takeProfit:1.102,riskPercent:1},{validateScreenshot:()=>true});
}
function sync(positions:Mt5Position[],deals:Mt5Deal[]) { vi.setSystemTime(clock+10000); return db.transaction(()=>syncBrokerTrades(db,accountId,positions,mapMt5Deals(deals).trades,deals))(); }
beforeEach(()=>{
  vi.useFakeTimers();vi.setSystemTime(clock);db=openDatabase(':memory:');
  accountId=createAccount(db,{name:'XM test',broker:'XM',type:'demo',currency:'USD',startingBalanceMinor:1_000_000}).account.id;
  db.prepare("UPDATE accounts SET source='mt5',broker_balance_minor=1000000 WHERE id=?").run(accountId);
  instrumentId=(db.prepare("SELECT id FROM instruments WHERE symbol='EURUSD'").get() as {id:string}).id;
  saveDailyPlan(db,{accountId,date:today(),biases:[],maxTrades:5,maxLossMinor:50000,strategyIds:[],news:[],notes:''});
});
afterEach(()=>{db.close();vi.useRealTimers();});
describe('MT5 plan linking and realized ledger',()=>{
  it('merges a position into the original plan once, preserving pre-trade evidence',()=>{
    const original=plan();const deals=[deal('501')];
    sync([position()],deals);
    const linked=getTradeRecord(db,original.id);
    expect(linked).toMatchObject({status:'open',source:'mt5',isPlanned:true,externalTicket:'500',setup:original.setup,complianceFlags:[],floatingPnlMinor:5000});
    expect(linked.rules).toHaveLength(original.rules.length);expect(linked.rules.every(row=>!row.postHoc)).toBe(true);
    expect(sync([position()],deals).added).toBe(0);
    expect(db.prepare('SELECT count(*) n FROM trades').get()).toEqual({n:1});
  });
  it('advances revisions even for same-millisecond syncs and clocks behind a prior review',()=>{
    const original=plan();sync([position()],[deal('501')]);
    const first=getTradeRecord(db,original.id).updatedAt;
    sync([position()],[deal('501')]);
    expect(getTradeRecord(db,original.id).updatedAt>first).toBe(true);
    const newer=new Date(clock+10050).toISOString();
    db.prepare('UPDATE trades SET updated_at=? WHERE id=?').run(newer,original.id);
    sync([position()],[deal('501')]);
    expect(getTradeRecord(db,original.id).updatedAt>newer).toBe(true);
  });
  it('normalizes broker suffix and records deviation/removed SL warnings',()=>{
    const original=plan();sync([position({symbol:'EURUSDm',volume:1.2,sl:0,tp:1.103})],[deal('501',{symbol:'EURUSDm',volume:1.2})]);
    expect(getTradeRecord(db,original.id).complianceFlags).toEqual(expect.arrayContaining(['LOT_DEVIATION','OVERSIZED_LOT','SL_REMOVED','TP_CHANGED']));
  });
  it('records partial realized exits once without flagging a smaller remaining position',()=>{
    const original=plan(), opening=deal('501');sync([position()],[opening]);
    const half=deal('502',{entry:1,type:1,volume:.4,price:1.101,profit:40,time_msc:clock+2000});
    sync([position({volume:.6})],[opening,half]);
    expect(getAccount(db,{id:accountId}).account.currentBalanceMinor).toBe(1_004_000);
    expect(getTradeRecord(db,original.id)).toMatchObject({status:'open',lots:.6,pnlMinor:4000,complianceFlags:[]});
    const rest=deal('503',{entry:1,type:1,volume:.6,price:1.102,profit:120,time_msc:clock+3000});
    sync([],[opening,half,rest]);sync([],[opening,half,rest]);
    expect(getAccount(db,{id:accountId}).account.currentBalanceMinor).toBe(1_016_000);
    expect(getTradeRecord(db,original.id)).toMatchObject({status:'closed',pnlMinor:16000,isPlanned:true,complianceFlags:[]});
    expect(db.prepare('SELECT count(*) n FROM trades').get()).toEqual({n:1});
    expect(db.prepare('SELECT count(*) n FROM broker_realizations').get()).toEqual({n:2});
    expect(filterImportedTrades(db,accountId,mapMt5Deals([opening,half,rest]).trades)).toMatchObject({fresh:[],duplicates:2});
    expect(getPlanningSnapshot(db,{accountId,date:today()}).discipline.realizedPnlMinor).toBe(16000);
  });
  it('retains earlier realizations on a positions-only snapshot without false lot deviations',()=>{
    const original=plan(), opening=deal('501');
    const half=deal('502',{entry:1,type:1,volume:.4,price:1.101,profit:40,time_msc:clock+2000});
    sync([position({volume:.6})],[opening,half]);
    sync([position({volume:.6})],[]);
    expect(getTradeRecord(db,original.id)).toMatchObject({status:'open',lots:.6,pnlMinor:4000,complianceFlags:[]});
    expect(getAccount(db,{id:accountId}).account.currentBalanceMinor).toBe(1_004_000);
    expect(db.prepare('SELECT count(*) n FROM broker_realizations').get()).toEqual({n:1});
  });
  it('does not regress cumulative closure when an older partial history is replayed',()=>{
    const original=plan(), opening=deal('501');
    const half=deal('502',{entry:1,type:1,volume:.4,price:1.101,profit:40,time_msc:clock+2000});
    const rest=deal('503',{entry:1,type:1,volume:.6,price:1.102,profit:120,time_msc:clock+3000});
    sync([],[opening,half,rest]);
    const completed=getTradeRecord(db,original.id);
    sync([],[opening,half]);
    expect(getTradeRecord(db,original.id)).toMatchObject({
      status:'closed',lots:1,pnlMinor:16000,closedAt:completed.closedAt,exitPrice:completed.exitPrice,complianceFlags:[],
    });
    sync([position({volume:.6,sl:0})],[opening,half]);
    expect(getTradeRecord(db,original.id)).toMatchObject({status:'closed',pnlMinor:16000,complianceFlags:[]});
    expect(getAccount(db,{id:accountId}).account.currentBalanceMinor).toBe(1_016_000);
  });
  it('does not invent final closure when only a partial exit is known and position data is absent',()=>{
    const original=plan(), opening=deal('501');sync([position()],[opening]);
    const half=deal('502',{entry:1,type:1,volume:.4,price:1.101,profit:40,time_msc:clock+2000});
    const result=sync([],[opening,half]);
    expect(result.warnings).not.toEqual([]);
    expect(getTradeRecord(db,original.id)).toMatchObject({status:'open',lots:.6,pnlMinor:4000,closedAt:null,floatingPnlMinor:null});
  });
  it('uses later deal volume when the positions snapshot preceded a partial close',()=>{
    const original=plan(), opening=deal('501');
    const half=deal('502',{entry:1,type:1,volume:.4,price:1.101,profit:40,time_msc:clock+2000});
    const result=sync([position()],[opening,half]);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(getTradeRecord(db,original.id)).toMatchObject({status:'open',lots:.6,pnlMinor:4000,complianceFlags:[],floatingPnlMinor:null});
  });
  it('preserves previously observed stop-removal evidence when later history omits stops',()=>{
    const original=plan(), opening=deal('501');
    sync([position({sl:0})],[opening]);
    sync([],[opening,deal('502',{entry:1,type:1,price:1.102,profit:200,time_msc:clock+2000})]);
    expect(getTradeRecord(db,original.id).complianceFlags).toEqual(['SL_REMOVED']);
  });
  it('links history first seen closed without inventing SL-removal evidence',()=>{
    const original=plan();sync([],[deal('501'),deal('502',{entry:1,type:1,price:1.102,profit:200,time_msc:clock+2000})]);
    expect(getTradeRecord(db,original.id)).toMatchObject({status:'closed',isPlanned:true,complianceFlags:[]});
  });
  it('leaves ambiguous plans pending and reports candidates in the unplanned inbox',()=>{
    const first=plan(),second=plan();sync([position()],[deal('501')]);
    const snapshot=getPlanningSnapshot(db,{accountId,date:today()});
    const actual=snapshot.trades.find(row=>row.status==='open')!;
    expect(actual.isPlanned).toBe(false);expect(actual.candidatePlanIds.sort()).toEqual([first.id,second.id].sort());
    expect(actual.complianceFlags).toEqual(expect.arrayContaining(['UNPLANNED_TRADE','AMBIGUOUS_MATCH']));
  });
  it('does not match a late/outside-price execution or a trade preceding plan creation',()=>{
    const original=plan();sync([position({price_open:1.11})],[deal('501',{price:1.11})]);
    expect(getTradeRecord(db,original.id).status).toBe('planned');
    expect(getPlanningSnapshot(db,{accountId,date:today()}).trades.filter(row=>!row.isPlanned)).toHaveLength(1);
  });
  it('unlink preserves balance and prevents silent auto-relink on subsequent syncs',()=>{
    const original=plan(),deals=[deal('501')];sync([position()],deals);
    const linked=getTradeRecord(db,original.id);unlinkTrade(db,{id:linked.id,expectedUpdatedAt:linked.updatedAt});
    sync([position()],deals);
    const rows=getPlanningSnapshot(db,{accountId,date:today()}).trades;
    expect(rows.find(row=>row.id===original.id)?.status).toBe('cancelled');
    expect(rows.filter(row=>row.status==='open')).toHaveLength(1);
    expect(rows.find(row=>row.status==='open')?.isPlanned).toBe(false);
    expect(getAccount(db,{id:accountId}).account.currentBalanceMinor).toBe(1_000_000);
  });
  it('separates a netting reversal with the same position identifier into two cycles',()=>{
    const original=plan();const reversal=deal('502',{entry:2,type:1,volume:2,price:1.102,profit:200,time_msc:clock+2000});
    sync([position({type:1,price_open:1.102,time_msc:clock+1000})],[deal('501'),reversal]);
    const rows=getPlanningSnapshot(db,{accountId,date:today()}).trades;
    expect(rows).toHaveLength(2);expect(getTradeRecord(db,original.id).status).toBe('closed');
    expect(rows.find(row=>row.side==='sell')).toMatchObject({status:'open',isPlanned:false,openedAt:new Date(clock+2000).toISOString()});
    expect(getAccount(db,{id:accountId}).account.currentBalanceMinor).toBe(1_020_000);
  });
  it('keeps a known reversed cycle when a later position snapshot contains no history',()=>{
    const original=plan(), opening=deal('501');sync([position()],[opening]);
    const reversal=deal('502',{entry:2,type:1,volume:2,price:1.102,profit:200,time_msc:clock+2000});
    const reversedPosition=position({ticket:'502',type:1,price_open:1.102,time_msc:clock+1000});
    sync([reversedPosition],[opening,reversal]);
    const before=getPlanningSnapshot(db,{accountId,date:today()}).trades.find(row=>row.side==='sell')!;
    sync([reversedPosition],[]);
    const rows=getPlanningSnapshot(db,{accountId,date:today()}).trades;
    expect(rows).toHaveLength(2);
    expect(rows.find(row=>row.side==='sell')).toMatchObject({id:before.id,openedAt:new Date(clock+2000).toISOString(),status:'open'});
    expect(getTradeRecord(db,original.id).pnlMinor).toBe(20000);
  });
  it('replays duplicate deal rows once when deriving reversal cycles',()=>{
    plan();const opening=deal('501'), reversal=deal('502',{entry:2,type:1,volume:2,price:1.102,profit:200,time_msc:clock+2000});
    sync([position({ticket:'502',type:1,price_open:1.102})],[opening,opening,reversal,reversal]);
    const rows=getPlanningSnapshot(db,{accountId,date:today()}).trades;
    expect(rows).toHaveLength(2);
    expect(rows.find(row=>row.side==='sell')).toMatchObject({status:'open',openedAt:new Date(clock+2000).toISOString()});
    expect(getAccount(db,{id:accountId}).account.currentBalanceMinor).toBe(1_020_000);
  });
  it('flags a linked planned execution after an earlier realized daily loss',()=>{
    const original=plan();
    const lossOpening=deal('401',{position_id:'400',type:1,time_msc:clock-3000});
    const lossClose=deal('402',{position_id:'400',entry:1,type:0,price:1.106,profit:-600,time_msc:clock-1000});
    sync([position()],[lossOpening,lossClose,deal('501')]);
    expect(getTradeRecord(db,original.id).complianceFlags).toContain('DAILY_LOSS_LIMIT');
  });
  it('assigns simultaneous execution count warnings in deterministic order',()=>{
    saveDailyPlan(db,{accountId,date:today(),biases:[],maxTrades:1,maxLossMinor:50000,strategyIds:[],news:[],notes:''});
    sync([position(),position({ticket:'600',identifier:'600'})],[deal('501'),deal('601',{position_id:'600'})]);
    const rows=getPlanningSnapshot(db,{accountId,date:today()}).trades.sort((a,b)=>a.id<b.id?-1:1);
    expect(rows[0]!.complianceFlags).not.toContain('DAILY_TRADE_LIMIT');
    expect(rows[1]!.complianceFlags).toContain('DAILY_TRADE_LIMIT');
  });
  it('advances revisions only when a daily warning changes evidence',()=>{
    sync([position(),position({ticket:'600',identifier:'600'})],[deal('501'),deal('601',{position_id:'600'})]);
    const rows=getPlanningSnapshot(db,{accountId,date:today()}).trades.sort((a,b)=>a.id<b.id?-1:1);
    saveDailyPlan(db,{accountId,date:today(),biases:[],maxTrades:1,maxLossMinor:50000,strategyIds:[],news:[],notes:''});
    markBrokerLimitWarnings(db,accountId);
    const warned=getTradeRecord(db,rows[1]!.id);
    expect(warned.updatedAt>rows[1]!.updatedAt).toBe(true);
    expect(getTradeRecord(db,rows[0]!.id).updatedAt).toBe(rows[0]!.updatedAt);
    markBrokerLimitWarnings(db,accountId);
    expect(getTradeRecord(db,rows[1]!.id).updatedAt).toBe(warned.updatedAt);
  });
  it('rejects changed immutable ticket identity before mutating the realized ledger',()=>{
    const mapped=mapMt5Deals([deal('501'),deal('502',{entry:1,type:1,price:1.102,profit:200,time_msc:clock+2000})]).trades;
    db.transaction(()=>syncBrokerTrades(db,accountId,[],mapped,[]))();
    for (const changes of [{externalPositionId:'other'}, {side:'sell'}, {entryPrice:1.101}, {openedAt:new Date(clock).toISOString()}]) {
      expect(()=>filterImportedTrades(db,accountId,[{...mapped[0]!,...changes} as typeof mapped[number]])).toThrow('IMPORT_TICKET_CONFLICT');
    }
    expect(getAccount(db,{id:accountId}).account.currentBalanceMinor).toBe(1_020_000);
  });
  it('flags an unplanned trade which exceeds the daily trade limit',()=>{
    saveDailyPlan(db,{accountId,date:today(),biases:[],maxTrades:1,maxLossMinor:50000,strategyIds:[],news:[],notes:''});
    plan();sync([position({type:1})],[deal('501',{type:1})]);
    const actual=getPlanningSnapshot(db,{accountId,date:today()}).trades.find(row=>row.status==='open')!;
    expect(actual.complianceFlags).toContain('DAILY_TRADE_LIMIT');
  });
});
