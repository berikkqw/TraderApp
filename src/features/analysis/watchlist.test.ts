import { describe, expect, it } from 'vitest';
import { canAddCard, parseWatchlist, withWatchProfile, watchStrategies, type Watch } from './watchlist';
import { H1_M5_PROFILE, H1_M5_STRATEGY_ID } from '../../../shared/strategyPresets';
import type { AnalysisContext } from '../../../shared/analysis';

const crypto: Watch[] = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT'].map(symbol => ({ id: symbol, provider: 'binance', symbol, timeframe: 'M15' }));
const forex: Watch[] = ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD'].map(symbol => ({ id: symbol, provider: 'forex', symbol, timeframe: 'M15', confirmation: 'M5' }));

describe('independent watchlist capacities', () => {
  it('stores H1/M5 as a separate fixed profile and isolates its analyzer', () => {
    const card=withWatchProfile(crypto[0],H1_M5_PROFILE);
    expect(card).toMatchObject({timeframe:'H1',confirmation:'M5',profile:H1_M5_PROFILE});
    expect(parseWatchlist(JSON.stringify([card]))).toEqual([card]);
    expect(parseWatchlist(JSON.stringify([{...card,timeframe:'M15',confirmation:'M1'}]))).toEqual([card]);
    const strategies=[{strategy:{id:H1_M5_STRATEGY_ID},config:{analyzerId:'ict'}},
      {strategy:{id:'legacy-ict'},config:{analyzerId:'ict'}},{strategy:{id:'legacy-smc'},config:{analyzerId:'smc'}}] as AnalysisContext['strategies'];
    expect(watchStrategies(card,strategies)).toEqual([{strategyId:H1_M5_STRATEGY_ID,analyzerId:'ict'}]);
    expect(watchStrategies(crypto[0],strategies).map(s=>s.strategyId)).toEqual(['legacy-ict','legacy-smc']);
    expect(watchStrategies({...card,confirmation:'M1'},strategies)).toEqual([]);
    expect(withWatchProfile(card,'custom')).toMatchObject({timeframe:'M15',confirmation:'M1',profile:undefined});
  });
  it('retains all eight selections and confirmations after saving and reopening', () => {
    const cards = crypto.flatMap((card, i) => [card, forex[i]]);
    expect(parseWatchlist(JSON.stringify(cards))).toEqual(cards);
  });
  it('allows Forex after four crypto cards, blocks a fifth only in its own market, and frees removed capacity', () => {
    expect(canAddCard(crypto, forex[0])).toBe(true);
    expect(canAddCard(forex, crypto[0])).toBe(true);
    expect(canAddCard([...crypto, ...forex], { ...crypto[0], symbol: 'ADAUSDT' })).toBe(false);
    expect(canAddCard([...crypto, ...forex], { ...forex[0], symbol: 'US30' })).toBe(false);
    expect(canAddCard([...crypto.slice(1), ...forex], crypto[0])).toBe(true);
    expect(canAddCard([crypto[0]], crypto[0])).toBe(false);
  });
  it('skips malformed, duplicate and excess rows without discarding the other market', () => {
    const rows = [null, 42, {}, crypto[0], crypto[0], ...crypto.slice(1), { ...crypto[0], id: 'extra', symbol: 'ADAUSDT' }, ...forex];
    expect(parseWatchlist(JSON.stringify(rows))).toEqual([...crypto, ...forex]);
  });
  it('preserves a deliberately empty list and existing v1 choices', () => {
    expect(parseWatchlist('[]')).toEqual([]);
    expect(parseWatchlist(JSON.stringify([crypto[0], forex[0]]))).toEqual([crypto[0], forex[0]]);
    expect(parseWatchlist('{')).toEqual(parseWatchlist(null));
  });
});
