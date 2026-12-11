import { describe, expect, it } from 'vitest';
import { defaultSessionSettings, type SessionSettings } from '../../shared/archive.js';
import { getActiveSessions, getSessionBands, sessionClock, MAX_SESSION_RANGE_SECONDS } from './sessions.js';

const seconds = (iso: string) => Date.parse(iso) / 1000;
function settings(overrides: Partial<SessionSettings> = {}): SessionSettings {
  // Explicit clock fixture, independent of the app's Astana display default.
  return { utcOffsetMinutes: 0,
    asia: { enabled: true, startMinute: 0, endMinute: 540 },
    london: { enabled: true, startMinute: 480, endMinute: 1020 },
    newYork: { enabled: true, startMinute: 780, endMinute: 1320 }, ...overrides };
}

describe('chart session clock', () => {
  it('formats the header in the configured zone through midnight, not the host zone', () => {
    expect(sessionClock(seconds('2026-10-13T20:17:42Z'), 300)).toEqual({ time: '01:17:42', zone: 'UTC+05:00' });
    expect(sessionClock(seconds('2026-10-13T02:10:00Z'), -225)).toEqual({ time: '22:25:00', zone: 'UTC−03:45' });
    expect(sessionClock(seconds('2026-10-13T02:10:00Z'), 345)).toEqual({ time: '07:55:00', zone: 'UTC+05:45' });
  });
  it.each([NaN, Infinity, 841, -841, 1.5])('rejects invalid header offsets %s', offset => {
    expect(() => sessionClock(seconds('2026-10-13T00:00:00Z'), offset)).toThrow('VALIDATION_ERROR');
  });
  it('keeps the Astana defaults at the same UTC session instants', () => {
    expect(defaultSessionSettings.utcOffsetMinutes).toBe(300);
    for (let hour = 0; hour < 24; hour++) {
      const time = seconds('2026-10-13T00:00:00Z') + hour * 3600;
      expect(getActiveSessions(time, defaultSessionSettings)).toEqual(getActiveSessions(time, settings()));
    }
  });
  it('returns full bounds and a countdown for the active session', () => {
    expect(getActiveSessions(seconds('2026-10-13T02:15:30Z'), settings())).toEqual([{
      name: 'asia', start: seconds('2026-10-13T00:00:00Z'), end: seconds('2026-10-13T09:00:00Z'), remainingSeconds: 24_270,
    }]);
  });

  it('includes every overlapping session in stable session order', () => {
    const result = getActiveSessions(seconds('2026-10-13T08:00:00Z'), settings());
    expect(result.map(session => session.name)).toEqual(['asia', 'london']);
    expect(result.map(session => session.remainingSeconds)).toEqual([3600, 32_400]);
  });

  it('uses inclusive starts and exclusive ends', () => {
    expect(getActiveSessions(seconds('2026-10-13T09:00:00Z'), settings()).map(item => item.name)).toEqual(['london']);
    expect(getActiveSessions(seconds('2026-10-13T22:00:00Z'), settings())).toEqual([]);
    expect(getActiveSessions(seconds('2026-10-14T00:00:00Z'), settings())[0]?.remainingSeconds).toBe(32_400);
  });

  it('rounds a fractional-second countdown up until the exclusive end', () => {
    const result = getActiveSessions(seconds('2026-10-13T08:59:59Z') + 0.7, settings());
    expect(result.find(item => item.name === 'asia')?.remainingSeconds).toBe(1);
  });

  it('skips disabled sessions including otherwise overlapping ones', () => {
    expect(getActiveSessions(seconds('2026-10-13T08:30:00Z'), settings({ asia: { enabled: false, startMinute: 0, endMinute: 540 } }))
      .map(item => item.name)).toEqual(['london']);
  });

  it('uses a positive half-hour UTC offset rather than the host timezone', () => {
    const result = getActiveSessions(seconds('2026-10-12T20:30:00Z'), settings({ utcOffsetMinutes: 330 }));
    expect(result).toEqual([{
      name: 'asia', start: seconds('2026-10-12T18:30:00Z'), end: seconds('2026-10-13T03:30:00Z'), remainingSeconds: 25_200,
    }]);
  });

  it('supports negative quarter-hour offsets and day rollovers', () => {
    const result = getActiveSessions(seconds('2026-01-01T01:30:00Z'), settings({ utcOffsetMinutes: -225 }));
    expect(result).toEqual([{
      name: 'newYork', start: seconds('2025-12-31T16:45:00Z'), end: seconds('2026-01-01T01:45:00Z'), remainingSeconds: 900,
    }]);
  });

  it('finds an overnight session that started the previous local day', () => {
    const value = settings({ asia: { enabled: true, startMinute: 22 * 60, endMinute: 2 * 60 } });
    expect(getActiveSessions(seconds('2026-10-13T01:00:00Z'), value)).toEqual([{
      name: 'asia', start: seconds('2026-10-12T22:00:00Z'), end: seconds('2026-10-13T02:00:00Z'), remainingSeconds: 3600,
    }]);
    expect(getActiveSessions(seconds('2026-10-13T02:00:00Z'), value)).toEqual([]);
  });

  it('finds the same overnight session before local midnight', () => {
    const value = settings({ utcOffsetMinutes: 300, asia: { enabled: true, startMinute: 22 * 60, endMinute: 2 * 60 } });
    expect(getActiveSessions(seconds('2026-10-13T18:15:00Z'), value)).toEqual([{
      name: 'asia', start: seconds('2026-10-13T17:00:00Z'), end: seconds('2026-10-13T21:00:00Z'), remainingSeconds: 9900,
    }]);
  });

  it('does not introduce daylight saving changes into fixed-offset windows', () => {
    const value = settings({ utcOffsetMinutes: 60 });
    const before = getActiveSessions(seconds('2026-03-28T12:00:00Z'), value);
    const after = getActiveSessions(seconds('2026-03-29T12:00:00Z'), value);
    expect(before.map(({ name, remainingSeconds }) => ({ name, remainingSeconds }))).toEqual(after.map(({ name, remainingSeconds }) => ({ name, remainingSeconds })));
  });

  it('also supports timestamps before the Unix epoch', () => {
    const result = getActiveSessions(seconds('1969-12-31T08:30:00Z'), settings());
    expect(result[0]?.start).toBe(seconds('1969-12-31T00:00:00Z'));
    expect(result[0]?.remainingSeconds).toBe(1800);
  });

  it.each([NaN, Infinity, -Infinity, seconds('1899-12-31T23:59:59Z'), seconds('2200-01-01T00:00:00Z')])('rejects an invalid instant %s', value => {
    expect(() => getActiveSessions(value, settings())).toThrow('VALIDATION_ERROR');
  });

  it.each([
    { utcOffsetMinutes: 841 }, { utcOffsetMinutes: -841 }, { utcOffsetMinutes: 0.5 },
    { asia: { enabled: true, startMinute: 1440, endMinute: 540 } },
    { asia: { enabled: true, startMinute: 0, endMinute: 0 } },
    { asia: { enabled: true, startMinute: 0.5, endMinute: 540 } },
  ])('validates settings before calculating %j', override => {
    expect(() => getActiveSessions(0, settings(override))).toThrow('VALIDATION_ERROR');
  });
});

describe('session overlay intervals', () => {
  it('clips bands to the requested range without losing overlaps', () => {
    const from = seconds('2026-10-13T08:30:00Z');
    const to = seconds('2026-10-13T09:30:00Z');
    expect(getSessionBands(from, to, settings())).toEqual([
      { name: 'asia', start: from, end: seconds('2026-10-13T09:00:00Z') },
      { name: 'london', start: from, end: to },
    ]);
  });

  it('does not emit zero-width bands when a session only touches a range boundary', () => {
    expect(getSessionBands(seconds('2026-10-13T22:00:00Z'), seconds('2026-10-14T00:00:00Z'), settings())).toEqual([]);
  });

  it('includes the previous local day for a cross-midnight session', () => {
    const from = seconds('2026-10-12T20:00:00Z');
    const to = seconds('2026-10-12T22:00:00Z');
    const value = settings({ utcOffsetMinutes: 300, asia: { enabled: true, startMinute: 1320, endMinute: 120 } });
    expect(getSessionBands(from, to, value)).toEqual([{ name: 'asia', start: from, end: seconds('2026-10-12T21:00:00Z') }]);
  });

  it('repeats sessions across leap-day and month boundaries', () => {
    const value = settings({ london: { enabled: false, startMinute: 480, endMinute: 1020 }, newYork: { enabled: false, startMinute: 780, endMinute: 1320 } });
    const result = getSessionBands(seconds('2028-02-28T00:00:00Z'), seconds('2028-03-02T00:00:00Z'), value);
    expect(result.map(item => new Date(item.start * 1000).toISOString())).toEqual([
      '2028-02-28T00:00:00.000Z', '2028-02-29T00:00:00.000Z', '2028-03-01T00:00:00.000Z',
    ]);
  });

  it('includes weekends as illustrative time windows', () => {
    expect(getSessionBands(seconds('2026-10-17T00:00:00Z'), seconds('2026-10-18T00:00:00Z'), settings())).toHaveLength(3);
  });

  it('returns no bands with all sessions disabled or an empty valid range', () => {
    expect(getSessionBands(0, 0, settings())).toEqual([]);
    const value = settings();
    value.asia.enabled = value.london.enabled = value.newYork.enabled = false;
    expect(getSessionBands(0, 86_400, value)).toEqual([]);
  });

  it('preserves fractional range boundaries', () => {
    expect(getSessionBands(0.25, 10.5, settings())).toEqual([{ name: 'asia', start: 0.25, end: 10.5 }]);
  });

  it('bounds allocation and rejects reversed or invalid ranges', () => {
    expect(() => getSessionBands(10, 0, settings())).toThrow('VALIDATION_ERROR');
    expect(() => getSessionBands(0, MAX_SESSION_RANGE_SECONDS + 1, settings())).toThrow('VALIDATION_ERROR');
    expect(() => getSessionBands(NaN, 10, settings())).toThrow('VALIDATION_ERROR');
    expect(() => getSessionBands(0, Infinity, settings())).toThrow('VALIDATION_ERROR');
    expect(getSessionBands(0, MAX_SESSION_RANGE_SECONDS, settings())).toHaveLength(3_660 * 3);
  });
});
