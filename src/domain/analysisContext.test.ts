import { describe, expect, it } from 'vitest';
import type { AnalysisLevel, AnalysisMarker, AnalysisZone } from './strategyAnalyzer';
import { analysisPriceAreas, recentAnalysisEvents } from './analysisContext';

const zone: AnalysisZone = { id: 'fvg', kind: 'fvg_bullish', label: 'FVG', type: 'zone', low: 100, high: 110,
  fromTime: 1, toTime: 10, detectedAt: 3, detectedIndex: 2, active: true };
const level: AnalysisLevel = { id: 'support', kind: 'support', label: 'Support', type: 'level', price: 90,
  fromTime: 1, toTime: 10, detectedAt: 2, detectedIndex: 1, touches: 3, active: true };
const marker: AnalysisMarker = { id: 'bos', kind: 'bos', label: 'BOS', type: 'marker', price: 95,
  time: 5, detectedAt: 8, detectedIndex: 7, direction: 'bullish' };

describe('strategy desk price context', () => {
  it.each([[99, 'below', 1], [100, 'inside', 0], [105, 'inside', 0], [110, 'inside', 0], [115, 'above', 5]] as const)(
    'locates close %s relative to a zone without inventing a directional forecast', (price, relation, distance) => {
      expect(analysisPriceAreas([zone], price)[0]).toMatchObject({ low: 100, high: 110, relation, distance });
    });
  it('distinguishes a price on a level from a price inside a zone and retains touches', () => {
    expect(analysisPriceAreas([level], 90)[0]).toMatchObject({ relation: 'at', distance: 0, touches: 3 });
  });
  it('hides invalidated areas, time-only killzones and historical event markers', () => {
    expect(analysisPriceAreas([{ ...zone, active: false }, { ...zone, kind: 'killzone_london' }, marker], 105)).toEqual([]);
  });
  it('sorts nearest areas first, using newest confirmation as a stable tie breaker', () => {
    const newer = { ...zone, id: 'new', detectedAt: 4 };
    expect(analysisPriceAreas([level, zone, newer], 105, 2).map(item => item.id)).toEqual(['new', 'fvg']);
  });
  it('never mutates analyzer output', () => {
    const values = Object.freeze([Object.freeze(zone), Object.freeze(level), Object.freeze(marker)]);
    const before = JSON.stringify(values);
    analysisPriceAreas(values, 105); recentAnalysisEvents(values);
    expect(JSON.stringify(values)).toBe(before);
  });
  it.each([0, -1, NaN, Infinity])('returns no price context for invalid snapshot price %s', value => {
    expect(analysisPriceAreas([zone], value)).toEqual([]);
  });
  it('ignores malformed overlay prices and invalid limits', () => {
    expect(analysisPriceAreas([{ ...zone, low: 120 }, { ...zone, high: NaN }, { ...level, price: 0 }], 105)).toEqual([]);
    expect(analysisPriceAreas([zone], 105, -1)).toEqual([]);
    expect(analysisPriceAreas([zone], 105, 0.5)).toEqual([]);
  });
  it('keeps historical events separate and orders by confirmation time rather than pivot anchor time', () => {
    const older = { ...marker, id: 'old', time: 7, detectedAt: 7 };
    expect(recentAnalysisEvents([zone, older, marker], 1)).toEqual([marker]);
    expect(recentAnalysisEvents([marker], 0)).toEqual([]);
  });
});
