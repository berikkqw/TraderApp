import type { AiMark } from '../../../shared/aiAgent';
import { defaultStyle, drawingId, type Drawing, type Style } from './model';

const tones = { bull: '#3ee38b', bear: '#ff5c61', liquidity: '#ffc857', neutral: '#5b9dff' } as const;
/** Claude's analysis as ordinary drawings, so the user can restyle, move or delete each one. */
export function marksToDrawings(marks: AiMark[]): Drawing[] {
  return marks.map(m => {
    const color = tones[m.tone], make = (tool: string, points: Drawing['points'], style: Partial<Style> = {}): Drawing => ({ id: drawingId(), tool, points, by: 'claude', style: { ...defaultStyle(tool), color, fillColor: color, text: m.label, fontSize: 12, bold: true, ...style } });
    if (m.type === 'zone') return make('rect', [{ time: m.from, price: m.high }, { time: m.to, price: m.low }], { fill: true, fillOpacity: 0.12, width: 1 });
    if (m.type === 'level') return make('hray', [{ time: m.from, price: m.price }], { labels: true, width: 1, dash: 'dashed' });
    if (m.type === 'line') return make('trend', [{ time: m.from, price: m.fromPrice }, { time: m.to, price: m.toPrice }]);
    if (m.type === 'fib') return make('fib', [{ time: m.from, price: m.fromPrice }, { time: m.to, price: m.toPrice }], { text: '' });
    if (m.type === 'path') return make('path', m.points, { dash: 'dashed', text: '' });
    return make(m.tone === 'bear' ? 'arrowDown' : m.tone === 'bull' ? 'arrowUp' : 'comment', [{ time: m.time, price: m.price }], m.tone === 'bull' || m.tone === 'bear' ? { width: 1 } : { color: '#141312', fillOpacity: 1 });
  });
}
