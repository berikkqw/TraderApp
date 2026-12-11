import { describe, expect, it } from 'vitest';
import type { ChartDrawingInput, DrawingKind } from '../../shared/charts.js';
import { CHART_MAX_TIME, fibLevels, moveDrawingPoints, validateChartDrawingInput, validateChartDrawingKey } from './chartDrawings.js';

function drawing(kind: DrawingKind = 'trend'): ChartDrawingInput {
  return {
    provider: 'binance', symbol: 'BTCUSDT', kind,
    points: kind === 'horizontal' || kind === 'text' ? [{ time: 100, price: 100 }] : [{ time: 100, price: 100 }, { time: 200, price: 200 }],
    text: kind === 'text' ? 'Support' : '', color: '#12abEF',
  };
}

describe('persisted chart drawing validation', () => {
  it.each<DrawingKind>(['horizontal', 'trend', 'rectangle', 'text', 'fib'])('accepts %s and returns a normalized independent copy', kind => {
    const input = drawing(kind);
    input.symbol = ' btcusdt ';
    const value = validateChartDrawingInput(input);
    expect(value.symbol).toBe('BTCUSDT');
    expect(value.color).toBe('#12abef');
    expect(value.points).toEqual(input.points);
    expect(value.points).not.toBe(input.points);
    value.points[0]!.price = 999;
    expect(input.points[0]!.price).toBe(100);
  });

  it('allows broker suffixes and normalized forex symbols', () => {
    expect(validateChartDrawingKey({ provider: 'forex', symbol: ' eur/usd ' })).toEqual({ provider: 'forex', symbol: 'EUR/USD' });
    expect(validateChartDrawingInput({ ...drawing(), provider: 'forex', symbol: 'xauusd.m' }).symbol).toBe('XAUUSD.M');
  });

  it('accepts safe coordinate endpoints', () => {
    expect(validateChartDrawingInput({ ...drawing(), points: [{ time: 0, price: Number.MIN_VALUE }, { time: CHART_MAX_TIME, price: Number.MAX_VALUE }] }).points).toHaveLength(2);
  });

  it('accepts a horizontal or vertical trend but rejects identical endpoints', () => {
    expect(validateChartDrawingInput({ ...drawing(), points: [{ time: 100, price: 1 }, { time: 200, price: 1 }] }).kind).toBe('trend');
    expect(validateChartDrawingInput({ ...drawing(), points: [{ time: 100, price: 1 }, { time: 100, price: 2 }] }).kind).toBe('trend');
    expect(() => validateChartDrawingInput({ ...drawing(), points: [{ time: 100, price: 1 }, { time: 100, price: 1 }] })).toThrow('VALIDATION_ERROR');
  });

  it.each<DrawingKind>(['rectangle', 'fib'])('requires nonzero width and height for %s', kind => {
    expect(() => validateChartDrawingInput({ ...drawing(kind), points: [{ time: 100, price: 1 }, { time: 100, price: 2 }] })).toThrow('VALIDATION_ERROR');
    expect(() => validateChartDrawingInput({ ...drawing(kind), points: [{ time: 100, price: 1 }, { time: 200, price: 1 }] })).toThrow('VALIDATION_ERROR');
  });

  it.each([
    { provider: 'unknown' }, { symbol: '' }, { symbol: 'A'.repeat(33) }, { symbol: 'BTC USDT' }, { symbol: '../BTC' },
    { symbol: '<svg>' }, { kind: 'unknown' }, { color: 'red' }, { color: '#abc' }, { color: '#000000ff' },
    { text: 3 }, { text: 'a'.repeat(201) }, { text: 'a\u0000b' }, { text: '\u001bb' },
    { points: [] }, { points: [{ time: 1, price: 1 }] }, { points: null },
  ])('rejects invalid input %j', change => {
    expect(() => validateChartDrawingInput({ ...drawing(), ...change })).toThrow('VALIDATION_ERROR');
  });

  it.each([
    { time: -1, price: 1 }, { time: CHART_MAX_TIME + 1, price: 1 }, { time: 1.5, price: 1 },
    { time: Infinity, price: 1 }, { time: '100', price: 1 }, { time: 100, price: 0 },
    { time: 100, price: -1 }, { time: 100, price: NaN }, { time: 100, price: Infinity }, { time: 100, price: '1' },
    { time: 100, price: 1, other: true },
  ])('rejects invalid anchors %j', point => {
    expect(() => validateChartDrawingInput({ ...drawing('horizontal'), points: [point] })).toThrow('VALIDATION_ERROR');
  });

  it('requires the exact object shape and forbids renderer supplied persistence fields', () => {
    expect(() => validateChartDrawingInput({ ...drawing(), id: 'injected' })).toThrow('VALIDATION_ERROR');
    const { color: _color, ...missing } = drawing();
    expect(() => validateChartDrawingInput(missing)).toThrow('VALIDATION_ERROR');
    expect(() => validateChartDrawingInput(null)).toThrow('VALIDATION_ERROR');
    expect(() => validateChartDrawingInput([])).toThrow('VALIDATION_ERROR');
    expect(() => validateChartDrawingKey({ provider: 'forex', symbol: 'EURUSD', extra: true })).toThrow('VALIDATION_ERROR');
  });

  it('requires visible text for labels but supports multiline Unicode labels', () => {
    expect(() => validateChartDrawingInput({ ...drawing('text'), text: ' \n\t ' })).toThrow('VALIDATION_ERROR');
    expect(validateChartDrawingInput({ ...drawing('text'), text: '  Қолдау\nПоддержка  ' }).text).toBe('Қолдау\nПоддержка');
  });
});

describe('chart drawing geometry', () => {
  it('moves every anchor while preserving dimensions and the input', () => {
    const source = [{ time: 100, price: 80 }, { time: 200, price: 120 }];
    expect(moveDrawingPoints(source, 60, -5)).toEqual([{ time: 160, price: 75 }, { time: 260, price: 115 }]);
    expect(source).toEqual([{ time: 100, price: 80 }, { time: 200, price: 120 }]);
  });

  it('rejects movements outside valid coordinates or noninteger time movements', () => {
    expect(() => moveDrawingPoints([{ time: 100, price: 80 }], -101, 0)).toThrow('VALIDATION_ERROR');
    expect(() => moveDrawingPoints([{ time: CHART_MAX_TIME, price: 80 }], 1, 0)).toThrow('VALIDATION_ERROR');
    expect(() => moveDrawingPoints([{ time: 100, price: 80 }], 0, -80)).toThrow('VALIDATION_ERROR');
    expect(() => moveDrawingPoints([{ time: 100, price: 80 }], 0.5, 0)).toThrow('VALIDATION_ERROR');
    expect(() => moveDrawingPoints([{ time: 100, price: Number.MAX_VALUE }], 0, Number.MAX_VALUE)).toThrow('VALIDATION_ERROR');
    expect(() => moveDrawingPoints([], 0, 0)).toThrow('VALIDATION_ERROR');
  });

  it('derives all retracement prices from ascending anchors', () => {
    const values = fibLevels([{ time: 100, price: 100 }, { time: 200, price: 200 }]);
    expect(values.map(value => value.ratio)).toEqual([0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]);
    [100, 123.6, 138.2, 150, 161.8, 178.6, 200].forEach((price, index) => expect(values[index]!.price).toBeCloseTo(price));
  });

  it('handles reversed anchor direction without reordering ratios', () => {
    const values = fibLevels([{ time: 200, price: 200 }, { time: 100, price: 100 }]);
    [200, 176.4, 161.8, 150, 138.2, 121.4, 100].forEach((price, index) => expect(values[index]!.price).toBeCloseTo(price));
  });

  it('rejects incomplete and degenerate fib geometry', () => {
    expect(() => fibLevels([{ time: 100, price: 1 }])).toThrow('VALIDATION_ERROR');
    expect(() => fibLevels([{ time: 100, price: 1 }, { time: 100, price: 2 }])).toThrow('VALIDATION_ERROR');
    expect(() => fibLevels([{ time: 100, price: 1 }, { time: 200, price: 1 }])).toThrow('VALIDATION_ERROR');
  });
});
