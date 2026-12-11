import { describe, expect, it } from 'vitest';
import { defaultSessionSettings, type SessionSettings } from '../../shared/archive.js';
import { detectTradeSession, validateSessionSettings } from './tradeSessions.js';

describe('detectTradeSession', () => {
  it.each([
    ['00:00:00', 'asia'], ['07:59:59', 'asia'], ['08:00:00', 'overlap'],
    ['08:59:59', 'overlap'], ['09:00:00', 'london'], ['12:59:59', 'london'],
    ['13:00:00', 'overlap'], ['16:59:59', 'overlap'], ['17:00:00', 'newYork'],
    ['21:59:59', 'newYork'], ['22:00:00', 'other'], ['23:59:59', 'other'],
  ] as const)('classifies %s with inclusive starts and exclusive ends', (time, expected) => {
    expect(detectTradeSession(`2026-10-13T${time}.000Z`, defaultSessionSettings)).toBe(expected);
  });
  it('uses the explicit fixed offset and rolls into the following date', () => {
    const windows = {
      asia: { enabled: true, startMinute: 0, endMinute: 540 },
      london: { enabled: true, startMinute: 480, endMinute: 1020 },
      newYork: { enabled: true, startMinute: 780, endMinute: 1320 },
    };
    expect(detectTradeSession('2026-10-13T23:30:00Z', { ...windows, utcOffsetMinutes: 345 })).toBe('asia');
    expect(detectTradeSession('2026-10-13T03:00:00Z', { ...windows, utcOffsetMinutes: 300 })).toBe('overlap');
    expect(detectTradeSession('2026-10-13T03:00:00Z', { ...windows, utcOffsetMinutes: -300 })).toBe('other');
    expect(detectTradeSession('2026-10-13T08:00:00+05:00', defaultSessionSettings)).toBe('asia');
  });
  it('does not silently adjust the same fixed hours for daylight-saving changes', () => {
    expect(detectTradeSession('2026-01-13T13:00:00Z', defaultSessionSettings)).toBe('overlap');
    expect(detectTradeSession('2026-07-13T13:00:00Z', defaultSessionSettings)).toBe('overlap');
  });
  it('handles overnight windows and disabled windows', () => {
    const settings: SessionSettings = { utcOffsetMinutes: 0,
      asia: { enabled: true, startMinute: 1320, endMinute: 120 },
      london: { enabled: false, startMinute: 0, endMinute: 600 },
      newYork: { enabled: false, startMinute: 0, endMinute: 600 } };
    for (const hour of ['22', '23', '00', '01']) expect(detectTradeSession(`2026-10-13T${hour}:00:00Z`, settings)).toBe('asia');
    expect(detectTradeSession('2026-10-13T02:00:00Z', settings)).toBe('other');
    expect(detectTradeSession('2026-10-13T21:59:59Z', settings)).toBe('other');
  });
  it('classifies any pair or all three overlapping enabled windows as overlap', () => {
    const window = { enabled: true, startMinute: 300, endMinute: 600 };
    expect(detectTradeSession('2026-10-13T06:00:00Z', { utcOffsetMinutes: 0, asia: window, london: window, newYork: window })).toBe('overlap');
    expect(detectTradeSession('2026-10-13T06:00:00Z', { utcOffsetMinutes: 0, asia: window, london: { ...window, enabled: false }, newYork: window })).toBe('overlap');
  });
  it('returns other when all sessions are disabled', () => {
    const window = { enabled: false, startMinute: 0, endMinute: 100 };
    expect(detectTradeSession('2026-10-13T00:30:00Z', { utcOffsetMinutes: 0, asia: window, london: window, newYork: window })).toBe('other');
  });
  it.each(['2026-10-13T08:00:00', '2026-02-30T08:00:00Z', '2026-13-01T08:00:00Z', '2026-10-13T24:00:00Z', 'invalid', '2026-10-13T08:00:00+24:00'])(
    'rejects invalid or timezone-ambiguous timestamps %s', openedAt => {
      expect(() => detectTradeSession(openedAt, defaultSessionSettings)).toThrow('VALIDATION_ERROR');
    },
  );
});

describe('validateSessionSettings', () => {
  it('returns an independent validated copy', () => {
    const settings = validateSessionSettings(defaultSessionSettings);
    expect(settings).toEqual(defaultSessionSettings);
    expect(settings).not.toBe(defaultSessionSettings);
    expect(settings.asia).not.toBe(defaultSessionSettings.asia);
  });
  it.each([NaN, Infinity, 0.5, -841, 841, '300'])('rejects an invalid fixed UTC offset %s', utcOffsetMinutes => {
    expect(() => validateSessionSettings({ ...defaultSessionSettings, utcOffsetMinutes })).toThrow('VALIDATION_ERROR');
  });
  it.each([
    { enabled: 'true' }, { startMinute: -1 }, { endMinute: 1440 }, { startMinute: 1.5 },
    { startMinute: NaN }, { endMinute: Infinity }, { startMinute: defaultSessionSettings.asia.endMinute }, { extra: true },
  ])('rejects an invalid session window %j', changes => {
    expect(() => validateSessionSettings({ ...defaultSessionSettings, asia: { ...defaultSessionSettings.asia, ...changes } })).toThrow('VALIDATION_ERROR');
  });
  it.each([null, undefined, [], {}, { ...defaultSessionSettings, additional: true }])('rejects malformed settings %j', value => {
    expect(() => validateSessionSettings(value)).toThrow('VALIDATION_ERROR');
  });
});
