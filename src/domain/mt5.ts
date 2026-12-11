import type { ImportedTrade, MappingResult, Mt5Deal } from '../../shared/mt5.js';

const scale = 100_000_000n;
const centsScale = 1_000_000n;
const maxTicket = 18_446_744_073_709_551_615n;

export function exactTicket(value: unknown, allowZero = false): string {
  // Numeric tickets may already have been rounded by JSON/Excel. Require text.
  if (typeof value !== 'string' || !/^\d{1,20}$/.test(value)) throw new Error('INVALID_TICKET');
  const ticket = BigInt(value);
  if (ticket > maxTicket || ticket < (allowZero ? 0n : 1n)) throw new Error('INVALID_TICKET');
  return ticket.toString();
}

function roundedDivide(value: bigint, divisor: bigint): bigint {
  const sign = value < 0n ? -1n : 1n;
  const absolute = value < 0n ? -value : value;
  return sign * ((absolute + divisor / 2n) / divisor);
}

/** Decimal fixed precision avoids allocating the same opening commission twice. */
function atoms(value: number, exact = false): bigint {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e12) throw new Error('INVALID_DEAL_AMOUNT');
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value));
  if (!match) throw new Error('INVALID_DEAL_AMOUNT');
  const digits = BigInt(match[2]! + (match[3] ?? ''));
  const power = 8 + Number(match[4] ?? 0) - (match[3]?.length ?? 0);
  let absolute: bigint;
  if (power >= 0) absolute = digits * 10n ** BigInt(power);
  else {
    const divisor = 10n ** BigInt(-power);
    if (exact && digits % divisor !== 0n) throw new Error('UNSUPPORTED_VOLUME_PRECISION');
    absolute = roundedDivide(digits, divisor);
  }
  return match[1] === '-' ? -absolute : absolute;
}

export function moneyToMinor(value: number): number {
  return minorFromAtoms(atoms(value));
}

function minorFromAtoms(value: bigint): number {
  const minor = roundedDivide(value, centsScale);
  if (minor > BigInt(Number.MAX_SAFE_INTEGER) || minor < BigInt(Number.MIN_SAFE_INTEGER)) throw new Error('BALANCE_OVERFLOW');
  return Number(minor);
}

function dealTime(deal: Mt5Deal): number {
  const value = deal.time_msc || deal.time * 1000;
  if (!Number.isSafeInteger(value) || value < 0 || value > Date.now() + 60_000 || !Number.isFinite(new Date(value).getTime())) throw new Error('INVALID_DEAL_TIME');
  return value;
}

interface Position {
  symbol: string;
  side: 'buy' | 'sell';
  volume: bigint;
  entryPrice: number;
  openedAt: number;
  entryCosts: bigint;
}

/**
 * MT5 entry enums: IN=0, OUT=1, INOUT=2, OUT_BY=3. Output is one row per exit
 * deal. Always provide complete position history, including already imported exits.
 * Official semantics: https://www.mql5.com/en/docs/constants/tradingconstants/dealproperties
 */
export function mapMt5Deals(deals: readonly Mt5Deal[], existingTickets: readonly string[] = []): MappingResult {
  if (!Array.isArray(deals)) throw new Error('INVALID_DEALS');
  const existing = new Set(existingTickets.map(ticket => exactTicket(ticket)));
  const unique = new Map<string, Mt5Deal>();
  const warnings: string[] = [];
  for (const raw of deals) {
    if (!raw || typeof raw !== 'object') throw new Error('INVALID_DEAL');
    const ticket = exactTicket(raw.ticket);
    const deal = { ...raw, ticket, order: exactTicket(raw.order, true), position_id: exactTicket(raw.position_id, raw.type !== 0 && raw.type !== 1) };
    const previous = unique.get(ticket);
    if (previous) {
      const keys: (keyof Mt5Deal)[] = ['ticket', 'order', 'position_id', 'time', 'time_msc', 'type', 'entry', 'volume', 'price', 'commission', 'swap', 'profit', 'fee', 'symbol', 'comment', 'sl', 'tp'];
      if (keys.some(key => previous[key] !== deal[key])) throw new Error(`CONFLICTING_DEAL:${ticket}`);
      continue;
    }
    unique.set(ticket, deal);
  }
  const sorted = [...unique.values()].sort((a, b) => dealTime(a) - dealTime(b) || (BigInt(a.ticket) < BigInt(b.ticket) ? -1 : 1));
  const positions = new Map<string, Position>();
  const invalidPositions = new Set<string>();
  // Cumulative rounding keeps split closes from creating or losing a cent.
  const realized = new Map<string, { atoms: bigint; minor: number }>();
  const trades: ImportedTrade[] = [];
  function skip(deal: Mt5Deal, reason: string) {
    invalidPositions.add(deal.position_id);
    warnings.push(`Deal ${deal.ticket}: ${reason}; this and later deals for this position were skipped.`);
  }
  for (const deal of sorted) {
    if (!Number.isInteger(deal.type) || deal.type < 0 || deal.type > 17) throw new Error(`INVALID_DEAL_TYPE:${deal.ticket}`);
    if (deal.type !== 0 && deal.type !== 1) continue;
    exactTicket(deal.order, true);
    exactTicket(deal.position_id);
    if (!Number.isInteger(deal.entry) || deal.entry < 0 || deal.entry > 3) throw new Error(`INVALID_DEAL_ENTRY:${deal.ticket}`);
    if (typeof deal.symbol !== 'string' || !deal.symbol.trim() || deal.symbol.length > 100) throw new Error('INVALID_DEAL_SYMBOL');
    if (typeof deal.price !== 'number' || !Number.isFinite(deal.price) || deal.price <= 0 || deal.price > 1e12) throw new Error('INVALID_DEAL_PRICE');
    if ([deal.sl,deal.tp].some(value=>value!==undefined && (typeof value!=='number' || !Number.isFinite(value) || value<0 || value>1e12))) throw new Error('INVALID_DEAL_PRICE');
    const volume = atoms(deal.volume, true);
    if (volume <= 0n) throw new Error('INVALID_DEAL_VOLUME');
    const fees = atoms(deal.commission) + atoms(deal.fee);
    const result = atoms(deal.profit) + atoms(deal.swap);
    const side = deal.type === 0 ? 'buy' : 'sell';
    const at = dealTime(deal);
    if (invalidPositions.has(deal.position_id)) continue;
    const position = positions.get(deal.position_id);
    if (deal.entry === 0) {
      if (position && (position.side !== side || position.symbol !== deal.symbol)) {
        skip(deal, 'an entry conflicts with the known position');
        continue;
      }
      if (position) {
        position.entryPrice = (position.entryPrice * Number(position.volume) + deal.price * Number(volume)) / Number(position.volume + volume);
        position.volume += volume;
        position.entryCosts += fees + result;
      } else {
        positions.set(deal.position_id, { symbol: deal.symbol, side, volume, entryPrice: deal.price, openedAt: at, entryCosts: fees + result });
      }
      continue;
    }
    if (!position) { skip(deal, 'opening history is missing'); continue; }
    if (position.symbol !== deal.symbol || position.side === side) { skip(deal, 'exit side or symbol does not match the opening'); continue; }
    const reversal = deal.entry === 2;
    if ((!reversal && volume > position.volume) || (reversal && volume <= position.volume)) {
      skip(deal, 'exit volume is inconsistent with the available opening history');
      continue;
    }
    const closedVolume = reversal ? position.volume : volume;
    const openingCosts = closedVolume === position.volume ? position.entryCosts : roundedDivide(position.entryCosts * closedVolume, position.volume);
    const closingFees = reversal ? roundedDivide(fees * closedVolume, volume) : fees;
    const net = result + closingFees + openingCosts;
    const cumulative = realized.get(deal.position_id) ?? { atoms: 0n, minor: 0 };
    const totalMinor = minorFromAtoms(cumulative.atoms + net);
    const pnlMinor = totalMinor - cumulative.minor;
    if (!Number.isSafeInteger(pnlMinor) || Math.abs(pnlMinor) > 1_000_000_000_000) throw new Error('BALANCE_OVERFLOW');
    realized.set(deal.position_id, { atoms: cumulative.atoms + net, minor: totalMinor });
    if (!existing.has(deal.ticket)) {
      trades.push({
        externalTicket: deal.ticket, externalPositionId: deal.position_id, ticketKind: 'deal', symbol: position.symbol, side: position.side,
        volume: Number(closedVolume) / Number(scale), entryPrice: position.entryPrice, exitPrice: deal.price,
        openedAt: new Date(position.openedAt).toISOString(), closedAt: new Date(at).toISOString(),
        pnlMinor, reviewReason: reversal ? 'Position reversal; commissions and fees are allocated between the closed and new position.' : null,
      });
    }
    if (reversal) {
      positions.set(deal.position_id, { symbol: deal.symbol, side, volume: volume - closedVolume, entryPrice: deal.price, openedAt: at, entryCosts: fees - closingFees });
    } else {
      position.volume -= closedVolume;
      position.entryCosts -= openingCosts;
      if (position.volume === 0n) positions.delete(deal.position_id);
    }
  }
  return { trades, warnings };
}
