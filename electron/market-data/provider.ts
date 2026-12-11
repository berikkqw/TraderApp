import type { Candle, ChartTimeframe, MarketDataEvent, MarketSymbol } from '../../shared/charts.js';

/** Main-process only. Ranges use UTC Unix seconds, from inclusive and to exclusive. */
export interface MarketDataProvider {
  getHistoricalCandles(symbol: string, timeframe: ChartTimeframe, from: number, to: number): Promise<Candle[]>;
  subscribeCandles(symbol: string, timeframe: ChartTimeframe, callback: (event: MarketDataEvent) => void): () => void;
  listSymbols(): Promise<MarketSymbol[]>;
}
