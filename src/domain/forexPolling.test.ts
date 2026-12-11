import { expect, it } from 'vitest';
import { nextForexPoll } from './forexPolling';
it('refreshes each timeframe after its next close rather than fetching M15 every minute', () => {
  const now = Date.parse('2026-10-21T10:01:00Z');
  expect(nextForexPoll(now,900,null)).toBe(Date.parse('2026-10-21T10:15:05Z'));
  expect(nextForexPoll(now,60,null)).toBe(Date.parse('2026-10-21T10:02:05Z'));
});
it('waits for daily reset, backs off temporary failures and stops for missing credentials', () => {
  const now = Date.parse('2026-10-21T10:01:00Z');
  expect(nextForexPoll(now,60,'DAILY_LIMIT_REACHED')).toBe(Date.parse('2026-10-22T00:00:05Z'));
  expect(nextForexPoll(now,60,'RATE_LIMITED')).toBe(now+65000);
  expect(nextForexPoll(now,60,'API_KEY_REQUIRED')).toBe(Infinity);
  expect(nextForexPoll(now,60,'FOREX_ACCESS_DENIED')).toBe(Infinity);
});
