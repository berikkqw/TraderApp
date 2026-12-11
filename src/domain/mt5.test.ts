import { describe, expect, it } from 'vitest';
import type { Mt5Deal } from '../../shared/mt5';
import { exactTicket, mapMt5Deals, moneyToMinor } from './mt5';

const beginning = Date.UTC(2024, 0, 1, 10);
function deal(ticket: string, overrides: Partial<Mt5Deal> = {}): Mt5Deal {
  return { ticket, order: ticket, position_id: '100', time: beginning / 1000, time_msc: beginning, type: 0, entry: 0, volume: 1, price: 1.1, commission: 0, swap: 0, profit: 0, fee: 0, symbol: 'EURUSD', comment: '', ...overrides };
}
function exit(ticket: string, overrides: Partial<Mt5Deal> = {}): Mt5Deal {
  return deal(ticket, { time: beginning / 1000 + 60, time_msc: beginning + 60_000, type: 1, entry: 1, price: 1.101, profit: 100, ...overrides });
}

describe('MT5 deal normalization', () => {
  it('imports a buy position from an opposite sell exit and includes every fee once', () => {
    const mapped = mapMt5Deals([deal('1', { commission: -3, fee: -0.1 }), exit('2', { commission: -3, fee: -0.1, swap: -2 })]);
    expect(mapped.warnings).toEqual([]);
    expect(mapped.trades).toEqual([{
      externalTicket: '2', externalPositionId: '100', ticketKind: 'deal', symbol: 'EURUSD', side: 'buy', volume: 1,
      entryPrice: 1.1, exitPrice: 1.101, openedAt: '2024-01-01T10:00:00.000Z', closedAt: '2024-01-01T10:01:00.000Z', pnlMinor: 9180, reviewReason: null,
    }]);
  });

  it('inverts buy exit direction for a short position and supports OUT_BY', () => {
    const result = mapMt5Deals([deal('1', { type: 1, price: 1.2 }), exit('2', { type: 0, entry: 3, price: 1.1 })]);
    expect(result.trades[0]).toMatchObject({ side: 'sell', entryPrice: 1.2, exitPrice: 1.1 });
  });

  it('allocates opening commission over partial exits without reusing it', () => {
    const history = [deal('1', { volume: 0.3, commission: -0.9 }), exit('2', { volume: 0.1, commission: -0.3, profit: 10 }), exit('3', { volume: 0.2, commission: -0.6, profit: 40 })];
    expect(mapMt5Deals(history).trades.map(trade => trade.pnlMinor)).toEqual([940, 3880]);
    expect(mapMt5Deals(history, ['2']).trades.map(trade => trade.pnlMinor)).toEqual([3880]);
    expect(mapMt5Deals(history, ['2', '3']).trades).toEqual([]);
  });

  it('keeps rounding residuals so partial exits neither create nor lose a cent', () => {
    const mapped = mapMt5Deals([deal('1', { volume: 3, commission: -0.01 }), exit('2', { volume: 1, profit: 0 }), exit('3', { volume: 1, profit: 0 }), exit('4', { volume: 1, profit: 0 })]);
    expect(mapped.trades.map(trade => trade.pnlMinor)).toEqual([0, -1, 0]);
    expect(mapped.trades.reduce((sum, trade) => sum + trade.pnlMinor, 0)).toBe(-1);
  });

  it('handles scale-ins using weighted entry price and earliest opening time', () => {
    const mapped = mapMt5Deals([deal('1', { volume: 1, price: 1.1, commission: -1 }), deal('2', { volume: 2, price: 1.4, commission: -2, time_msc: beginning + 1 }), exit('3', { volume: 3 })]);
    expect(mapped.trades[0]?.entryPrice).toBeCloseTo(1.3);
    expect(mapped.trades[0]).toMatchObject({ volume: 3, openedAt: '2024-01-01T10:00:00.000Z', pnlMinor: 9700 });
  });

  it('splits reversal fees and retains the reversed opening for the next exit', () => {
    const history = [
      deal('1', { volume: 0.4, commission: -0.4 }),
      exit('2', { entry: 2, volume: 1, commission: -2, price: 1.2, profit: 4 }),
      exit('3', { type: 0, volume: 0.6, price: 1.1, profit: 6, commission: -0.6, time_msc: beginning + 120_000 }),
    ];
    const trades = mapMt5Deals(history).trades;
    expect(trades[0]).toMatchObject({ side: 'buy', volume: 0.4, entryPrice: 1.1, exitPrice: 1.2, pnlMinor: 280 });
    expect(trades[0]?.reviewReason).toContain('reversal');
    expect(trades[1]).toMatchObject({ side: 'sell', volume: 0.6, entryPrice: 1.2, exitPrice: 1.1, pnlMinor: 420, openedAt: '2024-01-01T10:01:00.000Z' });
    expect(mapMt5Deals(history, ['2']).trades).toEqual([trades[1]]);
  });

  it('does not confuse separate hedge positions in the same symbol', () => {
    const mapped = mapMt5Deals([
      deal('1', { position_id: '100', type: 0, price: 1.1 }), deal('2', { position_id: '200', type: 1, price: 1.2 }),
      exit('3', { position_id: '200', type: 0 }), exit('4', { position_id: '100', type: 1 }),
    ]);
    expect(mapped.trades.map(trade => [trade.externalPositionId, trade.side, trade.entryPrice])).toEqual([['200', 'sell', 1.2], ['100', 'buy', 1.1]]);
  });

  it('orders exact large ticket identifiers deterministically and ignores identical duplicates', () => {
    const opening = deal('9007199254740993');
    const closing = exit('9007199254740994', { time_msc: beginning });
    const result = mapMt5Deals([closing, opening, opening]);
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]?.externalTicket).toBe('9007199254740994');
    expect(() => mapMt5Deals([opening, { ...opening, price: 5 }])).toThrow('CONFLICTING_DEAL');
  });

  it('normalizes padded tickets and position IDs before mapping and duplicate filtering', () => {
    const opening = deal('0001', { order: '0001', position_id: '00100' });
    const closing = exit('0002', { order: '0002', position_id: '100' });
    const result = mapMt5Deals([opening, closing, { ...closing, ticket: '2', order: '2', position_id: '00100' }]);
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]).toMatchObject({ externalTicket: '2', externalPositionId: '100' });
    expect(mapMt5Deals([opening, closing], ['0002']).trades).toEqual([]);
  });

  it('rejects future deals and trade P&L beyond the database amount limit', () => {
    expect(() => mapMt5Deals([deal('1', { time_msc: Date.UTC(2999, 0, 1) })])).toThrow('INVALID_DEAL_TIME');
    expect(() => mapMt5Deals([deal('1'), exit('2', { profit: 10_000_000_000.01 })])).toThrow('BALANCE_OVERFLOW');
  });

  it('never invents entry prices when opening history is missing or inconsistent', () => {
    const missing = mapMt5Deals([exit('2')]);
    expect(missing.trades).toEqual([]);
    expect(missing.warnings.join(' ')).toContain('opening history is missing');
    const oversized = mapMt5Deals([deal('1', { volume: 0.5 }), exit('2', { volume: 1 }), deal('3', { time_msc: beginning + 120_000 }), exit('4', { time_msc: beginning + 180_000 })]);
    expect(oversized.trades).toEqual([]);
    expect(oversized.warnings.join(' ')).toContain('exit volume');
  });

  it('excludes balance and credit records and open positions from closed trades', () => {
    const result = mapMt5Deals([deal('1'), deal('2', { type: 2, position_id: '0', profit: 1000 }), deal('3', { type: 3, position_id: '0', profit: 100 })]);
    expect(result).toEqual({ trades: [], warnings: [] });
  });

  it.each([{ volume: -1 }, { price: NaN }, { fee: Infinity }, { entry: 8 }, { position_id: '1e10' }, { ticket: 9007199254740992 as unknown as string }])('rejects malformed deals %j', changes => {
    expect(() => mapMt5Deals([deal('1', changes)])).toThrow();
  });
});

describe('ticket and decimal safety', () => {
  it.each(['9007199254740993', '18446744073709551615'])('preserves exact ticket %s', ticket => expect(exactTicket(ticket)).toBe(ticket));
  it('normalizes leading zeroes without converting the identifier to a number', () => expect(exactTicket('00009007199254740993')).toBe('9007199254740993'));
  it.each([9007199254740992, '18446744073709551616', '1e12', '12.0', '-1', '0'])('rejects unsafe ticket %s', ticket => expect(() => exactTicket(ticket)).toThrow('INVALID_TICKET'));
  it('rounds monetary decimal half cents consistently', () => {
    expect(moneyToMinor(1.005)).toBe(101);
    expect(moneyToMinor(-1.005)).toBe(-101);
    expect(moneyToMinor(0.1 + 0.2)).toBe(30);
  });
});
