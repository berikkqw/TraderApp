import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from './db';
import { createProp, getProp, payoutProp, accountSignals, updateProp } from './prop-accounts';
import { createAccount, createTransaction, getAccount, updateAccount, deleteAccount } from './accounts';
import { saveManualLedger, deleteManualLedger, listManualLedger } from './manual-ledger';
import { defaultPropRules } from '../src/domain/propAccounts';
import type { ManualLedgerInput } from '../shared/manualLedger';
import type { PropState } from '../shared/propAccounts';
const dbs:ReturnType<typeof openDatabase>[]=[];
afterEach(()=>{for(const db of dbs.splice(0))db.close();vi.useRealTimers();});
function fixture(){
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  const db=openDatabase(':memory:');dbs.push(db);
  const request={account:{name:'Prop 5K',broker:'Example',type:'demo' as const,currency:'USD' as const,startingBalanceMinor:500000},rules:{...defaultPropRules,company:'Example'}};
  const {details}=createProp(db,request);vi.setSystemTime(new Date('2026-01-15T00:00:00.000Z'));
  const input:ManualLedgerInput={id:'trade-1',accountId:details.account.id,expectedUpdatedAt:null,instrumentId:'instrument:EURUSD',side:'buy',status:'closed',entry:1.1,price:1.11,lots:1,openedAt:'2026-01-02T10:00:00.000Z',valuedAt:'2026-01-02T11:00:00.000Z',notes:'Actual execution',method:'contract',contractSize:100000,tickSize:1,tickValue:1,profitCurrency:'USD',conversionRate:1,commissionMinor:0,feesMinor:0,swapMinor:0,grossOverrideMinor:null};
  return {db,details,input,request};
}
function payoutRequest(s:PropState){return {accountId:s.accountId,cycleId:s.cycle.id,expectedBalanceMinor:s.metrics.balanceMinor,expectedPayoutMinor:s.metrics.distributableMinor,expectedTraderMinor:s.metrics.traderMinor};}
function seedSignal(db:ReturnType<typeof openDatabase>,stage='entry'){
  const event={id:'signal-1',stage,time:Date.parse('2026-01-02T09:59:00Z')/1000,strategyId:'strategy:template:ict',analyzerId:'ict',zone:{id:'z',low:1.09,high:1.1,direction:'buy',knownAt:0},entry:1.1,stopLoss:1.09,takeProfit:1.12};
  db.prepare('INSERT INTO signal_archive VALUES (?,?,?,?,?,?,?,?,?,?)').run(event.id,'forex','EURUSD','M15','M1',event.time,stage,'buy',JSON.stringify(event),'2026-01-02T09:59:00.000Z');return event;
}
describe('prop accounts, actual signal execution and payouts',()=>{
  it('creates account and rules atomically; normal accounts stay unchanged',()=>{
    const {db,request}=fixture();expect(()=>createProp(db,{...request,rules:{...request.rules,initialCapitalMinor:1}})).toThrow();
    expect(db.prepare('SELECT COUNT(*) AS n FROM accounts').get()).toEqual({n:1});
    const manual=createAccount(db,request.account);expect(getProp(db,{accountId:manual.account.id})).toBeNull();
    const prop=db.prepare('SELECT account_id AS id FROM prop_accounts').get() as {id:string};
    expect(getAccount(db,{id:prop.id}).account.isProp).toBe(true);
    expect(()=>db.prepare("UPDATE accounts SET source='mt5' WHERE id=?").run(prop.id)).toThrow('PROP_HISTORY_LOCKED');
  });
  it('books $1000 once, splits 80/20 and resets only period, never trade history',()=>{
    const {db,details,input}=fixture();saveManualLedger(db,input);
    const before=getProp(db,{accountId:details.account.id})!;expect(before.metrics.balanceMinor).toBe(600000);
    const result=payoutProp(db,payoutRequest(before));
    expect(getAccount(db,{id:details.account.id}).account).toMatchObject({currentBalanceMinor:500000,withdrawalsMinor:100000,closedPnlMinor:100000});
    expect(result.metrics).toMatchObject({cycleProfitMinor:0,distributableMinor:0,balanceMinor:500000});
    expect(result.history.find(c=>c.endedAt)).toMatchObject({payoutMinor:100000,traderMinor:80000,companyMinor:20000});
    expect(listManualLedger(db,{accountId:details.account.id}).rows).toHaveLength(1);
    expect(()=>payoutProp(db,payoutRequest(before))).toThrow('PROP_CONFLICT');
  });
  it('includes commissions/fees/swaps; selecting signal alone creates no P&L',()=>{
    const {db,input,details}=fixture();seedSignal(db);
    expect(accountSignals(db,{accountId:details.account.id})[0]).toMatchObject({netMinor:0,linkedTrades:0});
    expect(getAccount(db,{id:details.account.id}).account.currentBalanceMinor).toBe(500000);
    const row=saveManualLedger(db,{...input,signalId:'signal-1',commissionMinor:700,feesMinor:100,swapMinor:-200});
    expect(row.netMinor).toBe(99000);expect(row.signal?.id).toBe('signal-1');expect(row.trade.isPlanned).toBe(false);
    expect(row.trade.strategyId).toBe('strategy:template:ict');
    expect(accountSignals(db,{accountId:details.account.id})[0]).toMatchObject({netMinor:99000,linkedTrades:1});
    const edited=saveManualLedger(db,{...row.input,price:1.105});
    expect(accountSignals(db,{accountId:details.account.id})[0].netMinor).toBe(49000);
    deleteManualLedger(db,{id:edited.trade.id,expectedUpdatedAt:edited.trade.updatedAt});
    expect(accountSignals(db,{accountId:details.account.id})[0].netMinor).toBe(0);
  });
  it('rejects zone-only, future, wrong symbol and opposite-direction signals atomically',()=>{
    const {db,input}=fixture();seedSignal(db,'zone');expect(()=>saveManualLedger(db,{...input,signalId:'signal-1'})).toThrow();
    db.prepare('DELETE FROM signal_archive').run();seedSignal(db);
    for(const patch of [{side:'sell'},{instrumentId:'instrument:GBPUSD'},{openedAt:'2026-01-02T09:00:00.000Z'},{strategyId:'strategy:template:smc'}])expect(()=>saveManualLedger(db,{...input,...patch,signalId:'signal-1'})).toThrow();
    expect(db.prepare('SELECT COUNT(*) n FROM trades').get()).toEqual({n:0});
  });
  it('never credits open floating profits and blocks payout until closed',()=>{
    const {db,details,input}=fixture();saveManualLedger(db,{...input,status:'open'});
    const s=getProp(db,{accountId:details.account.id})!;expect(s.metrics.equityMinor).toBe(600000);expect(s.metrics.balanceMinor).toBe(500000);
    expect(()=>payoutProp(db,payoutRequest(s))).toThrow('PROP_PAYOUT_BLOCKED');
  });
  it('detects changed balance or split after confirmation and never pays deposits',()=>{
    const {db,details,input}=fixture();saveManualLedger(db,input);const s=getProp(db,{accountId:details.account.id})!;
    updateProp(db,{accountId:s.accountId,cycleId:s.cycle.id,rules:{...s.rules,traderSharePercent:90}});
    expect(()=>payoutProp(db,payoutRequest(s))).toThrow('PROP_CONFLICT');
    createTransaction(db,{accountId:s.accountId,type:'deposit',amountMinor:100000,occurredAt:'2026-01-15T00:00:00.000Z',note:'Extra cash'});
    const next=getProp(db,{accountId:s.accountId})!;expect(next.metrics.distributableMinor).toBe(100000);
    expect(()=>payoutProp(db,payoutRequest(s))).toThrow('PROP_CONFLICT');
  });
  it('preserves completed financial history while allowing whole-account deletion',()=>{
    const {db,details,input,request}=fixture();const row=saveManualLedger(db,input);payoutProp(db,payoutRequest(getProp(db,{accountId:details.account.id})!));
    expect(()=>deleteManualLedger(db,{id:row.trade.id,expectedUpdatedAt:row.trade.updatedAt})).toThrow('PROP_HISTORY_LOCKED');
    expect(()=>saveManualLedger(db,{...row.input,price:1.12})).toThrow('PROP_HISTORY_LOCKED');
    expect(()=>updateAccount(db,{...request.account,id:details.account.id,startingBalanceMinor:600000})).toThrow('PROP_HISTORY_LOCKED');
    const cash=db.prepare('SELECT id FROM transactions').get() as {id:string};
    expect(()=>db.prepare('DELETE FROM transactions WHERE id=?').run(cash.id)).toThrow('PROP_HISTORY_LOCKED');
    expect(()=>deleteAccount(db,{id:details.account.id})).not.toThrow();
    expect(db.prepare('SELECT COUNT(*) n FROM prop_cycles').get()).toEqual({n:0});
  });
  it('supports recording an existing period but prevents silently backdating across it',()=>{
    const {db,request}=fixture();const result=createProp(db,{...request,startedAt:'2025-12-01T00:00:00.000Z'});
    expect(result.prop.metrics.dueAt).toBe('2025-12-15T00:00:00.000Z');
    expect(()=>createTransaction(db,{accountId:result.details.account.id,type:'deposit',amountMinor:100,occurredAt:'2025-11-30T00:00:00.000Z',note:''})).toThrow('PROP_HISTORY_LOCKED');
  });
});
