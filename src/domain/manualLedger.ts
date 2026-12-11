import type { ManualValuation } from '../../shared/manualLedger.js';

const limit = 1_000_000_000_000n;
function amount(value: number, positive = false): bigint {
  if (!Number.isSafeInteger(value) || Math.abs(value) > Number(limit) || (positive && value < 0)) throw new Error('VALIDATION_ERROR');
  return BigInt(value);
}
function decimal(value: number): [bigint, bigint] {
  if (!Number.isFinite(value) || value <= 0 || value > 1e12) throw new Error('VALIDATION_ERROR');
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value))!;
  const scale = (match[2]?.length ?? 0) - Number(match[3] ?? 0);
  return [BigInt(match[1] + (match[2] ?? '')) * (scale < 0 ? 10n ** BigInt(-scale) : 1n), scale > 0 ? 10n ** BigInt(scale) : 1n];
}
function bounded(value: bigint): number {
  if (value > limit || value < -limit) throw new Error('VALIDATION_ERROR');
  return Number(value);
}
/** Linear FX/CFD contracts or tick-valued contracts. No live prices are implied. */
export function calculateManualResult(input: ManualValuation & { entry: number; price: number; lots: number; side: 'buy' | 'sell'; accountCurrency: string }): { grossMinor: number; netMinor: number } {
  if (!input || !['buy', 'sell'].includes(input.side) || !['contract', 'tick'].includes(input.method)
    || typeof input.accountCurrency !== 'string' || typeof input.profitCurrency !== 'string'
    || !/^[A-Z]{3,8}$/.test(input.accountCurrency) || !/^[A-Z]{3,8}$/.test(input.profitCurrency)) throw new Error('VALIDATION_ERROR');
  const [en, ed] = decimal(input.entry), [pn, pd] = decimal(input.price), [ln, ld] = decimal(input.lots);
  const [cn, cd] = decimal(input.contractSize), [tn, td] = decimal(input.tickSize), [vn, vd] = decimal(input.tickValue);
  const [rn, rd] = decimal(input.conversionRate);
  if (input.profitCurrency === input.accountCurrency && input.conversionRate !== 1) throw new Error('VALIDATION_ERROR');
  let n = (pn * ed - en * pd) * (input.side === 'buy' ? 1n : -1n) * ln * rn * 100n;
  let d = pd * ed * ld * rd;
  if (input.method === 'contract') { n *= cn; d *= cd; }
  else { n *= vn * td; d *= vd * tn; }
  const magnitude = n < 0 ? -n : n;
  const rounded = (magnitude * 2n + d) / (2n * d);
  const gross = input.grossOverrideMinor === null ? (n < 0 ? -rounded : rounded) : amount(input.grossOverrideMinor);
  const net = gross - amount(input.commissionMinor, true) - amount(input.feesMinor, true) + amount(input.swapMinor);
  return { grossMinor: bounded(gross), netMinor: bounded(net) };
}
