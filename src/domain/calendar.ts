import { currencies, type AccountCurrency } from '../../shared/accounts.js';
import type { CalendarAggregation, CalendarCurrencySummary, DailyAggregation, DailyAggregationTrade, DailyCurrencyPnl } from '../../shared/journalCalendar.js';
import { safeStatsNumber } from './archivePerformance.js';
import { parseTradeTimestamp, validateUtcOffset } from './tradeSessions.js';

/** Calendar labels are civil dates, never inferred from the computer timezone. */
export function validateCalendarDate(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('VALIDATION_ERROR');
  const year = Number(value.slice(0, 4));
  if (year < 1900) throw new Error('VALIDATION_ERROR');
  parseTradeTimestamp(`${value}T00:00:00.000Z`);
  return value;
}

export function validateCalendarMonth(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) throw new Error('VALIDATION_ERROR');
  validateCalendarDate(`${value}-01`);
  return value;
}

export function calendarDateAt(timestamp: string, utcOffsetMinutes: number): string {
  const shifted = new Date(parseTradeTimestamp(timestamp) + validateUtcOffset(utcOffsetMinutes) * 60_000);
  const date = shifted.toISOString().slice(0, 10);
  return validateCalendarDate(date);
}

/** Exclusive end permits indexed timestamp queries without an artificial 23:59:59 cutoff. */
export function monthDateRange(month: string, utcOffsetMinutes: number): { start: string; end: string } {
  const validMonth = validateCalendarMonth(month);
  const offset = validateUtcOffset(utcOffsetMinutes) * 60_000;
  const start = new Date(`${validMonth}-01T00:00:00.000Z`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  return utcRange(start.getTime(), end.getTime(), offset);
}

export function dayDateRange(date: string, utcOffsetMinutes: number): { start: string; end: string } {
  const start = parseTradeTimestamp(`${validateCalendarDate(date)}T00:00:00.000Z`);
  return utcRange(start, start + 86_400_000, validateUtcOffset(utcOffsetMinutes) * 60_000);
}

function utcRange(localStart: number, localEnd: number, offset: number): { start: string; end: string } {
  const start = new Date(localStart - offset).toISOString();
  const end = new Date(localEnd - offset).toISOString();
  validateCalendarDate(start.slice(0, 10));
  validateCalendarDate(end.slice(0, 10));
  return { start, end };
}

/** Only distinct, visible closed trades belong here; cash flows and open positions are excluded by the caller. */
export function aggregateCalendarMonth(
  month: string, trades: readonly DailyAggregationTrade[], utcOffsetMinutes = 0,
): CalendarAggregation {
  const validMonth = validateCalendarMonth(month);
  const offset = validateUtcOffset(utcOffsetMinutes);
  if (!Array.isArray(trades)) throw new Error('VALIDATION_ERROR');
  const seen = new Set<string>();
  const totals = new Map<string, Map<AccountCurrency, { pnl: bigint; count: number }>>();
  for (const trade of trades) {
    if (!trade || typeof trade !== 'object' || typeof trade.id !== 'string' || !trade.id.trim() || seen.has(trade.id)
      || typeof trade.accountId !== 'string' || !trade.accountId.trim()
      || !currencies.includes(trade.currency) || !Number.isSafeInteger(trade.pnlMinor)) throw new Error('VALIDATION_ERROR');
    seen.add(trade.id);
    const date = calendarDateAt(trade.closedAt, offset);
    if (!date.startsWith(`${validMonth}-`)) continue;
    const day = totals.get(date) ?? new Map<AccountCurrency, { pnl: bigint; count: number }>();
    const money = day.get(trade.currency) ?? { pnl: 0n, count: 0 };
    money.pnl += BigInt(trade.pnlMinor);
    money.count++;
    day.set(trade.currency, money);
    totals.set(date, day);
  }

  const cursor = new Date(`${validMonth}-01T00:00:00.000Z`);
  const monthIndex = cursor.getUTCMonth();
  const days: DailyAggregation[] = [];
  const summaries = new Map<AccountCurrency, CalendarCurrencySummary & { total: bigint }>();
  while (cursor.getUTCMonth() === monthIndex) {
    const date = cursor.toISOString().slice(0, 10);
    const daily = totals.get(date);
    const moneyRows: DailyCurrencyPnl[] = [];
    for (const currency of currencies) {
      const money = daily?.get(currency);
      if (!money) continue;
      const pnlMinor = safeStatsNumber(money.pnl);
      moneyRows.push({ currency, tradeCount: money.count, pnlMinor });
      const summary: CalendarCurrencySummary & { total: bigint } = summaries.get(currency) ?? { currency, tradeCount: 0, pnlMinor: 0, total: 0n,
        winDays: 0, lossDays: 0, breakevenDays: 0, bestDay: null, worstDay: null };
      summary.tradeCount += money.count;
      summary.total += money.pnl;
      if (pnlMinor > 0) summary.winDays++;
      else if (pnlMinor < 0) summary.lossDays++;
      else summary.breakevenDays++;
      if (summary.bestDay === null || pnlMinor > summary.bestDay.pnlMinor) summary.bestDay = { date, pnlMinor };
      if (summary.worstDay === null || pnlMinor < summary.worstDay.pnlMinor) summary.worstDay = { date, pnlMinor };
      summaries.set(currency, summary);
    }
    days.push({ date, tradeCount: moneyRows.reduce((sum, money) => sum + money.tradeCount, 0), currencies: moneyRows });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return {
    month: validMonth, days, tradeCount: days.reduce((sum, day) => sum + day.tradeCount, 0),
    summaries: currencies.flatMap(currency => {
      const summary = summaries.get(currency);
      if (!summary) return [];
      const { total, ...rest } = summary;
      return [{ ...rest, pnlMinor: safeStatsNumber(total) }];
    }),
  };
}
