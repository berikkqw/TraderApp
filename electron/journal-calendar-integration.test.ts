import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyPlanInput } from '../shared/tradePlans.js';
import { createAccount } from './accounts.js';
import { getCalendarDay } from './calendar.js';
import { openDatabase } from './db.js';
import { registerJournalCalendarIpc } from './ipc/journal-calendar.js';
import { createNewsEvent, deleteNewsEvent, getNewsEvent, listNews, updateNewsEvent } from './news.js';
import type { ScreenshotStore } from './screenshots.js';
import { getPlanningSnapshot, saveDailyPlan } from './trade-plans.js';

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (event: IpcMainInvokeEvent, request?: unknown) => unknown>() }));
vi.mock('electron', () => ({ ipcMain: { handle: (channel: string, handler: (event: IpcMainInvokeEvent, request?: unknown) => unknown) => handlers.set(channel, handler) } }));
const sender = {} as IpcMainInvokeEvent;
let db: Database.Database;
let accountId: string;
const news = { date: '2026-10-13', time: '12:00', utcOffsetMinutes: 0, currency: 'USD', impact: 'high' as const, title: 'Rate decision' };
const revision = (value: { id: string; updatedAt: string }) => ({ id: value.id, expectedUpdatedAt: value.updatedAt });
const input = (patch: Partial<DailyPlanInput> = {}): DailyPlanInput => ({ accountId, date: '2026-10-13', biases: [], maxTrades: 3, maxLossMinor: 5000, strategyIds: [], news: [], notes: 'Personal preparation', ...patch });
const snapshot = (date = '2026-10-13') => getPlanningSnapshot(db, { accountId, date }).dailyPlan;
const invoke = (channel: string, request?: unknown) => handlers.get(channel)!(sender, request) as Promise<any>;
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime('2026-10-13T08:00:00.000Z');
  db = openDatabase(':memory:'); accountId = createAccount(db, { name: 'Demo', type: 'demo', broker: '', currency: 'USD', startingBalanceMinor: 100000 }).account.id;
  handlers.clear();
});
afterEach(() => { db.close(); vi.useRealTimers(); });

describe('daily-plan economic-news integration', () => {
  it('persists valid event links plus free notes and rejects duplicate/missing references before any write', () => {
    const event = createNewsEvent(db, news);
    const value = input({ news: [{ eventId: event.id, text: 'Avoid trading during this release' }, { eventId: null, text: 'Check unexpected headlines' }] });
    const saved = saveDailyPlan(db, value);
    expect(snapshot()).toEqual(saved);
    expect(() => saveDailyPlan(db, { ...value, news: [...value.news, { eventId: event.id, text: 'Duplicate' }] })).toThrow('VALIDATION_ERROR');
    expect(() => saveDailyPlan(db, { ...value, news: [...value.news, { eventId: 'missing', text: 'Missing' }] })).toThrow('NEWS_NOT_FOUND');
    expect(snapshot()).toEqual(saved);
    expect(getCalendarDay(db, { date: value.date, accountId }).plans[0].news).toEqual(value.news);
  });
  it('retains event identity and authored caution when a linked event is renamed or rescheduled', () => {
    const event = createNewsEvent(db, news);
    const value = input({ news: [{ eventId: event.id, text: 'My caution written before the change' }] });
    const saved = saveDailyPlan(db, value);
    const changed = updateNewsEvent(db, { ...news, ...revision(event), date: '2026-10-14', title: 'Updated rate announcement' });
    expect(snapshot()).toEqual(saved);
    expect(getNewsEvent(db, { id: saved.news[0].eventId }).title).toBe(changed.title);
    expect(getCalendarDay(db, { date: '2026-10-13', accountId }).events).toHaveLength(0);
    expect(getCalendarDay(db, { date: '2026-10-14', accountId }).events[0].id).toBe(event.id);
  });
  it('clears deleted links, preserves caution/other plan fields and advances only affected revisions', () => {
    const event = createNewsEvent(db, news);
    const value = input({ news: [{ eventId: event.id, text: 'Keep this caution' }, { eventId: null, text: 'Other note' }] });
    const saved = saveDailyPlan(db, value), unaffected = saveDailyPlan(db, input({ date: '2026-10-14' }));
    deleteNewsEvent(db, revision(event));
    const after = snapshot()!;
    expect(after).toMatchObject({ ...value, news: [{ eventId: null, text: 'Keep this caution' }, { eventId: null, text: 'Other note' }] });
    expect(after.updatedAt > saved.updatedAt).toBe(true); expect(snapshot('2026-10-14')).toEqual(unaffected);
    const { id: _id, updatedAt: _updatedAt, ...editable } = after;
    expect(saveDailyPlan(db, editable).news).toEqual(after.news);
  });
  it('rejects a stale draft containing a deleted event without resurrecting the reference or losing cleanup', () => {
    const event = createNewsEvent(db, news), staleDraft = input({ news: [{ eventId: event.id, text: 'Avoid release' }] });
    saveDailyPlan(db, staleDraft); deleteNewsEvent(db, revision(event));
    const cleaned = snapshot();
    expect(() => saveDailyPlan(db, staleDraft)).toThrow('NEWS_NOT_FOUND');
    expect(snapshot()).toEqual(cleaned); expect(cleaned!.news).toEqual([{ eventId: null, text: 'Avoid release' }]);
  });
});

describe('CSV confirmation and changes in the news catalog', () => {
  function register(csv: string) {
    const store = { valid: () => false, read: () => { throw new Error('SCREENSHOT_INVALID'); } } as unknown as ScreenshotStore;
    registerJournalCalendarIpc(db, event => event === sender, store, async () => null, async () => csv);
  }
  it('rechecks newly-created duplicates and accounts for preview duplicates without overwriting catalog edits', async () => {
    const event = createNewsEvent(db, news);
    register('date,time,currency,impact,title\n2026-10-13,12:00,USD,high,Rate decision\n2026-10-14,12:00,EUR,low,New release');
    const preview = await invoke('news:import-preview', { utcOffsetMinutes: 0 });
    expect(preview.value).toMatchObject({ totalRows: 2, duplicates: 1 }); expect(preview.value.events).toHaveLength(1);
    const race = createNewsEvent(db, { ...news, date: '2026-10-14', currency: 'EUR', impact: 'low', title: 'NEW RELEASE' });
    updateNewsEvent(db, { ...news, ...revision(event), title: 'Renamed existing event' });
    expect(await invoke('news:import-confirm', { token: preview.value.token })).toEqual({ ok: true, value: { created: 0, skipped: 2 } });
    expect(getNewsEvent(db, { id: event.id }).title).toBe('Renamed existing event');
    expect(getNewsEvent(db, { id: race.id }).title).toBe('NEW RELEASE');
  });
  it('commits only the reviewed new rows when a duplicate was deleted after preview', async () => {
    const event = createNewsEvent(db, news);
    register('date,time,currency,impact,title\n2026-10-13,12:00,USD,high,Rate decision\n2026-10-14,12:00,EUR,low,New release');
    const preview = await invoke('news:import-preview', { utcOffsetMinutes: 0 }); deleteNewsEvent(db, revision(event));
    expect(await invoke('news:import-confirm', { token: preview.value.token })).toEqual({ ok: true, value: { created: 1, skipped: 1 } });
    const events = listNews(db, { dateFrom: '2026-10-13', dateTo: '2026-10-14' }).events;
    expect(events).toHaveLength(1); expect(events[0].title).toBe('New release');
  });
});
