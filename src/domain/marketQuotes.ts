import type { MarketQuote, PricePoint } from '../../shared/markets.js';

export function percentChange(previous: number, current: number): number | null {
  if (!Number.isFinite(previous) || !Number.isFinite(current) || previous === 0) return null;
  const result = (current - previous) / Math.abs(previous) * 100;
  return Number.isFinite(result) ? result : null;
}
/** An observed 24h return needs a real sample close to the target, never the first available sample. */
export function observedDailyChange(points: readonly PricePoint[], current: PricePoint): number | null {
  const target = current.time - 86400;
  const before = points.filter(point => point.time <= target && point.time >= target - 300).at(-1);
  return before ? percentChange(before.value, current.value) : null;
}
export function isQuoteStale(quote: MarketQuote, now = Date.now()): boolean {
  return quote.error !== null || quote.asOf === null || !Number.isFinite(Date.parse(quote.asOf))
    || now - Date.parse(quote.asOf) > (quote.historyKind === 'daily' ? 10 * 86400000 : 180000);
}
export function parseFredCsv(csv: string, columns: readonly string[], now = Date.now()): Record<string, PricePoint[]> {
  const lines = csv.trim().split(/\r?\n/);
  const headers = lines.shift()?.replace(/^\uFEFF/, '').split(',') ?? [];
  if (!['observation_date','DATE'].includes(headers[0]!) || columns.some(column => !headers.includes(column)) || lines.length > 100000) throw new Error('INVALID_RESPONSE');
  const output: Record<string, PricePoint[]> = Object.fromEntries(columns.map(column => [column, []]));
  let previous = 0;
  for (const line of lines) {
    const cells = line.split(','); const date = cells[0]!;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('INVALID_RESPONSE');
    const time = Date.parse(`${date}T00:00:00Z`) / 1000;
    if (!Number.isFinite(time) || new Date(time * 1000).toISOString().slice(0, 10) !== date || time <= previous || time > now / 1000 + 86400) throw new Error('INVALID_RESPONSE');
    previous = time;
    for (const column of columns) {
      const raw = cells[headers.indexOf(column)];
      if (raw === '' || raw === '.') continue;
      if (raw === undefined || !/^-?\d+(?:\.\d+)?$/.test(raw)) throw new Error('INVALID_RESPONSE');
      const value = Number(raw); if (!Number.isFinite(value)) throw new Error('INVALID_RESPONSE');
      output[column]!.push({ time, value });
    }
  }
  return output;
}
