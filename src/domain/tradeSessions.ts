import type { SessionSettings, SessionWindow } from '../../shared/archive.js';
import type { TradeSession } from '../../shared/strategies.js';

const sessionNames = ['asia', 'london', 'newYork'] as const;

/** Parse an explicit timezone, rejecting local-time strings and rolled-over dates. */
export function parseTradeTimestamp(value: unknown): number {
  if (typeof value !== 'string') throw new Error('VALIDATION_ERROR');
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) throw new Error('VALIDATION_ERROR');
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number) as [number, number, number, number, number, number];
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const timestamp = Date.parse(value);
  if (month < 1 || month > 12 || day < 1 || day > days[month - 1]! || hour > 23 || minute > 59 || second > 59 || !Number.isFinite(timestamp)) throw new Error('VALIDATION_ERROR');
  return timestamp;
}

export function validateUtcOffset(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < -840 || value > 840) throw new Error('VALIDATION_ERROR');
  return value;
}

function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('VALIDATION_ERROR');
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key))) throw new Error('VALIDATION_ERROR');
  return row;
}

export function validateSessionSettings(value: unknown): SessionSettings {
  const row = record(value, ['utcOffsetMinutes', ...sessionNames]);
  const utcOffsetMinutes = validateUtcOffset(row.utcOffsetMinutes);
  function window(name: typeof sessionNames[number]): SessionWindow {
    const item = record(row[name], ['enabled', 'startMinute', 'endMinute']);
    if (typeof item.enabled !== 'boolean' || typeof item.startMinute !== 'number' || typeof item.endMinute !== 'number'
      || !Number.isInteger(item.startMinute) || !Number.isInteger(item.endMinute)
      || item.startMinute < 0 || item.startMinute > 1439 || item.endMinute < 0 || item.endMinute > 1439
      || item.startMinute === item.endMinute) throw new Error('VALIDATION_ERROR');
    return { enabled: item.enabled, startMinute: item.startMinute, endMinute: item.endMinute };
  }
  return { utcOffsetMinutes, asia: window('asia'), london: window('london'), newYork: window('newYork') };
}

/** Fixed offset only: no computer timezone or implicit daylight-saving adjustment. */
export function detectTradeSession(openedAt: string, settings: SessionSettings): TradeSession {
  const value = validateSessionSettings(settings);
  const shifted = new Date(parseTradeTimestamp(openedAt) + value.utcOffsetMinutes * 60_000);
  const minute = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  const matches = sessionNames.filter(name => {
    const window = value[name];
    return window.enabled && (window.startMinute < window.endMinute
      ? minute >= window.startMinute && minute < window.endMinute
      : minute >= window.startMinute || minute < window.endMinute);
  });
  return matches.length > 1 ? 'overlap' : matches[0] ?? 'other';
}
