import { isInvestingHost, newsTopics, type NewsItem, type NewsResult, type NewsTopic } from '../shared/marketNews.js';

const feeds: Record<NewsTopic, number> = { forex: 1, commodities: 11, indicators: 95, economy: 14 };
const MAX_BYTES = 2 * 1024 * 1024, FRESH_MS = 5 * 60_000;
type Fetcher = (url: string, init: { signal: AbortSignal; redirect: 'follow' }) => Promise<Response>;

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function plain(raw: string): string {
  const decode = (s: string) => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (all, code: string) => {
    if (code[0] !== '#') return entities[code.toLowerCase()] ?? all;
    const n = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n > 31 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(raw);
  return decode(cdata ? cdata[1]! : decode(raw)).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}
/** Investing.com writes UTC without a zone ("2026-12-25 14:01:33"). */
export function newsTime(raw: string): number | null {
  const bare = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/.exec(raw), ms = Date.parse(bare ? `${bare[1]}T${bare[2]}Z` : raw);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}
export function parseFeed(xml: string, site: 'Investing.com' | 'FXStreet'): NewsItem[] {
  const out: NewsItem[] = [], seen = new Set<string>();
  for (const match of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const tag = (name: string) => plain(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(match[1]!)?.[1] ?? '');
    const title = tag('title').slice(0, 300); let url: URL;
    try { url = new URL(tag('link')); } catch { continue; }
    if (!title || url.protocol !== 'https:' || !(isInvestingHost(url.hostname) || url.hostname === 'www.fxstreet.com') || seen.has(url.href)) continue;
    seen.add(url.href); const author = site === 'Investing.com' ? tag('author').slice(0, 60) : '';
    out.push({ title, url: url.href, time: newsTime(tag('pubDate')), source: author && author !== site ? `${author} · ${site}` : site });
  }
  return out.sort((a, b) => (b.time ?? 0) - (a.time ?? 0)).slice(0, 40);
}

/** Reads public RSS headlines; articles themselves open in the user's browser. */
export class MarketNews {
  private cache = new Map<string, { at: number; value: { items: NewsItem[]; fallback: boolean } }>();
  constructor(private readonly fetcher: Fetcher, private readonly now: () => number = Date.now) {}
  private async read(url: string, site: 'Investing.com' | 'FXStreet'): Promise<NewsItem[]> {
    const response = await this.fetcher(url, { signal: AbortSignal.timeout(9_000), redirect: 'follow' });
    if (!response.ok) throw new Error('NETWORK');
    const text = await response.text(); if (text.length > MAX_BYTES) throw new Error('NETWORK');
    const items = parseFeed(text, site); if (!items.length) throw new Error('NETWORK');
    return items;
  }
  async list(raw: unknown): Promise<NewsResult> {
    const v = raw as { topic?: unknown; language?: unknown; fresh?: unknown } | null;
    if (!v || !newsTopics.includes(v.topic as NewsTopic) || !['kk', 'ru', 'en'].includes(String(v.language))) return { ok: false, error: 'VALIDATION_ERROR' };
    const feed = (host: string) => `https://${host}.investing.com/rss/news_${feeds[v.topic as NewsTopic]}.rss`, url = feed(v.language === 'en' ? 'www' : 'ru'), saved = this.cache.get(url);
    if (saved && this.now() - saved.at < (v.fresh === true ? 30_000 : FRESH_MS)) return { ok: true, value: saved.value };
    for (const [address, site] of [[url, 'Investing.com'], ...(v.language === 'en' ? [] : [[feed('www'), 'Investing.com'] as const]), ['https://www.fxstreet.com/rss/news', 'FXStreet']] as const) {
      try {
        const value = { items: await this.read(address, site), fallback: site !== 'Investing.com' };
        this.cache.set(url, { at: this.now(), value }); return { ok: true, value };
      } catch { /* try the next source */ }
    }
    return saved ? { ok: true, value: saved.value } : { ok: false, error: 'NETWORK' };
  }
}
