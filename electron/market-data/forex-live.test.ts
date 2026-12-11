import { expect, it, vi } from 'vitest';
import { ForexProvider } from './forex';
it('shares daily quota cooldown across symbols and resumes after UTC reset', async () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-24T12:00:00Z'));
  const fetcher = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ status: 'error', code: 429, message: 'daily API limit reached' })));
  try {
    const provider = new ForexProvider(() => 'secret', { fetch: fetcher });
    await expect(provider.getHistoricalCandles('EURUSD', 'M1', 0, 600)).rejects.toThrow('DAILY_LIMIT_REACHED');
    await expect(provider.getHistoricalCandles('GBPUSD', 'M15', 0, 600)).rejects.toThrow('DAILY_LIMIT_REACHED');
    expect(fetcher).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(Date.parse('2026-10-25T00:00:06Z'));
    fetcher.mockImplementation(async () => new Response(JSON.stringify({ values: [] })));
    expect(await provider.getHistoricalCandles('GBPUSD', 'M15', 0, 600)).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally { clock.mockRestore(); }
});
it.each([[429,'daily API limit reached','DAILY_LIMIT_REACHED'],[429,'credits per minute exhausted','RATE_LIMITED'],[401,'Invalid API key','API_KEY_REQUIRED'],[403,'Plan access required','FOREX_ACCESS_DENIED']])('maps provider error %i from JSON even with HTTP 200', async (code,message,error) => {
  const provider = new ForexProvider(() => 'secret', {fetch: vi.fn().mockResolvedValue(new Response(JSON.stringify({status:'error',code,message}))) });
  await expect(provider.getHistoricalCandles('EURUSD','M1',0,600)).rejects.toThrow(error);
});
it('interprets offset-free Forex candle times in UTC for closed-bar signals', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ values: [{ datetime: '2026-10-20 10:00:00', open: '1.1', high: '1.2', low: '1', close: '1.15' }] })));
  const provider = new ForexProvider(() => 'test-key', { fetch: fetcher });
  const from = Date.parse('2026-10-20T10:00:00Z') / 1000;
  expect(await provider.getHistoricalCandles('EURUSD', 'H1', from, from + 3600)).toMatchObject([{ time: from, close: 1.15 }]);
  expect(fetcher.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
});
