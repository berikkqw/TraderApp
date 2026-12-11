import type { NewsBlackout } from './strategyAnalyzer.js';

export const NEWS_BLACKOUT_MINUTES = 30;

/** Currencies whose high-impact news can move a symbol. USDT counts as USD;
 * gold, silver and US indices react to USD news. */
export function symbolCurrencies(symbol: string): string[] {
  const s = symbol.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  if (/^(US30|NAS100|SPX500|US500)$/.test(s)) return ['USD'];
  const base = s.slice(0, 3), quote = s.slice(3).replace(/^USDT$|^USDC$/, 'USD');
  return [...new Set([base, quote.slice(0, 3)].filter(code => /^[A-Z]{3}$/.test(code)))];
}

/** ±30 minutes around every high-impact event in one of the symbol's currencies. */
export function newsBlackouts(events: readonly { scheduledAt: string; currency: string; impact: string }[], symbol: string, minutes = NEWS_BLACKOUT_MINUTES): NewsBlackout[] {
  const currencies = new Set(symbolCurrencies(symbol));
  return events.flatMap(event => {
    const at = Math.floor(Date.parse(event.scheduledAt) / 1000);
    if (event.impact !== 'high' || !currencies.has(event.currency.toUpperCase()) || !Number.isSafeInteger(at) || at <= minutes * 60) return [];
    return [{ from: at - minutes * 60, to: at + minutes * 60 }];
  }).sort((a, b) => a.from - b.from).slice(0, 2000);
}
