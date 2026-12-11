/** Expand scientific notation without rounding the original numeric string. */
export function priceText(value: number): string {
  const text = String(value);
  if (!text.includes('e')) return text;
  const [coefficient, exponent] = text.split('e');
  const [whole, fraction = ''] = coefficient.split('.');
  const digits = whole + fraction, point = whole.length + Number(exponent);
  return point <= 0 ? `0.${'0'.repeat(-point)}${digits}`
    : point >= digits.length ? digits + '0'.repeat(point - digits.length)
    : `${digits.slice(0, point)}.${digits.slice(point)}`;
}
