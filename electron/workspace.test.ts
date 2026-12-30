import { afterEach, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { openDatabase } from './db.js';
import { deleteMistakeNote, listMistakeNotes, saveMistakeNote, deleteJournalShot, deleteStrategyCard, listDayNotes, listJournalShots, listStrategyCards, saveDayNote, saveJournalShot, saveStrategyCard } from './workspace.js';

let db: Database.Database | undefined;
afterEach(() => { db?.close(); db = undefined; });
const open = () => (db = openDatabase(':memory:'));
const video = '0b7f6a1e-2c55-4f7e-9d3a-6a3f8f1c2d4e.mp4';
const shot = { date: '2026-12-21', imageId: 'img-1', symbol: ' eurusd ', side: 'buy' as const, entry: '1.1000', stop: '1.0950', target: '1.1100', result: '+2R', reason: 'Pullback to EMA' };

describe('workspace v2 storage', () => {
  it('saves, lists and clears day plans by month', () => {
    const d = open();
    expect(saveDayNote(d, { date: '2026-12-21', text: 'EURUSD only' })?.text).toBe('EURUSD only');
    saveDayNote(d, { date: '2027-01-02', text: 'Next year' });
    expect(listDayNotes(d, { month: '2026-12' }).map(n => n.date)).toEqual(['2026-12-21']);
    expect(saveDayNote(d, { date: '2026-12-21', text: '   ' })).toBeNull();
    expect(listDayNotes(d, { month: '2026-12' })).toEqual([]);
    expect(() => saveDayNote(d, { date: '2026-02-30', text: 'x' })).toThrow('VALIDATION_ERROR');
    expect(() => listDayNotes(d, { month: '2026-13' })).toThrow('VALIDATION_ERROR');
  });

  it('creates, edits and deletes strategy cards with a video', () => {
    const d = open();
    const { card } = saveStrategyCard(d, { title: ' Trend ', body: 'Rules', video }, () => true);
    expect(card.title).toBe('Trend');
    const edited = saveStrategyCard(d, { id: card.id, title: 'Trend 2', body: 'New', video: null }, () => true);
    expect(edited.replacedVideo).toBe(video);
    expect(listStrategyCards(d)).toHaveLength(1);
    expect(() => saveStrategyCard(d, { title: 'X', body: '', video }, () => false)).toThrow('VIDEO_INVALID');
    expect(() => saveStrategyCard(d, { title: 'X', body: '', video: '../evil.mp4' }, () => true)).toThrow('VIDEO_INVALID');
    expect(() => saveStrategyCard(d, { title: '  ', body: '', video: null }, () => true)).toThrow('VALIDATION_ERROR');
    expect(deleteStrategyCard(d, { id: card.id })).toEqual({ id: card.id, video: null });
    expect(() => deleteStrategyCard(d, { id: card.id })).toThrow('NOT_FOUND');
  });

  it('keeps screenshot cards per day and validates images', () => {
    const d = open();
    const saved = saveJournalShot(d, shot, id => id === 'img-1');
    expect(saved.symbol).toBe('EURUSD');
    expect(listJournalShots(d, { month: '2026-12' })).toHaveLength(1);
    expect(() => saveJournalShot(d, { ...shot, imageId: 'missing' }, () => false)).toThrow('ATTACHMENT_INVALID');
    expect(() => saveJournalShot(d, { ...shot, side: 'long' }, () => true)).toThrow('VALIDATION_ERROR');
    expect(() => saveJournalShot(d, { ...shot, extra: 1 }, () => true)).toThrow('VALIDATION_ERROR');
    expect(deleteJournalShot(d, { id: saved.id })).toEqual({ id: saved.id });
    expect(listJournalShots(d, { month: '2026-12' })).toEqual([]);
  });

  it("keeps the trader's own mistake list", () => {
    const d = open();
    const note = saveMistakeNote(d, { text: '  Revenge trade after a loss ' });
    expect(note.text).toBe('Revenge trade after a loss');
    expect(saveMistakeNote(d, { id: note.id, text: 'No trades in the first 15 minutes' }).text).toBe('No trades in the first 15 minutes');
    expect(listMistakeNotes(d)).toHaveLength(1);
    expect(() => saveMistakeNote(d, { text: '   ' })).toThrow('VALIDATION_ERROR');
    expect(() => saveMistakeNote(d, { text: 'x'.repeat(301) })).toThrow('VALIDATION_ERROR');
    expect(deleteMistakeNote(d, { id: note.id })).toEqual({ id: note.id });
    expect(() => deleteMistakeNote(d, { id: note.id })).toThrow('NOT_FOUND');
  });
});
