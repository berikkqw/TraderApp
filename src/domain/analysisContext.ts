import type { AnalysisMarker, AnalysisOverlay } from './strategyAnalyzer';

export type PriceRelation = 'below' | 'inside' | 'above' | 'at';
export interface AnalysisPriceArea {
  id: string;
  kind: string;
  low: number;
  high: number;
  relation: PriceRelation;
  /** Absolute quote-price distance to the nearest edge. Zero means inside/on the level. */
  distance: number;
  detectedAt: number;
  touches: number | null;
}

/** Present only active price areas. Session bands are time windows, never price zones.
 * Pass the last COMPLETED candle close so these relationships share the analysis snapshot.
 */
export function analysisPriceAreas(overlays: readonly AnalysisOverlay[], price: number, limit = 6): AnalysisPriceArea[] {
  if (!Number.isFinite(price) || price <= 0 || !Number.isSafeInteger(limit) || limit < 1) return [];
  return overlays.flatMap((item): AnalysisPriceArea[] => {
    if (item.type === 'marker' || !item.active || item.kind.startsWith('killzone_')) return [];
    const low = item.type === 'zone' ? item.low : item.price;
    const high = item.type === 'zone' ? item.high : item.price;
    if (!Number.isFinite(low) || !Number.isFinite(high) || low <= 0 || high < low || !Number.isFinite(item.detectedAt)) return [];
    const relation: PriceRelation = price < low ? 'below' : price > high ? 'above' : low === high ? 'at' : 'inside';
    return [{ id: item.id, kind: item.kind, low, high, relation,
      distance: price < low ? low - price : price > high ? price - high : 0,
      detectedAt: item.detectedAt, touches: item.type === 'level' && item.touches > 0 ? item.touches : null }];
  }).sort((a, b) => a.distance - b.distance || b.detectedAt - a.detectedAt || a.id.localeCompare(b.id)).slice(0, limit);
}

/** Historical events retain their observation time; they are not fresh trade signals. */
export function recentAnalysisEvents(overlays: readonly AnalysisOverlay[], limit = 3): AnalysisMarker[] {
  if (!Number.isSafeInteger(limit) || limit < 1) return [];
  return overlays.filter((item): item is AnalysisMarker => item.type === 'marker' && Number.isFinite(item.price)
    && item.price > 0 && Number.isFinite(item.detectedAt))
    .sort((a, b) => b.detectedAt - a.detectedAt || a.id.localeCompare(b.id)).slice(0, limit);
}
