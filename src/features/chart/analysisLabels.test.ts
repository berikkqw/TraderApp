import { describe, expect, it } from 'vitest';
import type { AnalysisOverlay } from '../../domain/strategyAnalyzer';
import { placeAnalysisLabels, selectAnalysisLabels } from './analysisLabels';

const marker = (index: number, kind = 'structure_hh'): AnalysisOverlay => ({ id: `m-${index}`, type: 'marker', kind, label: kind, time: index, price: 10, direction: 'bullish', detectedIndex: index, detectedAt: index });
const zone = (index: number, kind: string, active: boolean): AnalysisOverlay => ({ id: `z-${index}`, type: 'zone', kind, label: kind, fromTime: index, toTime: index + 10, low: 8, high: 10, active, detectedIndex: index, detectedAt: index });

describe('readable analysis chart labels', () => {
  it('keeps historical markers intact while labeling only recent events', () => {
    const overlays = [...Array.from({ length: 100 }, (_, i) => marker(i)), marker(101, 'bos'), marker(102, 'choch')];
    const result = selectAnalysisLabels(overlays);
    expect([...result.keys()]).toEqual(['m-102', 'm-101']);
    expect(result.get('m-102')).toBe(0);
    expect(overlays).toHaveLength(102);
  });
  it('caps labels for repetitive events and active zones, skips inactive zones and sessions', () => {
    const overlays = [...Array.from({ length: 50 }, (_, i) => marker(i, 'retest')),
      zone(70, 'fvg_bullish', false), zone(72, 'killzone_london', true), zone(71, 'fvg_bearish', true), zone(73, 'fvg_bearish', true), zone(74, 'order_block_bullish', true)];
    expect([...selectAnalysisLabels(overlays).keys()]).toEqual(['m-49', 'm-48', 'm-47', 'z-74', 'z-73']);
  });
  it('shows one recent structure label when there is no signal marker', () => {
    expect([...selectAnalysisLabels([marker(1), marker(2), marker(3)]).keys()]).toEqual(['m-3']);
  });
  it('places current BOS first and avoids text collisions across strategies', () => {
    const candidates = [
      { id: 'old-level', x: 100, y: 80, text: 'Resistance', priority: 3, detectedAt: 30 },
      { id: 'current-bos', x: 100, y: 80, text: 'BOS', priority: 0, detectedAt: 100 },
      { id: 'duplicate-bos', x: 100, y: 80, text: 'BOS', priority: 0, detectedAt: 100 },
    ];
    const result = placeAnalysisLabels(candidates, 500, 200);
    expect(result[0].id).toBe('current-bos');
    expect(new Set(result.map(item => item.y)).size).toBe(3);
    expect(result).toHaveLength(3);
    expect(candidates[0].id).toBe('old-level');
  });
  it('keeps labels within the pane and omits labels without a free readable slot', () => {
    const candidates = Array.from({ length: 50 }, (_, i) => ({ id: String(i), x: 900, y: 20, text: 'A very long label', priority: 1, detectedAt: i }));
    const result = placeAnalysisLabels(candidates, 120, 45);
    expect(result.length).toBeGreaterThan(0);
    expect(result.length).toBeLessThan(4);
    expect(result.every(item => item.x >= 4 && item.x + item.width <= 120 && item.y >= 14 && item.y <= 40)).toBe(true);
    expect(placeAnalysisLabels(candidates, 0, 0)).toEqual([]);
  });
});
