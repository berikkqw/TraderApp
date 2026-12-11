import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { ArchivedSignal, SignalArchiveInput, SignalArchiveSnapshot, SignalDayStats } from '../shared/signalArchive.js';
import { chartTimeframes } from '../shared/charts.js';
import { validateCalendarDate, dayDateRange, calendarDateAt } from '../src/domain/calendar.js';
import { getSessionSettings } from './session-settings.js';
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function invalid(): never { throw new Error('INVALID_REQUEST'); }
export function saveSignalEvents(db: Database.Database, raw: unknown, now = Date.now(), onRecorded?: (input: SignalArchiveInput) => void): number {
  if (!object(raw) || !['binance','forex'].includes(String(raw.provider)) || typeof raw.symbol !== 'string'
    || !/^[A-Z0-9/._-]{1,32}$/.test(raw.symbol) || !chartTimeframes.includes(raw.timeframe as never)
    || !chartTimeframes.includes(raw.confirmation as never) || !Array.isArray(raw.events) || raw.events.length > 100) invalid();
  // Validate the complete batch before committing any event.
  for (const e of raw.events) {
    if (!object(e) || !['zone','sweep','entry'].includes(String(e.stage)) || typeof e.id !== 'string' || e.id.length > 500
      || typeof e.strategyId !== 'string' || e.strategyId.length > 100 || !['smc','ict','ict2','snr','trend'].includes(String(e.analyzerId))
      || !Number.isInteger(e.time) || Number(e.time) < 0 || Number(e.time) > now / 1000 + 60
      || !object(e.zone) || !['buy','sell'].includes(String(e.zone.direction))
      || typeof e.zone.low !== 'number' || !Number.isFinite(e.zone.low) || e.zone.low <= 0
      || typeof e.zone.high !== 'number' || !Number.isFinite(e.zone.high) || e.zone.high < e.zone.low
      || JSON.stringify(e).length > 6000) invalid();
    for (const field of ['entry','stopLoss','takeProfit','liquidity','structure']) {
      if (e[field] !== undefined && (typeof e[field] !== 'number' || !Number.isFinite(e[field]) || Number(e[field]) <= 0)) invalid();
    }
    if (e.stage === 'entry' && (!e.entry || !e.stopLoss || !e.takeProfit)) invalid();
  }
  const input = raw as unknown as SignalArchiveInput;
  const inserted: SignalArchiveInput['events'] = [];
  const count = db.transaction(() => {
    let count = 0;
    const insert = db.prepare('INSERT OR IGNORE INTO signal_archive VALUES(?,?,?,?,?,?,?,?,?,?)');
    for (const event of input.events) {
      const id = createHash('sha256').update(JSON.stringify([input.provider,input.symbol,input.timeframe,input.confirmation,event.id])).digest('hex');
      const changes = insert.run(id,input.provider,input.symbol,input.timeframe,input.confirmation,event.time,event.stage,event.zone!.direction,JSON.stringify(event),new Date(now).toISOString()).changes;
      count += changes;
      if (changes) inserted.push(event);
    }
    return count;
  })();
  // Notification failures cannot roll back the archive or make a retry ring twice.
  if (inserted.length && onRecorded) {
    try { onRecorded({...input,events:inserted}); } catch { /* History remains saved. */ }
  }
  return count;
}
export function listSignalArchive(db: Database.Database, raw: unknown): SignalArchiveSnapshot {
  if (!object(raw) || !Number.isInteger(raw.page) || Number(raw.page) < 1 || Number(raw.page) > 100000) invalid();
  const from = validateCalendarDate(raw.from), to = validateCalendarDate(raw.to);
  if (from > to || Date.parse(to) - Date.parse(from) > 366 * 86400000) invalid();
  const { utcOffsetMinutes } = getSessionSettings(db);
  const start = Date.parse(dayDateRange(from, utcOffsetMinutes).start) / 1000, end = Date.parse(dayDateRange(to, utcOffsetMinutes).end) / 1000;
  const stats = db.prepare(`SELECT date(event_time + ?, 'unixepoch') AS date, count(*) AS total,
    sum(stage='zone') AS zone,sum(stage='sweep') AS sweep,sum(stage='entry') AS entry,
    sum(stage='entry' AND direction='buy') AS buy,sum(stage='entry' AND direction='sell') AS sell
    FROM signal_archive WHERE event_time>=? AND event_time<? GROUP BY date ORDER BY date DESC`).all(utcOffsetMinutes * 60,start,end) as SignalDayStats[];
  const rows = db.prepare(`SELECT id,provider,symbol,timeframe,confirmation,event_json,recorded_at FROM signal_archive
    WHERE event_time>=? AND event_time<? ORDER BY event_time DESC,id LIMIT 50 OFFSET ?`).all(start,end,(Number(raw.page)-1)*50) as (Omit<ArchivedSignal,'event'|'recordedAt'> & {event_json:string;recorded_at:string})[];
  return { rows: rows.map(r => ({id:r.id,provider:r.provider,symbol:r.symbol,timeframe:r.timeframe,confirmation:r.confirmation,event:JSON.parse(r.event_json),recordedAt:r.recorded_at})), days:stats,total:stats.reduce((n,d)=>n+d.total,0),utcOffsetMinutes };
}
export function todaySignalArchive(db: Database.Database, now: number) {
  const date = calendarDateAt(new Date(now).toISOString(),getSessionSettings(db).utcOffsetMinutes);
  return listSignalArchive(db,{from:date,to:date,page:1});
}
