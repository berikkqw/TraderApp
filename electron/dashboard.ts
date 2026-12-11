import type Database from 'better-sqlite3';
import type { AccountCurrency } from '../shared/accounts.js';
import type { DashboardQuery, DashboardSnapshot, DashboardTodayPlan, DashboardTrade } from '../shared/dashboard.js';
import { strategyText, type Strategy } from '../shared/strategies.js';
import { aggregateDashboard } from '../src/domain/dashboard.js';
import { safeStatsNumber } from '../src/domain/archivePerformance.js';
import { getSessionSettings } from './session-settings.js';
import { getSettings } from './settings.js';

function query(input: unknown): DashboardQuery {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('VALIDATION_ERROR');
  const row = input as Record<string, unknown>;
  if (Object.keys(row).length !== 2 || !Object.hasOwn(row, 'accountId') || !Object.hasOwn(row, 'range')
    || !['today', '7d', '30d', 'all'].includes(row.range as string)
    || !(row.accountId === null || (typeof row.accountId === 'string' && row.accountId.length > 0 && row.accountId.length <= 100
      && row.accountId === row.accountId.trim() && !/[\0\r\n]/.test(row.accountId)))) throw new Error('VALIDATION_ERROR');
  return row as unknown as DashboardQuery;
}
interface StoredTrade extends Omit<DashboardTrade, 'complianceFlags' | 'mistakeIds' | 'isPlanned' | 'needsReview'> {
  complianceJson: string; mistakesJson: string; translations: string | null; isPlanned: number; needsReview: number;
}
interface AccountRow { id: string; name: string; currency: AccountCurrency }
/** Read-only, transactionally consistent snapshot. Response contains bounded display series, never credentials. */
export function getDashboardSnapshot(db: Database.Database, input: unknown, now = new Date()): DashboardSnapshot {
  const selected = query(input);
  return db.transaction(() => {
    const accounts = db.prepare(`SELECT id,name,currency FROM accounts ${selected.accountId === null ? '' : 'WHERE id=?'} ORDER BY name,id`)
      .all(...(selected.accountId === null ? [] : [selected.accountId])) as AccountRow[];
    if (selected.accountId !== null && !accounts.length) throw new Error('ACCOUNT_NOT_FOUND');
    const { language } = getSettings(db), { utcOffsetMinutes } = getSessionSettings(db);
    const stored = db.prepare(`SELECT t.id,t.account_id AS accountId,a.name AS accountName,a.currency,t.symbol,t.side,t.status,
      t.opened_at AS openedAt,t.closed_at AS closedAt,t.pnl_minor AS pnlMinor,t.initial_risk_minor AS initialRiskMinor,
      t.strategy_id AS strategyId,s.name AS strategyName,s.translations_json AS translations,t.is_planned AS isPlanned,
      t.compliance_flags_json AS complianceJson,t.needs_review AS needsReview,
      (SELECT count(*) FROM trade_rule_checks r WHERE r.trade_id=t.id AND r.is_required=1 AND r.is_checked=0) AS requiredRulesMissed,
      (SELECT json_group_array(mistake_id) FROM trade_mistakes m WHERE m.trade_id=t.id) AS mistakesJson
      FROM trades t JOIN accounts a ON a.id=t.account_id LEFT JOIN strategies s ON s.id=t.strategy_id
      WHERE t.archive_deleted_at IS NULL ${selected.accountId === null ? '' : 'AND t.account_id=?'}`)
      .all(...(selected.accountId === null ? [] : [selected.accountId])) as StoredTrade[];
    const trades = stored.map(({ complianceJson, mistakesJson, translations, ...row }): DashboardTrade => ({ ...row,
      isPlanned: Boolean(row.isPlanned), needsReview: Boolean(row.needsReview), complianceFlags: JSON.parse(complianceJson), mistakeIds: JSON.parse(mistakesJson),
      strategyName: row.strategyName === null ? null : strategyText({ name: row.strategyName, description: '', translations: translations ? JSON.parse(translations) : null } as Strategy, language).name }));
    const summary = aggregateDashboard(trades, selected, now.getTime(), utcOffsetMinutes, accounts.map(account => account.currency));
    // Daily Plan's existing limits use the computer-local date. Keep that behavior, including
    // broker partial realizations and archived executions in the safety-limit accounting.
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const start = new Date(`${day}T00:00:00`), end = new Date(start); end.setDate(end.getDate() + 1);
    const today: DashboardTodayPlan[] = accounts.slice(0, 50).map(account => {
      const plan = db.prepare('SELECT max_trades AS maxTrades,max_loss_minor AS maxLossMinor,content AS notes FROM daily_plans WHERE account_id=? AND plan_date=?')
        .get(account.id, day) as { maxTrades: number | null; maxLossMinor: number | null; notes: string } | undefined;
      const tradesToday = (db.prepare("SELECT count(*) AS n FROM trades WHERE account_id=? AND status IN ('planned','open','closed') AND opened_at>=? AND opened_at<?")
        .get(account.id, start.toISOString(), end.toISOString()) as { n: number }).n;
      const realized = db.prepare(`SELECT pnl_minor AS amount FROM broker_realizations WHERE account_id=? AND closed_at>=? AND closed_at<?
        UNION ALL SELECT pnl_minor AS amount FROM trades t WHERE account_id=? AND status='closed' AND closed_at>=? AND closed_at<?
        AND NOT EXISTS(SELECT 1 FROM broker_realizations b WHERE b.trade_id=t.id)`)
        .all(account.id, start.toISOString(), end.toISOString(), account.id, start.toISOString(), end.toISOString()) as { amount: number }[];
      return { accountId: account.id, accountName: account.name, currency: account.currency, date: day,
        maxTrades: plan?.maxTrades ?? null, maxLossMinor: plan?.maxLossMinor ?? null, notes: plan?.notes.slice(0, 1000) ?? '', tradesToday,
        realizedPnlMinor: safeStatsNumber(realized.reduce((total, row) => total + BigInt(row.amount), 0n)) };
    });
    const mistakeIds = [...new Set(summary.currencies.flatMap(currency => currency.mistakes.map(mistake => mistake.id)))];
    return { ...summary, accountCount: accounts.length, generatedAt: now.toISOString(), utcOffsetMinutes, today,
      mistakes: (mistakeIds.length ? db.prepare(`SELECT id,name_ru AS ru,name_kk AS kk FROM mistakes WHERE id IN (${mistakeIds.map(() => '?').join(',')})`)
        .all(...mistakeIds) as { id: string; ru: string; kk: string }[] : [])
        .map(row => ({ id: row.id, name: row[language === 'kk' ? 'kk' : 'ru'] })) };
  })();
}
