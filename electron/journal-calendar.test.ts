import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSessionSettings } from '../shared/archive.js';
import type { JournalInput, JournalQuery, NewsInput, NormalizedNewsInput } from '../shared/journalCalendar.js';
import { openDatabase, runMigrations } from './db.js';
import { migrations } from './migrations/index.js';
import { createAccount } from './accounts.js';
import { createJournalEntry, deleteJournalEntry, getJournalEntry, listJournal, updateJournalEntry } from './journal.js';
import { createNewsEvent, deleteNewsEvent, getNewsEvent, importNewsEvents, listNews, prepareNewsImport, updateNewsEvent } from './news.js';
import { getCalendarDay, getCalendarMonth } from './calendar.js';
import { setSessionSettings } from './session-settings.js';

const connections: Database.Database[] = [];
const now = '2026-10-13T12:00:00.000Z';
const input = (patch: Partial<JournalInput> = {}): JournalInput => ({ date: '2026-10-13', mood: 3, marketNotes: 'Market', wentWell: '', wentWrong: '', lessons: '', tags: [], attachmentIds: [], ...patch });
const query = (patch: Partial<JournalQuery> = {}): JournalQuery => ({ search: '', dateFrom: null, dateTo: null, tag: null, page: 1, pageSize: 25, ...patch });
const news = (patch: Partial<NewsInput> = {}): NewsInput => ({ date: '2026-10-13', time: '15:30', utcOffsetMinutes: 300, currency: 'USD', impact: 'high', title: 'Consumer prices', ...patch });
function connect(beforeVersion?: number) { const db = openDatabase(':memory:', beforeVersion ? migrations.slice(0, beforeVersion) : migrations); connections.push(db); return db; }
function revision(item: { id: string; updatedAt: string }) { return { id: item.id, expectedUpdatedAt: item.updatedAt }; }
function owner(db: Database.Database, currency = 'USD', name = 'Account') { return createAccount(db, { name, currency, type: 'demo', broker: '', startingBalanceMinor: 100000 }).account; }
function trade(db: Database.Database, accountId: string, patch: Record<string, unknown> = {}) {
  const row = { id: randomUUID(), accountId, status: 'closed', pnl: 1000, closedAt: '2026-10-13T10:00:00.000Z', archivedAt: null, ...patch };
  db.prepare(`INSERT INTO trades(id,account_id,symbol,side,status,volume,entry_price,pnl_minor,opened_at,closed_at,created_at,updated_at,archive_deleted_at)
    VALUES (@id,@accountId,'EURUSD','buy',@status,0.1,1.1,@pnl,'2026-09-01T00:00:00.000Z',@closedAt,'2026-09-01T00:00:00.000Z','2026-09-01T00:00:00.000Z',@archivedAt)`).run(row);
  return row.id;
}
function plan(db: Database.Database, accountId: string, day: string, content: Record<string, unknown> = {}) {
  const id = randomUUID();
  db.prepare(`INSERT INTO daily_plans(id,account_id,plan_date,content,max_loss_minor,max_trades,structured_json,created_at,updated_at) VALUES (?,?,?,'Legacy notes',5000,3,?,?,?)`)
    .run(id, accountId, day, JSON.stringify(content), now, now);
  return id;
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(now)); });
afterEach(() => { vi.useRealTimers(); for (const db of connections.splice(0)) if (db.open) db.close(); });

describe('journal migration and repository', () => {
  it('keeps calendar trade previews bounded, currency-labelled and account-filtered',()=>{
    const db=connect(),a=owner(db),b=owner(db,'EUR');
    for(let i=0;i<5;i++)trade(db,a.id,{pnl:i%2?-1000:1000});
    trade(db,b.id,{pnl:-2500});
    trade(db,a.id,{status:'open',closedAt:null});
    const all=getCalendarMonth(db,{month:'2026-10',accountId:null}).days.find(d=>d.date==='2026-10-13')!;
    expect(all.tradePreviews?.filter(p=>p.currency==='USD')).toHaveLength(3);
    expect(all.tradePreviews?.filter(p=>p.currency==='EUR')).toHaveLength(1);
    const filtered=getCalendarMonth(db,{month:'2026-10',accountId:b.id}).days.find(d=>d.date==='2026-10-13')!;
    expect(filtered.tradePreviews).toEqual([expect.objectContaining({symbol:'EURUSD',currency:'EUR',pnlMinor:-2500})]);
    expect(filtered.tradeCount).toBe(1);
  });
  it('migrates legacy content and numeric mood without changing associations or original data', () => {
    const db = connect(7), account = owner(db);
    db.prepare(`INSERT INTO journal_entries(id,account_id,entry_date,title,content,mood,created_at,updated_at) VALUES ('legacy',?,'2026-10-13','Old title','Old content',' 4 ',?,?)`).run(account.id, now, now);
    db.prepare(`INSERT INTO journal_entries(id,entry_date,content,mood,created_at,updated_at) VALUES ('text-mood','2026-10-12','Text mood','calm',?,?)`).run(now, now);
    const oldPlan = plan(db, account.id, '2026-10-13', { news: [{ text: 'Future event reminder', eventId: 'future:event' }], notes: 'Legacy plan notes' });
    runMigrations(db);
    expect(getJournalEntry(db, { id: 'legacy' })).toMatchObject({ legacyTitle: 'Old title', marketNotes: 'Old content', mood: 4, tags: [], attachmentIds: [] });
    expect(getJournalEntry(db, { id: 'text-mood' }).mood).toBeNull();
    expect(JSON.parse((db.prepare('SELECT structured_json FROM daily_plans WHERE id=?').get(oldPlan) as { structured_json: string }).structured_json))
      .toEqual({ news: [{ text: 'Future event reminder', eventId: null }], notes: 'Legacy plan notes' });
    const updated = updateJournalEntry(db, { ...input(), ...revision(getJournalEntry(db, { id: 'legacy' })) });
    expect(updated.legacyTitle).toBe('Old title');
    expect(db.prepare('SELECT account_id,content,mood FROM journal_entries WHERE id=?').get('legacy')).toEqual({ account_id: account.id, content: 'Old content', mood: ' 4 ' });
    runMigrations(db); expect(db.pragma('foreign_key_check')).toEqual([]);
  });
  it('supports multiple global entries per day and optimistic edit/delete conflicts', () => {
    const db = connect(), a = createJournalEntry(db, input()), b = createJournalEntry(db, input({ mood: 5 }));
    expect(a.id).not.toBe(b.id); expect(listJournal(db, query()).total).toBe(2);
    const edited = updateJournalEntry(db, { ...input({ lessons: 'Patience' }), ...revision(a) });
    expect(edited.updatedAt > a.updatedAt).toBe(true); expect(edited.lessons).toBe('Patience');
    expect(() => updateJournalEntry(db, { ...input(), ...revision(a) })).toThrow('JOURNAL_CONFLICT');
    expect(() => deleteJournalEntry(db, revision(a))).toThrow('JOURNAL_CONFLICT');
    deleteJournalEntry(db, revision(edited));
    expect(() => getJournalEntry(db, { id: a.id })).toThrow('JOURNAL_NOT_FOUND');
    expect(listJournal(db, query()).entries[0].id).toBe(b.id);
  });
  it('searches all reflection fields and tags case-insensitively in Russian and Kazakh', () => {
    const db = connect();
    const a = createJournalEntry(db, input({ marketNotes: 'РЫНОК', tags: ['Сабыр'], lessons: 'Не спешить' }));
    createJournalEntry(db, input({ date: '2026-10-12', wentWell: 'Асықпау', tags: ['Ой'] }));
    expect(listJournal(db, query({ search: 'рынок' })).entries.map(item => item.id)).toEqual([a.id]);
    expect(listJournal(db, query({ search: 'САБЫР' })).total).toBe(1);
    expect(listJournal(db, query({ search: 'асық' })).total).toBe(1);
    expect(listJournal(db, query({ search: 'спешить' })).total).toBe(1);
    expect(listJournal(db, query({ search: '%' })).total).toBe(0);
    expect(listJournal(db, query({ tag: 'сабыр', dateFrom: '2026-10-13', dateTo: '2026-10-13' })).total).toBe(1);
  });
  it('paginates deterministically and returns tag options beyond the filtered page', () => {
    const db = connect();
    createJournalEntry(db, input({ date: '2026-10-11', tags: ['older'] }));
    createJournalEntry(db, input({ date: '2026-10-12', tags: ['middle'] }));
    createJournalEntry(db, input({ date: '2026-10-13', tags: ['newer'] }));
    const result = listJournal(db, query({ pageSize: 1, page: 999 }));
    expect(result).toMatchObject({ total: 3, page: 3, pageSize: 1 }); expect(result.entries[0].date).toBe('2026-10-11');
    expect(listJournal(db, query({ dateFrom: '2026-10-13' })).tags).toEqual(['middle', 'newer', 'older']);
  });
  it('accepts only opaque IDs validated by main and rejects paths or duplicated attachments', () => {
    const db = connect(), id = `${randomUUID()}.png`, validateAttachment = vi.fn(() => true);
    const value = createJournalEntry(db, input({ attachmentIds: [id] }), { validateAttachment });
    expect(value.attachmentIds).toEqual([id]); expect(validateAttachment).toHaveBeenCalledWith(id);
    expect(() => createJournalEntry(db, input({ attachmentIds: [id] }))).toThrow('ATTACHMENT_INVALID');
    expect(() => createJournalEntry(db, input({ attachmentIds: ['../../secret.png'] }), { validateAttachment })).toThrow('ATTACHMENT_INVALID');
    expect(() => createJournalEntry(db, input({ attachmentIds: [id, id] }), { validateAttachment })).toThrow('VALIDATION_ERROR');
  });
  it.each([{ mood: 0 }, { mood: 6 }, { mood: 1.5 }, { date: '2026-02-30' }, { tags: ['one', 'ONE'] },
    { tags: ['x'.repeat(41)] }, { tags: Array.from({ length: 21 }, (_, i) => String(i)) }, { lessons: 'x'.repeat(10001) },
    { date: '2026-10-13', arbitraryPath: 'C:\\secret' }])('rejects malformed journal input %j', patch => {
    const db = connect(); expect(() => createJournalEntry(db, { ...input(), ...patch })).toThrow('VALIDATION_ERROR');
    expect(listJournal(db, query()).total).toBe(0);
  });
  it('rejects malformed queries and does not permit lookup key smuggling', () => {
    const db = connect();
    for (const value of [query({ page: 0 }), query({ pageSize: 101 }), query({ dateFrom: '2026-10-14', dateTo: '2026-10-13' }), { ...query(), extra: true }]) expect(() => listJournal(db, value)).toThrow('VALIDATION_ERROR');
    expect(() => getJournalEntry(db, { id: 'one', path: 'C:\\anything' })).toThrow('VALIDATION_ERROR');
  });
});

describe('news persistence and transactional imports', () => {
  it('normalizes UTC time, edits with revisions and rejects canonical duplicates', () => {
    const db = connect(), event = createNewsEvent(db, news());
    expect(event).toMatchObject({ scheduledAt: '2026-10-13T10:30:00.000Z', currency: 'USD' });
    expect(getNewsEvent(db, { id: event.id })).toEqual(event);
    expect(() => createNewsEvent(db, news({ title: 'CONSUMER   PRICES' }))).toThrow('DUPLICATE_NEWS');
    const updated = updateNewsEvent(db, { ...news({ title: 'Updated report' }), ...revision(event) });
    expect(updated.title).toBe('Updated report'); expect(updated.updatedAt > event.updatedAt).toBe(true);
    expect(() => updateNewsEvent(db, { ...news(), ...revision(event) })).toThrow('NEWS_CONFLICT');
    expect(() => deleteNewsEvent(db, revision(event))).toThrow('NEWS_CONFLICT');
    const second = createNewsEvent(db, news({ title: 'Second report' }));
    expect(() => updateNewsEvent(db, { ...news({ title: 'Second report' }), ...revision(updated) })).toThrow('DUPLICATE_NEWS');
    expect(getNewsEvent(db, { id: second.id }).title).toBe('Second report');
  });
  it('uses Settings timezone for inclusive date filtering while retaining the same UTC instant', () => {
    const db = connect(); setSessionSettings(db, { ...defaultSessionSettings, utcOffsetMinutes: 300 });
    const event = createNewsEvent(db, news({ time: '01:00', date: '2026-10-14' }));
    expect(event.scheduledAt).toBe('2026-10-13T20:00:00.000Z');
    expect(listNews(db, { dateFrom: '2026-10-13', dateTo: '2026-10-13' }).events).toEqual([]);
    expect(listNews(db, { dateFrom: '2026-10-14', dateTo: '2026-10-14' }).events).toHaveLength(1);
    setSessionSettings(db, { ...defaultSessionSettings, utcOffsetMinutes: 0 });
    expect(listNews(db, { dateFrom: '2026-10-13', dateTo: '2026-10-13' }).events[0].id).toBe(event.id);
  });
  it('unlinks deleted events in every daily plan while keeping authored text and advancing revisions', () => {
    const db = connect(), account = owner(db), event = createNewsEvent(db, news());
    const id = plan(db, account.id, '2026-10-13', { news: [{ eventId: event.id, text: 'Avoid CPI' }, { eventId: null, text: 'Other caution' }], notes: 'Keep me' });
    deleteNewsEvent(db, revision(event));
    const stored = db.prepare('SELECT structured_json,updated_at FROM daily_plans WHERE id=?').get(id) as { structured_json: string; updated_at: string };
    expect(JSON.parse(stored.structured_json)).toEqual({ news: [{ eventId: null, text: 'Avoid CPI' }, { eventId: null, text: 'Other caution' }], notes: 'Keep me' });
    expect(stored.updated_at > now).toBe(true); expect(() => getNewsEvent(db, { id: event.id })).toThrow('NEWS_NOT_FOUND');
  });
  it('keeps the event and every plan unchanged when link cleanup cannot finish', () => {
    const db = connect(), account = owner(db), event = createNewsEvent(db, news());
    const firstPlan = plan(db, account.id, '2026-10-13', { news: [{ eventId: event.id, text: 'First' }] });
    const secondPlan = plan(db, account.id, '2026-10-14', { news: [{ eventId: event.id, text: 'Second' }] });
    db.exec(`CREATE TRIGGER fail_plan_cleanup BEFORE UPDATE ON daily_plans WHEN NEW.plan_date='2026-10-14' BEGIN SELECT RAISE(ABORT,'blocked'); END`);
    expect(() => deleteNewsEvent(db, revision(event))).toThrow('blocked');
    expect(getNewsEvent(db, { id: event.id })).toEqual(event);
    for (const id of [firstPlan, secondPlan]) {
      const row = db.prepare('SELECT structured_json,updated_at FROM daily_plans WHERE id=?').get(id) as { structured_json: string; updated_at: string };
      expect(JSON.parse(row.structured_json).news[0].eventId).toBe(event.id); expect(row.updated_at).toBe(now);
    }
  });
  it('previews without mutation, removes existing/in-file duplicates, and rechecks races on commit', () => {
    const db = connect(); createNewsEvent(db, news());
    const csv = 'date,time,currency,impact,title\n2026-10-13,15:30,USD,high,CONSUMER PRICES\n2026-10-14,12:00,EUR,low,New report\n2026-10-14,12:00,eur,low,NEW   REPORT';
    const preview = prepareNewsImport(db, csv, 300);
    expect(preview).toMatchObject({ totalRows: 3, duplicates: 2 }); expect(preview.events).toHaveLength(1);
    expect(listNews(db, { dateFrom: '2026-10-01', dateTo: '2026-10-31' }).events).toHaveLength(1);
    createNewsEvent(db, news({ date: '2026-10-14', time: '12:00', currency: 'EUR', impact: 'low', title: 'New report' }));
    expect(importNewsEvents(db, preview.events)).toEqual({ created: 0, skipped: 1 });
  });
  it('imports all valid rows atomically and is idempotent across repeated imports', () => {
    const db = connect();
    const values: NormalizedNewsInput[] = [{ scheduledAt: now, currency: 'USD', impact: 'high', title: 'News 1' }, { scheduledAt: now, currency: 'EUR', impact: 'low', title: 'News 2' }];
    expect(() => importNewsEvents(db, [...values, { ...values[0], scheduledAt: 'not-a-date' }])).toThrow('VALIDATION_ERROR');
    expect(listNews(db, { dateFrom: '2026-10-01', dateTo: '2026-10-31' }).events).toHaveLength(0);
    expect(importNewsEvents(db, [...values, values[0]])).toEqual({ created: 2, skipped: 1 });
    expect(importNewsEvents(db, values)).toEqual({ created: 0, skipped: 2 });
  });
  it('rolls back earlier inserted events if a later database insertion fails', () => {
    const db = connect();
    db.exec("CREATE TRIGGER fail_news BEFORE INSERT ON news_events WHEN NEW.title='Fail' BEGIN SELECT RAISE(ABORT,'blocked'); END");
    expect(() => importNewsEvents(db, [{ scheduledAt: now, currency: 'USD', impact: 'high', title: 'Okay' }, { scheduledAt: now, currency: 'USD', impact: 'high', title: 'Fail' }])).toThrow('blocked');
    expect(listNews(db, { dateFrom: '2026-10-13', dateTo: '2026-10-13' }).events).toHaveLength(0);
  });
  it('does not mutate existing data on malformed updates, queries or import payloads', () => {
    const db = connect(), event = createNewsEvent(db, news());
    expect(() => updateNewsEvent(db, { ...news({ time: '25:00' }), ...revision(event) })).toThrow('VALIDATION_ERROR');
    expect(() => updateNewsEvent(db, { ...news(), ...revision(event), path: 'C:\\private' })).toThrow('VALIDATION_ERROR');
    expect(() => listNews(db, { dateFrom: '2026-10-14', dateTo: '2026-10-13' })).toThrow('VALIDATION_ERROR');
    expect(() => importNewsEvents(db, [event])).toThrow('VALIDATION_ERROR');
    expect(() => prepareNewsImport(db, 'date,time,currency,impact,title\n2026-10-13,12:00,USD,high,Good\ninvalid,12:00,USD,low,Bad', 0)).toThrow('CSV_INVALID');
    expect(getNewsEvent(db, { id: event.id })).toEqual(event);
  });
});

describe('calendar repositories', () => {
  it('includes every month day and separates currency totals, while excluding open, planned and archived trades', () => {
    const db = connect(), usd = owner(db), eur = owner(db, 'EUR');
    trade(db, usd.id); trade(db, usd.id, { pnl: -500, closedAt: '2026-10-14T10:00:00.000Z' }); trade(db, eur.id, { pnl: 900 });
    trade(db, usd.id, { status: 'open', closedAt: null, pnl: 99999 }); trade(db, usd.id, { status: 'planned', closedAt: null });
    trade(db, usd.id, { archivedAt: now, pnl: 99999 });
    const result = getCalendarMonth(db, { month: '2026-10', accountId: null });
    expect(result.days).toHaveLength(31); expect(result.tradeCount).toBe(3); expect(result.accounts).toHaveLength(2);
    expect(result.summaries.find(item => item.currency === 'USD')).toMatchObject({ tradeCount: 2, pnlMinor: 500, winDays: 1, lossDays: 1 });
    expect(result.summaries.find(item => item.currency === 'EUR')).toMatchObject({ tradeCount: 1, pnlMinor: 900 });
    expect(getCalendarMonth(db, { month: '2026-10', accountId: usd.id }).tradeCount).toBe(2);
  });
  it('uses close time with fixed UTC offset, exact midnight and month boundaries, including offset timestamps', () => {
    const db = connect(), account = owner(db); setSessionSettings(db, { ...defaultSessionSettings, utcOffsetMinutes: 300 });
    trade(db, account.id, { closedAt: '2026-09-30T18:59:59.999Z' });
    const start = trade(db, account.id, { closedAt: '2026-09-30T19:00:00.000Z', pnl: 700 });
    const end = trade(db, account.id, { closedAt: '2026-10-31T23:59:59.999+05:00', pnl: -200 });
    trade(db, account.id, { closedAt: '2026-10-31T19:00:00.000Z' });
    const result = getCalendarMonth(db, { month: '2026-10', accountId: null });
    expect(result.tradeCount).toBe(2); expect(result.summaries[0].pnlMinor).toBe(500);
    expect(getCalendarDay(db, { date: '2026-10-01', accountId: account.id }).trades.map(item => item.id)).toEqual([start]);
    expect(getCalendarDay(db, { date: '2026-10-31', accountId: account.id }).trades.map(item => item.id)).toEqual([end]);
  });
  it('shows global journal markers/events and filters only trade/daily-plan accounts', () => {
    const db = connect(), first = owner(db), second = owner(db, 'EUR');
    const journal = createJournalEntry(db, input()), event = createNewsEvent(db, news()), firstPlan = plan(db, first.id, '2026-10-13');
    plan(db, second.id, '2026-10-13'); trade(db, first.id); trade(db, second.id);
    const all = getCalendarMonth(db, { month: '2026-10', accountId: null }).days.find(day => day.date === '2026-10-13')!;
    expect(all).toMatchObject({ journalCount: 1, planCount: 2, tradeCount: 2 }); expect(all.events[0].id).toBe(event.id);
    const detail = getCalendarDay(db, { date: '2026-10-13', accountId: first.id });
    expect(detail.trades).toHaveLength(1); expect(detail.plans.map(item => item.id)).toEqual([firstPlan]);
    expect(detail.plans[0].notes).toBe('Legacy notes'); expect(detail.journals[0].id).toBe(journal.id); expect(detail.events[0].id).toBe(event.id);
    expect(getCalendarMonth(db, { month: '2026-10', accountId: first.id }).days[12]).toMatchObject({ journalCount: 1, planCount: 1, tradeCount: 1 });
  });
  it('returns all same-day journals rather than silently truncating at journal page size', () => {
    const db = connect(); for (let index = 0; index < 101; index++) createJournalEntry(db, input());
    expect(getCalendarDay(db, { date: '2026-10-13', accountId: null }).journals).toHaveLength(101);
    expect(getCalendarMonth(db, { month: '2026-10', accountId: null }).days[12].journalCount).toBe(101);
  });
  it('handles no trades, leap February and missing account IDs with clear errors', () => {
    const db = connect(); expect(getCalendarMonth(db, { month: '2024-02', accountId: null })).toMatchObject({ tradeCount: 0, summaries: [] });
    expect(getCalendarMonth(db, { month: '2024-02', accountId: null }).days).toHaveLength(29);
    expect(() => getCalendarMonth(db, { month: '2026-10', accountId: 'missing' })).toThrow('ACCOUNT_NOT_FOUND');
    expect(() => getCalendarDay(db, { date: '2026-02-30', accountId: null })).toThrow('VALIDATION_ERROR');
  });
});
