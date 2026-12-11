import type { DashboardRange } from './dashboard.js';
import type { ExchangeBalance, ExchangeCategory, ExchangePosition, ExchangeProvider } from './exchanges.js';
export interface ExchangeAssetStats {
  asset: string; turnover: string; fees: string; realized: string | null; funding: string | null; net: string | null;
  inflow: string; outflow: string; other: string;
  wins: number; losses: number; breakeven: number; fills: number;
  days: { date: string; net: string; turnover: string }[];
}
export interface ExchangeOverview {
  id: string; name: string; provider: ExchangeProvider; lastSyncedAt: string | null; syncError: string | null;
  historyFrom: string | null; historyTo: string | null; truncated: boolean;
  balances: ExchangeBalance[]; futuresBalances: ExchangeBalance[]; positions: ExchangePosition[] | null;
  markets: { category: ExchangeCategory; fills: number; unknownTurnover: number; assets: ExchangeAssetStats[] }[];
}
export interface ManualOverview {
  id: string; pnlMinor: number; tradeCount: number; depositsMinor: number; withdrawalsMinor: number; currency: string;
}
export interface PortfolioOverview {
  range: DashboardRange; generatedAt: string; from: string | null; to: string;
  manual: ManualOverview[]; exchanges: ExchangeOverview[];
}
