/** Keep tiny pip specifications and converted values visible instead of rounding to zero. */
export function formatDecimal(value: number, locale: string, maximumFractionDigits?: number) {
  const tiny = value !== 0 && Math.abs(value) < 10 ** -(maximumFractionDigits ?? 10);
  return new Intl.NumberFormat(locale, {
    ...(tiny ? { notation: 'scientific' as const } : {}),
    ...(maximumFractionDigits === undefined ? { maximumSignificantDigits: 21 } : { maximumFractionDigits }),
  }).format(value);
}

export function formatAmount(value: number, currency: string, locale: string) {
  const formatted = value !== 0 && Math.abs(value) < 0.01
    ? formatDecimal(value, locale)
    : new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  return `${formatted} ${currency}`;
}
