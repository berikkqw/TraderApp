import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { PropCycle, PropState, PropTrade, PropCash, SignalChoice } from '../shared/propAccounts.js';
import type { ArchivedSignal } from '../shared/signalArchive.js';
import { propMetrics, validatePropRules } from '../src/domain/propAccounts.js';
import { createAccount, getAccount } from './accounts.js';

function object(v: unknown, keys: string[]): Record<string, unknown> {
  if (!v || typeof v!=='object' || Array.isArray(v) || Object.keys(v).length!==keys.length || keys.some(k=>!Object.hasOwn(v,k))) throw new Error('VALIDATION_ERROR');
  return v as Record<string,unknown>;
}
function id(v:unknown): string { if(typeof v!=='string'||!v||v.length>300) throw new Error('VALIDATION_ERROR'); return v; }
const cycleColumns = `id,started_at AS startedAt,ended_at AS endedAt,opening_balance_minor AS openingBalanceMinor,payout_minor AS payoutMinor,trader_minor AS traderMinor,company_minor AS companyMinor,rules_json`;
function cycles(db:Database.Database,accountId:string):PropCycle[] {
  return (db.prepare(`SELECT ${cycleColumns} FROM prop_cycles WHERE account_id=? ORDER BY started_at DESC`).all(accountId) as (Omit<PropCycle,'rules'> & {rules_json:string})[]).map(({rules_json,...r})=>({...r,rules:JSON.parse(rules_json)}));
}
export function getProp(db:Database.Database, request:unknown, now=new Date().toISOString()):PropState|null {
  const accountId=id(object(request,['accountId']).accountId);
  const stored=db.prepare('SELECT rules_json FROM prop_accounts WHERE account_id=?').get(accountId) as {rules_json:string}|undefined;
  if(!stored) return null;
  const rules=validatePropRules(JSON.parse(stored.rules_json)), history=cycles(db,accountId), cycle=history.find(c=>c.endedAt===null)!;
  const trades=db.prepare(`SELECT opened_at AS openedAt,closed_at AS closedAt,pnl_minor AS pnlMinor,floating_pnl_minor AS floatingMinor,status FROM trades WHERE account_id=?`).all(accountId) as PropTrade[];
  const cash=db.prepare(`SELECT occurred_at AS at,CASE WHEN type='deposit' THEN amount_minor ELSE -amount_minor END AS amountMinor FROM transactions WHERE account_id=?`).all(accountId) as PropCash[];
  const metrics=propMetrics(rules,cycle,trades,cash,now);
  const actual=getAccount(db,{id:accountId}).account.currentBalanceMinor;
  // Old imported/backdated data must never silently authorize a wrong withdrawal.
  if(actual!==metrics.balanceMinor) { metrics.warnings.push('balanceMismatch'); metrics.payoutEligible=false; }
  return {accountId,rules,cycle,history,metrics};
}
export function createProp(db:Database.Database,request:unknown) {
  const row=object(request,['account','rules',...(request && typeof request==='object' && Object.hasOwn(request,'startedAt')?['startedAt']:[])]), rules=validatePropRules(row.rules);
  if (row.startedAt !== undefined && (typeof row.startedAt!=='string' || !Number.isFinite(Date.parse(row.startedAt)) || new Date(row.startedAt).toISOString()!==row.startedAt || Date.parse(row.startedAt)>Date.now())) throw new Error('VALIDATION_ERROR');
  return db.transaction(()=>{
    const details=createAccount(db,row.account);
    if(details.account.startingBalanceMinor!==rules.initialCapitalMinor) throw new Error('VALIDATION_ERROR');
    db.prepare('INSERT INTO prop_accounts(account_id,rules_json) VALUES (?,?)').run(details.account.id,JSON.stringify(rules));
    db.prepare('INSERT INTO prop_cycles(id,account_id,started_at,opening_balance_minor,rules_json) VALUES (?,?,?,?,?)').run(randomUUID(),details.account.id,row.startedAt??details.account.createdAt,rules.initialCapitalMinor,JSON.stringify(rules));
    return {details:getAccount(db,{id:details.account.id}),prop:getProp(db,{accountId:details.account.id})!};
  })();
}
export function updateProp(db:Database.Database,request:unknown):PropState {
  const row=object(request,['accountId','cycleId','rules']), accountId=id(row.accountId), rules=validatePropRules(row.rules);
  return db.transaction(()=>{
    const before=getProp(db,{accountId});
    if(!before||before.cycle.id!==row.cycleId) throw new Error('PROP_CONFLICT');
    if(rules.initialCapitalMinor!==before.rules.initialCapitalMinor) throw new Error('VALIDATION_ERROR');
    db.prepare('UPDATE prop_accounts SET rules_json=? WHERE account_id=?').run(JSON.stringify(rules),accountId);
    db.prepare('UPDATE prop_cycles SET rules_json=? WHERE id=?').run(JSON.stringify(rules),before.cycle.id);
    return getProp(db,{accountId})!;
  })();
}
export function payoutProp(db:Database.Database,request:unknown,now=new Date().toISOString()):PropState {
  const row=object(request,['accountId','cycleId','expectedBalanceMinor','expectedPayoutMinor','expectedTraderMinor']), accountId=id(row.accountId);
  return db.transaction(()=>{
    const s=getProp(db,{accountId},now);
    if(!s||s.cycle.id!==row.cycleId||s.metrics.balanceMinor!==row.expectedBalanceMinor||s.metrics.distributableMinor!==row.expectedPayoutMinor||s.metrics.traderMinor!==row.expectedTraderMinor) throw new Error('PROP_CONFLICT');
    if(!s.metrics.payoutEligible) throw new Error('PROP_PAYOUT_BLOCKED');
    const m=s.metrics;
    // Entire gross profit leaves the trading account, not just the trader's share.
    db.prepare(`INSERT INTO transactions(id,account_id,type,amount_minor,occurred_at,note,created_at,updated_at) VALUES (?,?,'withdrawal',?,?,?,?,?)`).run(randomUUID(),accountId,m.distributableMinor,now,`PROP_PAYOUT:${s.cycle.id}`,now,now);
    db.prepare('UPDATE prop_cycles SET ended_at=?,payout_minor=?,trader_minor=?,company_minor=? WHERE id=?').run(now,m.distributableMinor,m.traderMinor,m.companyMinor,s.cycle.id);
    // Next cycle begins after the payout event so it cannot be subtracted twice.
    const next=new Date(Date.parse(now)+1).toISOString();
    db.prepare('INSERT INTO prop_cycles(id,account_id,started_at,opening_balance_minor,rules_json) VALUES (?,?,?,?,?)').run(randomUUID(),accountId,next,m.balanceMinor-m.distributableMinor,JSON.stringify(s.rules));
    return getProp(db,{accountId},next)!;
  })();
}
export function accountSignals(db:Database.Database,request:unknown):SignalChoice[] {
  const accountId=id(object(request,['accountId']).accountId); getAccount(db,{id:accountId});
  return (db.prepare(`SELECT id,provider,symbol,timeframe,confirmation,event_json,recorded_at FROM signal_archive WHERE stage='entry' AND
    (id IN (SELECT id FROM signal_archive WHERE stage='entry' ORDER BY event_time DESC,id LIMIT 500) OR
     id IN (SELECT s.signal_id FROM trade_signals s JOIN trades t ON t.id=s.trade_id WHERE t.account_id=?))
    ORDER BY event_time DESC,id`).all(accountId) as {id:string;provider:ArchivedSignal['provider'];symbol:string;timeframe:ArchivedSignal['timeframe'];confirmation:ArchivedSignal['confirmation'];event_json:string;recorded_at:string}[]).map(r=>{
    const stats=db.prepare(`SELECT COUNT(*) AS count,COALESCE(SUM(CASE WHEN t.status='closed' THEN t.pnl_minor ELSE 0 END),0) AS net FROM trade_signals s JOIN trades t ON t.id=s.trade_id WHERE s.signal_id=? AND t.account_id=?`).get(r.id,accountId) as {count:number;net:number};
    return {id:r.id,provider:r.provider,symbol:r.symbol,timeframe:r.timeframe,confirmation:r.confirmation,event:JSON.parse(r.event_json),recordedAt:r.recorded_at,linkedTrades:stats.count,netMinor:stats.net};
  });
}
