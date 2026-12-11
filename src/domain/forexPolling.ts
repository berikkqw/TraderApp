import type { ChartError } from '../../shared/charts';
/** Unix milliseconds. Closed-bar analysis only needs another fetch at the next close. */
export function nextForexPoll(now: number, stepSeconds: number, error: ChartError | null): number {
  if (error === 'API_KEY_REQUIRED' || error === 'FOREX_ACCESS_DENIED' || error === 'ENCRYPTION_UNAVAILABLE') return Infinity;
  if (error === 'DAILY_LIMIT_REACHED') return (Math.floor(now / 86400000) + 1) * 86400000 + 5000;
  if (error) return now + 65000;
  const step = stepSeconds * 1000;
  return (Math.floor(now / step) + 1) * step + 5000;
}
