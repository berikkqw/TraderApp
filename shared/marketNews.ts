/** Market headlines and the embedded Investing.com economic calendar. */
export const newsTopics = ['forex', 'commodities', 'indicators', 'economy'] as const;
export type NewsTopic = typeof newsTopics[number];
/** `time` is UTC seconds, or null when the source gives no readable date. */
export interface NewsItem { title: string; url: string; time: number | null; source: string }
export type NewsResult = { ok: true; value: { items: NewsItem[]; fallback: boolean } } | { ok: false; error: 'NETWORK' | 'VALIDATION_ERROR' };

export const isInvestingHost = (host: string) => host === 'investing.com' || host.endsWith('.investing.com');
export const CALENDAR_PARTITION = 'investing-calendar';
export function isWidgetUrl(value: string): boolean {
  try { const u = new URL(value); return u.protocol === 'https:' && u.hostname === 'sslecal2.investing.com' && !u.port && !u.username && !u.password; } catch { return false; }
}

export const calendarCurrencies = { USD: '5', EUR: '72,17,22,10,26', GBP: '4', JPY: '35', CHF: '12', CAD: '6', AUD: '25', NZD: '43', CNY: '37' } as const;
export type CalendarCurrency = keyof typeof calendarCurrencies;
export interface CalendarView { period: 'day' | 'week'; importance: 1 | 2 | 3; currencies: CalendarCurrency[] }
/** Address of Investing.com's own calendar widget. Kazakh is not offered there, so it opens in Russian. */
export function calendarUrl(view: CalendarView, language: 'kk' | 'ru' | 'en'): string {
  const all = Object.keys(calendarCurrencies) as CalendarCurrency[], chosen = view.currencies.length ? view.currencies : all;
  return 'https://sslecal2.investing.com/?columns=exc_flags,exc_currency,exc_importance,exc_actual,exc_forecast,exc_previous'
    + `&importance=${[1, 2, 3].filter(n => n >= view.importance).join(',')}&features=datepicker,timezone&countries=${chosen.map(c => calendarCurrencies[c]).join(',')}`
    + `&calType=${view.period}&timeZone=77&lang=${language === 'en' ? 1 : 7}`;
}
