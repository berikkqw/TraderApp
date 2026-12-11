import type { NewsImpact, NormalizedNewsInput } from '../../shared/journalCalendar.js';
import { validateCalendarDate } from './calendar.js';
import { parseTradeTimestamp, validateUtcOffset } from './tradeSessions.js';

const MAX_CSV_BYTES = 1_048_576;
const MAX_CSV_ROWS = 1_000;
const COLUMNS = ['date', 'time', 'currency', 'impact', 'title'] as const;

function exactRecord(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('VALIDATION_ERROR');
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key))) throw new Error('VALIDATION_ERROR');
  return row;
}

function newsText(value: unknown): Pick<NormalizedNewsInput, 'currency' | 'impact' | 'title'> {
  const row = value as Record<string, unknown>;
  if (typeof row.currency !== 'string' || typeof row.impact !== 'string' || typeof row.title !== 'string') throw new Error('VALIDATION_ERROR');
  const currency = row.currency.trim().toUpperCase();
  const impact = row.impact.trim().toLowerCase() as NewsImpact;
  const title = row.title.trim().normalize('NFC').replace(/\r\n?/g, '\n');
  if (!/^[A-Z]{3,6}$/.test(currency) || !['low', 'medium', 'high'].includes(impact)
    // eslint-disable-next-line no-control-regex -- Imported titles reject control characters except tabs and line breaks.
    || !title || title.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(title)) throw new Error('VALIDATION_ERROR');
  return { currency, impact, title };
}

function timestamp(value: unknown): string {
  const canonical = new Date(parseTradeTimestamp(value)).toISOString();
  validateCalendarDate(canonical.slice(0, 10));
  return canonical;
}

/** Normalize a manually entered wall-clock time using its explicit fixed UTC offset. */
export function validateNewsInput(value: unknown): NormalizedNewsInput {
  const row = exactRecord(value, ['date', 'time', 'utcOffsetMinutes', 'currency', 'impact', 'title']);
  const date = validateCalendarDate(row.date);
  if (typeof row.time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.time)) throw new Error('VALIDATION_ERROR');
  const offset = validateUtcOffset(row.utcOffsetMinutes);
  const local = parseTradeTimestamp(`${date}T${row.time}:00.000Z`);
  const scheduledAt = timestamp(new Date(local - offset * 60_000).toISOString());
  return { scheduledAt, ...newsText(row) };
}

export function validateNormalizedNewsInput(value: unknown): NormalizedNewsInput {
  const row = exactRecord(value, ['scheduledAt', 'currency', 'impact', 'title']);
  return { scheduledAt: timestamp(row.scheduledAt), ...newsText(row) };
}

/** A structured key avoids separator collisions and makes repeated imports idempotent. */
export function newsDedupeKey(value: NormalizedNewsInput): string {
  const normalized = validateNormalizedNewsInput(value);
  return JSON.stringify([normalized.scheduledAt, normalized.currency, normalized.impact,
    normalized.title.toLowerCase().replace(/\s+/g, ' ').trim()]);
}

/** RFC 4180-style cells; a quote is only legal at a cell boundary or escaped inside a quoted cell. */
function parseRows(content: string): string[][] {
  const rows: string[][] = [];
  let cells: string[] = [], cell = '', quoted = false, closedQuote = false, started = false;
  function finishCell() { cells.push(cell); cell = ''; closedQuote = false; started = false; }
  function finishRow() {
    const blank = !started && !closedQuote && !cell && !cells.length;
    finishCell();
    // Blank physical lines are accepted, but incomplete non-empty rows remain errors.
    if (!blank) rows.push(cells);
    cells = [];
    if (rows.length > MAX_CSV_ROWS + 1) throw new Error('CSV_TOO_LARGE');
  }
  for (let index = 0; index < content.length; index++) {
    const character = content[index]!;
    if (quoted) {
      if (character === '"') {
        if (content[index + 1] === '"') { cell += '"'; index++; }
        else { quoted = false; closedQuote = true; }
      } else cell += character;
      continue;
    }
    if (character === ',') { finishCell(); continue; }
    if (character === '\n' || character === '\r') {
      finishRow();
      if (character === '\r' && content[index + 1] === '\n') index++;
      continue;
    }
    if (closedQuote) throw new Error('CSV_INVALID');
    if (character === '"') {
      if (started) throw new Error('CSV_INVALID');
      quoted = true; started = true;
    } else { cell += character; started = true; }
  }
  if (quoted) throw new Error('CSV_INVALID');
  if (started || closedQuote || cells.length > 0) finishRow();
  return rows;
}

/** All rows validate before return. Duplicate rows remain so the repository can report skipped counts. */
export function parseNewsCsv(content: string, utcOffsetMinutes: number): NormalizedNewsInput[] {
  if (typeof content !== 'string') throw new Error('CSV_INVALID');
  // TextEncoder is available in both the renderer and Node; no filesystem or Electron dependency.
  if (content.length > MAX_CSV_BYTES || new TextEncoder().encode(content).byteLength > MAX_CSV_BYTES) throw new Error('CSV_TOO_LARGE');
  if (content.includes('\u0000')) throw new Error('CSV_INVALID');
  const offset = validateUtcOffset(utcOffsetMinutes);
  const rows = parseRows(content.replace(/^\uFEFF/, ''));
  const header = rows.shift()?.map(cell => cell.trim().toLowerCase());
  if (!header || header.length !== COLUMNS.length || new Set(header).size !== COLUMNS.length
    || COLUMNS.some(column => !header.includes(column)) || !rows.length) throw new Error('CSV_INVALID');
  return rows.map(cells => {
    if (cells.length !== COLUMNS.length) throw new Error('CSV_INVALID');
    const row = Object.fromEntries(header.map((column, index) => [column, cells[index]!.trim()]));
    try { return validateNewsInput({ ...row, utcOffsetMinutes: offset }); }
    catch { throw new Error('CSV_INVALID'); }
  });
}
