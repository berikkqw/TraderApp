import { parseTradeTimestamp } from '../src/domain/tradeSessions.js';

export function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('VALIDATION_ERROR');
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key))) throw new Error('VALIDATION_ERROR');
  return row;
}
export function text(value: unknown, maximum = 100, required = true, multiline = false): string {
  if (typeof value !== 'string' || value.length > maximum || (required && !value.trim()) || /\0/.test(value)
    || (!multiline && /[\r\n]/.test(value))) throw new Error('VALIDATION_ERROR');
  return value.trim();
}
export function integer(value: unknown, minimum: number, maximum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > maximum) throw new Error('VALIDATION_ERROR');
  return value;
}
export function timestamp(value: unknown): string { return new Date(parseTradeTimestamp(value)).toISOString(); }
export function date(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '9999-12-31') throw new Error('VALIDATION_ERROR');
  if (timestamp(`${value}T00:00:00.000Z`).slice(0, 10) !== value) throw new Error('VALIDATION_ERROR');
  return value;
}
export function month(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) throw new Error('VALIDATION_ERROR');
  date(`${value}-01`); return value;
}
export function revision(value: unknown): string {
  const parsed = timestamp(value);
  if (value !== parsed) throw new Error('VALIDATION_ERROR');
  return parsed;
}
export function nextRevision(previous: string): string { return new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString(); }
