import type { ChartDrawingInput, ChartDrawingKey, DrawingKind, DrawingPoint } from '../../shared/charts.js';

/** Last UTC second of 2100; bounds prevent unrenderable coordinates. */
export const CHART_MAX_TIME = 4_133_980_799;
const kinds: readonly DrawingKind[] = ['horizontal', 'trend', 'rectangle', 'text', 'fib'];
const fibRatios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('VALIDATION_ERROR');
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key))) throw new Error('VALIDATION_ERROR');
  return row;
}

function providerAndSymbol(row: Record<string, unknown>): ChartDrawingKey {
  if (row.provider !== 'binance' && row.provider !== 'forex') throw new Error('VALIDATION_ERROR');
  if (typeof row.symbol !== 'string') throw new Error('VALIDATION_ERROR');
  const symbol = row.symbol.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9._/-]{0,31}$/.test(symbol)) throw new Error('VALIDATION_ERROR');
  return { provider: row.provider, symbol };
}

export function validateChartDrawingKey(input: unknown): ChartDrawingKey {
  return providerAndSymbol(record(input, ['provider', 'symbol']));
}

function point(input: unknown): DrawingPoint {
  const row = record(input, ['time', 'price']);
  if (typeof row.time !== 'number' || !Number.isSafeInteger(row.time) || row.time < 0 || row.time > CHART_MAX_TIME
    || typeof row.price !== 'number' || !Number.isFinite(row.price) || row.price <= 0) throw new Error('VALIDATION_ERROR');
  return { time: row.time, price: row.price };
}

export function validateChartDrawingInput(input: unknown): ChartDrawingInput {
  const row = record(input, ['provider', 'symbol', 'kind', 'points', 'text', 'color']);
  const key = providerAndSymbol(row);
  if (!kinds.includes(row.kind as DrawingKind)) throw new Error('VALIDATION_ERROR');
  const kind = row.kind as DrawingKind;
  const count = kind === 'horizontal' || kind === 'text' ? 1 : 2;
  if (!Array.isArray(row.points) || row.points.length !== count) throw new Error('VALIDATION_ERROR');
  const points = row.points.map(point);
  if (count === 2) {
    const [a, b] = points as [DrawingPoint, DrawingPoint];
    if (a.time === b.time && a.price === b.price) throw new Error('VALIDATION_ERROR');
    if ((kind === 'rectangle' || kind === 'fib') && (a.time === b.time || a.price === b.price)) throw new Error('VALIDATION_ERROR');
  }
  // eslint-disable-next-line no-control-regex -- Reject controls while allowing tabs and line breaks in labels.
  if (typeof row.text !== 'string' || row.text.length > 200 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(row.text)) throw new Error('VALIDATION_ERROR');
  const text = row.text.trim();
  if (kind === 'text' && !text) throw new Error('VALIDATION_ERROR');
  if (typeof row.color !== 'string' || !/^#[a-fA-F0-9]{6}$/.test(row.color)) throw new Error('VALIDATION_ERROR');
  return { ...key, kind, points, text, color: row.color.toLowerCase() };
}

/** Translate anchors together; returns a new array and validates the resulting coordinates. */
export function moveDrawingPoints(points: readonly DrawingPoint[], deltaTimeSeconds: number, deltaPrice: number): DrawingPoint[] {
  if (!Array.isArray(points) || points.length < 1 || points.length > 2 || !Number.isSafeInteger(deltaTimeSeconds)
    || !Number.isFinite(deltaPrice)) throw new Error('VALIDATION_ERROR');
  return points.map(input => {
    const value = point(input);
    return point({ time: value.time + deltaTimeSeconds, price: value.price + deltaPrice });
  });
}

/** Anchor one is level 0 and anchor two is level 1; rising/falling drawings share the same formula. */
export function fibLevels(points: readonly DrawingPoint[]): { ratio: number; price: number }[] {
  if (!Array.isArray(points) || points.length !== 2) throw new Error('VALIDATION_ERROR');
  const a = point(points[0]);
  const b = point(points[1]);
  if (a.time === b.time || a.price === b.price) throw new Error('VALIDATION_ERROR');
  return fibRatios.map(ratio => ({ ratio, price: ratio === 0 ? a.price : ratio === 1 ? b.price : a.price * (1 - ratio) + b.price * ratio }));
}
