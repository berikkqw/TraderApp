import { describe, expect, it } from 'vitest';
import type { NewsInput, NormalizedNewsInput } from '../../shared/journalCalendar.js';
import { newsDedupeKey, parseNewsCsv, validateNewsInput, validateNormalizedNewsInput } from './newsCsv.js';

const header = 'date,time,currency,impact,title';
const row = '2026-10-13,15:30,USD,high,CPI';
const input: NewsInput = { date: '2026-10-13', time: '15:30', utcOffsetMinutes: 300, currency: 'USD', impact: 'high', title: 'CPI' };
const normalized: NormalizedNewsInput = { scheduledAt: '2026-10-13T10:30:00.000Z', currency: 'USD', impact: 'high', title: 'CPI' };

describe('news validation and identity', () => {
  it('uses the explicit fixed UTC offset and normalizes text', () => {
    expect(validateNewsInput(input)).toEqual(normalized);
    expect(validateNewsInput({ ...input, utcOffsetMinutes: -210 })).toMatchObject({ scheduledAt: '2026-10-13T19:00:00.000Z' });
    expect(validateNewsInput({ ...input, date: '2024-02-29', time: '00:15', currency: ' eur ', impact: 'MEDIUM', title: '  Жаңалық\r\nCPI  ' }))
      .toMatchObject({ scheduledAt: '2024-02-28T19:15:00.000Z', currency: 'EUR', impact: 'medium', title: 'Жаңалық\nCPI' });
  });
  it('normalizes equivalent explicit timezone instants', () => {
    expect(validateNormalizedNewsInput({ ...normalized, scheduledAt: '2026-10-13T15:30:00+05:00' })).toEqual(normalized);
  });
  it.each([
    { date: '2026-02-29' }, { date: '2026-04-31' }, { date: '1899-12-31' }, { date: '2026-13-01' },
    { time: '24:00' }, { time: '12:60' }, { time: '1:30' }, { time: '12:30:00' }, { time: ' 12:30' },
    { utcOffsetMinutes: 841 }, { utcOffsetMinutes: -841 }, { utcOffsetMinutes: 1.5 }, { utcOffsetMinutes: NaN },
    { currency: 'US' }, { currency: 'EUR/USD' }, { currency: 'USD123' }, { currency: 'ABCDEFG' },
    { impact: 'extreme' }, { title: '' }, { title: '   ' }, { title: 'a'.repeat(501) }, { title: 'CPI\u0000' }, { title: '\u001bX' },
  ])('rejects invalid manual fields %j', changes => {
    expect(() => validateNewsInput({ ...input, ...changes })).toThrow('VALIDATION_ERROR');
  });
  it('rejects unknown fields and missing fields', () => {
    expect(() => validateNewsInput({ ...input, arbitrary: 'data' })).toThrow('VALIDATION_ERROR');
    const { date: _date, ...missing } = input;
    expect(() => validateNewsInput(missing)).toThrow('VALIDATION_ERROR');
    expect(() => validateNormalizedNewsInput({ ...normalized, arbitrary: 'data' })).toThrow('VALIDATION_ERROR');
  });
  it('rejects non-explicit normalized timestamps and offset-adjusted date overflows', () => {
    expect(() => validateNormalizedNewsInput({ ...normalized, scheduledAt: '2026-10-13T10:30:00' })).toThrow('VALIDATION_ERROR');
    expect(() => validateNewsInput({ ...input, date: '1900-01-01', time: '00:00', utcOffsetMinutes: 840 })).toThrow('VALIDATION_ERROR');
    expect(() => validateNewsInput({ ...input, date: '9999-12-31', time: '23:59', utcOffsetMinutes: -840 })).toThrow('VALIDATION_ERROR');
  });
  it('deduplicates canonically equivalent instants, case, whitespace and Unicode accents', () => {
    const a = { ...normalized, title: 'ÉCONOMIC   CPI' };
    const b = { ...normalized, scheduledAt: '2026-10-13T15:30:00+05:00', currency: 'usd', title: 'e\u0301conomic\nCPI' };
    expect(newsDedupeKey(a)).toBe(newsDedupeKey(b));
    expect(newsDedupeKey(a)).not.toBe(newsDedupeKey({ ...a, impact: 'low' }));
    expect(newsDedupeKey(a)).not.toBe(newsDedupeKey({ ...a, currency: 'EUR' }));
    expect(newsDedupeKey(a)).not.toBe(newsDedupeKey({ ...a, scheduledAt: '2026-10-13T10:31:00Z' }));
  });
  it('treats HTML, spreadsheet formulas and SQL-looking text as inert titles', () => {
    for (const title of ['=WEBSERVICE("https://example.invalid")', '<script>alert(1)</script>', "'; DROP TABLE news_events; --"]) {
      expect(validateNewsInput({ ...input, title }).title).toBe(title);
    }
  });
});

describe('parseNewsCsv', () => {
  it('imports strict columns with BOM, CRLF and a trailing newline', () => {
    expect(parseNewsCsv(`\uFEFF${header}\r\n${row}\r\n`, 300)).toEqual([normalized]);
  });
  it('supports reordered headers, case normalization and currency extensions', () => {
    expect(parseNewsCsv('TITLE,CURRENCY,IMPACT,TIME,DATE\nGDP,usdt,LOW,12:00,2026-10-13', 0)).toEqual([
      { scheduledAt: '2026-10-13T12:00:00.000Z', currency: 'USDT', impact: 'low', title: 'GDP' },
    ]);
  });
  it('parses embedded commas, newlines and escaped double quotes in quoted cells', () => {
    expect(parseNewsCsv(`${header}\n2026-10-13,15:30,USD,high,"CPI, ""core""\r\nrelease"`, 300)[0]!.title).toBe('CPI, "core"\nrelease');
  });
  it('allows actual empty lines while rejecting an empty quoted record', () => {
    expect(parseNewsCsv(`\n${header}\n\n${row}\n\n`, 300)).toEqual([normalized]);
    expect(() => parseNewsCsv(`${header}\n""\n${row}`, 300)).toThrow('CSV_INVALID');
  });
  it('retains repeated rows so the transactional repository can report duplicates', () => {
    const parsed = parseNewsCsv(`${header}\n${row}\n${row.replace('CPI', 'cpi')}`, 300);
    expect(parsed).toHaveLength(2);
    expect(newsDedupeKey(parsed[0]!)).toBe(newsDedupeKey(parsed[1]!));
  });
  it.each([
    '', header, 'date,time,currency,impact\n2026-10-13,15:30,USD,high',
    `date,time,currency,impact,title,title\n${row},extra`, `date,time,currency,impact,other\n${row}`,
    `date,time,currency,title,title\n${row}`, `date;time;currency;impact;title\n${row}`,
    `${header}\n2026-10-13,15:30,USD,high`, `${header}\n${row},extra`,
    `${header}\n2026-10-13,15:30,USD,high,"unterminated`,
    `${header}\n2026-10-13,15:30,USD,high,bare"quote`,
    `${header}\n2026-10-13,15:30,USD,high,"closed"garbage`,
    `${header}\n2026-10-13,15:30,USD,high, "whitespace before quote"`,
    `${header}\n${row.replace('15:30', '25:00')}`, `${header}\n${row.replace('2026-10-13', '2026-02-30')}`,
    `${header}\n${row.replace('CPI', 'CPI\u0000')}`, `${header}\n${row}\n,,,,`,
  ])('rejects malformed CSV atomically %#', csv => {
    expect(() => parseNewsCsv(csv, 300)).toThrow('CSV_INVALID');
  });
  it('validates every row before returning any event', () => {
    expect(() => parseNewsCsv(`${header}\n${row}\n${row.replace('high', 'invalid')}`, 300)).toThrow('CSV_INVALID');
  });
  it('accepts 1,000 input rows and rejects 1,001 even when all repeat', () => {
    expect(parseNewsCsv(`${header}\n${Array(1000).fill(row).join('\n')}`, 300)).toHaveLength(1000);
    expect(() => parseNewsCsv(`${header}\n${Array(1001).fill(row).join('\n')}`, 300)).toThrow('CSV_TOO_LARGE');
  });
  it('enforces UTF-8 bytes, not just JavaScript character length', () => {
    expect(() => parseNewsCsv('x'.repeat(1_048_577), 0)).toThrow('CSV_TOO_LARGE');
    expect(() => parseNewsCsv('Ж'.repeat(524_289), 0)).toThrow('CSV_TOO_LARGE');
  });
  it('rejects a non-integer timezone instead of guessing the computer timezone', () => {
    expect(() => parseNewsCsv(`${header}\n${row}`, 1.5)).toThrow('VALIDATION_ERROR');
  });
  it('leaves formula text and HTML inert', () => {
    expect(parseNewsCsv(`${header}\n2026-10-13,15:30,USD,high,=1+1\n2026-10-13,15:30,EUR,low,<img src=x>`, 0).map(event => event.title))
      .toEqual(['=1+1', '<img src=x>']);
  });
});
