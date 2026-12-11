import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseStatement, statementTimestamp } from './statements';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const header = 'Ticket,Open Time,Type,Volume,Symbol,Open Price,Close Time,Close Price,Commission,Swap,Profit';
const row = '123,2024.01.01 10:00:00,buy,1,EURUSD,1.1,2024.01.01 12:00:00,1.2,-2,-1,100';
const nativeHeader = 'Time,Deal,Symbol,Type,Direction,Volume,Price,Order,Commission,Fee,Swap,Profit';
const nativeRow = (ticket: string, symbol: string, type: string, direction: string, volume: string, time: string, profit = '0') => `2024.01.01 ${time},${ticket},${symbol},${type},${direction},${volume},1.1,${ticket},-1,0,0,${profit}`;
const goldPair = [nativeRow('90', 'GOLD', 'sell', 'in', '1', '14:00:00'), nativeRow('91', 'GOLD', 'buy', 'out', '1', '15:00:00', '10')];

describe('MetaTrader statement import', () => {
  it('reads MT4 closed HTML trades safely and excludes deposits and the Open Trades section', () => {
    const result = parseStatement(fixture('mt4-statement.html'), 'html', 120);
    expect(result).toMatchObject({ sourceAccount: '12345678', sourceCurrency: 'USD', warnings: [] });
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]).toMatchObject({ ticketKind: 'order', externalTicket: '9007199254740993', externalPositionId: null, side: 'buy', volume: 0.2, pnlMinor: 9870, openedAt: '2024-01-03T08:00:00.000Z', closedAt: '2024-01-03T10:00:00.000Z' });
  });

  it('prefers native MT5 closed Positions over the Deals section to avoid double P&L', () => {
    const result = parseStatement(fixture('mt5-positions.html'), 'html', 180);
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]).toMatchObject({ ticketKind: 'position', externalTicket: '11111111111111111', externalPositionId: '11111111111111111', side: 'sell', pnlMinor: 9750, openedAt: '2024-02-01T05:30:00.000Z' });
  });

  it('supports MT5 Positions CSV and detects currency embedded in account metadata', () => {
    const content = 'Account: 12345678 (USD)\nTime,Position,Symbol,Type,Volume,Price,S / L,T / P,Time,Price,Commission,Swap,Profit\n2024.01.01 10:00:00,12345,EURUSD,sell,0.1,1.1,0,0,2024.01.01 12:00:00,1.09,-1,-0.5,100';
    const result = parseStatement(content, 'csv', 0);
    expect(result).toMatchObject({ sourceAccount: '12345678', sourceCurrency: 'USD' });
    expect(result.trades[0]).toMatchObject({ ticketKind: 'position', externalPositionId: '12345', side: 'sell', pnlMinor: 9850 });
  });

  it('recognizes Russian MT5 Positions and Deals sections, including ё in account metadata and volume', () => {
    const result = parseStatement(fixture('mt5-positions-ru.html'), 'html', 180);
    expect(result).toMatchObject({ sourceAccount: '87654321', sourceCurrency: 'USD' });
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]).toMatchObject({ ticketKind: 'position', externalPositionId: '11111111111111111', side: 'sell', pnlMinor: 9750 });
  });

  it('maps full-context CSV deals with partial exits and quoted commas', () => {
    const result = parseStatement(fixture('mt5-deals.csv'), 'csv', 120);
    expect(result.trades.map(trade => [trade.externalTicket, trade.pnlMinor])).toEqual([['9007199254740994', 930], ['9007199254740995', 3880]]);
    expect(result.trades[0]).toMatchObject({ ticketKind: 'deal', externalPositionId: '8007199254740993', side: 'buy', openedAt: '2024-03-01T08:00:00.000Z' });
  });

  it('accepts Russian headers, decimal commas and normalizes padded IDs', () => {
    const result = parseStatement(fixture('mt4-russian.csv'), 'csv', 300);
    expect(result.trades[0]).toMatchObject({ externalTicket: '123456', pnlMinor: 9870, volume: 0.2, entryPrice: 1.09, openedAt: '2024-01-03T05:00:00.000Z' });
  });

  it('supports tab-delimited exports and removes identical repeated records', () => {
    const content = `${header}\n${row}\n${row}`.replace(/,/g, '\t');
    expect(parseStatement(content, 'csv', 0).trades).toHaveLength(1);
  });

  it('rejects conflicting duplicate tickets rather than silently choosing a result', () => {
    expect(() => parseStatement(`${header}\n${row}\n${row.replace(',100', ',200')}`, 'csv', 0)).toThrow('IMPORT_TICKET_CONFLICT');
  });

  it('rejects malformed trade rows instead of returning a partly successful preview', () => {
    expect(() => parseStatement(`${header}\n${row}\n${row.replace('1.1,', 'not-a-price,')}`, 'csv', 0)).toThrow('IMPORT_INVALID');
    expect(() => parseStatement(`${header}\n${row.replace('123,', '9.0072E+15,')}`, 'csv', 0)).toThrow('IMPORT_INVALID');
    expect(() => parseStatement(`${header}\n${row.replace('2024.01.01 12', '2024.02.30 12')}`, 'csv', 0)).toThrow('IMPORT_INVALID');
  });

  it('normalizes padded account metadata and trade IDs for cross-source deduplication', () => {
    const content = `Account: 000123 (USD)\n${header}\n${row}\n${row.replace('123,', '000123,')}`;
    const result = parseStatement(content, 'csv', 0);
    expect(result.sourceAccount).toBe('123');
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]?.externalTicket).toBe('123');
  });

  it('rejects future closed dates and values that exceed ledger and numeric limits', () => {
    expect(() => parseStatement(`${header}\n${row.replace('2024.01.01 12', '2999.01.01 12')}`, 'csv', 0)).toThrow('IMPORT_INVALID');
    expect(() => parseStatement(`${header}\n${row.replace(',100', ',10000000004')}`, 'csv', 0)).toThrow('IMPORT_INVALID');
    expect(() => parseStatement(`${header}\n${row.replace('buy,1,', 'buy,1000000000001,')}`, 'csv', 0)).toThrow('IMPORT_INVALID');
  });

  it('matches isolated partial exits in MT5 Deals without position IDs and exposes that limitation', () => {
    const content = fixture('mt5-deals.csv').split('\n').map(line => line.split(',').filter((_, index) => index !== 2).join(',')).join('\n');
    const result = parseStatement(content, 'csv', 0);
    expect(result.trades.map(trade => [trade.externalTicket, trade.pnlMinor, trade.externalPositionId])).toEqual([['9007199254740994', 930, null], ['9007199254740995', 3880, null]]);
    expect(result.trades.every(trade => trade.reviewReason?.includes('omits broker position IDs'))).toBe(true);
    expect(result.warnings.join(' ')).toContain('Only unambiguous single-entry cycles');
  });

  it('imports the common native MT5 Orders + Deals + open Positions report layout', () => {
    const result = parseStatement(fixture('mt5-native-history.html'), 'html', 120);
    expect(result.trades.map(trade => [trade.externalTicket, trade.symbol, trade.side, trade.pnlMinor])).toEqual([
      ['9002', 'EURUSD', 'buy', 930], ['9003', 'EURUSD', 'buy', 3880], ['9005', 'GOLD', 'sell', 9750],
    ]);
    expect(result.trades.every(trade => trade.externalPositionId === null && trade.ticketKind === 'deal')).toBe(true);
    expect(result.trades[0]).toMatchObject({ entryPrice: 1.1, exitPrice: 1.101, openedAt: '2024-03-01T08:00:00.000Z' });
  });

  it.each(['buy', 'sell'])('excludes the whole symbol if a second overlapping %s entry is present', side => {
    const history = [
      nativeRow('1', 'EURUSD', 'buy', 'in', '1', '09:00:00'), nativeRow('2', 'EURUSD', 'sell', 'out', '1', '10:00:00', '10'),
      nativeRow('3', 'EURUSD', 'buy', 'in', '1', '11:00:00'), nativeRow('4', 'EURUSD', side, 'in', '1', '12:00:00'),
      nativeRow('5', 'EURUSD', 'sell', 'out', '1', '13:00:00', '10'), ...goldPair,
    ];
    const result = parseStatement([nativeHeader, ...history].join('\n'), 'csv', 0);
    expect(result.trades.map(trade => trade.symbol)).toEqual(['GOLD']);
    expect(result.warnings.join(' ')).toContain('EURUSD: overlapping entries');
  });

  it('excludes orphan exits and does not retain later apparently matching cycles of the symbol', () => {
    const history = [nativeRow('1', 'EURUSD', 'sell', 'out', '1', '09:00:00', '10'), nativeRow('2', 'EURUSD', 'buy', 'in', '1', '10:00:00'), nativeRow('3', 'EURUSD', 'sell', 'out', '1', '11:00:00', '10')];
    const result = parseStatement([nativeHeader, ...history, ...goldPair].join('\n'), 'csv', 0);
    expect(result.trades.map(trade => trade.symbol)).toEqual(['GOLD']);
    expect(result.warnings.join(' ')).toContain('an exit has no opening history');
    expect(() => parseStatement([nativeHeader, ...history].join('\n'), 'csv', 0)).toThrow('IMPORT_EMPTY');
  });

  it.each(['in/out', 'out by'])('requires broker position IDs for native %s deals', direction => {
    const history = [nativeRow('1', 'EURUSD', 'buy', 'in', '1', '09:00:00'), nativeRow('2', 'EURUSD', 'sell', direction, '2', '10:00:00', '10')];
    const result = parseStatement([nativeHeader, ...history, ...goldPair].join('\n'), 'csv', 0);
    expect(result.trades.map(trade => trade.symbol)).toEqual(['GOLD']);
    expect(result.warnings.join(' ')).toContain('reversal or close-by');
  });

  it('flags missing cost columns for review', () => {
    const content = 'Ticket,Open Time,Type,Volume,Symbol,Open Price,Close Time,Close Price,Profit\n123,2024.01.01 10:00:00,buy,1,EURUSD,1.1,2024.01.01 12:00:00,1.2,100';
    const result = parseStatement(content, 'csv', 0);
    expect(result.trades[0]?.reviewReason).toContain('commission/swap');
    expect(result.warnings).toHaveLength(1);
  });

  it('uses an explicit net P&L column without adding commissions a second time', () => {
    const result = parseStatement(`${header},Net Profit\n${row},97`, 'csv', 0);
    expect(result.trades[0]?.pnlMinor).toBe(9700);
    expect(result.trades[0]?.reviewReason).toBeNull();
  });

  it.each(['', '   '])('rejects empty input %j', content => expect(() => parseStatement(content, 'csv', 0)).toThrow('IMPORT_EMPTY'));
  it('rejects unsupported layouts and a header with no closed trades', () => {
    expect(() => parseStatement('something,else\n1,2', 'csv', 0)).toThrow('IMPORT_INVALID');
    expect(() => parseStatement(header, 'csv', 0)).toThrow('IMPORT_EMPTY');
    expect(() => parseStatement(`${header}\n${row.replace('buy', 'balance')}`, 'csv', 0)).toThrow('IMPORT_EMPTY');
  });
});

describe('explicit statement timezone', () => {
  it('uses the provided server offset without relying on the computer timezone', () => {
    expect(statementTimestamp('2024.01.01 00:30:00', 120)).toBe('2023-12-31T22:30:00.000Z');
    expect(statementTimestamp('2024.01.01 00:30:00', -120)).toBe('2024-01-01T02:30:00.000Z');
    expect(statementTimestamp('2024-01-01T00:30:00Z', 120)).toBe('2024-01-01T00:30:00.000Z');
    expect(statementTimestamp('2024-01-01T00:30:00+05:00', 120)).toBe('2023-12-31T19:30:00.000Z');
  });
  it.each(['2024.02.30 00:00:00', '2024.01.01 24:00:00', '2024.01.01 12:60:00', '01/02/2024 12:00:00'])('rejects invalid or ambiguous timestamp %s', value => expect(() => statementTimestamp(value, 0)).toThrow('IMPORT_INVALID'));
  it('rejects missing or out of range offsets', () => {
    expect(() => parseStatement(`${header}\n${row}`, 'csv', undefined as unknown as number)).toThrow('IMPORT_INVALID');
    expect(() => statementTimestamp('2024.01.01 00:00:00', 900)).toThrow('IMPORT_INVALID');
  });
});
