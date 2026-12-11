import { chartTimeframes, type ChartTimeframe, type MarketSelection } from '../../../shared/charts';
import { H1_M5_PROFILE, H1_M5_STRATEGY_ID } from '../../../shared/strategyPresets';
import type { AnalysisContext } from '../../../shared/analysis';
import type { NewsBlackout } from '../../domain/strategyAnalyzer';

export type Watch = MarketSelection & { id: string; confirmation?: ChartTimeframe; profile?: typeof H1_M5_PROFILE };
export function withWatchProfile<T extends MarketSelection>(card: T, profile: string): T & {profile?: typeof H1_M5_PROFILE; confirmation: ChartTimeframe} {
  return {...card,profile:profile===H1_M5_PROFILE?H1_M5_PROFILE:undefined,
    timeframe:profile===H1_M5_PROFILE?'H1':'M15',confirmation:profile===H1_M5_PROFILE?'M5':'M1'};
}
export function watchStrategies(card: Watch, strategies: AnalysisContext['strategies'], blackouts: readonly NewsBlackout[] = []) {
  return strategies.flatMap(s => {
    if(card.profile===H1_M5_PROFILE) return card.timeframe==='H1'&&card.confirmation==='M5'&&s.strategy.id===H1_M5_STRATEGY_ID&&s.config.analyzerId==='ict'
      ? [{strategyId:s.strategy.id,analyzerId:'ict'}] : [];
    return s.strategy.id!==H1_M5_STRATEGY_ID && s.config.analyzerId && s.config.analyzerId!=='ict2'
      ? [{strategyId:s.strategy.id,analyzerId:s.config.analyzerId,...(s.config.analyzerId==='trend'&&blackouts.length?{options:{blackouts:[...blackouts]}}:{})}] : [];
  });
}
export const watchlistKey = 'traderapp.analysis.watchlist.v1';
export const cardsPerMarket = 4;

export function canAddCard(cards: Watch[], selection: MarketSelection): boolean {
  return cards.filter(card => card.provider === selection.provider).length < cardsPerMarket
    && !cards.some(card => card.provider === selection.provider && card.symbol === selection.symbol && card.timeframe === selection.timeframe);
}

/** Keep existing choices and order, with independent crypto and Forex capacities. */
export function parseWatchlist(raw: string | null): Watch[] {
  try {
    const rows: unknown = JSON.parse(raw ?? 'null');
    if (Array.isArray(rows)) {
      const cards: Watch[] = [];
      for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const rawCard = row as Watch;
        const card = rawCard.profile===H1_M5_PROFILE ? withWatchProfile(rawCard,H1_M5_PROFILE) : rawCard;
        if (typeof card.id !== 'string' || !card.id || !['binance', 'forex'].includes(card.provider)
          || typeof card.symbol !== 'string' || !/^[A-Z0-9]{2,32}$/.test(card.symbol)
          || !chartTimeframes.includes(card.timeframe) || cards.some(existing => existing.id === card.id)
          || !canAddCard(cards, card)) continue;
        cards.push({ id: card.id, provider: card.provider, symbol: card.symbol, timeframe: card.timeframe,
          ...(card.profile===H1_M5_PROFILE ? {profile:H1_M5_PROFILE} : {}),
          ...(card.confirmation && chartTimeframes.includes(card.confirmation) ? { confirmation: card.confirmation } : {}) });
      }
      return cards;
    }
  } catch { /* Restore the initial card only when storage cannot be read. */ }
  return [{ id: 'initial', provider: 'binance', symbol: 'BTCUSDT', timeframe: 'M15' }];
}
