import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownRight, ArrowUpRight, RefreshCw, Search, Star } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { marketAssets, type MarketGroup, type MarketHistory, type MarketQuote, type MarketRange, type MarketSnapshot } from '../../../shared/markets';
import { isQuoteStale } from '../../domain/marketQuotes';
import { Button, Card, InfoNote, Input, SegmentedControl, Skeleton, Sparkline, StatusPill } from '../../components/ui';
import { AssetLogo } from './AssetLogo';
import './markets.css';

export function MarketsPage() {
  const { t, i18n } = useTranslation();
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null);
  const [busy, setBusy] = useState(true); const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0); const [clock, setClock] = useState(Date.now());
  const [group, setGroup] = useState<MarketGroup | 'all' | 'favorites'>('all'); const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('btc'); const [range, setRange] = useState<MarketRange>('day');
  const [history, setHistory] = useState<MarketHistory | null>(null); const [historyLoading, setHistoryLoading] = useState(true);
  const [favorites, setFavorites] = useState<string[]>(() => { try { const saved: unknown = JSON.parse(localStorage.getItem('traderapp.marketFavorites') ?? '[]'); return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string' && marketAssets.some(asset => asset.id === id)) : []; } catch { return []; } });
  const gradient = useId().replace(/:/g, '');
  useEffect(() => {
    let active = true, fetching = false;
    async function load() {
      if (fetching || document.hidden) return; fetching = true; setBusy(true);
      try {
        const result = await window.desktop.invoke('markets:snapshot', undefined);
        if (!active) return;
        if (result.ok) { setSnapshot(result.value); setError(''); } else setError(result.error);
      } catch { if (active) setError('UNAVAILABLE'); }
      finally { fetching = false; if (active) setBusy(false); }
    }
    void load(); const timer = window.setInterval(() => { setClock(Date.now()); void load(); }, 30000);
    const visible = () => { if (!document.hidden) void load(); }; document.addEventListener('visibilitychange', visible);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', visible); };
  }, [refresh]);
  useEffect(() => {
    let active = true; setHistory(null); setHistoryLoading(true);
    void window.desktop.invoke('markets:history', { id: selected, range }).then(result => {
      if (active) setHistory(result.ok ? result.value : { points: [], kind: 'hourly', error: result.error });
    }).catch(() => { if (active) setHistory({ points: [], kind: 'hourly', error: 'UNAVAILABLE' }); }).finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [selected, range, snapshot?.fetchedAt]);
  const asset = marketAssets.find(item => item.id === selected)!;
  const quote = snapshot?.quotes.find(item => item.id === selected);
  const visible = marketAssets.filter(item => (group === 'all' || group === item.group || (group === 'favorites' && favorites.includes(item.id))) && `${item.symbol} ${item.name} ${t(`markets.names.${item.name}`)}`.toLowerCase().includes(query.toLowerCase().trim()));
  const price = (value: number | null | undefined) => value == null ? '—' : new Intl.NumberFormat(i18n.language, { maximumFractionDigits: Math.abs(value) < 1 ? 6 : Math.abs(value) < 10 ? 4 : 2 }).format(value);
  const pct = (value: number | null | undefined) => value == null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
  const name = (item: typeof asset) => item.group === 'crypto' ? item.name : t(`markets.names.${item.name}`);
  const date = (value: string, daily = false) => new Intl.DateTimeFormat(i18n.language, daily ? { day: '2-digit', month: 'short', timeZone: 'UTC' } : { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(value));
  function select(id: string) { setSelected(id); if (marketAssets.find(item => item.id === id)?.source === 'fred') setRange('month'); requestAnimationFrame(() => document.getElementById('market-detail-chart')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })); }
  function favorite(id: string) { const next = favorites.includes(id) ? favorites.filter(item => item !== id) : [...favorites, id]; setFavorites(next); try { localStorage.setItem('traderapp.marketFavorites', JSON.stringify(next)); } catch { /* Favorites stay available during this session. */ } }
  function status(item: MarketQuote | undefined) { return !item || item.price === null ? 'unavailable' : isQuoteStale(item, clock) ? 'stale' : item.historyKind === 'daily' ? 'daily' : 'updated'; }
  const latestCrypto = (snapshot?.quotes ?? []).filter(item => marketAssets.find(asset => asset.id === item.id)?.group === 'crypto' && item.changePercent !== null && !isQuoteStale(item, clock));
  const up = latestCrypto.filter(item => item.changePercent! > 0).length, down = latestCrypto.filter(item => item.changePercent! < 0).length;
  return <section className="market-page space-y-5" data-testid="markets-page">
    <div className="market-intro"><div><span className="market-eyebrow">{t('markets.overview')}</span><h2>{t('markets.headline')}</h2><div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted"><span>{marketAssets.length} {t('markets.assets')}</span><span>•</span><span>{t('markets.polling')}</span><InfoNote>{t('markets.sourcesHint')}</InfoNote></div></div><Button disabled={busy} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={15} className={busy ? 'animate-spin' : ''}/>{t('markets.refresh')}</Button></div>
    {error && <p role="alert" className="text-sm text-loss">{t(`markets.errors.${error}`)}</p>}
    <div className="market-browser-toolbar"><SegmentedControl<MarketGroup | 'all' | 'favorites'> value={group} onChange={setGroup} label={t('markets.categoriesLabel')} options={(['all','crypto','metals','energy','forex','favorites'] as const).map(value => ({ value, label: t(`markets.groups.${value}`) }))}/><label className="market-search"><Search size={16}/><Input aria-label={t('markets.search')} placeholder={t('markets.search')} value={query} onChange={event => setQuery(event.target.value)} /></label></div>
    {!snapshot && busy ? <div className="market-cards">{[0,1,2,3].map(value => <Skeleton key={value} className="!h-48"/>)}</div> : <div className="market-cards">{visible.map(item => {
      const value = snapshot?.quotes.find(quote => quote.id === item.id); const stale = status(value) === 'stale';
      return <Card key={item.id} className={`market-asset-card ${selected === item.id ? 'is-selected' : ''}`} data-testid={`market-${item.id}`}><div className="flex items-center justify-between"><div className="flex items-center gap-3"><AssetLogo asset={item}/><div><h3 className="text-sm font-semibold">{name(item)}</h3><span className="text-[10px] text-muted">{item.symbol} · {item.currency}</span></div></div><button className="market-favorite" aria-label={`${t('markets.favorite')} ${name(item)}`} aria-pressed={favorites.includes(item.id)} onClick={() => favorite(item.id)}><Star size={15} fill={favorites.includes(item.id) ? 'currentColor' : 'none'}/></button></div>
        <button type="button" className="market-asset-open" onClick={() => select(item.id)} aria-label={`${t('markets.openChart')} ${name(item)}`} aria-pressed={selected === item.id}><div className="mt-5 flex items-baseline justify-between gap-2"><strong className="text-2xl tracking-tight">{price(value?.price)}</strong><span className={`text-xs font-semibold ${value?.changePercent != null && value.changePercent < 0 ? 'text-loss' : 'text-accent'}`}>{pct(value?.changePercent)}</span></div><div className="mt-1 text-right text-[9px] text-muted">{t(value?.changeBasis === 'previousObservation' ? 'markets.previousObservation' : 'markets.rolling')}</div>
          <div className="my-3 h-11">{value && value.points.length >= 2 ? <Sparkline data={value.points.map(point => point.value)} height={44} label={`${name(item)} ${t('markets.priceChart')}`}/> : <div className="flex h-full items-center text-[10px] text-muted">{t(item.source === 'goldapi' && value?.price != null ? 'markets.collecting' : 'markets.noHistory')}</div>}</div>
          <div className="flex justify-between gap-2 text-[10px] text-muted"><span className={stale ? 'text-warning' : ''}>{t(`markets.${status(value)}`)}</span><span>{value?.asOf ? date(value.asOf, item.source === 'fred') : '—'}</span></div>
          {item.source === 'goldapi' && <span className="mt-1 block text-left text-[9px] text-muted">{t('markets.observedLabel')}</span>}
        </button></Card>;
    })}</div>}
    {visible.length === 0 && <p className="py-8 text-center text-sm text-muted">{t('markets.noResults')}</p>}
    <Card id="market-detail-chart" className="market-chart-panel">
      <div className="market-chart-heading"><div className="flex items-center gap-4"><AssetLogo asset={asset} large/><div><div className="flex items-center gap-2"><h3 className="text-xl font-semibold">{name(asset)}</h3><span className="text-xs text-muted">{asset.symbol}</span></div><div className="mt-2 flex flex-wrap items-center gap-2"><StatusPill tone={status(quote) === 'stale' || status(quote) === 'unavailable' ? 'warning' : 'info'}>{t(`markets.${status(quote)}`)}</StatusPill><span className="text-[11px] text-muted">{quote?.asOf ? date(quote.asOf, asset.source === 'fred') : '—'} · {asset.source === 'fred' ? 'FRED / EIA / Fed' : asset.source === 'binance' ? 'Binance Spot' : 'Gold API'}</span></div></div></div><SegmentedControl<MarketRange> label={t('markets.range')} value={range} onChange={setRange} options={[{ value: 'day', label: '24H', disabled: asset.source === 'fred' }, { value: 'week', label: '7D' }, { value: 'month', label: '30D' }]}/></div>
      <div className="market-price-row"><strong>{price(quote?.price)}</strong><span>{asset.currency} / {t(`markets.units.${asset.unit}`)}</span><span className={quote?.changePercent != null && quote.changePercent < 0 ? 'text-loss' : 'text-accent'}>{pct(quote?.changePercent)}</span><small>{t(quote?.changeBasis === 'previousObservation' ? 'markets.previousObservation' : 'markets.rolling')}</small></div>
      {quote?.error && <p role="status" className="mb-2 text-xs text-warning">{t(`markets.errors.${quote.error}`)}</p>}
      {asset.source !== 'binance' && <div className="mb-3 flex flex-wrap items-center gap-2"><StatusPill tone="neutral">{t(asset.source === 'fred' ? 'markets.dailyLabel' : 'markets.observedLabel')}</StatusPill><InfoNote>{t(asset.source === 'fred' ? 'markets.dailyHint' : 'markets.observedHint')}</InfoNote></div>}
      {history?.error && <p className="text-xs text-warning">{t(`markets.errors.${history.error}`)}</p>}
      <div className="market-large-chart" role="img" aria-label={`${name(asset)} · ${t('markets.priceChart')}`}>
        {historyLoading ? <Skeleton className="!h-full"/> : !history || history.points.length < 2 ? <div className="market-chart-empty">{t(asset.source === 'goldapi' ? 'markets.collecting' : 'markets.noHistory')}</div> : <ResponsiveContainer width="100%" height="100%" minWidth={0}><AreaChart data={history.points} margin={{ top: 15, right: 12, bottom: 0, left: 0 }} accessibilityLayer>
          <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent-primary)" stopOpacity={0.28}/><stop offset="100%" stopColor="var(--accent-primary)" stopOpacity={0.01}/></linearGradient></defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 5"/><XAxis dataKey="time" type="number" domain={['dataMin','dataMax']} tickFormatter={value => range === 'day' ? new Date(Number(value) * 1000).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }) : new Date(Number(value) * 1000).toLocaleDateString(i18n.language, { month: 'short', day: 'numeric', ...(asset.source === 'fred' ? { timeZone: 'UTC' } : {}) })} minTickGap={55} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}/><YAxis orientation="right" domain={['auto','auto']} tickFormatter={price} width={85} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}/>
          <Tooltip contentStyle={{ background: 'var(--surface-card)', border: '1px solid var(--border-default)', borderRadius: 16, fontSize: 12 }} labelFormatter={value => date(new Date(Number(value) * 1000).toISOString(), asset.source === 'fred')} formatter={value => [`${price(Number(value))} ${asset.currency}`, name(asset)]}/><Area type="linear" dataKey="value" stroke="var(--accent-primary)" strokeWidth={2.5} fill={`url(#${gradient})`} isAnimationActive={false} dot={false}/>
        </AreaChart></ResponsiveContainer>}
      </div>
      {asset.source === 'binance' && <div className="market-chart-stats">{[['high',quote?.high],['low',quote?.low],['volume',quote?.volume]].map(([label,value]) => <div key={String(label)}><span>{t(`markets.${label}`)}</span><strong>{price(value as number | null | undefined)} {asset.currency}</strong></div>)}</div>}
    </Card>
    <div className="market-summary-grid"><Card className="market-summary"><span>{t('markets.cryptoBreadth')}</span><div><ArrowUpRight size={20}/><strong>{up}</strong><span className="text-muted">/ {latestCrypto.length}</span></div><small>{t('markets.rising')}</small></Card><Card className="market-summary"><span>{t('markets.declining')}</span><div className="text-loss"><ArrowDownRight size={20}/><strong>{down}</strong><span className="text-muted">/ {latestCrypto.length}</span></div><small>{t('markets.rolling')}</small></Card><Card className="market-summary market-summary-note"><span>{t('markets.freeFeeds')}</span><strong>Binance · Gold API · FRED</strong><InfoNote>{t('markets.feedTiming')}</InfoNote></Card></div>
    <InfoNote label={t('markets.sourceDetails')}>{t('markets.attribution')}<br/>{t('markets.sourcesHint')}</InfoNote>
  </section>;
}
