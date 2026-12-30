/** Drawings on the MT5 chart are kept per symbol in one JSON file; the renderer checks each drawing in detail. */
export interface SavedDrawing { id: string; tool: string; points: { time: number; price: number }[]; style: Record<string, unknown>; locked?: boolean; hidden?: boolean; by?: string }
export const MAX_DRAWINGS_BYTES = 24 * 1024 * 1024;
export const DRAWING_SYMBOL = /^[A-Z0-9][A-Z0-9._#-]{1,19}$/;

export function parseSavedDrawings(raw: unknown): SavedDrawing[] {
  if (!Array.isArray(raw) || raw.length > 1000) throw new Error('VALIDATION_ERROR');
  return raw.map(item => {
    const d = item as Partial<SavedDrawing> | null;
    if (!d || typeof d.id !== 'string' || !/^[a-zA-Z0-9-]{1,48}$/.test(d.id) || typeof d.tool !== 'string' || !/^[a-zA-Z0-9]{1,24}$/.test(d.tool)
      || !Array.isArray(d.points) || !d.points.length || d.points.length > 1500 || !d.points.every(p => p && Number.isFinite(p.time) && Number.isFinite(p.price))
      || !d.style || typeof d.style !== 'object' || Array.isArray(d.style)) throw new Error('VALIDATION_ERROR');
    return { id: d.id, tool: d.tool, points: d.points.map(p => ({ time: p.time, price: p.price })), style: d.style, ...(d.locked === true ? { locked: true } : {}), ...(d.hidden === true ? { hidden: true } : {}), ...(d.by === 'claude' ? { by: 'claude' } : {}) };
  });
}
