import { createMt5Client, type Mt5Client } from './mt5-client.js';
import type { ChartTarget } from '../shared/aiAgent.js';
import type { Mt5Candle } from '../shared/mt5.js';

const seconds = { M1: 60, M5: 300, M15: 900, H1: 3600, H4: 14400, D1: 86400 } as const;
export type FeedTimeframe = keyof typeof seconds;
const BARS = 300;
const TZ_OFFSET = 5 * 3600; // The user trades from Kazakhstan (UTC+5).

function stamp(utc: number): string {
  const d = new Date((utc + TZ_OFFSET) * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
const num = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(2) : v.toPrecision(6));

/** Reads recent candles from the MT5 terminal (read-only, no credentials) as compact CSV for Claude. */
export class ChartFeed {
  private client: Mt5Client | null = null;
  private idle: ReturnType<typeof setTimeout> | undefined;
  constructor(private readonly factory: () => Promise<Mt5Client> = createMt5Client) {}
  async candles(target: ChartTarget): Promise<string> {
    const step = seconds[target.timeframe];
    const to = Math.floor(Date.now() / 1000) + step;
    // Weekends and holidays have no bars: ask for a wider window and keep the last BARS.
    const from = to - step * BARS * (target.timeframe === 'D1' ? 2 : 3);
    clearTimeout(this.idle);
    try {
      this.client ??= await this.factory();
      const result = await this.client.request('rates', { symbol: target.symbol, timeframe: target.timeframe, from, to });
      const rows = result.rows.slice(-BARS);
      if (!rows.length) throw new Error('EMPTY');
      return [`symbol=${result.symbol} timeframe=${target.timeframe} bars=${rows.length}`,
        ...rows.map(r => `${stamp(r.time)},${num(r.open)},${num(r.high)},${num(r.low)},${num(r.close)},${Math.round(r.volume)}`)].join('\n');
    } catch (error) {
      this.close();
      throw error;
    } finally {
      this.idle = setTimeout(() => this.close(), 5 * 60_000);
    }
  }
  /** Raw candles for the chart page (UTC seconds), newest last. */
  async rows(symbol: string, timeframe: FeedTimeframe, bars = 600): Promise<{ symbol: string; candles: { time: number; open: number; high: number; low: number; close: number; volume: number }[] }> {
    if (!/^[A-Za-z0-9][A-Za-z0-9._#-]{1,19}$/.test(symbol) || !(timeframe in seconds) || !Number.isInteger(bars) || bars < 50 || bars > 2000) throw new Error('VALIDATION_ERROR');
    const step = seconds[timeframe];
    const to = Math.floor(Date.now() / 1000) + step;
    const from = to - step * Math.min(4900, bars * (timeframe === 'D1' ? 2 : 3));
    clearTimeout(this.idle);
    try {
      this.client ??= await this.factory();
      const result = await this.client.request('rates', { symbol: symbol.toUpperCase(), timeframe, from, to });
      return { symbol: result.symbol, candles: result.rows.slice(-bars) };
    } catch (error) {
      this.close();
      throw error;
    } finally {
      this.idle = setTimeout(() => this.close(), 5 * 60_000);
    }
  }
  /** Every candle MT5 has in the window just before `before`; steps further back over holidays and gaps. */
  async older(symbol: string, timeframe: FeedTimeframe, before: number): Promise<{ symbol: string; candles: Mt5Candle[] }> {
    if (!/^[A-Za-z0-9][A-Za-z0-9._#-]{1,19}$/.test(symbol) || !(timeframe in seconds) || !Number.isSafeInteger(before) || before < 1) throw new Error('VALIDATION_ERROR');
    const span = seconds[timeframe] * 4900;
    clearTimeout(this.idle);
    try {
      this.client ??= await this.factory();
      let to = before, name = symbol.toUpperCase();
      for (let i = 0; i < 4 && to > 0; i++) {
        const from = Math.max(0, to - span);
        const result = await this.client.request('rates', { symbol: symbol.toUpperCase(), timeframe, from, to });
        name = result.symbol;
        if (result.rows.length) return { symbol: name, candles: result.rows };
        to = from;
      }
      return { symbol: name, candles: [] };
    } catch (error) {
      this.close();
      throw error;
    } finally {
      this.idle = setTimeout(() => this.close(), 5 * 60_000);
    }
  }
  close() { clearTimeout(this.idle); this.client?.close(); this.client = null; }
}
