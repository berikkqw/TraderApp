import type { ArchiveCalendar } from '../../shared/archive.js';
import { calendarDateAt } from './calendar.js';

type Trade = ArchiveCalendar['days'][number]['trades'][number] & { closedAt: string };
/** Calendar previews use the entire filtered result, never just the gallery page. */
export function archiveCalendar(trades: readonly Trade[], offset: number, requestedMonth?: string, now = new Date().toISOString()): ArchiveCalendar {
  const dated = trades.map(trade => ({trade,date:calendarDateAt(trade.closedAt,offset)}));
  const latest = dated.reduce((value,row)=>row.date>value?row.date:value,'');
  const month = requestedMonth ?? (latest || calendarDateAt(now,offset)).slice(0,7);
  const days = new Map<string,ArchiveCalendar['days'][number]>();
  for (const {trade,date} of dated.sort((a,b)=>a.trade.closedAt.localeCompare(b.trade.closedAt)||a.trade.id.localeCompare(b.trade.id))) {
    if (!date.startsWith(`${month}-`)) continue;
    const day = days.get(date) ?? {date,total:0,trades:[]};
    day.total++;
    if (day.trades.length<3) {
      const {id,symbol,pnlMinor,currency,accountName}=trade;
      day.trades.push({id,symbol,pnlMinor,currency,accountName});
    }
    days.set(date,day);
  }
  return {month,days:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date))};
}
