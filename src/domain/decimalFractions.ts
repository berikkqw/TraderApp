export interface Fraction { numerator: bigint; denominator: bigint }

export function gcd(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b) { const remainder = a % b; a = b; b = remainder; }
  return a || 1n;
}

export function fraction(numerator: bigint, denominator = 1n): Fraction {
  if (denominator === 0n) throw new Error('Invalid denominator');
  const sign = denominator < 0n ? -1n : 1n;
  const divisor = gcd(numerator, denominator);
  return { numerator: numerator / divisor * sign, denominator: denominator / divisor * sign };
}

export function decimal(value: unknown): Fraction | null {
  if ((typeof value !== 'string' && typeof value !== 'number') || (typeof value === 'number' && !Number.isFinite(value))) return null;
  const text = String(value).trim().replace(/^([+-]?)\./, (_all, sign: string) => `${sign}0.`);
  if (text.length > 100) return null;
  const match = /^([+-]?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
  if (!match) return null;
  const exponent = Number(match[4] ?? 0);
  const digits = match[2]! + (match[3] ?? '');
  const scale = (match[3]?.length ?? 0) - exponent;
  if (Math.abs(scale) > 60 || Math.abs(exponent) > 60 || digits.length > 80) return null;
  const magnitude = BigInt(digits) * (scale < 0 ? 10n ** BigInt(-scale) : 1n);
  return fraction(match[1] === '-' ? -magnitude : magnitude, scale > 0 ? 10n ** BigInt(scale) : 1n);
}

export function add(left: Fraction, right: Fraction): Fraction {
  return fraction(left.numerator * right.denominator + right.numerator * left.denominator, left.denominator * right.denominator);
}
export function subtract(left: Fraction, right: Fraction): Fraction {
  return add(left, { numerator: -right.numerator, denominator: right.denominator });
}
export function multiply(left: Fraction, right: Fraction): Fraction {
  return fraction(left.numerator * right.numerator, left.denominator * right.denominator);
}
export function divide(left: Fraction, right: Fraction): Fraction {
  return fraction(left.numerator * right.denominator, left.denominator * right.numerator);
}
export function compare(left: Fraction, right: Fraction): number {
  const difference = left.numerator * right.denominator - right.numerator * left.denominator;
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}
export function absolute(value: Fraction): Fraction {
  return value.numerator < 0n ? { ...value, numerator: -value.numerator } : value;
}
export function positive(value: Fraction | null): value is Fraction { return value !== null && value.numerator > 0n; }
export function numeric(value: Fraction): number {
  const result = Number(value.numerator) / Number(value.denominator);
  if (!Number.isFinite(result) || Math.abs(result) > Number.MAX_SAFE_INTEGER || (result === 0 && value.numerator !== 0n)) throw new Error('Numeric result is outside the supported range');
  return result;
}

