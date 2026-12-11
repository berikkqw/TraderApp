import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { readNewsCsvFile } from './news-file.js';
let directory: string;
beforeEach(() => { directory = mkdtempSync(path.join(tmpdir(), 'traderapp-news-file-')); });
afterEach(() => {
  if (path.dirname(directory) !== path.resolve(tmpdir()) || !path.basename(directory).startsWith('traderapp-news-file-')) throw new Error('Unsafe cleanup');
  rmSync(directory, { recursive: true, force: true });
});
it('reads UTF-8 Cyrillic CSV with BOM without changing multiline content', () => {
  const csv = 'date,time,currency,impact,title\r\n2026-10-13,15:30,USD,high,"Ставка\nОбзор"\r\n';
  const file = path.join(directory, 'events.CSV'); writeFileSync(file, `\uFEFF${csv}`);
  expect(readNewsCsvFile(file)).toBe(csv);
});
it('rejects malformed encoding and wrong extensions without exposing local paths', () => {
  const file = path.join(directory, 'bad.csv'); writeFileSync(file, Buffer.from([0xff, 0xff]));
  expect(() => readNewsCsvFile(file)).toThrow(/^CSV_INVALID$/);
  expect(() => readNewsCsvFile(path.join(directory, 'secret.html'))).toThrow(/^CSV_INVALID$/);
  expect(() => readNewsCsvFile(path.join(directory, 'missing.csv'))).toThrow(/^CSV_INVALID$/);
});
it('enforces the 1 MiB cap before parsing', () => {
  const file = path.join(directory, 'large.csv'); writeFileSync(file, Buffer.alloc(1_048_577, 65));
  expect(() => readNewsCsvFile(file)).toThrow(/^CSV_TOO_LARGE$/);
});
