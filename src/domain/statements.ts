import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import type { ImportedTrade, MappingResult, Mt5Deal } from '../../shared/mt5.js';
import { exactTicket, mapMt5Deals, moneyToMinor } from './mt5.js';

type Node = DefaultTreeAdapterTypes.Node;
type Row = string[];
type Columns = { kind: 'deal' | 'position' | 'order'; ticket: number; position: number; order: number; symbol: number; side: number; direction: number; volume: number; entryPrice: number; exitPrice: number; opened: number; closed: number; profit: number; net: number; commission: number; swap: number; fee: number; taxes: number };

function normalize(value: string): string { return value.toLowerCase().replace(/ё/g, 'е').replace(/[\s_./:()-]+/g, '').trim(); }
function nodeText(node: Node): string {
  if ('tagName' in node && ['script', 'style', 'template', 'noscript'].includes(node.tagName)) return '';
  if (node.nodeName === '#text') return (node as DefaultTreeAdapterTypes.TextNode).value;
  return 'childNodes' in node ? node.childNodes.map(nodeText).join(' ') : '';
}

function htmlRows(content: string): Row[] {
  // parse5 builds an inert tree. It never evaluates scripts, loads URLs, or opens a browser.
  const document = parse(content);
  const rows: Row[] = [];
  function walk(node: Node) {
    if ('tagName' in node && ['script', 'style', 'template', 'noscript'].includes(node.tagName)) return;
    if ('tagName' in node && node.tagName === 'tr') {
      const cells = node.childNodes.filter((child): child is DefaultTreeAdapterTypes.Element => 'tagName' in child && (child.tagName === 'td' || child.tagName === 'th'));
      if (cells.length) rows.push(cells.map(cell => nodeText(cell).replace(/[\s\u00a0\u202f]+/g, ' ').trim()));
      return;
    }
    if ('childNodes' in node) node.childNodes.forEach(walk);
  }
  walk(document);
  return rows;
}

function csvRows(content: string, delimiter: string): Row[] {
  const rows: Row[] = [];
  let row: Row = [];
  let cell = '';
  let quoted = false;
  let closedQuote = false;
  for (let index = 0; index < content.length; index++) {
    const character = content[index]!;
    if (quoted) {
      if (character === '"') {
        if (content[index + 1] === '"') { cell += '"'; index++; }
        else { quoted = false; closedQuote = true; }
      } else cell += character;
      continue;
    }
    if (character === '"') {
      if (cell.trim() || closedQuote) throw new Error('IMPORT_INVALID');
      cell = ''; quoted = true; continue;
    }
    if (character === delimiter || character === '\n' || character === '\r') {
      row.push(cell.trim()); cell = ''; closedQuote = false;
      if (character !== delimiter) {
        if (row.some(value => value !== '')) rows.push(row);
        row = [];
        if (character === '\r' && content[index + 1] === '\n') index++;
      }
      continue;
    }
    if (closedQuote && character.trim()) throw new Error('IMPORT_INVALID');
    cell += character;
  }
  if (quoted) throw new Error('IMPORT_INVALID');
  row.push(cell.trim());
  if (row.some(value => value !== '')) rows.push(row);
  return rows;
}

function columns(row: Row): Columns | null {
  const keys = row.map(normalize);
  const find = (...names: string[]) => keys.findIndex(key => names.includes(key));
  const occurrences = (...names: string[]) => keys.flatMap((key, index) => names.includes(key) ? [index] : []);
  const deal = find('deal', 'dealticket', 'сделка');
  const position = find('position', 'positionid', 'positionticket', 'позиция', 'идентификаторпозиции');
  const order = find('order', 'orderticket', 'ордер');
  const ticket = deal >= 0 ? deal : position >= 0 ? position : find('ticket', 'тикет', 'билет', 'externalTicket'.toLowerCase()) >= 0 ? find('ticket', 'тикет', 'билет', 'externalticket') : order;
  const times = occurrences('time', 'время');
  const prices = occurrences('price', 'цена');
  const explicitOpen = find('opentime', 'openedat', 'entrytime', 'времяоткрытия', 'открыт');
  const explicitClose = find('closetime', 'closedat', 'exittime', 'времязакрытия', 'закрыт');
  const explicitEntry = find('openprice', 'entryprice', 'ценаоткрытия');
  const explicitExit = find('closeprice', 'exitprice', 'ценазакрытия');
  const result: Columns = {
    kind: deal >= 0 ? 'deal' : position >= 0 ? 'position' : 'order', ticket, position, order,
    symbol: find('symbol', 'item', 'instrument', 'символ', 'инструмент'), side: find('type', 'side', 'тип'),
    direction: find('direction', 'entry', 'направление', 'вход'), volume: find('volume', 'size', 'lots', 'lot', 'объем', 'лот'),
    opened: explicitOpen >= 0 ? explicitOpen : times[0] ?? -1,
    closed: explicitClose >= 0 ? explicitClose : times[1] ?? -1,
    entryPrice: explicitEntry >= 0 ? explicitEntry : prices[0] ?? -1,
    exitPrice: explicitExit >= 0 ? explicitExit : prices[1] ?? -1,
    profit: find('profit', 'прибыль'), net: find('netprofit', 'netpnl', 'pnl', 'чистаяприбыль'),
    commission: find('commission', 'комиссия'), swap: find('swap', 'своп'), fee: find('fee', 'fees', 'сбор', 'сборы'), taxes: find('taxes', 'tax', 'налоги', 'налог'),
  };
  if ([result.ticket, result.symbol, result.side, result.volume, result.opened, result.entryPrice].some(index => index < 0)) return null;
  if (result.kind === 'deal') return result.direction >= 0 && result.profit >= 0 ? result : null;
  return result.closed >= 0 && result.exitPrice >= 0 && (result.profit >= 0 || result.net >= 0) ? result : null;
}

function numeric(value: string): number {
  let normalized = value.trim().replace(/[\u00a0\u202f]/g, ' ');
  if (/\s/.test(normalized)) {
    if (!/^[+-]?\d{1,3}(?: \d{3})+(?:[.,]\d+)?$/.test(normalized)) throw new Error('IMPORT_INVALID');
    normalized = normalized.replace(/ /g, '');
  }
  if (normalized.includes(',') && normalized.includes('.')) {
    if (/^[+-]?\d{1,3}(?:,\d{3})+\.\d+$/.test(normalized)) normalized = normalized.replace(/,/g, '');
    else if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(normalized)) normalized = normalized.replace(/\./g, '').replace(',', '.');
    else throw new Error('IMPORT_INVALID');
  } else normalized = normalized.replace(',', '.');
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(normalized)) throw new Error('IMPORT_INVALID');
  const valueNumber = Number(normalized);
  if (!Number.isFinite(valueNumber) || Math.abs(valueNumber) > 1e12) throw new Error('IMPORT_INVALID');
  return valueNumber;
}

/** An explicit server offset is required for MetaTrader's zone-less timestamps. */
export function statementTimestamp(value: string, utcOffsetMinutes: number): string {
  if (!Number.isInteger(utcOffsetMinutes) || Math.abs(utcOffsetMinutes) > 14 * 60) throw new Error('IMPORT_INVALID');
  const match = /^(\d{4})[.-](\d{2})[.-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?$/.exec(value.trim());
  if (!match) throw new Error('IMPORT_INVALID');
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const hour = Number(match[4]), minute = Number(match[5]), second = Number(match[6] ?? 0), ms = Number((match[7] ?? '').padEnd(3, '0'));
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate() || hour > 23 || minute > 59 || second > 59) throw new Error('IMPORT_INVALID');
  let offset = utcOffsetMinutes;
  if (match[8] === 'Z') offset = 0;
  else if (match[8]) {
    const hours = Number(match[8].slice(1, 3)), minutes = Number(match[8].slice(4));
    if (hours > 14 || minutes > 59 || (hours === 14 && minutes !== 0)) throw new Error('IMPORT_INVALID');
    offset = (hours * 60 + minutes) * (match[8][0] === '-' ? -1 : 1);
  }
  return new Date(Date.UTC(year, month - 1, day, hour, minute, second, ms) - offset * 60_000).toISOString();
}

function tradeSide(value: string): 'buy' | 'sell' | null {
  const side = normalize(value);
  if (['buy', 'покупка', 'купить'].includes(side)) return 'buy';
  if (['sell', 'продажа', 'продать'].includes(side)) return 'sell';
  return null;
}

function readMetadata(rows: Row[]): Pick<MappingResult, 'sourceAccount' | 'sourceCurrency'> {
  const metadata: Pick<MappingResult, 'sourceAccount' | 'sourceCurrency'> = {};
  for (const row of rows) {
    const joined = row.join(' ').replace(/ё/gi, 'е');
    const account = /(?:^|\s)(?:account|счет)\s*:\s*(\d{1,20})(?=\s|$|\()/i.exec(joined);
    const currency = /(?:^|\s)(?:currency|валюта)\s*:\s*([A-Z]{3,5})(?=\s|$|\()/i.exec(joined)
      ?? /(?:^|\s)(?:account|счет)\s*:\s*\d{1,20}\s*\(\s*([A-Z]{3,5})(?=\s|,|\))/i.exec(joined);
    if (account) {
      const login = exactTicket(account[1]);
      if (metadata.sourceAccount && metadata.sourceAccount !== login) throw new Error('IMPORT_INVALID');
      metadata.sourceAccount = login;
    }
    if (currency) {
      const code = currency[1]!.toUpperCase();
      if (metadata.sourceCurrency && metadata.sourceCurrency !== code) throw new Error('IMPORT_INVALID');
      metadata.sourceCurrency = code;
    }
  }
  return metadata;
}

/** Native MT5 reports omit position IDs. Only isolated, single-entry cycles can
 * be matched without choosing between hedged positions or guessing an entry. */
function mapStatementDeals(deals: readonly Mt5Deal[]): MappingResult {
  const unique = new Map<string, Mt5Deal>();
  for (const deal of deals) {
    const previous = unique.get(deal.ticket);
    if (previous && JSON.stringify(previous) !== JSON.stringify(deal)) throw new Error('IMPORT_TICKET_CONFLICT');
    unique.set(deal.ticket, deal);
  }
  const groups = new Map<string, Mt5Deal[]>();
  for (const deal of unique.values()) {
    const group = groups.get(deal.symbol) ?? [];
    group.push(deal); groups.set(deal.symbol, group);
  }
  const trades: ImportedTrade[] = [];
  const warnings: string[] = [];
  for (const [symbol, group] of groups) {
    if (group.every(deal => deal.position_id !== '0')) {
      const mapped = mapMt5Deals(group);
      trades.push(...mapped.trades); warnings.push(...mapped.warnings);
      continue;
    }
    let reason: string | null = group.some(deal => deal.position_id !== '0') ? 'position IDs are present for only part of the symbol history' : null;
    let opened: { id: string; type: number; volume: bigint } | null = null;
    const contextual: Mt5Deal[] = [];
    group.sort((a, b) => a.time_msc - b.time_msc || (BigInt(a.ticket) < BigInt(b.ticket) ? -1 : 1));
    for (const deal of group) {
      if (reason) break;
      // Exact eight-decimal lot arithmetic handles 0.3 - 0.1 - 0.2 as flat.
      const fixed = deal.volume.toFixed(8);
      if (Number(fixed) !== deal.volume) throw new Error('IMPORT_INVALID');
      const volume = BigInt(fixed.replace('.', ''));
      if (deal.entry === 0) {
        if (opened) { reason = 'overlapping entries cannot be assigned to positions'; break; }
        opened = { id: deal.ticket, type: deal.type, volume };
        contextual.push({ ...deal, position_id: opened.id });
      } else if (deal.entry === 1) {
        if (!opened) { reason = 'an exit has no opening history'; break; }
        if (opened.type === deal.type || volume > opened.volume) { reason = 'exit direction or volume does not match the single opening'; break; }
        contextual.push({ ...deal, position_id: opened.id });
        opened.volume -= volume;
        if (opened.volume === 0n) opened = null;
      } else { reason = 'reversal or close-by deals require broker position IDs'; break; }
    }
    if (reason) {
      warnings.push(`${symbol}: ${reason}; all deals for this symbol were excluded. Use full position IDs or a closed-position report.`);
      continue;
    }
    const mapped = mapMt5Deals(contextual);
    trades.push(...mapped.trades.map(trade => ({
      ...trade, externalPositionId: null,
      reviewReason: 'The report omits broker position IDs. Matched a single opening with its exits while no other position in this symbol was open; verify the complete history.',
    })));
    warnings.push(...mapped.warnings);
  }
  return { trades, warnings };
}

export function parseStatement(content: string, format: 'html' | 'csv', utcOffsetMinutes: number): MappingResult {
  if (typeof content !== 'string' || !content.trim()) throw new Error('IMPORT_EMPTY');
  if (content.length > 20_000_000) throw new Error('IMPORT_TOO_LARGE');
  if (!Number.isInteger(utcOffsetMinutes) || Math.abs(utcOffsetMinutes) > 840) throw new Error('IMPORT_INVALID');
  let rows: Row[];
  if (format === 'html') rows = htmlRows(content);
  else if (format === 'csv') {
    const candidates = [',', ';', '\t'].flatMap(delimiter => {
      try { const candidate = csvRows(content.replace(/^\uFEFF/, ''), delimiter); return candidate.some(row => columns(row)) ? [candidate] : []; }
      catch { return []; }
    });
    if (candidates.length !== 1) throw new Error('IMPORT_INVALID');
    rows = candidates[0]!;
  } else throw new Error('IMPORT_INVALID');
  const metadata = readMetadata(rows);
  const aggregated: ImportedTrade[] = [];
  const rawDeals: Mt5Deal[] = [];
  const warnings: string[] = [];
  let active: Columns | null = null;
  let foundHeader = false;
  let foundPositions = false;
  const seen = new Map<string, ImportedTrade>();
  for (const row of rows) {
    const detected = columns(row);
    if (detected) { active = detected; foundHeader = true; if (active.kind === 'position') foundPositions = true; continue; }
    const heading = normalize(row.join(' '));
    const headerKeys = row.map(normalize);
    const unsupportedTableHeader = headerKeys.some(key => ['symbol', 'item', 'символ', 'инструмент'].includes(key))
      && headerKeys.some(key => ['type', 'тип'].includes(key)) && headerKeys.some(key => ['volume', 'size', 'объем'].includes(key));
    if (unsupportedTableHeader || ['opentrades', 'openpositions', 'positions', 'deals', 'orders', 'workingorders', 'открытыесделки', 'открытыепозиции', 'позиции', 'сделки', 'ордера', 'отложенныеордера', 'summary', 'summaryreport', 'итоги'].includes(heading)) {
      active = null;
      continue;
    }
    if (!active) continue;
    // Section headings, totals, deposits and pending orders are not closed trades.
    const side = tradeSide(row[active.side] ?? '');
    if (!side) continue;
    const cell = (index: number) => index < 0 ? '' : (row[index] ?? '').trim();
    const optionalMoney = (index: number) => index < 0 || !cell(index) ? 0 : numeric(cell(index));
    try {
      const ticket = exactTicket(cell(active.ticket));
      const symbol = cell(active.symbol);
      if (!symbol || symbol.length > 100) throw new Error('IMPORT_INVALID');
      const volume = numeric(cell(active.volume));
      const entryPrice = numeric(cell(active.entryPrice));
      if (volume <= 0 || entryPrice <= 0) throw new Error('IMPORT_INVALID');
      const openedAt = statementTimestamp(cell(active.opened), utcOffsetMinutes);
      if (Date.parse(openedAt) > Date.now() + 60_000) throw new Error('IMPORT_INVALID');
      const commission = optionalMoney(active.commission), swap = optionalMoney(active.swap), fee = optionalMoney(active.fee), taxes = optionalMoney(active.taxes);
      if (active.kind === 'deal') {
        const direction = normalize(cell(active.direction));
        const entry = ['in', 'вход', '0'].includes(direction) ? 0 : ['out', 'выход', '1'].includes(direction) ? 1 : ['inout', 'входвыход', '2'].includes(direction) ? 2 : ['outby', 'закрытиепо', 'выходпо', '3'].includes(direction) ? 3 : -1;
        if (entry < 0) throw new Error('IMPORT_INVALID');
        const at = new Date(openedAt).getTime();
        rawDeals.push({ ticket, position_id: active.position < 0 || !cell(active.position) ? '0' : exactTicket(cell(active.position)), order: active.order < 0 ? '0' : exactTicket(cell(active.order), true), time: Math.floor(at / 1000), time_msc: at, type: side === 'buy' ? 0 : 1, entry, volume, price: entryPrice, commission, swap, fee: fee + taxes, profit: numeric(cell(active.profit)), symbol, comment: '' });
        continue;
      }
      if (!cell(active.closed)) { warnings.push(`Trade ${ticket}: no closing time; open trade was excluded.`); continue; }
      const closedAt = statementTimestamp(cell(active.closed), utcOffsetMinutes);
      const exitPrice = numeric(cell(active.exitPrice));
      if (exitPrice <= 0 || closedAt < openedAt || Date.parse(closedAt) > Date.now() + 60_000) throw new Error('IMPORT_INVALID');
      const missingCosts = active.net < 0 && (active.commission < 0 || active.swap < 0);
      const reviewReason = missingCosts ? 'The report has no complete commission/swap columns; verify that the result includes all costs.' : null;
      const net = active.net >= 0 ? numeric(cell(active.net)) : numeric(cell(active.profit)) + commission + swap + fee + taxes;
      const trade: ImportedTrade = { externalTicket: ticket, externalPositionId: active.kind === 'position' ? ticket : null, ticketKind: active.kind, symbol, side, volume, entryPrice, exitPrice, openedAt, closedAt, pnlMinor: moneyToMinor(net), reviewReason };
      if (Math.abs(trade.pnlMinor) > 1_000_000_000_000) throw new Error('IMPORT_INVALID');
      const key = `${trade.ticketKind}:${ticket}`;
      const previous = seen.get(key);
      if (previous && JSON.stringify(previous) !== JSON.stringify(trade)) throw new Error('IMPORT_TICKET_CONFLICT');
      if (!previous) { seen.set(key, trade); aggregated.push(trade); }
    } catch (error) {
      // A malformed trade row invalidates the preview; never silently drop P&L.
      if (error instanceof Error && error.message === 'IMPORT_TICKET_CONFLICT') throw error;
      // eslint-disable-next-line preserve-caught-error -- Statement contents and raw diagnostics remain private; IPC exposes stable error codes.
      throw new Error('IMPORT_INVALID');
    }
  }
  if (!foundHeader) throw new Error('IMPORT_INVALID');
  let trades: ImportedTrade[];
  if (foundPositions) {
    trades = aggregated.filter(trade => trade.ticketKind === 'position');
  } else if (rawDeals.length) {
    const mapped = mapStatementDeals(rawDeals);
    trades = mapped.trades; warnings.push(...mapped.warnings);
  } else trades = aggregated;
  if (!trades.length) throw new Error('IMPORT_EMPTY');
  if (trades.some(trade => trade.reviewReason?.includes('costs'))) warnings.push('Some trades need review because their statement does not include all cost columns.');
  if (trades.some(trade => trade.reviewReason?.includes('omits broker position IDs'))) warnings.push('The report omits broker position IDs. Only unambiguous single-entry cycles were matched; review these trades before importing.');
  trades.sort((a, b) => a.closedAt < b.closedAt ? -1 : a.closedAt > b.closedAt ? 1 : BigInt(a.externalTicket) < BigInt(b.externalTicket) ? -1 : 1);
  return { trades, warnings, ...metadata };
}
