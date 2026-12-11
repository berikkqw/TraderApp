import type { AnalysisOverlay } from '../../domain/strategyAnalyzer';

export interface AnalysisLabelCandidate { id: string; x: number; y: number; text: string; priority: number; detectedAt: number }
export interface AnalysisLabelPlacement extends AnalysisLabelCandidate { width: number }

/** Shapes remain complete. Labels emphasize recent events instead of repeating
 * every historical structure pivot, invalidated zone, and session snapshot. */
export function selectAnalysisLabels(overlays: readonly AnalysisOverlay[]): Map<string, number> {
  const recent = (a: AnalysisOverlay, b: AnalysisOverlay) => b.detectedAt - a.detectedAt || a.id.localeCompare(b.id);
  const labels = new Map<string, number>();
  const events = overlays.filter(item => item.type === 'marker' && !item.kind.startsWith('structure_')).sort(recent).slice(0, 3);
  for (const item of events) labels.set(item.id, item.kind === 'bos' || item.kind === 'choch' ? 0 : 1);
  if (!events.length) {
    const structure = overlays.filter(item => item.type === 'marker').sort(recent)[0];
    if (structure) labels.set(structure.id, 4);
  }
  const zones = overlays.filter(item => item.type === 'zone' && item.active && !item.kind.startsWith('killzone_'))
    .sort((a, b) => Number(['premium', 'discount'].includes(a.kind)) - Number(['premium', 'discount'].includes(b.kind)) || recent(a, b));
  const seenKinds = new Set<string>();
  for (const item of zones) {
    if (seenKinds.has(item.kind)) continue;
    seenKinds.add(item.kind); labels.set(item.id, 2);
    if (seenKinds.size === 2) break;
  }
  const levels = overlays.filter(item => item.type === 'level' && item.active).sort(recent).slice(0, 2);
  for (const item of levels) labels.set(item.id, 3);
  return labels;
}

/** A single collision map across strategies prevents equal levels and cloned
 * algorithms from painting text on top of one another. Current events win. */
export function placeAnalysisLabels(candidates: readonly AnalysisLabelCandidate[], width: number, height: number): AnalysisLabelPlacement[] {
  if (width < 100 || height < 40) return [];
  const placed: AnalysisLabelPlacement[] = [];
  for (const item of [...candidates].sort((a, b) => a.priority - b.priority || b.detectedAt - a.detectedAt || a.id.localeCompare(b.id))) {
    const labelWidth = Math.min(width - 8, Math.max(35, item.text.length * 6 + 10));
    const x = Math.max(4, Math.min(width - labelWidth - 4, item.x));
    for (const shift of [0, -16, 16, -32, 32, -48, 48]) {
      const y = item.y + shift;
      if (y < 14 || y > height - 5) continue;
      const overlaps = placed.some(other => x < other.x + other.width + 5 && x + labelWidth + 5 > other.x && y - 12 < other.y + 4 && y + 4 > other.y - 12);
      if (overlaps) continue;
      placed.push({ ...item, x, y, width: labelWidth }); break;
    }
  }
  return placed;
}
