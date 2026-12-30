import { describe, expect, it } from 'vitest';
import { calendarUrl, isInvestingHost, isWidgetUrl } from '../shared/marketNews.js';
import { MarketNews, newsTime, parseFeed } from './market-news.js';
const item = (title: string, link: string, date = '2026-12-25 14:01:33') => `<item><title>${title}</title><pubDate>${date}</pubDate><author>Reuters</author><link>${link}</link></item>`;
const feed = (...items: string[]) => `<?xml version="1.0"?><rss><channel><title>x</title>${items.join('')}</channel></rss>`;
const good = feed(item('Gold &amp; dollar', 'https://ru.investing.com/news/a-1'), item('<![CDATA[Fed <b>holds</b>]]>', 'https://ru.investing.com/news/a-2', '2026-12-25 15:00:00'));
describe('market news', () => {
  it('reads headlines newest first and drops foreign links', () => {
    const items = parseFeed(feed(item('Gold &amp; dollar', 'https://ru.investing.com/news/a-1'), item('Bad', 'https://evil.example/x'), item('Bad', 'javascript:alert(1)')), 'Investing.com');
    expect(items).toEqual([{ title: 'Gold & dollar', url: 'https://ru.investing.com/news/a-1', time: Date.UTC(2026, 11, 25, 14, 1, 33) / 1000, source: 'Reuters · Investing.com' }]);
    expect(parseFeed(good, 'Investing.com').map(i => i.title)).toEqual(['Fed holds', 'Gold & dollar']);
    expect(parseFeed(feed(item('&lt;script&gt;alert(1)&lt;/script&gt;Hi', 'https://www.investing.com/n')), 'Investing.com')[0]!.title).toBe('alert(1)Hi');
  });
  it('understands both date styles', () => { expect(newsTime('Fri, 25 Dec 2026 14:00:00 GMT')).toBe(newsTime('2026-12-25 14:00:00')); expect(newsTime('soon')).toBeNull(); });
  it('caches, falls back to FXStreet and reports a dead network', async () => {
    let now = 0; const calls: string[] = []; let mode: 'ok' | 'blocked' | 'down' = 'ok';
    const news = new MarketNews(async url => { calls.push(url); if (mode === 'down') throw new Error('x'); if (mode === 'blocked' && url.includes('investing')) return new Response('no', { status: 403 }); return new Response(url.includes('fxstreet') ? feed(item('FX', 'https://www.fxstreet.com/news/1')) : good); }, () => now);
    expect(await news.list({ topic: 'forex', language: 'kk' })).toMatchObject({ ok: true, value: { fallback: false } });
    await news.list({ topic: 'forex', language: 'ru' }); expect(calls).toEqual(['https://ru.investing.com/rss/news_1.rss']);
    const only = new MarketNews(async url => (url.includes('ru.') ? new Response('', { status: 403 }) : new Response(good)));
    expect(await only.list({ topic: 'forex', language: 'kk' })).toMatchObject({ ok: true, value: { fallback: false } });
    mode = 'blocked'; expect(await news.list({ topic: 'economy', language: 'en' })).toMatchObject({ ok: true, value: { fallback: true, items: [{ source: 'FXStreet' }] } });
    mode = 'down'; now = 3_600_000; expect((await news.list({ topic: 'forex', language: 'ru' })).ok).toBe(true);
    expect(await news.list({ topic: 'indicators', language: 'ru' })).toEqual({ ok: false, error: 'NETWORK' });
    expect(await news.list({ topic: '../x', language: 'ru' })).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
  });
  it('builds the calendar address', () => {
    const url = new URL(calendarUrl({ period: 'week', importance: 2, currencies: ['USD', 'GBP'] }, 'kk'));
    expect(isWidgetUrl(url.href)).toBe(true); for (const bad of ['http://sslecal2.investing.com/', 'https://evil.example/?sslecal2.investing.com', 'https://sslecal2.investing.com.evil.example/', 'file:///C:/x', '']) expect(isWidgetUrl(bad)).toBe(false); expect(url.searchParams.get('importance')).toBe('2,3'); expect(url.searchParams.get('countries')).toBe('5,4'); expect(url.searchParams.get('lang')).toBe('7');
    expect(isInvestingHost('ru.investing.com')).toBe(true); expect(isInvestingHost('evilinvesting.com')).toBe(false);
  });
});
