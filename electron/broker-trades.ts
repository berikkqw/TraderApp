import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import type { ImportedTrade, Mt5Deal, Mt5Position } from '../shared/mt5.js';
import type { BrokerTradeObservation, ComplianceFlag, PlanMatchCandidate } from '../shared/tradePlans.js';
import { evaluateTradeCompliance, matchTradeToPlans, normalizeTradeSymbol } from '../src/domain/tradeMatcher.js';
import { exactTicket } from '../src/domain/mt5.js';
import { brokerMoney, filterImportedTrades } from './broker-ledger.js';
import { getPlanCandidates, getTradeRecord, linkTrade } from './trade-plans.js';

interface Cycle { key: string; positionId: string | null; openedAt: string; side: 'buy' | 'sell'; symbol: string; exits: ImportedTrade[]; position?: Mt5Position; history?: CycleHistory }
interface CycleHistory { key: string; openedAt: string; side: 'buy' | 'sell'; symbol: string; total: bigint; remaining: bigint; entry: number }
type Row = { id: string; external_ticket: string | null; external_position_id: string | null; ticket_kind: string | null; status: 'open'|'closed'; volume: number; entry_price: number; opened_at: string; closed_at: string|null; is_planned: number; match_suppressed: number; compliance_flags_json: string; stop_loss: number | null; take_profit: number | null; created_at: string; updated_at: string; valid_until: string | null; plan_entry: number | null; plan_sl: number | null; plan_tp: number | null; plan_lots: number | null; entry_tolerance: number | null; lot_deviation_percent: number | null };
function cycleKey(positionId: string | null, openedAt: string, side: string, fallback = '') { return JSON.stringify([positionId ?? fallback, openedAt, side]); }
function at(deal: Mt5Deal) { return deal.time_msc || deal.time * 1000; }

const volumeScale = 100_000_000n;
function volumeAtoms(value: number): bigint {
  if (!Number.isFinite(value) || value < 0 || value > 1e12) throw new Error('VALIDATION_ERROR');
  const parts = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value))!;
  const digits = BigInt(`${parts[1]}${parts[2] ?? ''}`), power = 8 + Number(parts[3] ?? 0) - (parts[2]?.length ?? 0);
  if (power >= 0) return digits * 10n ** BigInt(power);
  const divisor = 10n ** BigInt(-power);
  if (digits % divisor !== 0n) throw new Error('VALIDATION_ERROR');
  return digits / divisor;
}
function volumeNumber(value: bigint): number { return Number(value) / Number(volumeScale); }

/** Replay validated broker deals once. Reversal identifiers stay stable, cycles do not. */
function cycleHistory(deals: readonly Mt5Deal[]) {
  const active = new Map<string,CycleHistory>(), histories = new Map<string,CycleHistory>(), invalid = new Set<string>();
  const unique = new Map(deals.filter(row => row.type===0 || row.type===1).map(row => [exactTicket(row.ticket), row]));
  const sorted = [...unique.values()].sort((a,b) => at(a)-at(b) || (BigInt(a.ticket)<BigInt(b.ticket)?-1:1));
  for (const deal of sorted) {
    const positionId=exactTicket(deal.position_id), side=deal.type===0?'buy':'sell', volume=volumeAtoms(deal.volume);
    if (invalid.has(positionId)) continue;
    let current=active.get(positionId);
    if (deal.entry===0) {
      if (current && current.remaining>0n && (current.side!==side || current.symbol!==deal.symbol)) { invalid.add(positionId); continue; }
      if (!current || current.remaining===0n) {
        const openedAt=new Date(at(deal)).toISOString(), key=cycleKey(positionId,openedAt,side);
        current={key,openedAt,side,symbol:deal.symbol,total:0n,remaining:0n,entry:deal.price};
        active.set(positionId,current);histories.set(key,current);
      }
      current.entry=(current.entry*Number(current.remaining)+deal.price*Number(volume))/Number(current.remaining+volume);
      current.remaining+=volume;current.total+=volume;
    } else {
      if (!current || current.remaining===0n || current.side===side || current.symbol!==deal.symbol
        || (deal.entry===2 ? volume<=current.remaining : volume>current.remaining)) { invalid.add(positionId); continue; }
      if (deal.entry===2) {
        const remaining=volume-current.remaining;current.remaining=0n;
        const openedAt=new Date(at(deal)).toISOString(), key=cycleKey(positionId,openedAt,side);
        const next:CycleHistory={key,openedAt,side,symbol:deal.symbol,total:remaining,remaining,entry:deal.price};
        active.set(positionId,next);histories.set(key,next);
      } else current.remaining-=volume;
    }
  }
  for (const positionId of invalid) {
    active.delete(positionId);
    for (const key of histories.keys()) if (JSON.parse(key)[0]===positionId) histories.delete(key);
  }
  return {active,histories};
}
function groupCycles(db:Database.Database,accountId:string,positions: readonly Mt5Position[], exits: readonly ImportedTrade[], deals: readonly Mt5Deal[], warnings:string[]): Cycle[] {
  const cycles = new Map<string,Cycle>();
  const history=cycleHistory(deals);
  for (const exit of exits) {
    const key=cycleKey(exit.externalPositionId,exit.openedAt,exit.side,exit.externalTicket);
    const cycle=cycles.get(key) ?? { key, positionId:exit.externalPositionId, openedAt:exit.openedAt, side:exit.side, symbol:exit.symbol, exits:[] };
    cycle.exits.push(exit); cycles.set(key,cycle);
  }
  for (const position of positions) {
    const side=position.type===0?'buy':'sell', latest=history.active.get(position.identifier);
    // A snapshot taken just before the history request may already be stale.
    if (latest && (latest.remaining===0n || latest.side!==side)) {
      warnings.push(`Position ${position.identifier}: newer deal history supersedes the position snapshot.`);continue;
    }
    const known=db.prepare(`SELECT opened_at FROM trades WHERE account_id=? AND external_position_id=? AND side=?
      AND status='open' AND broker_cycle_key IS NOT NULL`).all(accountId,position.identifier,side) as {opened_at:string}[];
    if (!latest && known.length>1) throw new Error('IMPORT_TICKET_CONFLICT');
    const openedAt=latest?.openedAt ?? known[0]?.opened_at ?? new Date(position.time_msc || position.time*1000).toISOString();
    const key=cycleKey(position.identifier,openedAt,side);
    const cycle=cycles.get(key) ?? { key, positionId:position.identifier,openedAt,side,symbol:position.symbol,exits:[] };
    cycle.position=position; cycles.set(key,cycle);
  }
  for (const cycle of cycles.values()) cycle.history=history.histories.get(cycle.key);
  return [...cycles.values()].sort((a,b) => Date.parse(a.openedAt)-Date.parse(b.openedAt) || a.key.localeCompare(b.key));
}
function mergedFlags(previous: string, flags: readonly ComplianceFlag[]): string {
  return JSON.stringify([...new Set<ComplianceFlag>([...JSON.parse(previous) as ComplianceFlag[],...flags])]);
}

/** Reparent legacy per-exit attachments before consolidating into one position cycle. */
function mergeLegacy(db: Database.Database, keep: string, remove: string): void {
  db.prepare('UPDATE journal_entries SET trade_id=? WHERE trade_id=?').run(keep,remove);
  db.prepare('UPDATE drawings SET trade_id=? WHERE trade_id=?').run(keep,remove);
  db.prepare('UPDATE broker_realizations SET trade_id=? WHERE trade_id=?').run(keep,remove);
  // Preserve duplicate rule evidence as snapshots rather than discard a checked rule.
  db.prepare(`UPDATE trade_rule_checks SET strategy_rule_id=NULL WHERE trade_id=? AND strategy_rule_id IN
    (SELECT strategy_rule_id FROM trade_rule_checks WHERE trade_id=?)`).run(remove,keep);
  db.prepare('UPDATE trade_rule_checks SET trade_id=? WHERE trade_id=?').run(keep,remove);
  db.prepare(`INSERT OR IGNORE INTO trade_mistakes(trade_id,mistake_id,note,created_at)
    SELECT ?,mistake_id,note,created_at FROM trade_mistakes WHERE trade_id=?`).run(keep,remove);
  db.prepare(`UPDATE trades SET note=note || CASE WHEN (SELECT note FROM trades WHERE id=?)<>''
    THEN char(10) || (SELECT note FROM trades WHERE id=?) ELSE '' END WHERE id=?`).run(remove,remove,keep);
  db.prepare('DELETE FROM trades WHERE id=?').run(remove);
}

/** Run inside the broker snapshot transaction; no order/trading API is available here. */
export function syncBrokerTrades(db: Database.Database, accountId: string, positions: readonly Mt5Position[], exits: readonly ImportedTrade[], deals: readonly Mt5Deal[]) {
  const { fresh, duplicates }=filterImportedTrades(db,accountId,exits);
  const freshTickets=new Set(fresh.map(row=>row.externalTicket));
  const warnings:string[]=[];
  const cycles=groupCycles(db,accountId,positions,exits,deals,warnings);
  const now=new Date().toISOString();
  const instruments=db.prepare('SELECT id,symbol,broker_symbol FROM instruments').all() as {id:string;symbol:string;broker_symbol:string|null}[];
  const read=db.prepare('SELECT * FROM trades WHERE id=?');
  let newPositions=0;
  for (const cycle of cycles) {
    const observedPosition=cycle.position;
    const instrument=instruments.find(row=>normalizeTradeSymbol(row.symbol)===normalizeTradeSymbol(cycle.symbol)
      || (row.broker_symbol && normalizeTradeSymbol(row.broker_symbol)===normalizeTradeSymbol(cycle.symbol)));
    let existing=db.prepare('SELECT * FROM trades WHERE account_id=? AND broker_cycle_key=?').get(accountId,cycle.key) as Row|undefined;
    // Upgrade old per-exit rows and statement imports without changing their attachment ownership.
    const legacy=db.prepare(`SELECT * FROM trades WHERE account_id=? AND broker_cycle_key IS NULL
      AND external_ticket IS NOT NULL AND status IN ('open','closed') AND (
        (external_position_id=? AND opened_at=? AND side=?) OR EXISTS(SELECT 1 FROM json_each(?) j
          WHERE external_ticket=json_extract(j.value,'$.externalTicket') AND ticket_kind=json_extract(j.value,'$.ticketKind')))
      ORDER BY is_planned DESC,created_at,id`).all(accountId,cycle.positionId,cycle.openedAt,cycle.side,JSON.stringify(cycle.exits)) as Row[];
    if (!existing && legacy.length) existing=legacy.shift();
    if (existing) for (const row of legacy) if (row.id!==existing.id) mergeLegacy(db,existing.id,row.id);
    const previousExits=existing ? (db.prepare('SELECT payload_json FROM broker_realizations WHERE trade_id=?').all(existing.id) as {payload_json:string}[])
      .map(row=>JSON.parse(row.payload_json) as ImportedTrade) : [];
    const previousClosed=previousExits.reduce((sum,row)=>sum+volumeAtoms(row.volume),0n);
    const combined=new Map(previousExits.map(row=>[row.externalTicket,row]));
    for (const exit of cycle.exits) combined.set(exit.externalTicket,exit);
    cycle.exits=[...combined.values()].sort((a,b)=>Date.parse(a.closedAt)-Date.parse(b.closedAt)
      || (BigInt(a.externalTicket)<BigInt(b.externalTicket)?-1:1));
    const closedAtoms=cycle.exits.reduce((sum,row)=>sum+volumeAtoms(row.volume),0n);
    const closedVolume=volumeNumber(closedAtoms);
    const knownTotal=existing?.status==='open' ? previousClosed+volumeAtoms(existing.volume) : closedAtoms;
    let remaining=cycle.position ? volumeAtoms(cycle.position.volume) : 0n;
    if (cycle.history && cycle.history.total>=closedAtoms) remaining=cycle.history.total-closedAtoms;
    else if (!cycle.position && existing?.status==='open' && closedAtoms<knownTotal) remaining=knownTotal-closedAtoms;
    // A completed cycle cannot reopen merely because an older partial snapshot was replayed.
    if (existing?.status==='closed') {
      remaining=0n;
      if (cycle.position) warnings.push(`Position ${cycle.positionId ?? cycle.key}: older snapshot cannot reopen a completed cycle.`);
      cycle.position=undefined;
    }
    const isOpen=remaining>0n;
    if (isOpen && (!cycle.position || volumeAtoms(cycle.position.volume)!==remaining)) {
      warnings.push(`Position ${cycle.positionId ?? cycle.key}: incomplete position snapshot; retained known execution history.`);
      cycle.position=undefined;
    }
    const totalVolume=volumeNumber(closedAtoms+remaining);
    if (!(totalVolume>0)) continue;
    const last=cycle.exits[cycle.exits.length-1];
    const lastDeal=last ? deals.find(row=>row.ticket===last.externalTicket) : undefined;
    const entry=isOpen ? cycle.position?.price_open ?? cycle.history?.entry ?? existing?.entry_price
      : cycle.exits.reduce((sum,row)=>sum+row.entryPrice*row.volume,0)/closedVolume;
    if (!entry || !Number.isFinite(entry)) throw new Error('VALIDATION_ERROR');
    const stopLoss=cycle.position ? cycle.position.sl || null : lastDeal?.sl === undefined ? undefined : lastDeal.sl || null;
    const takeProfit=cycle.position ? cycle.position.tp || null : lastDeal?.tp === undefined ? undefined : lastDeal.tp || null;
    const observation:BrokerTradeObservation={accountId,symbol:cycle.symbol,canonicalSymbol:instrument?.symbol,side:cycle.side,openedAt:cycle.openedAt,
      entry,lots:totalVolume,stopLoss,takeProfit};
    const id=existing?.id ?? randomUUID();
    if (!existing) {
      const requestedTicket=cycle.exits[0]?.externalTicket ?? observedPosition!.ticket;
      // MT5 deal and position/order numbers are separate namespaces. The cycle
      // and realization tables retain exact identities when the legacy display
      // ticket column cannot represent both without violating its unique index.
      const collision=db.prepare('SELECT 1 FROM trades WHERE account_id=? AND external_ticket=?').get(accountId,requestedTicket);
      const ticket=collision ? null : requestedTicket;
      db.prepare(`INSERT INTO trades(id,account_id,instrument_id,symbol,side,status,volume,entry_price,opened_at,created_at,updated_at,
        external_ticket,external_position_id,ticket_kind,source,needs_review,compliance_flags_json,broker_cycle_key)
        VALUES (?,?,?,?,?,'open',?,?,?,?,?,?,?,?,'mt5',1,'["UNPLANNED_TRADE"]',?)`).run(id,accountId,instrument?.id ?? null,cycle.symbol,cycle.side,
          totalVolume,entry,cycle.openedAt,now,now,ticket,cycle.positionId,cycle.exits.length?'deal':'position',cycle.key);
      if (!cycle.exits.length) newPositions++;
    }
    // Closed deals have an immutable identity and a single money contribution, including partial closes.
    for (const exit of cycle.exits) {
      db.prepare(`INSERT INTO broker_realizations(account_id,external_ticket,trade_id,pnl_minor,closed_at,payload_json)
        VALUES (?,?,?,?,?,?) ON CONFLICT(account_id,external_ticket) DO UPDATE SET trade_id=excluded.trade_id`).run(accountId,exit.externalTicket,id,exit.pnlMinor,exit.closedAt,JSON.stringify(exit));
    }
    const pnl=cycle.exits.reduce((sum,row)=>sum+BigInt(row.pnlMinor),0n);
    if (pnl>1_000_000_000_000n || pnl< -1_000_000_000_000n) throw new Error('BALANCE_OVERFLOW');
    const close=isOpen ? null : last!.closedAt;
    const exitPrice=isOpen ? null : cycle.exits.reduce((sum,row)=>sum+row.exitPrice*row.volume,0)/closedVolume;
    const revision=existing ? new Date(Math.max(Date.now(),Date.parse(existing.updated_at)+1)).toISOString() : now;
    db.prepare(`UPDATE trades SET broker_cycle_key=?,instrument_id=COALESCE(instrument_id,?),symbol=?,side=?,status=?,volume=?,entry_price=?,
      stop_loss=?,take_profit=?,exit_price=?,pnl_minor=?,floating_pnl_minor=?,opened_at=?,closed_at=?,updated_at=?,source='mt5',external_position_id=COALESCE(external_position_id,?) WHERE id=?`).run(cycle.key,instrument?.id ?? null,
        cycle.symbol,cycle.side,isOpen?'open':'closed',isOpen?volumeNumber(remaining):totalVolume,entry,
        stopLoss===undefined ? existing?.stop_loss ?? null : stopLoss,takeProfit===undefined ? existing?.take_profit ?? null : takeProfit,
        exitPrice,Number(pnl),isOpen&&cycle.position?brokerMoney(cycle.position.profit+cycle.position.swap):null,cycle.openedAt,close,revision,cycle.positionId,id);
    let saved=read.get(id) as Row;
    if (saved.is_planned) {
      const candidate:PlanMatchCandidate={id,accountId,symbol:cycle.symbol,side:cycle.side,status:'planned',createdAt:saved.created_at,validUntil:saved.valid_until!,
        entry:saved.plan_entry!,stopLoss:saved.plan_sl!,takeProfit:saved.plan_tp!,lots:saved.plan_lots!,entryTolerance:saved.entry_tolerance!,lotDeviationPercent:saved.lot_deviation_percent!};
      db.prepare('UPDATE trades SET compliance_flags_json=? WHERE id=?').run(mergedFlags(saved.compliance_flags_json,evaluateTradeCompliance(candidate,observation)),id);
    } else if (!saved.match_suppressed) {
      const match=matchTradeToPlans(observation,getPlanCandidates(db,accountId));
      if (match.kind==='matched' && match.planId) {
        const actual=getTradeRecord(db,id), plan=getTradeRecord(db,match.planId);
        linkTrade(db,{id,expectedUpdatedAt:actual.updatedAt,planId:plan.id,expectedPlanUpdatedAt:plan.updatedAt},{automatic:true,observation});
        saved=read.get(plan.id) as Row;
        db.prepare('UPDATE trades SET compliance_flags_json=? WHERE id=?').run(mergedFlags(saved.compliance_flags_json,match.flags),plan.id);
      } else {
        db.prepare('UPDATE trades SET candidate_plan_ids_json=?,compliance_flags_json=? WHERE id=?').run(JSON.stringify(match.candidatePlanIds),mergedFlags(saved.compliance_flags_json,match.flags),id);
      }
    }
  }
  markBrokerLimitWarnings(db,accountId);
  return {added:freshTickets.size+newPositions,duplicates,warnings:[...new Set(warnings)]};
}

/** Execution-time checks use realized losses known before that execution, never a later loss. */
export function markBrokerLimitWarnings(db:Database.Database,accountId:string):void {
  const rows=db.prepare(`SELECT id,opened_at,updated_at,compliance_flags_json FROM trades
    WHERE account_id=? AND status IN ('open','closed') ORDER BY opened_at,id`).all(accountId) as {id:string;opened_at:string;updated_at:string;compliance_flags_json:string}[];
  for (const row of rows) {
    const date=new Date(row.opened_at);
    const day=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
    const start=new Date(date.getFullYear(),date.getMonth(),date.getDate()).toISOString();
    const limits=db.prepare('SELECT max_trades,max_loss_minor FROM daily_plans WHERE account_id=? AND plan_date=?').get(accountId,day) as {max_trades:number;max_loss_minor:number}|undefined;
    if (!limits || limits.max_trades===null || limits.max_loss_minor===null) continue;
    const count=(db.prepare(`SELECT count(*) AS n FROM trades WHERE account_id=? AND status IN ('planned','open','closed')
      AND opened_at>=? AND (opened_at<? OR (opened_at=? AND id<=?))`).get(accountId,start,row.opened_at,row.opened_at,row.id) as {n:number}).n;
    const realized=(db.prepare(`SELECT COALESCE(SUM(pnl_minor),0) AS n FROM (
      SELECT r.pnl_minor FROM broker_realizations r WHERE r.account_id=? AND r.closed_at>=? AND r.closed_at<?
      UNION ALL SELECT t.pnl_minor FROM trades t WHERE t.account_id=? AND t.status='closed' AND t.closed_at>=? AND t.closed_at<?
      AND NOT EXISTS(SELECT 1 FROM broker_realizations r WHERE r.trade_id=t.id))`).get(accountId,start,row.opened_at,accountId,start,row.opened_at) as {n:number}).n;
    const flags:ComplianceFlag[]=[];
    if (count>limits.max_trades) flags.push('DAILY_TRADE_LIMIT');
    if (realized<=-limits.max_loss_minor) flags.push('DAILY_LOSS_LIMIT');
    const nextFlags=mergedFlags(row.compliance_flags_json,flags);
    if (nextFlags!==row.compliance_flags_json) db.prepare('UPDATE trades SET compliance_flags_json=?,updated_at=? WHERE id=?')
      .run(nextFlags,new Date(Math.max(Date.now(),Date.parse(row.updated_at)+1)).toISOString(),row.id);
  }
}
