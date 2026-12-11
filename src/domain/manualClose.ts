export interface ManualCloseEstimateInput {
  entry: number;
  exitPrice: number;
  lots: number;
  side: 'buy' | 'sell';
  /** Frozen price distance and account-currency money per pip at one lot. */
  pipSize: number;
  pipValue: number;
}

interface Fraction { numerator: bigint; denominator: bigint }
function decimal(value: number): Fraction {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1e12) throw new Error('VALIDATION_ERROR');
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value))!;
  const scale = (match[2]?.length ?? 0) - Number(match[3] ?? 0);
  return { numerator: BigInt(`${match[1]}${match[2] ?? ''}`) * (scale < 0 ? 10n ** BigInt(-scale) : 1n), denominator: scale > 0 ? 10n ** BigInt(scale) : 1n };
}

/** Estimate gross price P&L using frozen specifications; fees/swap remain editable.
 * Returns integer hundredths with symmetric half-away-from-zero rounding. */
export function estimateManualClosePnl(input: ManualCloseEstimateInput): number {
  if (!input || (input.side !== 'buy' && input.side !== 'sell')) throw new Error('VALIDATION_ERROR');
  const entry = decimal(input.entry), exit = decimal(input.exitPrice), lots = decimal(input.lots);
  const pipSize = decimal(input.pipSize), pipValue = decimal(input.pipValue);
  const delta = exit.numerator * entry.denominator - entry.numerator * exit.denominator;
  const numerator = delta * (input.side === 'buy' ? 1n : -1n) * lots.numerator * pipValue.numerator * pipSize.denominator * 100n;
  const denominator = exit.denominator * entry.denominator * lots.denominator * pipValue.denominator * pipSize.numerator;
  const magnitude = numerator < 0n ? -numerator : numerator;
  const rounded = (magnitude * 2n + denominator) / (denominator * 2n);
  if (rounded > 1_000_000_000_000n) throw new Error('BALANCE_OVERFLOW');
  return rounded === 0n ? 0 : Number(numerator < 0n ? -rounded : rounded);
}
