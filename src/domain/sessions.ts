import type { SessionSettings } from '../../shared/archive.js';
import { validateSessionSettings } from './tradeSessions.js';

export type ChartSessionName = 'asia' | 'london' | 'newYork';
export interface SessionBand { name: ChartSessionName; start: number; end: number }
export interface ActiveSession extends SessionBand { remainingSeconds: number }

const names: readonly ChartSessionName[] = ['asia', 'london', 'newYork'];
const daySeconds = 86_400;
const minTimestamp = -2_208_988_800; // 1900-01-01 UTC
const maxTimestamp = 7_258_118_400; // 2200-01-01 UTC (exclusive)
export const MAX_SESSION_RANGE_SECONDS = 3_660 * daySeconds;

/** Clock and schedule must use the same offset, even on a computer in another zone. */
export function sessionClock(nowUnixSeconds: number, utcOffsetMinutes: number): { time: string; zone: string } {
  if (!Number.isInteger(utcOffsetMinutes) || Math.abs(utcOffsetMinutes) > 840) throw new Error('VALIDATION_ERROR');
  const date = new Date((timestamp(nowUnixSeconds) + utcOffsetMinutes * 60) * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    time: `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`,
    zone: `UTC${utcOffsetMinutes < 0 ? '−' : '+'}${pad(Math.floor(Math.abs(utcOffsetMinutes) / 60))}:${pad(Math.abs(utcOffsetMinutes) % 60)}`,
  };
}

function timestamp(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minTimestamp || value >= maxTimestamp) {
    throw new Error('VALIDATION_ERROR');
  }
  return value;
}

function bandForDay(name: ChartSessionName, dayStart: number, settings: SessionSettings): SessionBand {
  const window = settings[name];
  return {
    name,
    start: dayStart + window.startMinute * 60,
    end: dayStart + window.endMinute * 60 + (window.endMinute < window.startMinute ? daySeconds : 0),
  };
}

/** All overlapping sessions at an instant; starts inclusive and ends exclusive.
 * Uses the configured fixed UTC offset, never the computer timezone or implicit DST.
 * Full session bounds (not clipped bounds) make countdowns correct across midnight.
 */
export function getActiveSessions(nowUnixSeconds: number, input: SessionSettings): ActiveSession[] {
  const now = timestamp(nowUnixSeconds);
  const settings = validateSessionSettings(input);
  const offset = settings.utcOffsetMinutes * 60;
  const today = Math.floor((now + offset) / daySeconds) * daySeconds - offset;
  return names.flatMap(name => {
    if (!settings[name].enabled) return [];
    for (const day of [today - daySeconds, today]) {
      const band = bandForDay(name, day, settings);
      if (now >= band.start && now < band.end) return [{ ...band, remainingSeconds: Math.ceil(band.end - now) }];
    }
    return [];
  });
}

/** Session intervals intersecting [from, to), clipped to that range and sorted
 * by start, then configured session order. Weekends are included: these windows
 * are a visual clock overlay, not an exchange holiday/trading calendar.
 */
export function getSessionBands(fromUnixSeconds: number, toUnixSeconds: number, input: SessionSettings): SessionBand[] {
  const from = timestamp(fromUnixSeconds);
  const to = timestamp(toUnixSeconds);
  const settings = validateSessionSettings(input);
  if (from > to || to - from > MAX_SESSION_RANGE_SECONDS) throw new Error('VALIDATION_ERROR');
  if (from === to) return [];
  const offset = settings.utcOffsetMinutes * 60;
  const firstDay = Math.floor((from + offset) / daySeconds) * daySeconds - offset - daySeconds;
  const bands: SessionBand[] = [];
  for (let day = firstDay; day < to; day += daySeconds) {
    for (const name of names) {
      if (!settings[name].enabled) continue;
      const band = bandForDay(name, day, settings);
      const start = Math.max(from, band.start);
      const end = Math.min(to, band.end);
      if (start < end) bands.push({ name, start, end });
    }
  }
  return bands.sort((a, b) => a.start - b.start || names.indexOf(a.name) - names.indexOf(b.name));
}
