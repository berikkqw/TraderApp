import type Database from 'better-sqlite3';
import type { AccountCurrency } from '../shared/accounts.js';
import type { CalendarDayDetail, CalendarMonthSnapshot, CalendarPlan, CalendarTrade } from '../shared/journalCalendar.js';
import type { DailyPlanInput } from '../shared/tradePlans.js';
import { aggregateCalendarMonth, calendarDateAt, dayDateRange, monthDateRange, validateCalendarDate, validateCalendarMonth } from '../src/domain/calendar.js';
import { getSessionSettings } from './session-settings.js';
import { getJournalEntry } from './journal.js';
import { listNews } from './news.js';
import { record, text } from './journal-calendar-validation.js';

function accountId(db: Database.Database, value: unknown): string | null {
  if (value === null) return null;
  const id = text(value);
  if (!db.prepare('SELECT 1 FROM accounts WHERE id=?').get(id)) throw new Error('ACCOUNT_NOT_FOUND');
  return id;
}
function trades(db: Database.Database, account: string | null, range: { start: string; end: string }): CalendarTrade[] {
  return db.prepare(`SELECT t.id,t.account_id AS accountId,a.currency,a.name AS accountName,t.closed_at AS closedAt,
    t.pnl_minor AS pnlMinor,t.symbol,t.side,t.source,t.entry_price AS entry,t.exit_price AS exitPrice,t.volume AS lots
    FROM trades t JOIN accounts a ON a.id=t.account_id
    WHERE t.status='closed' AND t.archive_deleted_at IS NULL AND julianday(t.closed_at)>=julianday(?) AND julianday(t.closed_at)<julianday(?)
      ${account === null ? '' : 'AND t.account_id=?'} ORDER BY julianday(t.closed_at),t.id`)
    .all(...[range.start, range.end, ...(account === null ? [] : [account])]) as CalendarTrade[];
}
interface PlanRow {
  id: string; accountId: string; date: string; accountName: string; currency: AccountCurrency;
  content: string; structuredJson: string; maxTrades: number | null; maxLossMinor: number | null; updatedAt: string;
}
function plans(db: Database.Database, day: string, account: string | null): CalendarPlan[] {
  const rows = db.prepare(`SELECT p.id,p.account_id AS accountId,p.plan_date AS date,a.name AS accountName,a.currency,
    p.content,p.structured_json AS structuredJson,p.max_trades AS maxTrades,p.max_loss_minor AS maxLossMinor,p.updated_at AS updatedAt
    FROM daily_plans p JOIN accounts a ON a.id=p.account_id WHERE p.plan_date=? ${account === null ? '' : 'AND p.account_id=?'} ORDER BY a.name,p.id`)
    .all(...[day, ...(account === null ? [] : [account])]) as PlanRow[];
  return rows.map(row => {
    const value = JSON.parse(row.structuredJson) as Partial<DailyPlanInput>;
    return { id: row.id, accountId: row.accountId, date: row.date, accountName: row.accountName, currency: row.currency,
      maxTrades: row.maxTrades ?? 0, maxLossMinor: row.maxLossMinor ?? 0, updatedAt: row.updatedAt,
      biases: value.biases ?? [], strategyIds: value.strategyIds ?? [], news: value.news ?? [], notes: value.notes ?? row.content };
  });
}
export function getCalendarMonth(db: Database.Database, request: unknown): CalendarMonthSnapshot {
  const row = record(request, ['month', 'accountId']), month = validateCalendarMonth(row.month), account = accountId(db, row.accountId);
  return db.transaction(() => {
    const { utcOffsetMinutes } = getSessionSettings(db);
    const monthTrades = trades(db, account, monthDateRange(month, utcOffsetMinutes));
    const aggregation = aggregateCalendarMonth(month, monthTrades, utcOffsetMinutes);
    const previews = new Map<string, NonNullable<CalendarMonthSnapshot['days'][number]['tradePreviews']>>();
    for (const trade of monthTrades) {
      const date = calendarDateAt(trade.closedAt, utcOffsetMinutes), list = previews.get(date) ?? [];
      if (list.filter(item=>item.currency===trade.currency).length < 3) list.push({id:trade.id,symbol:trade.symbol,currency:trade.currency,pnlMinor:trade.pnlMinor});
      previews.set(date,list);
    }
    const first = `${month}-01`, last = aggregation.days.at(-1)!.date;
    const journals = new Map((db.prepare('SELECT entry_date AS date,count(*) AS n FROM journal_entries WHERE entry_date>=? AND entry_date<=? GROUP BY entry_date')
      .all(first, last) as { date: string; n: number }[]).map(item => [item.date, item.n]));
    const planCounts = new Map((db.prepare(`SELECT plan_date AS date,count(*) AS n FROM daily_plans WHERE plan_date>=? AND plan_date<=? ${account === null ? '' : 'AND account_id=?'} GROUP BY plan_date`)
      .all(...[first, last, ...(account === null ? [] : [account])]) as { date: string; n: number }[]).map(item => [item.date, item.n]));
    const news = listNews(db, { dateFrom: first, dateTo: last }).events;
    return { ...aggregation, accountId: account, utcOffsetMinutes,
      days: aggregation.days.map(day => ({ ...day, tradePreviews:previews.get(day.date)??[], journalCount: journals.get(day.date) ?? 0, planCount: planCounts.get(day.date) ?? 0,
        noteCount:(db.prepare('SELECT count(*) AS n FROM calendar_notes WHERE date=?').get(day.date) as {n:number}).n, events: news.filter(event => calendarDateAt(event.scheduledAt, utcOffsetMinutes) === day.date) })),
      accounts: db.prepare('SELECT id,name,currency FROM accounts ORDER BY name,id').all() as CalendarMonthSnapshot['accounts'] };
  })();
}
export function getCalendarDay(db: Database.Database, request: unknown): CalendarDayDetail {
  const row = record(request, ['date', 'accountId']), day = validateCalendarDate(row.date), account = accountId(db, row.accountId);
  return db.transaction(() => {
    const { utcOffsetMinutes } = getSessionSettings(db);
    return { date: day, accountId: account, utcOffsetMinutes, trades: trades(db, account, dayDateRange(day, utcOffsetMinutes)),
      plans: plans(db, day, account), journals: (db.prepare('SELECT id FROM journal_entries WHERE entry_date=? ORDER BY created_at DESC,id').all(day) as { id: string }[])
        .map(item => getJournalEntry(db, item)), events: listNews(db, { dateFrom: day, dateTo: day }).events };
  })();
}
