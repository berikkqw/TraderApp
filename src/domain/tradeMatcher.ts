import type { BrokerTradeObservation, ComplianceFlag, PlanMatchCandidate } from '../../shared/tradePlans.js';

export interface TradeMatchResult {
  kind: 'matched' | 'ambiguous' | 'unplanned';
  planId: string | null;
  candidatePlanIds: string[];
  flags: ComplianceFlag[];
}

const aliases: Readonly<Record<string, string>> = {
  GOLD: 'XAUUSD', SILVER: 'XAGUSD',
  US100: 'NAS100', US100CASH: 'NAS100', NAS100CASH: 'NAS100',
  US30CASH: 'US30',
};
const supportedSymbols = new Set(['XAUUSD', 'XAGUSD', 'US30', 'US100', 'NAS100', 'BTCUSD', 'BTCUSDT', ...Object.keys(aliases)]);
const currency = '(?:USD|EUR|GBP|JPY|CHF|CAD|AUD|NZD|KZT|RUB|CNH|SGD|HKD|SEK|NOK|MXN|ZAR|TRY)';
const forexPair = new RegExp(`^${currency}${currency}$`);

/** Only known instrument bases lose broker suffixes. Arbitrary symbols remain distinct. */
export function normalizeTradeSymbol(symbol: string): string {
  if (typeof symbol !== 'string') return '';
  let normalized = symbol.trim().toUpperCase();
  const withoutSuffix = normalized.replace(/(?:\.M|M\.|M|\.)$/, '');
  if (supportedSymbols.has(withoutSuffix) || forexPair.test(withoutSuffix)) normalized = withoutSuffix;
  return aliases[normalized] ?? normalized;
}

interface Decimal { numerator: bigint; denominator: bigint }
function decimal(value: number): Decimal {
  // Callers validate finite numbers first. JS decimal representations have at
  // most 17 significant digits and a bounded exponent, including subnormals.
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value))!;
  const scale = (match[3]?.length ?? 0) - Number(match[4] ?? 0);
  return {
    numerator: BigInt(`${match[1]}${match[2]}${match[3] ?? ''}`) * (scale < 0 ? 10n ** BigInt(-scale) : 1n),
    denominator: scale > 0 ? 10n ** BigInt(scale) : 1n,
  };
}
function subtract(left: Decimal, right: Decimal): Decimal {
  return { numerator: left.numerator * right.denominator - right.numerator * left.denominator, denominator: left.denominator * right.denominator };
}
function above(left: Decimal, right: Decimal): boolean {
  return left.numerator * right.denominator > right.numerator * left.denominator;
}
function outsideTolerance(actual: number, expected: number, tolerance: number): boolean {
  const distance = subtract(decimal(actual), decimal(expected));
  if (distance.numerator < 0n) distance.numerator = -distance.numerator;
  return above(distance, decimal(tolerance));
}
function outsideLotTolerance(actual: number, expected: number, percent: number): boolean {
  const distance = subtract(decimal(actual), decimal(expected));
  if (distance.numerator < 0n) distance.numerator = -distance.numerator;
  const planned = decimal(expected), allowed = decimal(percent);
  return above(
    { numerator: distance.numerator * 100n, denominator: distance.denominator },
    { numerator: planned.numerator * allowed.numerator, denominator: planned.denominator * allowed.denominator },
  );
}
function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}
function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
function identifier(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
function symbol(value: { symbol: string; canonicalSymbol?: string }): string {
  return normalizeTradeSymbol(value.canonicalSymbol ?? value.symbol);
}
function validSymbol(value: { symbol: string; canonicalSymbol?: string }): boolean {
  return identifier(value.symbol) && (value.canonicalSymbol === undefined || identifier(value.canonicalSymbol));
}
function timestamp(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!parts) return null;
  const [year, month, day, hour, minute, second] = parts.slice(1).map(Number) as [number, number, number, number, number, number];
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month < 1 || month > 12 || day < 1 || day > days[month - 1]! || hour > 23 || minute > 59 || second > 59) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function validObservation(value: BrokerTradeObservation): boolean {
  return !!value && typeof value === 'object' && identifier(value.accountId) && validSymbol(value)
    && (value.side === 'buy' || value.side === 'sell') && timestamp(value.openedAt) !== null
    && positive(value.entry) && positive(value.lots)
    && (value.stopLoss === undefined || value.stopLoss === null || nonnegative(value.stopLoss))
    && (value.takeProfit === undefined || value.takeProfit === null || nonnegative(value.takeProfit));
}
function validPlan(value: PlanMatchCandidate): boolean {
  if (!value || typeof value !== 'object') return false;
  const createdAt = timestamp(value.createdAt), validUntil = timestamp(value.validUntil);
  return identifier(value.id) && identifier(value.accountId) && validSymbol(value)
    && (value.side === 'buy' || value.side === 'sell')
    && ['planned', 'open', 'closed', 'expired', 'cancelled'].includes(value.status)
    && createdAt !== null && validUntil !== null && createdAt <= validUntil
    && [value.entry, value.stopLoss, value.takeProfit, value.lots].every(positive)
    && nonnegative(value.entryTolerance) && nonnegative(value.lotDeviationPercent);
}
function priceChanged(actual: number, planned: number): boolean {
  return Math.abs(actual - planned) > Number.EPSILON * Math.max(Math.abs(actual), Math.abs(planned)) * 4;
}

/** Explicit/manual links can use this independently of candidate entry tolerance. */
export function evaluateTradeCompliance(plan: PlanMatchCandidate, observation: BrokerTradeObservation): ComplianceFlag[] {
  if (!validPlan(plan) || !validObservation(observation)) throw new Error('VALIDATION_ERROR');
  const flags: ComplianceFlag[] = [];
  if (outsideLotTolerance(observation.lots, plan.lots, plan.lotDeviationPercent)) {
    flags.push('LOT_DEVIATION');
    if (observation.lots > plan.lots) flags.push('OVERSIZED_LOT');
  }
  if (observation.stopLoss === null || observation.stopLoss === 0) flags.push('SL_REMOVED');
  else if (observation.stopLoss !== undefined && priceChanged(observation.stopLoss, plan.stopLoss)) flags.push('SL_MOVED');
  if (observation.takeProfit === null || observation.takeProfit === 0
    || (observation.takeProfit !== undefined && priceChanged(observation.takeProfit, plan.takeProfit))) flags.push('TP_CHANGED');
  if (outsideTolerance(observation.entry, plan.entry, plan.entryTolerance)) flags.push('ENTRY_SLIPPAGE');
  return flags;
}

/** Match by execution time, including expired plans synced after their original window. */
export function matchTradeToPlans(observation: BrokerTradeObservation, plans: readonly PlanMatchCandidate[]): TradeMatchResult {
  const unplanned = (): TradeMatchResult => ({ kind: 'unplanned', planId: null, candidatePlanIds: [], flags: ['UNPLANNED_TRADE'] });
  if (!validObservation(observation) || !Array.isArray(plans)) return unplanned();
  const openedAt = timestamp(observation.openedAt)!;
  const matching = plans.filter(plan => validPlan(plan)
    && (plan.status === 'planned' || plan.status === 'expired')
    && plan.accountId === observation.accountId && plan.side === observation.side
    && symbol(plan) === symbol(observation)
    && timestamp(plan.createdAt)! <= openedAt && openedAt <= timestamp(plan.validUntil)!
    && !outsideTolerance(observation.entry, plan.entry, plan.entryTolerance));
  if (!matching.length) return unplanned();
  const candidatePlanIds = [...new Set(matching.map(plan => plan.id))].sort();
  // Even duplicate IDs with conflicting snapshots must not silently pick a plan.
  if (matching.length !== 1) return { kind: 'ambiguous', planId: null, candidatePlanIds, flags: ['AMBIGUOUS_MATCH'] };
  const plan = matching[0]!;
  return { kind: 'matched', planId: plan.id, candidatePlanIds, flags: evaluateTradeCompliance(plan, observation) };
}
