import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { AccountCurrency } from '../shared/accounts.js';
import type { AccountSource } from '../shared/mt5.js';
import type { LotCalculation } from '../shared/lotCalculator.js';
import { strategyRuleText, strategyText } from '../shared/strategies.js';
import type { BrokerTradeObservation, ComplianceFlag, DailyPlan, DailyPlanInput, DisciplineSettings, DisciplineSummary, PlanMatchCandidate, PlanningSnapshot,
  RuleCheck, TradePlanInput, TradeRecord, TradeReviewInput, TradeRevision, ValidationCode } from '../shared/tradePlans.js';
import { calculateLotSize } from '../src/domain/lotCalculator.js';
import { formatMoneyInput } from '../src/domain/accounts.js';
import { moneyToMinor } from '../src/domain/mt5.js';
import { validateTradePlan } from '../src/domain/tradeValidation.js';
import { evaluateTradeCompliance, normalizeTradeSymbol } from '../src/domain/tradeMatcher.js';
import { getAccount } from './accounts.js';
import { listInstruments } from './instruments.js';
import { getStrategy } from './strategies.js';
import { getSettings } from './settings.js';
import { validateTradeMistakeIds } from './mistakes.js';

export interface PlanningDependencies { validateScreenshot?: (id: string) => boolean; automatic?: boolean; observation?: BrokerTradeObservation }
type SqlValue = string | number | null;
interface StoredTrade extends Record<string, SqlValue> {
  id: string; account_id: string; strategy_id: string | null; instrument_id: string | null; symbol: string; side: 'buy' | 'sell';
  status: TradeRecord['status']; source: AccountSource; external_ticket: string | null; external_position_id: string | null;
  entry_price: number; stop_loss: number | null; take_profit: number | null; volume: number; exit_price: number | null;
  pnl_minor: number; floating_pnl_minor: number | null; opened_at: string; closed_at: string | null; created_at: string; updated_at: string;
  valid_until: string | null; plan_entry: number | null; plan_sl: number | null; plan_tp: number | null; plan_lots: number | null;
  is_planned: number; entry_tolerance: number | null; lot_deviation_percent: number | null;
  compliance_flags_json: string; candidate_plan_ids_json: string; setup: string; screenshot_id: string | null;
  note: string; emotion_rating: number | null; emotion_text: string; needs_review: number;
  pip_size_snapshot: number | null; pip_value_snapshot: number | null; plan_snapshot_json: string | null; linked_execution_json: string | null;
}
interface StoredCheck extends Record<string, SqlValue> { id: string; trade_id: string; strategy_rule_id: string | null; rule_text: string; is_checked: number; is_required: number; post_hoc: number; created_at: string; updated_at: string }
type PlanSnapshot = { trade: StoredTrade; rules: StoredCheck[]; calculation: LotCalculation; riskPercent: number };
const maxMinor = 1_000_000_000_000;
const settingsKeys = ['minRiskReward', 'maxRiskPercent', 'planValidityMinutes', 'entryTolerancePips', 'lotDeviationPercent'];
const planKeys = ['accountId', 'instrumentId', 'strategyId', 'side', 'checkedRuleIds', 'setup', 'screenshotId', 'entry', 'stopLoss', 'takeProfit', 'riskPercent'];
const reviewKeys = ['id', 'expectedUpdatedAt', 'strategyId', 'checkedRuleIds', 'setup', 'screenshotId', 'mistakeIds', 'emotionRating', 'emotionText', 'notes'];
function record(value: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('VALIDATION_ERROR');
  const row = value as Record<string, unknown>;
  if (required.some(key => !Object.hasOwn(row, key)) || Object.keys(row).some(key => !required.includes(key) && !optional.includes(key))) throw new Error('VALIDATION_ERROR');
  return row;
}
function text(value: unknown, maximum: number, empty = false): string {
  if (typeof value !== 'string' || value.length > maximum || value.includes('\0') || (!empty && !value.trim())) throw new Error('VALIDATION_ERROR');
  return value.trim();
}
function id(value: unknown): string {
  const parsed = text(value, 100);
  if (parsed !== value || /[\r\n]/.test(parsed)) throw new Error('VALIDATION_ERROR');
  return parsed;
}
function number(value: unknown, minimum: number, maximum: number, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum || (integer && !Number.isSafeInteger(value))) throw new Error('VALIDATION_ERROR');
  return value;
}
function ids(value: unknown, maximum = 100): string[] {
  if (!Array.isArray(value) || value.length > maximum) throw new Error('VALIDATION_ERROR');
  const result = Array.from(value, id);
  if (new Set(result).size !== result.length) throw new Error('VALIDATION_ERROR');
  return result;
}
function timestamp(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) throw new Error('VALIDATION_ERROR');
  return value;
}
function revision(row: Record<string, unknown>): TradeRevision { return { id: id(row.id), expectedUpdatedAt: timestamp(row.expectedUpdatedAt) }; }
function nextRevision(current: string): string { return new Date(Math.max(Date.now(), Date.parse(current) + 1)).toISOString(); }
function date(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) || new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !== value) throw new Error('VALIDATION_ERROR');
  return value;
}
function localDate(at = new Date()): string { return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`; }
function dayBounds(day: string) {
  const start = new Date(`${day}T00:00:00`), end = new Date(start); end.setDate(end.getDate() + 1);
  return [start.toISOString(), end.toISOString()] as const;
}
function checkedScreenshot(value: string | null, dependencies: PlanningDependencies): void {
  if (value && !dependencies.validateScreenshot?.(value)) throw new Error('SCREENSHOT_INVALID');
}
function rawTrade(db: Database.Database, tradeId: string): StoredTrade {
  const trade = db.prepare('SELECT * FROM trades WHERE id=?').get(tradeId) as StoredTrade | undefined;
  if (!trade) throw new Error('TRADE_NOT_FOUND');
  return trade;
}
function checks(db: Database.Database, tradeId: string): StoredCheck[] { return db.prepare('SELECT * FROM trade_rule_checks WHERE trade_id=? ORDER BY created_at,id').all(tradeId) as StoredCheck[]; }
function ensureRevision(trade: StoredTrade, input: TradeRevision): void { if (trade.updated_at !== input.expectedUpdatedAt) throw new Error('TRADE_CONFLICT'); }
function assertAccount(db: Database.Database, accountId: string): { currency: AccountCurrency; source: AccountSource } {
  const account = db.prepare('SELECT currency,source FROM accounts WHERE id=?').get(accountId) as { currency: AccountCurrency; source: AccountSource } | undefined;
  if (!account) throw new Error('ACCOUNT_NOT_FOUND');
  return account;
}
function expirePlans(db: Database.Database, accountId: string): void {
  const now = new Date().toISOString();
  const expired = db.prepare("SELECT id,updated_at FROM trades WHERE account_id=? AND status='planned' AND valid_until < ?").all(accountId, now) as { id: string; updated_at: string }[];
  for (const trade of expired) db.prepare("UPDATE trades SET status='expired',updated_at=? WHERE id=?").run(nextRevision(trade.updated_at), trade.id);
}
function blocked(issues: ValidationCode[]): never {
  throw Object.assign(new Error('PLAN_BLOCKED'), { issues });
}
function minorSum(values: readonly number[]): number {
  const sum = values.reduce((value, item) => value + BigInt(item), 0n);
  if (sum > BigInt(Number.MAX_SAFE_INTEGER) || sum < BigInt(Number.MIN_SAFE_INTEGER)) throw new Error('PLANNING_FAILED');
  return Number(sum);
}

export function getDisciplineSettings(db: Database.Database, request: unknown = undefined): DisciplineSettings {
  if (request !== undefined) throw new Error('VALIDATION_ERROR');
  const row = db.prepare("SELECT value FROM settings WHERE key='discipline'").get() as { value: string } | undefined;
  if (!row) throw new Error('PLANNING_FAILED');
  return parseSettings(JSON.parse(row.value));
}
function parseSettings(request: unknown): DisciplineSettings {
  const row = record(request, settingsKeys);
  return { minRiskReward: number(row.minRiskReward, 0.01, 1000), maxRiskPercent: number(row.maxRiskPercent, 0.01, 100),
    planValidityMinutes: number(row.planValidityMinutes, 1, 10080, true), entryTolerancePips: number(row.entryTolerancePips, 0, 1e6),
    lotDeviationPercent: number(row.lotDeviationPercent, 0, 100) };
}
export function setDisciplineSettings(db: Database.Database, request: unknown): DisciplineSettings {
  const settings = parseSettings(request);
  db.prepare("UPDATE settings SET value=? WHERE key='discipline'").run(JSON.stringify(settings));
  return getDisciplineSettings(db);
}
function dailyPlan(db: Database.Database, accountId: string, day: string): DailyPlan | null {
  const row = db.prepare('SELECT id,updated_at,structured_json,max_trades,max_loss_minor FROM daily_plans WHERE account_id=? AND plan_date=?').get(accountId, day) as {
    id: string; updated_at: string; structured_json: string; max_trades: number | null; max_loss_minor: number | null;
  } | undefined;
  if (!row || row.max_trades === null || row.max_loss_minor === null) return null;
  return { ...JSON.parse(row.structured_json), id: row.id, accountId, date: day, maxTrades: row.max_trades, maxLossMinor: row.max_loss_minor, updatedAt: row.updated_at };
}
export function saveDailyPlan(db: Database.Database, request: unknown): DailyPlan {
  const row = record(request, ['accountId', 'date', 'biases', 'maxTrades', 'maxLossMinor', 'strategyIds', 'news', 'notes']);
  const accountId = id(row.accountId), day = date(row.date), strategyIds = ids(row.strategyIds);
  if (!Array.isArray(row.biases) || row.biases.length > 100 || !Array.isArray(row.news) || row.news.length > 100) throw new Error('VALIDATION_ERROR');
  const biases = Array.from(row.biases, value => {
    const bias = record(value, ['instrumentId', 'bias', 'keyLevels']);
    if (!['bullish', 'bearish', 'neutral'].includes(bias.bias as string)) throw new Error('VALIDATION_ERROR');
    return { instrumentId: id(bias.instrumentId), bias: bias.bias as DailyPlanInput['biases'][number]['bias'], keyLevels: text(bias.keyLevels, 2000, true) };
  });
  if (new Set(biases.map(bias => bias.instrumentId)).size !== biases.length) throw new Error('VALIDATION_ERROR');
  const news = Array.from(row.news, value => { const item = record(value, ['text', 'eventId']); return { text: text(item.text, 2000), eventId: item.eventId === null ? null : id(item.eventId) }; });
  const linkedEvents = news.flatMap(item => item.eventId ? [item.eventId] : []);
  if (new Set(linkedEvents).size !== linkedEvents.length) throw new Error('VALIDATION_ERROR');
  const input: DailyPlanInput = { accountId, date: day, biases, maxTrades: number(row.maxTrades, 0, 1000, true),
    maxLossMinor: number(row.maxLossMinor, 1, maxMinor, true), strategyIds, news, notes: text(row.notes, 10000, true) };
  return db.transaction(() => {
    assertAccount(db, accountId);
    if (linkedEvents.some(eventId => !db.prepare('SELECT 1 FROM news_events WHERE id=?').get(eventId))) throw new Error('NEWS_NOT_FOUND');
    if (strategyIds.some(strategyId => !db.prepare('SELECT 1 FROM strategies WHERE id=?').get(strategyId))) throw new Error('STRATEGY_NOT_FOUND');
    if (biases.some(bias => !db.prepare('SELECT 1 FROM instruments WHERE id=?').get(bias.instrumentId))) throw new Error('INSTRUMENT_NOT_FOUND');
    const previous = db.prepare('SELECT id,updated_at FROM daily_plans WHERE account_id=? AND plan_date=?').get(accountId, day) as { id: string; updated_at: string } | undefined;
    const at = previous ? nextRevision(previous.updated_at) : new Date().toISOString();
    db.prepare(`INSERT INTO daily_plans(id,account_id,plan_date,content,max_loss_minor,created_at,updated_at,structured_json,max_trades)
      VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(account_id,plan_date) DO UPDATE SET content=excluded.content,max_loss_minor=excluded.max_loss_minor,
      updated_at=excluded.updated_at,structured_json=excluded.structured_json,max_trades=excluded.max_trades`)
      .run(previous?.id ?? randomUUID(), accountId, day, input.notes, input.maxLossMinor, at, at, JSON.stringify(input), input.maxTrades);
    return dailyPlan(db, accountId, day)!;
  })();
}
function discipline(db: Database.Database, accountId: string, day: string): DisciplineSummary {
  const [start, end] = dayBounds(day);
  const tradesToday = (db.prepare("SELECT count(*) AS n FROM trades WHERE account_id=? AND status IN ('planned','open','closed') AND opened_at>=? AND opened_at<?").get(accountId, start, end) as { n: number }).n;
  const pnl = db.prepare(`SELECT pnl_minor FROM broker_realizations WHERE account_id=? AND closed_at>=? AND closed_at<?
    UNION ALL SELECT pnl_minor FROM trades t WHERE account_id=? AND status='closed' AND closed_at>=? AND closed_at<?
    AND NOT EXISTS(SELECT 1 FROM broker_realizations b WHERE b.trade_id=t.id)`).all(accountId, start, end, accountId, start, end) as { pnl_minor: number }[];
  const monday = new Date(`${day}T00:00:00`); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const weekEnd = new Date(monday); weekEnd.setDate(weekEnd.getDate() + 7);
  const weekly = db.prepare("SELECT is_planned,compliance_flags_json FROM trades WHERE account_id=? AND status IN ('open','closed') AND opened_at>=? AND opened_at<?")
    .all(accountId, monday.toISOString(), weekEnd.toISOString()) as { is_planned: number; compliance_flags_json: string }[];
  const compliant = weekly.filter(trade => trade.is_planned === 1 && (JSON.parse(trade.compliance_flags_json) as string[]).length === 0).length;
  return { tradesToday, realizedPnlMinor: minorSum(pnl.map(row => row.pnl_minor)), unplannedThisWeek: weekly.filter(trade => !trade.is_planned).length,
    complianceRate: weekly.length ? compliant / weekly.length * 100 : null, executedCount: weekly.length };
}

export function getTradeRecord(db: Database.Database, tradeId: string): TradeRecord {
  const row = rawTrade(db, id(tradeId)), account = assertAccount(db, row.account_id);
  const rules: RuleCheck[] = checks(db, row.id).map(rule => ({ ruleId: rule.strategy_rule_id, text: rule.rule_text, checked: Boolean(rule.is_checked), required: Boolean(rule.is_required), postHoc: Boolean(rule.post_hoc) }));
  return { id: row.id, accountId: row.account_id, accountSource: account.source, currency: account.currency,
    strategyId: row.strategy_id, instrumentId: row.instrument_id, symbol: row.symbol, side: row.side, status: row.status, source: row.source,
    externalTicket: row.external_ticket, externalPositionId: row.external_position_id, entry: row.entry_price, stopLoss: row.stop_loss,
    takeProfit: row.take_profit, lots: row.volume, exitPrice: row.exit_price, pnlMinor: row.pnl_minor, floatingPnlMinor: row.floating_pnl_minor,
    openedAt: row.opened_at, closedAt: row.closed_at, createdAt: row.created_at, updatedAt: row.updated_at, validUntil: row.valid_until,
    planEntry: row.plan_entry, planSl: row.plan_sl, planTp: row.plan_tp, planLots: row.plan_lots, isPlanned: Boolean(row.is_planned),
    complianceFlags: JSON.parse(row.compliance_flags_json), candidatePlanIds: JSON.parse(row.candidate_plan_ids_json), setup: row.setup,
    screenshotId: row.screenshot_id, notes: row.note, emotionRating: row.emotion_rating, emotionText: row.emotion_text,
    needsReview: Boolean(row.needs_review), rules, mistakeIds: (db.prepare('SELECT mistake_id FROM trade_mistakes WHERE trade_id=? ORDER BY mistake_id').all(row.id) as { mistake_id: string }[]).map(item => item.mistake_id),
    pipSize: row.pip_size_snapshot, pipValue: row.pip_value_snapshot };
}
export function getPlanningSnapshot(db: Database.Database, request: unknown): PlanningSnapshot {
  const row = record(request, ['accountId', 'date']), accountId = id(row.accountId), day = date(row.date);
  return db.transaction(() => {
    assertAccount(db, accountId); expirePlans(db, accountId);
    return { dailyPlan: dailyPlan(db, accountId, day), settings: getDisciplineSettings(db),
      trades: (db.prepare('SELECT id FROM trades WHERE account_id=? ORDER BY created_at DESC,id').all(accountId) as { id: string }[]).map(trade => getTradeRecord(db, trade.id)),
      discipline: discipline(db, accountId, day), mistakes: db.prepare('SELECT id,code,name_ru AS nameRu,name_kk AS nameKk,retired_at AS retiredAt FROM mistakes ORDER BY code').all() as PlanningSnapshot['mistakes'] };
  })();
}
function candidate(row: StoredTrade): PlanMatchCandidate {
  if (!row.valid_until || row.plan_entry === null || row.plan_sl === null || row.plan_tp === null || row.plan_lots === null || row.entry_tolerance === null || row.lot_deviation_percent === null) throw new Error('LINK_NOT_ALLOWED');
  return { id: row.id, accountId: row.account_id, symbol: row.symbol, side: row.side, createdAt: row.created_at, validUntil: row.valid_until,
    entry: row.plan_entry, stopLoss: row.plan_sl, takeProfit: row.plan_tp, lots: row.plan_lots, entryTolerance: row.entry_tolerance, lotDeviationPercent: row.lot_deviation_percent, status: row.status };
}
export function getPlanCandidates(db: Database.Database, accountId: string): PlanMatchCandidate[] {
  assertAccount(db, id(accountId)); expirePlans(db, accountId);
  return (db.prepare("SELECT * FROM trades WHERE account_id=? AND is_planned=1 AND status IN ('planned','expired') AND linked_execution_json IS NULL").all(accountId) as StoredTrade[]).map(candidate);
}
export function createTradePlan(db: Database.Database, request: unknown, dependencies: PlanningDependencies = {}): TradeRecord {
  const row = record(request, planKeys, ['conversionRate']);
  if (row.side !== 'buy' && row.side !== 'sell') throw new Error('VALIDATION_ERROR');
  const input: TradePlanInput = { accountId: id(row.accountId), instrumentId: id(row.instrumentId), strategyId: id(row.strategyId), side: row.side,
    checkedRuleIds: ids(row.checkedRuleIds), setup: text(row.setup, 10000, true), screenshotId: text(row.screenshotId, 100, true),
    entry: number(row.entry, Number.MIN_VALUE, 1e12), stopLoss: number(row.stopLoss, Number.MIN_VALUE, 1e12), takeProfit: number(row.takeProfit, Number.MIN_VALUE, 1e12),
    riskPercent: number(row.riskPercent, Number.MIN_VALUE, 100), ...(Object.hasOwn(row, 'conversionRate') ? { conversionRate: number(row.conversionRate, Number.MIN_VALUE, 1e12) } : {}) };
  checkedScreenshot(input.screenshotId, dependencies);
  return db.transaction(() => {
    const account = getAccount(db, { id: input.accountId }).account;
    expirePlans(db, input.accountId);
    const instrument = listInstruments(db).find(item => item.id === input.instrumentId);
    if (!instrument) throw new Error('INSTRUMENT_NOT_FOUND');
    const strategy = getStrategy(db, { id: input.strategyId }).strategy;
    if (input.checkedRuleIds.some(ruleId => !strategy.rules.some(rule => rule.id === ruleId))) throw new Error('VALIDATION_ERROR');
    const settings = getDisciplineSettings(db), daily = dailyPlan(db, input.accountId, localDate()), summary = discipline(db, input.accountId, localDate());
    const result = calculateLotSize({ balance: formatMoneyInput(account.source === 'mt5' ? account.brokerBalanceMinor ?? account.currentBalanceMinor : account.currentBalanceMinor),
      accountCurrency: account.currency, risk: { mode: 'percent', value: input.riskPercent }, instrument,
      entry: input.entry, stopLoss: input.stopLoss, takeProfit: input.takeProfit, direction: input.side, conversionRate: input.conversionRate });
    const issues = validateTradePlan({ requiredRuleIds: strategy.rules.filter(rule => rule.required).map(rule => rule.id), checkedRuleIds: input.checkedRuleIds,
      setup: input.setup, hasScreenshot: Boolean(input.screenshotId), calculation: result.ok ? result.value : null, riskPercent: input.riskPercent,
      settings, dailyPlan: daily, tradesToday: summary.tradesToday, realizedPnlMinor: summary.realizedPnlMinor });
    if (issues.length) blocked(issues);
    if (!result.ok) blocked(['CALCULATION_INVALID']);
    const calculation = result.value, initialRisk = moneyToMinor(calculation.moneyAtRisk);
    if (initialRisk <= 0 || initialRisk > maxMinor) blocked(['CALCULATION_INVALID']);
    const tradeId = randomUUID(), now = new Date().toISOString(), validUntil = new Date(Date.now() + settings.planValidityMinutes * 60000).toISOString();
    const language = getSettings(db).language;
    db.prepare(`INSERT INTO trades(id,account_id,strategy_id,instrument_id,symbol,side,status,volume,entry_price,stop_loss,take_profit,
      opened_at,created_at,updated_at,initial_risk_minor,valid_until,plan_entry,plan_sl,plan_tp,plan_lots,is_planned,entry_tolerance,
      lot_deviation_percent,pip_size_snapshot,pip_value_snapshot,setup,screenshot_id)
      VALUES (@id,@accountId,@strategyId,@instrumentId,@symbol,@side,'planned',@lots,@entry,@stopLoss,@takeProfit,@now,@now,@now,
      @initialRisk,@validUntil,@entry,@stopLoss,@takeProfit,@lots,1,@entryTolerance,@lotDeviation,@pipSize,@pipValue,@setup,@screenshotId)`)
      .run({ ...input, id: tradeId, symbol: instrument.symbol, lots: calculation.lotSize, now, initialRisk, validUntil,
        entryTolerance: settings.entryTolerancePips * instrument.pipSize!, lotDeviation: settings.lotDeviationPercent,
        pipSize: instrument.pipSize, pipValue: calculation.pipValueInAccountCurrency });
    for (const rule of strategy.rules) db.prepare(`INSERT INTO trade_rule_checks(id,trade_id,strategy_rule_id,rule_text,is_checked,is_required,post_hoc,created_at,updated_at)
      VALUES (?,?,?,?,?,?,0,?,?)`).run(randomUUID(), tradeId, rule.id, strategyRuleText(rule, language), Number(input.checkedRuleIds.includes(rule.id)), Number(rule.required), now, now);
    const snapshot = { trade: rawTrade(db, tradeId), rules: checks(db, tradeId), calculation, riskPercent: input.riskPercent,
      settings, instrument, strategy: { id: strategy.id, ...strategyText(strategy, language) } };
    db.prepare('UPDATE trades SET plan_snapshot_json=? WHERE id=?').run(JSON.stringify(snapshot), tradeId);
    return getTradeRecord(db, tradeId);
  })();
}
export function cancelTradePlan(db: Database.Database, request: unknown): TradeRecord {
  const input = revision(record(request, ['id', 'expectedUpdatedAt']));
  return db.transaction(() => {
    const trade = rawTrade(db, input.id); ensureRevision(trade, input);
    if (!trade.is_planned || !['planned', 'expired'].includes(trade.status)) throw new Error('INVALID_STATE');
    db.prepare("UPDATE trades SET status='cancelled',updated_at=? WHERE id=?").run(nextRevision(trade.updated_at), trade.id);
    return getTradeRecord(db, trade.id);
  })();
}
export function startManualTrade(db: Database.Database, request: unknown, dependencies: PlanningDependencies = {}): TradeRecord {
  const input = revision(record(request, ['id', 'expectedUpdatedAt']));
  return db.transaction(() => {
    const trade = rawTrade(db, input.id); ensureRevision(trade, input);
    if (assertAccount(db, trade.account_id).source === 'mt5' || trade.source === 'mt5') throw new Error('BROKER_READ_ONLY');
    if (trade.status !== 'planned' || !trade.is_planned || !trade.valid_until || Date.parse(trade.valid_until) < Date.now() || !trade.plan_snapshot_json) throw new Error('INVALID_STATE');
    checkedScreenshot(trade.screenshot_id, dependencies);
    const snapshot = JSON.parse(trade.plan_snapshot_json) as PlanSnapshot, summary = discipline(db, trade.account_id, localDate());
    const currentBalance = getAccount(db, { id: trade.account_id }).account.currentBalanceMinor / 100;
    const currentSettings = getDisciplineSettings(db);
    const affordableRisk = currentBalance * currentSettings.maxRiskPercent / 100;
    const roundingTolerance = Number.EPSILON * Math.max(1, snapshot.calculation.moneyAtRisk, affordableRisk) * 8;
    if (currentBalance <= 0 || snapshot.calculation.moneyAtRisk > affordableRisk + roundingTolerance) blocked(['MAX_RISK']);
    const issues = validateTradePlan({ requiredRuleIds: snapshot.rules.filter(rule => rule.is_required).map(rule => rule.id),
      checkedRuleIds: snapshot.rules.filter(rule => rule.is_checked).map(rule => rule.id), setup: snapshot.trade.setup,
      hasScreenshot: Boolean(trade.screenshot_id), calculation: snapshot.calculation, riskPercent: snapshot.riskPercent,
      settings: currentSettings, dailyPlan: dailyPlan(db, trade.account_id, localDate()), tradesToday: summary.tradesToday - (localDate(new Date(trade.opened_at)) === localDate() ? 1 : 0), realizedPnlMinor: summary.realizedPnlMinor });
    if (issues.length) blocked(issues);
    db.prepare("UPDATE trades SET status='open',opened_at=?,updated_at=? WHERE id=?").run(new Date().toISOString(), nextRevision(trade.updated_at), trade.id);
    return getTradeRecord(db, trade.id);
  })();
}

function parseReview(row: Record<string, unknown>, dependencies: PlanningDependencies): TradeReviewInput {
  const input = { ...revision(row), strategyId: row.strategyId === null ? null : id(row.strategyId), checkedRuleIds: ids(row.checkedRuleIds),
    setup: text(row.setup, 10000, true), screenshotId: row.screenshotId === null ? null : id(row.screenshotId), mistakeIds: ids(row.mistakeIds),
    emotionRating: row.emotionRating === null ? null : number(row.emotionRating, 1, 5, true), emotionText: text(row.emotionText, 2000, true), notes: text(row.notes, 10000, true) };
  checkedScreenshot(input.screenshotId, dependencies); return input;
}
function applyReview(db: Database.Database, trade: StoredTrade, input: TradeReviewInput, at: string): void {
  if (!['open', 'closed'].includes(trade.status)) throw new Error('INVALID_STATE');
  const strategy = input.strategyId ? getStrategy(db, { id: input.strategyId }).strategy : null;
  const oldChecks = checks(db, trade.id), prechecks = oldChecks.filter(rule => !rule.post_hoc);
  if (trade.is_planned && input.strategyId !== trade.strategy_id) throw new Error('INVALID_STATE');
  if (input.checkedRuleIds.some(ruleId => !strategy?.rules.some(rule => rule.id === ruleId) && !oldChecks.some(rule => rule.strategy_rule_id === ruleId))) throw new Error('VALIDATION_ERROR');
  if (trade.is_planned && prechecks.some(rule => rule.strategy_rule_id !== null && Boolean(rule.is_checked) !== input.checkedRuleIds.includes(rule.strategy_rule_id))) throw new Error('INVALID_STATE');
  try { validateTradeMistakeIds(db,trade.id,input.mistakeIds); } catch { throw new Error('VALIDATION_ERROR'); }
  if (!trade.is_planned) db.prepare('DELETE FROM trade_rule_checks WHERE trade_id=? AND post_hoc=1').run(trade.id);
  const language = getSettings(db).language;
  for (const rule of strategy?.rules ?? []) {
    if (trade.is_planned) continue;
    if (prechecks.some(old => old.strategy_rule_id === rule.id)) continue;
    db.prepare(`INSERT INTO trade_rule_checks(id,trade_id,strategy_rule_id,rule_text,is_checked,is_required,post_hoc,created_at,updated_at)
      VALUES (?,?,?,?,?,?,1,?,?)`).run(randomUUID(), trade.id, rule.id, strategyRuleText(rule, language), Number(input.checkedRuleIds.includes(rule.id)), Number(rule.required), at, at);
  }
  db.prepare('DELETE FROM trade_mistakes WHERE trade_id=?').run(trade.id);
  for (const mistakeId of input.mistakeIds) db.prepare('INSERT INTO trade_mistakes(trade_id,mistake_id,created_at) VALUES (?,?,?)').run(trade.id, mistakeId, at);
  db.prepare('UPDATE trades SET strategy_id=?,setup=?,screenshot_id=?,emotion_rating=?,emotion_text=?,note=?,needs_review=?,updated_at=? WHERE id=?')
    .run(input.strategyId, input.setup, input.screenshotId, input.emotionRating, input.emotionText, input.notes,
      Number(input.strategyId === null || !input.setup || input.screenshotId === null), at, trade.id);
}
export function reviewTrade(db: Database.Database, request: unknown, dependencies: PlanningDependencies = {}): TradeRecord {
  const input = parseReview(record(request, reviewKeys), dependencies);
  return db.transaction(() => {
    const trade = rawTrade(db, input.id); ensureRevision(trade, input);
    applyReview(db, trade, input, nextRevision(trade.updated_at)); return getTradeRecord(db, trade.id);
  })();
}
export function closeManualTrade(db: Database.Database, request: unknown, dependencies: PlanningDependencies = {}): TradeRecord {
  const row = record(request, [...reviewKeys, 'exitPrice', 'pnlMinor']), input = parseReview(row, dependencies);
  const exitPrice = number(row.exitPrice, Number.MIN_VALUE, 1e12), pnlMinor = number(row.pnlMinor, -maxMinor, maxMinor, true);
  return db.transaction(() => {
    const trade = rawTrade(db, input.id); ensureRevision(trade, input);
    if (assertAccount(db, trade.account_id).source === 'mt5' || trade.source === 'mt5') throw new Error('BROKER_READ_ONLY');
    if (trade.status !== 'open' || Date.parse(trade.opened_at) > Date.now()) throw new Error('INVALID_STATE');
    const now = new Date().toISOString(), at = nextRevision(trade.updated_at);
    applyReview(db, trade, input, at);
    db.prepare("UPDATE trades SET status='closed',exit_price=?,pnl_minor=?,closed_at=?,floating_pnl_minor=NULL,updated_at=? WHERE id=?").run(exitPrice, pnlMinor, now, at, trade.id);
    return getTradeRecord(db, trade.id);
  })();
}

function writeTrade(db: Database.Database, tradeId: string, values: Partial<StoredTrade>): void {
  const entries = Object.entries(values);
  db.prepare(`UPDATE trades SET ${entries.map(([key]) => `"${key}"=?`).join(',')} WHERE id=?`).run(...entries.map(([, value]) => value), tradeId);
}
function insertTrade(db: Database.Database, row: StoredTrade): void {
  const entries = Object.entries(row);
  db.prepare(`INSERT INTO trades(${entries.map(([key]) => `"${key}"`).join(',')}) VALUES (${entries.map(() => '?').join(',')})`).run(...entries.map(([, value]) => value));
}
function insertCheck(db: Database.Database, row: StoredCheck): void {
  db.prepare(`INSERT INTO trade_rule_checks(id,trade_id,strategy_rule_id,rule_text,is_checked,created_at,updated_at,is_required,post_hoc)
    VALUES (@id,@trade_id,@strategy_rule_id,@rule_text,@is_checked,@created_at,@updated_at,@is_required,@post_hoc)`).run(row);
}
function moveReferences(db: Database.Database, fromId: string, toId: string): void {
  for (const table of ['broker_realizations', 'journal_entries', 'drawings']) db.prepare(`UPDATE ${table} SET trade_id=? WHERE trade_id=?`).run(toId, fromId);
  db.prepare('INSERT OR IGNORE INTO trade_mistakes(trade_id,mistake_id,note,created_at) SELECT ?,mistake_id,note,created_at FROM trade_mistakes WHERE trade_id=?').run(toId, fromId);
  db.prepare('DELETE FROM trade_mistakes WHERE trade_id=?').run(fromId);
}
export function linkTrade(db: Database.Database, request: unknown, dependencies: PlanningDependencies = {}): TradeRecord {
  const row = record(request, ['id', 'expectedUpdatedAt', 'planId', 'expectedPlanUpdatedAt']);
  const input = revision(row), planId = id(row.planId), expectedPlanUpdatedAt = timestamp(row.expectedPlanUpdatedAt);
  return db.transaction(() => {
    const actual = rawTrade(db, input.id), plan = rawTrade(db, planId);
    const canonical = (trade: StoredTrade) => {
      const mapped = trade.instrument_id ? db.prepare('SELECT symbol FROM instruments WHERE id=?').get(trade.instrument_id) as { symbol: string } | undefined : undefined;
      return normalizeTradeSymbol(mapped?.symbol ?? trade.symbol);
    };
    ensureRevision(actual, input); ensureRevision(plan, { id: planId, expectedUpdatedAt: expectedPlanUpdatedAt });
    if (!['open', 'closed'].includes(actual.status) || actual.is_planned || actual.linked_execution_json || !plan.is_planned
      || !['planned', 'expired'].includes(plan.status) || !plan.plan_snapshot_json || plan.linked_execution_json
      || actual.account_id !== plan.account_id || actual.side !== plan.side || canonical(actual) !== canonical(plan)
      || Date.parse(actual.opened_at) < Date.parse(plan.created_at) || !plan.valid_until || Date.parse(actual.opened_at) > Date.parse(plan.valid_until)) throw new Error('LINK_NOT_ALLOWED');
    const matchPlan = candidate(plan), observation = dependencies.observation ?? { accountId: actual.account_id, symbol: actual.symbol, side: actual.side, openedAt: actual.opened_at,
      entry: actual.entry_price, lots: actual.volume, stopLoss: actual.stop_loss, takeProfit: actual.take_profit };
    const flags = evaluateTradeCompliance(matchPlan, observation);
    if (dependencies.automatic && (actual.match_suppressed || flags.includes('ENTRY_SLIPPAGE'))) throw new Error('LINK_NOT_ALLOWED');
    const retainedFlags = (JSON.parse(actual.compliance_flags_json) as ComplianceFlag[]).filter(flag => flag !== 'UNPLANNED_TRADE' && flag !== 'AMBIGUOUS_MATCH');
    const actualChecks = checks(db, actual.id), now = nextRevision(plan.updated_at);
    const planReferences = {
      journals: (db.prepare('SELECT id FROM journal_entries WHERE trade_id=?').all(plan.id) as { id: string }[]).map(row => row.id),
      drawings: (db.prepare('SELECT id FROM drawings WHERE trade_id=?').all(plan.id) as { id: string }[]).map(row => row.id),
    };
    const linked = JSON.stringify({ trade: actual, rules: actualChecks, planReferences });
    // Release uniqueness before moving the execution identity onto the surviving plan row.
    writeTrade(db, actual.id, { external_ticket: null, broker_cycle_key: null });
    const executionColumns = ['symbol', 'side', 'status', 'volume', 'entry_price', 'exit_price', 'stop_loss', 'take_profit', 'pnl_minor', 'opened_at', 'closed_at', 'source',
      'external_ticket', 'external_position_id', 'ticket_kind', 'broker_cycle_key', 'floating_pnl_minor', 'session', 'archive_deleted_at'] as const;
    const values: Partial<StoredTrade> = Object.fromEntries(executionColumns.map(key => [key, actual[key]]));
    writeTrade(db, plan.id, { ...values, linked_execution_json: linked, compliance_flags_json: JSON.stringify([...new Set([...retainedFlags, ...flags])]), candidate_plan_ids_json: '[]',
      note: actual.note || plan.note, emotion_rating: actual.emotion_rating, emotion_text: actual.emotion_text,
      needs_review: actual.needs_review, updated_at: now });
    moveReferences(db, actual.id, plan.id);
    const planRuleIds = new Set(checks(db, plan.id).map(check => check.strategy_rule_id));
    for (const check of actualChecks) db.prepare('UPDATE trade_rule_checks SET trade_id=?,strategy_rule_id=?,post_hoc=1 WHERE id=?')
      .run(plan.id, planRuleIds.has(check.strategy_rule_id) ? null : check.strategy_rule_id, check.id);
    db.prepare('DELETE FROM trades WHERE id=?').run(actual.id);
    return getTradeRecord(db, plan.id);
  })();
}
export function unlinkTrade(db: Database.Database, request: unknown): TradeRecord {
  const input = revision(record(request, ['id', 'expectedUpdatedAt']));
  return db.transaction(() => {
    const current = rawTrade(db, input.id); ensureRevision(current, input);
    if (!current.is_planned || !current.plan_snapshot_json || !current.linked_execution_json || !['open', 'closed'].includes(current.status)) throw new Error('LINK_NOT_ALLOWED');
    const originalPlan = JSON.parse(current.plan_snapshot_json) as PlanSnapshot;
    const priorExecution = JSON.parse(current.linked_execution_json) as { trade: StoredTrade; rules: StoredCheck[]; planReferences?: { journals: string[]; drawings: string[] } };
    const actualId = db.prepare('SELECT 1 FROM trades WHERE id=?').get(priorExecution.trade.id) ? randomUUID() : priorExecution.trade.id;
    const now = nextRevision(current.updated_at), evidence = checks(db, current.id);
    const actual: StoredTrade = { ...current, id: actualId, created_at: priorExecution.trade.created_at,
      setup: current.setup === originalPlan.trade.setup ? priorExecution.trade.setup : current.setup,
      screenshot_id: current.screenshot_id === originalPlan.trade.screenshot_id ? priorExecution.trade.screenshot_id : current.screenshot_id,
      strategy_id: priorExecution.trade.strategy_id && db.prepare('SELECT 1 FROM strategies WHERE id=?').get(priorExecution.trade.strategy_id) ? priorExecution.trade.strategy_id : null,
      is_planned: 0, valid_until: null, plan_entry: null, plan_sl: null, plan_tp: null, plan_lots: null, plan_snapshot_json: null, linked_execution_json: null,
      initial_risk_minor: priorExecution.trade.initial_risk_minor, match_suppressed: 1, candidate_plan_ids_json: '[]',
      compliance_flags_json: JSON.stringify([...new Set<ComplianceFlag>([...JSON.parse(current.compliance_flags_json), 'UNPLANNED_TRADE'])]), updated_at: now };
    writeTrade(db, current.id, { external_ticket: null, broker_cycle_key: null });
    insertTrade(db, actual);
    moveReferences(db, current.id, actualId);
    for (const [table, references] of [['journal_entries', priorExecution.planReferences?.journals ?? []], ['drawings', priorExecution.planReferences?.drawings ?? []]] as const) {
      for (const reference of references) db.prepare(`UPDATE ${table} SET trade_id=? WHERE id=? AND trade_id=?`).run(current.id, reference, actualId);
    }
    db.prepare('DELETE FROM trade_rule_checks WHERE trade_id=?').run(current.id);
    for (const check of evidence) insertCheck(db, { ...check, id: randomUUID(), trade_id: actualId, post_hoc: 1 });
    const restored: StoredTrade = { ...originalPlan.trade, status: 'cancelled', updated_at: now,
      strategy_id: originalPlan.trade.strategy_id && db.prepare('SELECT 1 FROM strategies WHERE id=?').get(originalPlan.trade.strategy_id) ? originalPlan.trade.strategy_id : null,
      instrument_id: originalPlan.trade.instrument_id && db.prepare('SELECT 1 FROM instruments WHERE id=?').get(originalPlan.trade.instrument_id) ? originalPlan.trade.instrument_id : null,
      plan_snapshot_json: current.plan_snapshot_json, linked_execution_json: null };
    writeTrade(db, current.id, restored);
    for (const check of originalPlan.rules) insertCheck(db, { ...check, strategy_rule_id: check.strategy_rule_id && db.prepare('SELECT 1 FROM strategy_rules WHERE id=?').get(check.strategy_rule_id) ? check.strategy_rule_id : null });
    return getTradeRecord(db, current.id);
  })();
}
