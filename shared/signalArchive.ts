import type { EntryEvent } from '../src/domain/entrySequence.js';
import type { ChartTimeframe, MarketProviderId } from './charts.js';
export interface SignalArchiveInput { provider: MarketProviderId; symbol: string; timeframe: ChartTimeframe; confirmation: ChartTimeframe; events: EntryEvent[] }
export interface ArchivedSignal { id: string; provider: MarketProviderId; symbol: string; timeframe: ChartTimeframe; confirmation: ChartTimeframe; event: EntryEvent; recordedAt: string }
export interface SignalDayStats { date: string; total: number; zone: number; sweep: number; entry: number; buy: number; sell: number }
export interface SignalArchiveQuery { from: string; to: string; page: number }
export interface SignalArchiveSnapshot { rows: ArchivedSignal[]; days: SignalDayStats[]; total: number; utcOffsetMinutes: number }
