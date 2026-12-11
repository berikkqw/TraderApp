import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  ruleGroups, strategyLimits, strategyRuleText, strategyText,
  type StatsTrade, type Strategy, type StrategyClone, type StrategyDetails,
  type StrategyInput, type StrategyRevision, type StrategyRule, type StrategySummary, type StrategyUpdate,
} from '../shared/strategies.js';
import { calculateStrategyStats } from '../src/domain/stats.js';
import { detectTradeSession } from '../src/domain/tradeSessions.js';
import { getSessionSettings } from './session-settings.js';

const inputFields = ['name', 'description', 'markets', 'timeframes', 'rules'];
const columns = `s.id, s.name, s.description, s.markets_json AS marketsJson, s.timeframes_json AS timeframesJson,
  s.is_template AS isTemplate, s.template_key AS templateKey, s.translations_json AS translationsJson,
  s.created_at AS createdAt, s.updated_at AS updatedAt,
  (SELECT count(*) FROM strategy_rules WHERE strategy_id = s.id) AS ruleCount,
  (SELECT count(*) FROM strategy_rules WHERE strategy_id = s.id AND is_required = 1) AS requiredRuleCount`;
type SummaryRow = Omit<StrategySummary, 'markets' | 'timeframes' | 'isTemplate' | 'translations'> & {
  marketsJson: string; timeframesJson: string; translationsJson: string; isTemplate: number;
};
type RuleRow = Omit<StrategyRule, 'required' | 'translations'> & { required: number; translationsJson: string };

function record(value: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('VALIDATION_ERROR');
  const row = value as Record<string, unknown>;
  if (required.some(key => !Object.hasOwn(row, key)) || Object.keys(row).some(key => !required.includes(key) && !optional.includes(key))) throw new Error('VALIDATION_ERROR');
  return row;
}
function text(value: unknown, maximum: number, allowEmpty = false): string {
  if (typeof value !== 'string' || value.length > maximum || /\0/.test(value) || (!allowEmpty && !value.trim())) throw new Error('VALIDATION_ERROR');
  return value.trim();
}
function identifier(value: unknown): string {
  const id = text(value, 100);
  if (id !== value || /[\r\n]/.test(id)) throw new Error('VALIDATION_ERROR');
  return id;
}
function revision(row: Record<string, unknown>): StrategyRevision {
  const id = identifier(row.id);
  if (typeof row.expectedUpdatedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(row.expectedUpdatedAt)
    || !Number.isFinite(Date.parse(row.expectedUpdatedAt)) || new Date(row.expectedUpdatedAt).toISOString() !== row.expectedUpdatedAt) throw new Error('VALIDATION_ERROR');
  return { id, expectedUpdatedAt: row.expectedUpdatedAt };
}
function tags(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > strategyLimits.tags) throw new Error('VALIDATION_ERROR');
  const result = Array.from(value, tag => text(tag, strategyLimits.tagLength));
  if (new Set(result.map(tag => tag.toLocaleLowerCase('en-US'))).size !== result.length || result.some(tag => /[\r\n]/.test(tag))) throw new Error('VALIDATION_ERROR');
  return result;
}
function strategyInput(row: Record<string, unknown>, allowRuleIds: boolean): StrategyInput {
  const name = text(row.name, strategyLimits.name);
  if (/[\r\n]/.test(name)) throw new Error('VALIDATION_ERROR');
  if (!Array.isArray(row.rules) || row.rules.length > strategyLimits.rules) throw new Error('VALIDATION_ERROR');
  const rules = Array.from(row.rules, value => {
    const rule = record(value, ['text', 'group', 'required'], allowRuleIds ? ['id'] : []);
    if (typeof rule.required !== 'boolean' || typeof rule.group !== 'string' || !(ruleGroups as readonly string[]).includes(rule.group)) throw new Error('VALIDATION_ERROR');
    return { ...(Object.hasOwn(rule, 'id') ? { id: identifier(rule.id) } : {}), text: text(rule.text, strategyLimits.ruleText),
      group: rule.group as StrategyRule['group'], required: rule.required };
  });
  const ruleIds = rules.flatMap(rule => rule.id ? [rule.id] : []);
  if (new Set(ruleIds).size !== ruleIds.length) throw new Error('VALIDATION_ERROR');
  return { name, description: text(row.description, strategyLimits.description, true), markets: tags(row.markets), timeframes: tags(row.timeframes), rules };
}
function summary(row: SummaryRow): StrategySummary {
  const { marketsJson, timeframesJson, translationsJson, isTemplate, ...rest } = row;
  return { ...rest, markets: JSON.parse(marketsJson), timeframes: JSON.parse(timeframesJson),
    isTemplate: Boolean(isTemplate), translations: isTemplate ? JSON.parse(translationsJson) : null };
}
function readStrategy(db: Database.Database, id: string): Strategy {
  const row = db.prepare(`SELECT ${columns} FROM strategies s WHERE s.id = ?`).get(id) as SummaryRow | undefined;
  if (!row) throw new Error('STRATEGY_NOT_FOUND');
  const rules = (db.prepare(`SELECT id, text, group_key AS "group", is_required AS required,
    sort_order AS sortOrder, translations_json AS translationsJson FROM strategy_rules
    WHERE strategy_id = ? ORDER BY sort_order, id`).all(id) as RuleRow[]).map(({ required, translationsJson, ...rule }) => ({
      ...rule, required: Boolean(required), translations: row.isTemplate ? JSON.parse(translationsJson) : null,
    }));
  return { ...summary(row), rules };
}
function readDetails(db: Database.Database, id: string): StrategyDetails {
  const strategy = readStrategy(db, id);
  const trades = db.prepare(`SELECT t.id, t.status, a.currency, t.pnl_minor AS pnlMinor,
    t.initial_risk_minor AS initialRiskMinor, t.session,t.opened_at AS openedAt FROM trades t JOIN accounts a ON a.id = t.account_id
    WHERE t.strategy_id = ? AND t.status IN ('open','closed') AND t.archive_deleted_at IS NULL ORDER BY t.id`).all(id) as (StatsTrade & {openedAt:string})[];
  const sessions=getSessionSettings(db);
  return { strategy, stats: calculateStrategyStats(trades.map(trade=>({...trade,session:trade.session ?? detectTradeSession(trade.openedAt,sessions)}))) };
}
function checkRevision(current: Strategy, expected: StrategyRevision, editable: boolean): void {
  if (editable && current.isTemplate) throw new Error('TEMPLATE_READ_ONLY');
  if (current.updatedAt !== expected.expectedUpdatedAt) throw new Error('STRATEGY_CONFLICT');
}
function insertRule(db: Database.Database, strategyId: string, rule: StrategyInput['rules'][number], sortOrder: number, at: string): void {
  db.prepare(`INSERT INTO strategy_rules (id, strategy_id, text, sort_order, is_required, created_at, updated_at, group_key)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(randomUUID(), strategyId, rule.text, sortOrder, Number(rule.required), at, at, rule.group);
}
function insertStrategy(db: Database.Database, input: StrategyInput): StrategyDetails {
  const id = randomUUID(), at = new Date().toISOString();
  db.prepare(`INSERT INTO strategies (id, name, description, created_at, updated_at, markets_json, timeframes_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, input.name, input.description, at, at, JSON.stringify(input.markets), JSON.stringify(input.timeframes));
  input.rules.forEach((rule, index) => insertRule(db, id, rule, index, at));
  return readDetails(db, id);
}

export function listStrategies(db: Database.Database, request: unknown = undefined): StrategySummary[] {
  if (request !== undefined) throw new Error('VALIDATION_ERROR');
  return (db.prepare(`SELECT ${columns} FROM strategies s ORDER BY s.is_template DESC, s.name COLLATE NOCASE, s.id`).all() as SummaryRow[]).map(summary);
}
export function getStrategy(db: Database.Database, request: unknown): StrategyDetails {
  const row = record(request, ['id']), id = identifier(row.id);
  return db.transaction(() => readDetails(db, id))();
}
export function createStrategy(db: Database.Database, request: unknown): StrategyDetails {
  const input = strategyInput(record(request, inputFields), false);
  return db.transaction(() => insertStrategy(db, input))();
}
export function updateStrategy(db: Database.Database, request: unknown): StrategyDetails {
  const row = record(request, [...inputFields, 'id', 'expectedUpdatedAt']);
  const input: StrategyUpdate = { ...strategyInput(row, true), ...revision(row) };
  return db.transaction(() => {
    const current = readStrategy(db, input.id);
    checkRevision(current, input, true);
    const existingIds = new Set(current.rules.map(rule => rule.id));
    if (input.rules.some(rule => rule.id && !existingIds.has(rule.id))) throw new Error('VALIDATION_ERROR');
    const at = new Date(Math.max(Date.now(), Date.parse(current.updatedAt) + 1)).toISOString();
    const changed = db.prepare(`UPDATE strategies SET name = ?, description = ?, markets_json = ?, timeframes_json = ?, updated_at = ?
      WHERE id = ? AND updated_at = ? AND is_template = 0`).run(input.name, input.description, JSON.stringify(input.markets), JSON.stringify(input.timeframes), at, input.id, input.expectedUpdatedAt);
    if (changed.changes !== 1) throw new Error('STRATEGY_CONFLICT');
    const retainedIds = new Set(input.rules.flatMap(rule => rule.id ? [rule.id] : []));
    for (const old of current.rules) if (!retainedIds.has(old.id)) db.prepare('DELETE FROM strategy_rules WHERE id = ? AND strategy_id = ?').run(old.id, input.id);
    input.rules.forEach((rule, index) => {
      if (rule.id) db.prepare(`UPDATE strategy_rules SET text = ?, sort_order = ?, is_required = ?, group_key = ?, updated_at = ?
        WHERE id = ? AND strategy_id = ?`).run(rule.text, index, Number(rule.required), rule.group, at, rule.id, input.id);
      else insertRule(db, input.id, rule, index, at);
    });
    return readDetails(db, input.id);
  })();
}
export function deleteStrategy(db: Database.Database, request: unknown): { id: string } {
  const input = revision(record(request, ['id', 'expectedUpdatedAt']));
  return db.transaction(() => {
    checkRevision(readStrategy(db, input.id), input, true);
    const deleted = db.prepare('DELETE FROM strategies WHERE id = ? AND updated_at = ? AND is_template = 0').run(input.id, input.expectedUpdatedAt);
    if (deleted.changes !== 1) throw new Error('STRATEGY_CONFLICT');
    return { id: input.id };
  })();
}
export function cloneStrategy(db: Database.Database, request: unknown): StrategyDetails {
  const row = record(request, ['id', 'expectedUpdatedAt', 'language'], ['name']);
  if (row.language !== 'ru' && row.language !== 'kk' && row.language !== 'en') throw new Error('VALIDATION_ERROR');
  const input: StrategyClone = { ...revision(row), language: row.language,
    ...(Object.hasOwn(row, 'name') ? { name: text(row.name, strategyLimits.name) } : {}) };
  if (input.name && /[\r\n]/.test(input.name)) throw new Error('VALIDATION_ERROR');
  return db.transaction(() => {
    const current = readStrategy(db, input.id);
    checkRevision(current, input, false);
    const localized = strategyText(current, input.language);
    const suffix = input.language === 'en' ? ' — copy' : input.language === 'ru' ? ' — копия' : ' — көшірме';
    const clone = insertStrategy(db, {
      name: input.name ?? localized.name.slice(0, strategyLimits.name - suffix.length) + suffix,
      description: localized.description, markets: current.markets, timeframes: current.timeframes,
      rules: current.rules.map(rule => ({ text: strategyRuleText(rule, input.language), group: rule.group, required: rule.required })),
    });
    // Clone the explicit algorithm association; checklist prose is never parsed
    // into executable rules. An explicit null association remains unconfigured.
    const config = db.prepare('SELECT analyzer_id AS analyzerId FROM strategy_analysis WHERE strategy_id = ?').get(current.id) as { analyzerId: string | null } | undefined;
    if (config || current.templateKey) db.prepare('INSERT INTO strategy_analysis(strategy_id, analyzer_id) VALUES (?, ?)')
      .run(clone.strategy.id, config ? config.analyzerId : current.templateKey === 'ict-smc-h1' ? 'ict' : current.templateKey);
    return clone;
  })();
}
